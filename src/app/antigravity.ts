/**
 * Usa Antigravity CLI (`agy`), el programa oficial de Google, con la sesión que la persona inició en él.
 *
 * No tiene una opción para quedarse solo con nuestras herramientas, así que el límite se pone tres veces:
 * un agente propio sin las herramientas del programa, reglas que niegan archivos, comandos y páginas, y una revisión
 * de cada herramienta que el programa dice que usa. Si no tomó el agente, o usa algo fuera de la lista, se detiene.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fuenteDe } from './claude.js';
import { buscarPrograma, consultar, correr, entornoBase } from './programa.js';
import type { Disponible, Fallo, Pedido, Proveedor, Resultado, Suceso } from './proveedor.js';

const SIN_SESION = 'Antigravity CLI no tiene una sesión iniciada. Abre una terminal, escribe «agy login» y entra con tu cuenta de Google. Después vuelve aquí.';
const SIN_PROGRAMA = 'No encuentro Antigravity CLI en este PC. Puedes instalarlo, o usar otra IA, en «Qué IA usa el asistente».';
const SIN_LIMITE = 'Antigravity CLI no aceptó los límites de esta app y lo detuve por seguridad. Elige otro modelo y envía tu pedido de nuevo.';

const SERVIDOR = 'ampli', BUSCAR = 'search_web';
/** No se pueden quitar, y solo alcanzan lo que ofrece nuestra propia puerta o tareas que aquí no existen. */
const PROPIAS = ['call_mcp_tool', 'list_resources', 'read_resource', 'manage_task'];
const EQUIVOCADAS = 3;
const PUENTE = fileURLToPath(new URL('./puente-mcp.js', import.meta.url));

export const reglas = (herramientas: readonly string[]) => ({
  permissions: {
    allow: herramientas.map((h) => `mcp(${SERVIDOR}/${h})`),
    deny: ['command(*)', 'read_file(*)', 'write_file(*)', 'read_url(*)', 'execute_url(*)', 'download_url(*)'],
  },
});

/** El programa no le dice al modelo cómo se llama el servidor: sin esto lo adivina, y falla. */
const comoUsarlas = (p: Pick<Pedido, 'herramientas' | 'web'>) => [
  `Tus herramientas del ampli están en el servidor MCP «${SERVIDOR}», y no hay otro. Úsalas con call_mcp_tool, siempre con ServerName "${SERVIDOR}" y en ToolName uno de estos nombres: ${p.herramientas.join(', ')}.`,
  ...(p.herramientas.includes('ajustar') ? ['«ajustar» cambia un solo control por llamada. Ejemplo de Arguments: {"ruta":"pedal2.feedback","valor":2.5}.'] : []),
  ...(p.web ? [`Cuando busques con ${BUSCAR}, escribe en tu respuesta la dirección completa (https://…), sin formato de enlace, de las páginas en que te basaste. Solo direcciones que hayan salido en la búsqueda: no inventes ninguna.`] : []),
].join('\n');

export function agente(nombre: string, p: Pick<Pedido, 'instrucciones' | 'web' | 'herramientas'>, puerta: string): string {
  const s = JSON.stringify;
  return ['---', `name: ${nombre}`, 'description: Asistente del ampli', 'mainAgent: true', 'subagent: false',
    'excludeDefaultComponents: true', 'inheritMcp: false', 'inheritCustomizations: false', 'commandExecutionPolicy: off',
    `tools: ${s(p.web ? [BUSCAR] : [])}`,
    'mcpServers:', `  - name: ${SERVIDOR}`, `    command: ${s(process.execPath)}`, `    args: ${s([PUENTE, puerta])}`,
    '---', '', p.instrucciones, '', comoUsarlas(p), ''].join('\n');
}

export function argumentos(nombre: string, herramientas: readonly string[], modelo: string): string[] {
  return ['--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands',
    '--agent', nombre, '--settings', JSON.stringify(reglas(herramientas)), ...(modelo ? ['--model', modelo] : [])];
}

