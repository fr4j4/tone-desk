/**
 * Usa el programa Claude Code ya instalado, con la sesión que la persona inició en él.
 * La app no lee, guarda ni pide credenciales. Salvo que la persona lo permita, quita las API keys del entorno:
 * así nadie paga por uso sin saberlo.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { accessSync, constants, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import type { Disponible, Fallo, Fuente, Pedido, Proveedor, Resultado, Suceso } from './proveedor.js';

/** Lista cerrada: lo que no está aquí no llega al programa, en particular ANTHROPIC_API_KEY y similares. */
const ENTORNO = ['HOME', 'USER', 'LOGNAME', 'PATH', 'SHELL', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME',
  'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'CLAUDE_CONFIG_DIR', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS',
  // Lo que la persona haya decidido no enviar.
  'DISABLE_TELEMETRY', 'DISABLE_ERROR_REPORTING', 'DISABLE_AUTOUPDATER', 'DO_NOT_TRACK', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC'];

/** `conClave`: la persona permitió que Claude Code use su propia API key u otro servicio. */
export function entornoLimpio(env: NodeJS.ProcessEnv = process.env, conClave = false): NodeJS.ProcessEnv {
  return {
    ...conClave ? env : Object.fromEntries(ENTORNO.filter((k) => env[k] !== undefined).map((k) => [k, env[k]])),
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  };
}

export function buscarPrograma(nombre: string, env: NodeJS.ProcessEnv = process.env): string | null {
  for (const dir of [...(env.PATH ?? '').split(path.delimiter), path.join(homedir(), '.local/bin')]) {
    if (!path.isAbsolute(dir)) continue;
    try { const f = path.join(dir, nombre); accessSync(f, constants.X_OK); return realpathSync(f); } catch { /* sigue buscando */ }
  }
  return null;
}

const SIN_SESION = 'Claude Code no tiene una sesión iniciada. Abre una terminal, escribe «claude auth login» y entra con tu cuenta. Después vuelve aquí.';
const SIN_PROGRAMA = 'No encuentro Claude Code en este PC. Puedes instalarlo, o usar otra IA, en «Qué IA usa el asistente».';
const SOLO_CUENTA = 'Claude Code está configurado con una API key u otro servicio, que se cobra aparte. Aquí se usa solo con tu cuenta: escribe «claude auth login» en una terminal. Si prefieres pagar por uso, permítelo en «Qué IA usa el asistente».';

const WEB = ['WebSearch', 'WebFetch'];

/** Solo direcciones de internet: van a la página como enlaces. */
export function fuenteDe(url: unknown, titulo: unknown, leida: boolean): Fuente | null {
  try {
    const u = new URL(String(url));
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return { url: u.href, titulo: (typeof titulo === 'string' && titulo.trim() ? titulo.trim() : u.hostname.replace(/^www\./, '')).slice(0, 140), leida };
  } catch { return null; }
}
/** Los enlaces de una búsqueda, venga como datos o como texto. */
export function enlacesDe(datos: unknown, texto: string): Fuente[] {
  const out: Fuente[] = [];
  const mirar = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(mirar);
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    const f = typeof o.url === 'string' ? fuenteDe(o.url, o.title, false) : null;
    if (f) out.push(f); else Object.values(o).forEach(mirar);
  };
  mirar(datos);
  if (!out.length) { const l = /Links: (\[.*\])/.exec(texto); if (l) try { mirar(JSON.parse(l[1]!)); } catch { /* otro formato */ } }
  return out;
}

export function argumentos(p: Pedido, configMcp: string, modelo: string): string[] {
  return ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--tools', p.web ? WEB.join(',') : '', '--strict-mcp-config', '--mcp-config', configMcp,
    '--allowedTools', [...p.herramientas.map((h) => `mcp__ampli__${h}`), ...(p.web ? WEB : [])].join(','),
    ...(p.web ? ['--disallowedTools', 'WebFetch(domain:localhost),WebFetch(domain:127.0.0.1)'] : []),
    '--permission-mode', 'dontAsk', '--permission-prompts', 'none',
    '--restricted', '--setting-sources', '', '--disable-slash-commands', '--no-chrome',
    '--system-prompt', p.instrucciones, '--max-turns', String(p.pasos ?? 16), '--model', modelo,
    ...(p.sesion ? ['--resume', p.sesion] : [])];
}

export function clasificar(texto: string): Fallo {
  if (/no conversation found/i.test(texto)) return 'sin-conversacion';
  if (/usage limit|rate limit|limit reached|hit your .*limit|\b429\b/i.test(texto)) return 'limite';
  if (/not logged in|\/login|authentication|unauthorized|\b401\b|oauth/i.test(texto)) return 'sin-sesion';
  return 'otro';
}

