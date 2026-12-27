/**
 * Lo común a las IA que se usan con una API key: la conversación, el ir y venir con las herramientas y los topes.
 * Las herramientas llegan por la misma puerta privada que usa Claude Code, así que los límites son los mismos con cualquier IA.
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Ajustes } from './ia-config.js';
import type { Lista, Disponible, Fallo, Pedido, Proveedor, Resultado, Suceso } from './proveedor.js';

export interface Herramienta { nombre: string; descripcion: string; esquema: Record<string, unknown> }
/** `args` nulo: la IA los mandó mal escritos. */
export interface Llamada { id: string; nombre: string; args: Record<string, unknown> | null }
export interface Respuesta { llamada: Llamada; texto: string; error: boolean }
/** Un mensaje tal como lo quiere cada API. Se devuelve igual que llegó: ahí pueden venir datos que la API exige de vuelta. */
export type Mensaje = Record<string, unknown>;
export interface Vuelta { mensajes: Mensaje[]; llamadas: Llamada[]; texto: string; /** La API pidió seguir sin que haya nada que responder. */ sigue?: boolean }
export interface Encargo { mensajes: Mensaje[]; instrucciones: string; herramientas: Herramienta[]; web: boolean; signal: AbortSignal }

const TEXTOS = {
  clave: 'El servicio no aceptó la API key. Revísala en «Qué IA usa el asistente».',
  'falta-clave': 'Falta la API key de este servicio. Ponla en «Qué IA usa el asistente».',
  'falta-modelo': 'Falta elegir el modelo. Está en «Qué IA usa el asistente».',
  limite: 'El servicio dice que llegaste a un límite o que no queda saldo. Revisa tu cuenta en su página. Los controles siguen funcionando.',
  modelo: 'El servicio no conoce ese modelo o esa dirección. Revísalos en «Qué IA usa el asistente».',
  conexion: 'No pude conectar con el servicio de IA. Revisa la dirección, tu internet o que el programa esté abierto.',
  negado: 'La IA no quiso responder a ese pedido. Prueba a decirlo de otra forma.',
  cortada: 'La respuesta quedó cortada por ser muy larga. Prueba con un pedido más corto.',
  pasos: 'La respuesta necesitó demasiados pasos. Prueba con un pedido más corto.',
  funciona: 'Funciona: el modelo responde y sabe usar los controles del ampli.',
  'sin-herramientas': 'Responde, pero no usó los controles de prueba. Con este modelo podrás conversar, pero quizá no cambie el sonido.',
  'elige-modelo': 'La conexión funciona. Ahora elige un modelo de la lista.',
};
export type Motivo = keyof typeof TEXTOS;
export class ErrorIA extends Error {
  constructor(readonly fallo: Fallo, motivo: Motivo | null, detalle = '', /** La API rechazó lo enviado, sin empezar a responder. */ readonly rechazado = false) {
    super(motivo ? TEXTOS[motivo] : `El servicio de IA respondió con un error: ${detalle}`);
  }
}
export function errorDe(codigo: number, detalle: string): ErrorIA {
  if (codigo === 401 || codigo === 403) return new ErrorIA('sin-sesion', 'clave');
  if (codigo === 402 || codigo === 429) return new ErrorIA('limite', 'limite');
  if (codigo === 404) return new ErrorIA('otro', 'modelo');
  return new ErrorIA('otro', null, detalle.replace(/\s+/g, ' ').trim().slice(0, 200) || String(codigo), codigo === 400 || codigo === 413 || codigo === 422);
}