export function clasificar(texto: string): Fallo {
  if (/quota|usage limit|rate limit|limit reached|resource_exhausted|\b429\b/i.test(texto)) return 'limite';
  if (/authentication required|not (signed|logged) in|unauthenticated|\b401\b/i.test(texto)) return 'sin-sesion';
  return 'otro';
}

export class Antigravity implements Proveedor {
  readonly nombre = 'Antigravity CLI';
  readonly web = true;
  constructor(
    private readonly carpeta: string,
    private readonly opciones: { programa?: string | null; modelo?: string; limiteMs?: number; env?: NodeJS.ProcessEnv } = {},
  ) {}

  private get env(): NodeJS.ProcessEnv { return this.opciones.env ?? process.env; }
  private programa(): string | null { return this.opciones.programa !== undefined ? this.opciones.programa : buscarPrograma('agy', this.env); }

  async disponible(): Promise<Disponible> {
    const programa = this.programa();
    if (!programa) return { ok: false, fallo: 'sin-programa', mensaje: SIN_PROGRAMA };
    mkdirSync(this.carpeta, { recursive: true, mode: 0o700 });
    const { codigo } = await consultar(programa, ['login', '--status'], this.carpeta, entornoBase(this.env));
    if (codigo === null) return { ok: false, fallo: 'otro', mensaje: 'Antigravity CLI no respondió. Prueba a abrirlo una vez en una terminal.' };
    return codigo === 0 ? { ok: true } : { ok: false, fallo: 'sin-sesion', mensaje: SIN_SESION };
  }

  /** Los nombres que acepta `--model`. */
  async modelos(): Promise<string[]> {
    const programa = this.programa();
    if (!programa) return [];
    const { codigo, salida } = await consultar(programa, ['models'], this.carpeta, entornoBase(this.env));
    return codigo === 0 ? [...new Set(salida.split('\n').map((l) => /^[\s*•-]*([a-z][a-z0-9.]*(?:-[a-z0-9.]+)+)(?=\s|$)/.exec(l)?.[1]).filter((m) => m !== undefined))] : [];
  }

  async responder(p: Pedido, alSuceder: (s: Suceso) => void): Promise<Resultado> {
    const programa = this.programa();
    if (!programa) return { sesion: p.sesion, texto: '', fallo: 'sin-programa', detalle: SIN_PROGRAMA };
    // Cada turno es una conversación nueva con un repaso: retomar una podría traer de vuelta otro agente, sin estos límites.
    if (p.sesion) return { sesion: null, texto: '', fallo: 'sin-conversacion' };
    const nombre = `vox-${randomUUID()}`, suyo = path.join(this.carpeta, '.agents', 'agents', nombre);
    const privada = mkdtempSync(path.join(tmpdir(), 'vox-app-')), puerta = path.join(privada, 'puerta.json');
    try {
      writeFileSync(puerta, JSON.stringify(p.mcp), { mode: 0o600 });
      mkdirSync(suyo, { recursive: true, mode: 0o700 });
      writeFileSync(path.join(suyo, 'agent.md'), agente(nombre, p, puerta), { mode: 0o600 });
      return await this.turno(programa, nombre, p, alSuceder);
    } finally { for (const d of [privada, suyo]) rmSync(d, { recursive: true, force: true }); }
  }