function matar(hijo: ChildProcess): void {
  const senal = (s: NodeJS.Signals) => { try { process.kill(-hijo.pid!, s); } catch { /* ya terminó */ } };
  if (hijo.pid === undefined || hijo.exitCode !== null) return;
  senal('SIGTERM');
  setTimeout(() => { if (hijo.exitCode === null && hijo.signalCode === null) senal('SIGKILL'); }, 2000).unref();
}

export class Claude implements Proveedor {
  readonly nombre = 'Claude Code';
  readonly web = true;
  constructor(
    private readonly carpeta: string,
    private readonly opciones: { programa?: string | null; modelo?: string; conClave?: boolean; limiteMs?: number; env?: NodeJS.ProcessEnv } = {},
  ) {}

  private get env(): NodeJS.ProcessEnv { return this.opciones.env ?? process.env; }
  private programa(): string | null { return this.opciones.programa !== undefined ? this.opciones.programa : buscarPrograma('claude', this.env); }

  async disponible(): Promise<Disponible> {
    const programa = this.programa();
    if (!programa) return { ok: false, fallo: 'sin-programa', mensaje: SIN_PROGRAMA };
    mkdirSync(this.carpeta, { recursive: true, mode: 0o700 });
    const salida = await new Promise<string>((resolve) => {
      let s = '';
      const hijo = spawn(programa, ['auth', 'status'], { cwd: this.carpeta, env: entornoLimpio(this.env, this.opciones.conClave), stdio: ['ignore', 'pipe', 'ignore'], detached: true });
      const reloj = setTimeout(() => matar(hijo), 15000);
      hijo.stdout.on('data', (d: Buffer) => { s += d; });
      hijo.on('error', () => { clearTimeout(reloj); resolve(''); });
      hijo.on('close', () => { clearTimeout(reloj); resolve(s); });
    });
    let e: { loggedIn?: boolean; authMethod?: string; apiProvider?: string };
    try { e = JSON.parse(salida); } catch { return { ok: false, fallo: 'otro', mensaje: 'Claude Code no respondió. Prueba a abrirlo una vez en una terminal.' }; }
    if (!e.loggedIn) return { ok: false, fallo: 'sin-sesion', mensaje: SIN_SESION };
    if (!this.opciones.conClave && (e.authMethod !== 'claude.ai' || (e.apiProvider ?? 'firstParty') !== 'firstParty')) return { ok: false, fallo: 'sin-sesion', mensaje: SOLO_CUENTA };
    return { ok: true };
  }

  async responder(p: Pedido, alSuceder: (s: Suceso) => void): Promise<Resultado> {
    const programa = this.programa();
    if (!programa) return { sesion: p.sesion, texto: '', fallo: 'sin-programa', detalle: SIN_PROGRAMA };
    // Esa conversación es de otra IA: se sigue con un repaso.
    if (p.sesion?.startsWith('api-')) return { sesion: null, texto: '', fallo: 'sin-conversacion' };
    mkdirSync(this.carpeta, { recursive: true, mode: 0o700 });
    // El secreto va en un archivo privado: en los argumentos lo vería cualquier usuario del PC.
    const privada = mkdtempSync(path.join(tmpdir(), 'vox-app-'));
    const config = path.join(privada, 'mcp.json');
    writeFileSync(config, JSON.stringify({ mcpServers: { ampli: { type: 'http', url: p.mcp.url, headers: { Authorization: `Bearer ${p.mcp.secreto}` } } } }), { mode: 0o600 });
    try { return await this.correr(programa, argumentos(p, config, this.opciones.modelo ?? 'sonnet'), p, alSuceder); } finally { rmSync(privada, { recursive: true, force: true }); }
  }