/** Algunos servicios rechazan estas marcas, que no cambian lo que la herramienta acepta. */
function esquemaSimple(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(esquemaSimple);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => k !== '$schema' && k !== 'propertyNames').map(([k, x]) => [k, esquemaSimple(x)]));
}
export function leerArgs(texto: string): Record<string, unknown> | null {
  try { const v = JSON.parse(texto.trim() || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
}

/** Pasado esto, la conversación parte de nuevo con un repaso: cada mensaje la envía entera, y se paga. */
const MAX_LETRAS = 240_000, MAX_CONVERSACIONES = 150;

export abstract class ProveedorApi implements Proveedor {
  abstract readonly web: boolean;
  constructor(readonly nombre: string, protected readonly a: Ajustes, private readonly carpeta: string, private readonly sinClave = false) {}

  /** Los modelos que ofrece el servicio. Lista vacía si no sabe decirlo. */
  protected abstract modelos(signal: AbortSignal): Promise<string[]>;
  /** Una ida a la API, contando el texto a medida que llega. */
  protected abstract vuelta(e: Encargo, alSuceder: (s: Suceso) => void): Promise<Vuelta>;
  protected abstract respuestas(r: Respuesta[]): Mensaje[];

  private falta(): Motivo | null { return !this.a.clave && !this.sinClave ? 'falta-clave' : !this.a.modelo ? 'falta-modelo' : null; }
  /** Nunca deja pasar la clave en un mensaje de error. */
  private sinSecreto(t: string): string { return this.a.clave ? t.replaceAll(this.a.clave, '•••') : t; }
  private explicar(e: unknown): ErrorIA { return e instanceof ErrorIA ? e : new ErrorIA('otro', 'conexion'); }

  async disponible(): Promise<Disponible> {
    const falta = this.falta();
    if (falta) return { ok: false, fallo: 'sin-sesion', mensaje: TEXTOS[falta] };
    try { await this.modelos(AbortSignal.timeout(15_000)); return { ok: true }; } catch (e) {
      const x = this.explicar(e);
      // Que no ofrezca una lista, o que esté ocupado un momento, no impide usarlo.
      return x.message === TEXTOS.clave || x.message === TEXTOS.conexion ? { ok: false, fallo: x.fallo, mensaje: x.message } : { ok: true };
    }
  }

  /** La lista para elegir, sin gastar en una respuesta. */
  async lista(ms: number): Promise<Lista> {
    try { return { ok: true, modelos: (await this.modelos(AbortSignal.timeout(ms))).slice(0, 600) }; } catch (e) { return { ok: false, motivo: this.sinSecreto(this.explicar(e).message), modelos: [] }; }
  }

  /** Un pedido mínimo, con una herramienta de mentira. No toca el ampli. */
  async probar(): Promise<{ ok: boolean; mensaje: string; modelos: string[] }> {
    let modelos: string[] = [];
    try {
      if (!this.a.clave && !this.sinClave) return { ok: false, mensaje: TEXTOS['falta-clave'], modelos };
      try { modelos = (await this.modelos(AbortSignal.timeout(20_000))).slice(0, 600); } catch (e) {
        const x = this.explicar(e);
        if (x.message === TEXTOS.clave || x.message === TEXTOS.conexion) throw x;
      }
      if (!this.a.modelo) return { ok: false, mensaje: modelos.length ? TEXTOS['elige-modelo'] : TEXTOS['falta-modelo'], modelos };
      const { llamadas } = await this.vuelta({
        mensajes: [{ role: 'user', content: 'Prueba de conexión: usa la herramienta «listo» con numero 7.' }], instrucciones: 'Usa la herramienta que te piden y no escribas nada más.', web: false, signal: AbortSignal.timeout(90_000),
        herramientas: [{ nombre: 'listo', descripcion: 'Confirma que la conexión funciona.', esquema: { type: 'object', properties: { numero: { type: 'number' } }, required: ['numero'] } }],
      }, () => undefined);
      return llamadas.some((l) => l.nombre === 'listo' && l.args) ? { ok: true, mensaje: TEXTOS.funciona, modelos } : { ok: false, mensaje: TEXTOS['sin-herramientas'], modelos };
    } catch (e) { return { ok: false, mensaje: this.sinSecreto(this.explicar(e).message), modelos }; }
  }

  async responder(p: Pedido, alSuceder: (s: Suceso) => void): Promise<Resultado> {
    const falta = this.falta();
    if (falta) return { sesion: p.sesion, texto: '', fallo: 'sin-sesion', detalle: TEXTOS[falta] };
    const reloj = AbortSignal.timeout(p.limiteMs ?? 150_000), signal = AbortSignal.any([p.signal, reloj]);
    const cliente = new Client({ name: 'vox-app', version: '0' });
    const puerta = { requestInit: { headers: { Authorization: `Bearer ${p.mcp.secreto}` } } };
    const antes = p.sesion;
    let texto = '', huella = '', previos: Mensaje[] = [], empezo = false;
    const usuario = { role: 'user', content: p.mensaje };
    const decir = (s: Suceso) => {
      if (s.tipo === 'texto') { texto += s.texto; empezo = true; }
      alSuceder(s);
    };
    try {
      await cliente.connect(new StreamableHTTPClientTransport(new URL(p.mcp.url), puerta) as never, { signal });
      const herramientas = (await cliente.listTools(undefined, { signal })).tools.filter((t) => p.herramientas.includes(t.name))
        .map((t) => ({ nombre: t.name, descripcion: t.description ?? '', esquema: esquemaSimple(t.inputSchema) as Record<string, unknown> }));
      const web = p.web && this.web;
      huella = createHash('sha256').update(JSON.stringify([this.a.servicio, this.a.url, this.a.modelo, p.instrucciones, herramientas, web])).digest('hex');
      if (antes) {
        const m = this.leer(antes, huella);
        if (!m) return { sesion: null, texto: '', fallo: 'sin-conversacion' };
        previos = m;
      }
      const mensajes = [...previos, usuario];
      for (let paso = 0; paso < (p.pasos ?? 16); paso++) {
        if (texto && !texto.endsWith('\n')) decir({ tipo: 'texto', texto: '\n\n' });
        const v = await this.vuelta({ mensajes, instrucciones: p.instrucciones, herramientas, web, signal }, decir);
        empezo = true;
        mensajes.push(...v.mensajes);
        if (!v.llamadas.length) {
          if (v.sigue) continue;
          return { sesion: this.anotar(antes, huella, mensajes), texto: texto.trim(), final: v.texto.trim() };
        }
        const hechas: Respuesta[] = [];
        // De a una y en orden: varias pueden cambiar el sonido.
        for (const l of v.llamadas) {
          signal.throwIfAborted();
          if (!l.args || !herramientas.some((h) => h.nombre === l.nombre)) { hechas.push({ llamada: l, error: true, texto: l.args ? 'Esa herramienta no existe.' : 'Los datos no son JSON válido. Vuelve a intentarlo.' }); continue; }
          alSuceder({ tipo: 'herramienta', nombre: l.nombre });
          const r = await cliente.callTool({ name: l.nombre, arguments: l.args }, undefined, { signal });
          hechas.push({ llamada: l, error: r.isError === true, texto: (r.content as { type: string; text?: string }[]).map((c) => c.text ?? '').join('\n') });
        }
        mensajes.push(...this.respuestas(hechas));
      }
      return { sesion: antes, texto: texto.trim(), fallo: 'otro', detalle: TEXTOS.pasos };
    } catch (e) {
      if (signal.aborted) {
        // Queda anotado el pedido y lo que alcanzó a decir, para poder seguir desde ahí.
        const sesion = huella ? this.anotar(antes, huella, [...previos, usuario, { role: 'assistant', content: `(Me detuvieron antes de terminar.) ${texto.trim()}`.trim() }]) : antes;
        return { sesion, texto: texto.trim(), fallo: p.signal.aborted ? 'cancelado' : 'tiempo' };
      }
      const x = this.explicar(e);
      // Si rechazó una conversación anterior sin empezar, puede ser por larga o por vieja: se intenta con un repaso.
      if (x.rechazado && !empezo && previos.length) return { sesion: null, texto: '', fallo: 'sin-conversacion' };
      return { sesion: antes, texto: texto.trim(), fallo: x.fallo, detalle: this.sinSecreto(x.message) };
    } finally { await cliente.close().catch(() => undefined); }
  }

  // ---- La conversación, en este PC ------------------------------------------------------------

  private leer(sesion: string, huella: string): Mensaje[] | null {
    if (!/^api-[0-9a-f-]{36}$/.test(sesion)) return null;
    try {
      const t = readFileSync(path.join(this.carpeta, `${sesion}.json`), 'utf8');
      if (t.length > MAX_LETRAS) return null;
      const v = JSON.parse(t) as { huella: string; mensajes: Mensaje[] };
      return v.huella === huella ? v.mensajes : null;
    } catch { return null; }
  }
  private anotar(sesion: string | null, huella: string, mensajes: Mensaje[]): string | null {
    const id = sesion ?? `api-${randomUUID()}`, archivo = path.join(this.carpeta, `${id}.json`);
    try {
      mkdirSync(this.carpeta, { recursive: true, mode: 0o700 });
      writeFileSync(`${archivo}.nuevo`, JSON.stringify({ huella, mensajes }), { mode: 0o600 });
      renameSync(`${archivo}.nuevo`, archivo);
      if (!sesion) this.podar();
      return id;
    } catch (e) { console.error(`No pude guardar la conversación: ${(e as Error).message}`); return null; }
  }
  private podar(): void {
    const todas = readdirSync(this.carpeta).filter((f) => /^api-.*\.json$/.test(f)).map((f) => path.join(this.carpeta, f));
    if (todas.length <= MAX_CONVERSACIONES) return;
    const fecha = new Map(todas.map((f) => [f, statSync(f).mtimeMs]));
    for (const f of todas.sort((a, b) => fecha.get(b)! - fecha.get(a)!).slice(MAX_CONVERSACIONES)) rmSync(f, { force: true });
  }
}