  private async turno(programa: string, nombre: string, p: Pedido, alSuceder: (s: Suceso) => void): Promise<Resultado> {
    const permitida = (t: string) => PROPIAS.includes(t) || (p.web && t === BUSCAR) || p.herramientas.some((h) => t === `mcp_${SERVIDOR}_${h}`);
    let texto = '', parte: unknown, revisado = false, vistas = '';
    const equivocadas = new Set<unknown>();
    let fin: { status?: string; response?: string; error?: unknown } | null = null;
    const r = await correr(programa, argumentos(nombre, p.herramientas, this.opciones.modelo ?? ''), {
      cwd: this.carpeta, env: entornoBase(this.env), signal: p.signal, limiteMs: this.opciones.limiteMs ?? p.limiteMs ?? 150_000,
      entrada: `${JSON.stringify({ event: 'user', message: { role: 'user', content: p.mensaje } })}\n`,
    }, (m, parar) => {
      const deMas = (t: string) => parar('otro', `Antigravity CLI quiso usar una herramienta que esta app no permite (${t}) y lo detuve por seguridad. Elige otro modelo y envía tu pedido de nuevo.`);
      if (m.event === 'init') {
        // Si no entiende el agente, sigue con el suyo, que sí tiene archivos y comandos.
        if (m.init?.agent !== nombre || !Array.isArray(m.init.tools)) return parar('otro', SIN_LIMITE);
        // `init.tools` no sirve de límite: nombra todo lo que trae el programa, aunque el agente no lo tenga (visto con la 1.6.4).
        revisado = true;
      } else if (m.event === 'step_update') {
        if (!revisado) return parar('otro', SIN_LIMITE);
        const s = m.step_update ?? {};
        if (s.step_type === 'agent_response' && typeof s.text_delta === 'string' && s.text_delta) {
          const nueva = texto && s.step_index !== parte && !texto.endsWith('\n') ? '\n\n' : '';
          parte = s.step_index;
          texto += nueva + s.text_delta;
          alSuceder({ tipo: 'texto', texto: nueva + s.text_delta });
        } else if (s.step_type === 'tool') {
          const t = String(s.tool_name ?? s.tool_info?.name ?? ''), args = s.tool_info?.parameters ?? {};
          if (!permitida(t)) return deMas(t);
          if (t === 'call_mcp_tool' && args.ServerName !== undefined && args.ServerName !== SERVIDOR) {
            // Pidió una de las nuestras con otro servidor, que no existe: el programa la rechaza y el modelo puede corregirse.
            equivocadas.add(s.step_index);
            const hecha = s.state === 'DONE' && !(s.error ?? s.tool_info?.error);
            if (hecha || equivocadas.size > EQUIVOCADAS || !p.herramientas.includes(args.ToolName)) return deMas(`${args.ServerName}/${args.ToolName}`);
            return;
          }
          if (t === BUSCAR && s.state === 'DONE') {
            const salida = typeof s.tool_info?.output === 'string' ? s.tool_info.output : JSON.stringify(s.tool_info?.output ?? '');
            for (const url of new Set<string>(salida.match(/https?:\/\/[^\s"'<>()[\]\\]+/g) ?? [])) { const f = fuenteDe(url, '', false); if (f) alSuceder({ tipo: 'fuente', fuente: f }); }
          }
          const clave = `${s.step_index}`;
          if (vistas === clave) return;
          vistas = clave;
          if (t === BUSCAR) alSuceder({ tipo: 'herramienta', nombre: 'WebSearch', detalle: String(args.query ?? args.Query ?? '') });
          else if (t === 'call_mcp_tool' || t.startsWith('mcp_')) alSuceder({ tipo: 'herramienta', nombre: String(args.ToolName ?? t).replace(`mcp_${SERVIDOR}_`, '') });
        }
      } else if (m.event === 'result') fin = m.result ?? {};
    });
    const final = fin as { status?: string; response?: string; error?: unknown } | null;
    let { fallo, detalle } = r;
    if (!fallo && (r.codigo !== 0 || final?.status !== 'SUCCESS' || !revisado)) {
      const error = typeof final?.error === 'string' ? final.error : final?.error ? JSON.stringify(final.error) : '';
      fallo = clasificar(`${error} ${r.errores}`);
      detalle = fallo === 'sin-sesion' ? SIN_SESION : fallo === 'limite' ? undefined : error.slice(0, 300) || undefined;
    }
    const dicho = final?.response?.trim() ?? '';
    return { sesion: 'agy', texto: texto.trim() || (fallo ? '' : dicho), ...(fallo ? { fallo } : dicho ? { final: dicho } : {}), ...(detalle ? { detalle } : {}) };
  }
}