  private correr(programa: string, args: string[], p: Pedido, alSuceder: (s: Suceso) => void): Promise<Resultado> {
    return new Promise((resolve) => {
      const hijo = spawn(programa, args, { cwd: this.carpeta, env: entornoLimpio(this.env, this.opciones.conClave), stdio: ['pipe', 'pipe', 'pipe'], detached: true });
      let sesion = p.sesion, texto = '', final: string | null = null, resto = '', errores = '';
      let fallo: Fallo | undefined, detalle: string | undefined;
      const web = new Map<string, { nombre: string; url?: unknown }>();
      const parar = (f: Fallo, d?: string) => { if (!fallo) { fallo = f; detalle = d; } matar(hijo); };
      const cancelar = () => parar('cancelado');
      const reloj = setTimeout(() => parar('tiempo'), this.opciones.limiteMs ?? p.limiteMs ?? 150_000);
      p.signal.addEventListener('abort', cancelar, { once: true });
      if (p.signal.aborted) cancelar();

      const linea = (l: string) => {
        let m: any;
        try { m = JSON.parse(l); } catch { return; }
        if (typeof m.session_id === 'string') sesion = m.session_id;
        if (m.type === 'system' && m.subtype === 'init') {
          if (!this.opciones.conClave && m.apiKeySource && m.apiKeySource !== 'none') return parar('sin-sesion', SOLO_CUENTA);
          const extra = (m.tools ?? []).filter((t: string) => !p.herramientas.some((h) => t === `mcp__ampli__${h}`) && !(p.web && WEB.includes(t)));
          if (extra.length) return parar('otro', `Claude Code ofreció herramientas que esta app no permite (${extra.slice(0, 3).join(', ')}). Se detuvo por seguridad.`);
        } else if (m.type === 'stream_event') {
          const d = m.event;
          if (d?.type === 'content_block_start' && d.content_block?.type === 'text' && texto && !texto.endsWith('\n')) { texto += '\n\n'; alSuceder({ tipo: 'texto', texto: '\n\n' }); }
          if (d?.type === 'content_block_delta' && d.delta?.type === 'text_delta') { texto += d.delta.text; alSuceder({ tipo: 'texto', texto: d.delta.text }); }
          if (d?.type === 'content_block_start' && d.content_block?.type === 'tool_use' && !WEB.includes(d.content_block.name)) alSuceder({ tipo: 'herramienta', nombre: String(d.content_block.name).replace('mcp__ampli__', '') });
        } else if (m.type === 'assistant' && Array.isArray(m.message?.content)) {
          for (const c of m.message.content) {
            if (c?.type !== 'tool_use' || !WEB.includes(c.name)) continue;
            web.set(c.id, { nombre: c.name, url: c.input?.url });
            alSuceder({ tipo: 'herramienta', nombre: c.name, detalle: c.name === 'WebSearch' ? String(c.input?.query ?? '') : fuenteDe(c.input?.url, '', true)?.titulo ?? '' });
          }
        } else if (m.type === 'user' && Array.isArray(m.message?.content)) {
          for (const c of m.message.content) {
            const w = c?.type === 'tool_result' && !c.is_error ? web.get(c.tool_use_id) : undefined;
            if (!w) continue;
            // Una página que respondió con error no cuenta como leída.
            const codigo = m.tool_use_result?.code;
            if (w.nombre === 'WebFetch' && typeof codigo === 'number' && (codigo < 200 || codigo > 299)) continue;
            const halladas = w.nombre === 'WebFetch' ? [fuenteDe(w.url, '', true)] : enlacesDe(m.tool_use_result, typeof c.content === 'string' ? c.content : JSON.stringify(c.content));
            for (const f of halladas) if (f) alSuceder({ tipo: 'fuente', fuente: f });
          }
        } else if (m.type === 'result') {
          final = typeof m.result === 'string' ? m.result : '';
          if (m.subtype === 'error_max_turns') { fallo ??= 'otro'; detalle ??= 'La respuesta necesitó demasiados pasos. Prueba con un pedido más corto.'; }
          else if (m.is_error) { fallo ??= clasificar(`${final} ${(m.errors ?? []).join(' ')}`); detalle ??= fallo === 'sin-sesion' ? SIN_SESION : fallo === 'limite' ? undefined : final || undefined; }
        }
      };
      hijo.stdout.setEncoding('utf8').on('data', (d: string) => {
        resto += d;
        const partes = resto.split('\n');
        resto = partes.pop()!;
        for (const l of partes) if (l.trim()) linea(l);
      });
      hijo.stderr.setEncoding('utf8').on('data', (d: string) => { errores = (errores + d).slice(-4000); });
      hijo.stdin.on('error', () => undefined);
      hijo.stdin.end(p.mensaje);
      const cerrar = () => { clearTimeout(reloj); p.signal.removeEventListener('abort', cancelar); };
      hijo.on('error', (e) => { cerrar(); resolve({ sesion, texto, fallo: 'otro', detalle: e.message }); });
      hijo.on('close', (codigo) => {
        cerrar();
        if (resto.trim()) linea(resto);
        if (!fallo && (codigo !== 0 || final === null)) { fallo = clasificar(errores); detalle = fallo === 'sin-sesion' ? SIN_SESION : undefined; }
        resolve({ sesion, texto: texto.trim() || (fallo ? '' : final ?? ''), ...(final !== null && !fallo ? { final } : {}), ...(fallo ? { fallo } : {}), ...(detalle ? { detalle } : {}) });
      });
    });
  }
}
