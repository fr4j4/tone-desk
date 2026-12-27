/**
 * Usa el programa Claude Code ya instalado, con la sesión que la persona inició en él.
 * La app no lee, guarda ni pide credenciales. Salvo que la persona lo permita, quita las API keys del entorno:
 * así nadie paga por uso sin saberlo.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buscarPrograma, consultar, correr, entornoBase } from './programa.js';
import type { Disponible, Fallo, Fuente, Pedido, Proveedor, Resultado, Suceso } from './proveedor.js';

/** `conClave`: la persona permitió que Claude Code use su propia API key u otro servicio. */
export function entornoLimpio(env: NodeJS.ProcessEnv = process.env, conClave = false): NodeJS.ProcessEnv {
  return {
    ...conClave ? env : entornoBase(env),
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  };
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
    const { salida } = await consultar(programa, ['auth', 'status'], this.carpeta, entornoLimpio(this.env, this.opciones.conClave));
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
    if (p.sesion && /^(api-|agy)/.test(p.sesion)) return { sesion: null, texto: '', fallo: 'sin-conversacion' };
    mkdirSync(this.carpeta, { recursive: true, mode: 0o700 });
    // El secreto va en un archivo privado: en los argumentos lo vería cualquier usuario del PC.
    const privada = mkdtempSync(path.join(tmpdir(), 'vox-app-'));
    const config = path.join(privada, 'mcp.json');
    writeFileSync(config, JSON.stringify({ mcpServers: { ampli: { type: 'http', url: p.mcp.url, headers: { Authorization: `Bearer ${p.mcp.secreto}` } } } }), { mode: 0o600 });
    try { return await this.turno(programa, argumentos(p, config, this.opciones.modelo ?? 'sonnet'), p, alSuceder); } finally { rmSync(privada, { recursive: true, force: true }); }
  }

  private async turno(programa: string, args: string[], p: Pedido, alSuceder: (s: Suceso) => void): Promise<Resultado> {
    let sesion = p.sesion, texto = '', final: string | null = null;
    let problema: { fallo: Fallo; detalle?: string | undefined } | undefined;
    const web = new Map<string, { nombre: string; url?: unknown }>();
    const r = await correr(programa, args, {
      cwd: this.carpeta, env: entornoLimpio(this.env, this.opciones.conClave), entrada: p.mensaje, signal: p.signal, limiteMs: this.opciones.limiteMs ?? p.limiteMs ?? 150_000,
    }, (m, parar) => {
      if (typeof m.session_id === 'string') sesion = m.session_id;
      if (m.type === 'system' && m.subtype === 'init') {
        if (!this.opciones.conClave && m.apiKeySource && m.apiKeySource !== 'none') return parar('sin-sesion', SOLO_CUENTA);
        const extra = (m.tools ?? []).filter((t: string) => !p.herramientas.some((h) => t === `mcp__ampli__${h}`) && !(p.web && WEB.includes(t)));
        if (extra.length) return parar('otro', `Claude Code trae herramientas que esta app no permite (${extra.slice(0, 3).join(', ')}) y lo detuve por seguridad. Elige otro modelo y envía tu pedido de nuevo.`);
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
        if (m.subtype === 'error_max_turns') { problema = { fallo: 'otro', detalle: 'La respuesta necesitó demasiados pasos. Prueba con un pedido más corto.' }; }
        else if (m.is_error) {
          const f = clasificar(`${final} ${(m.errors ?? []).join(' ')}`);
          problema = { fallo: f, detalle: f === 'sin-sesion' ? SIN_SESION : f === 'limite' ? undefined : final || undefined };
        }
      }
    });
    let { fallo, detalle } = r.fallo ? r : problema ?? r;
    if (!fallo && (r.codigo !== 0 || final === null)) { fallo = clasificar(r.errores); detalle = fallo === 'sin-sesion' ? SIN_SESION : undefined; }
    return { sesion, texto: texto.trim() || (fallo ? '' : final ?? ''), ...(final !== null && !fallo ? { final } : {}), ...(fallo ? { fallo } : {}), ...(detalle ? { detalle } : {}) };
  }
}
