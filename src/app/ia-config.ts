/**
 * Qué IA usa el asistente. La elige la persona, solo desde este PC.
 * Las API keys quedan en un archivo que solo puede leer su usuario: no salen hacia la página, los registros ni la biblioteca.
 */
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import path from 'node:path';

/** `programa`: el cliente oficial, con la cuenta de la persona. Lo demás es la forma de hablar con una API. */
export type Formato = 'programa' | 'anthropic' | 'responses' | 'chat';
export interface Servicio {
  id: string; nombre: string; formato: Formato;
  url: string;
  /** Dónde se saca la API key. */
  claves?: string;
  /** Punto de partida; la persona puede escribir otro. */
  modelo: string;
  /** Funciona en el propio PC, sin API key. */
  local?: boolean;
}
export const SERVICIOS: readonly Servicio[] = [
  { id: 'claude-code', nombre: 'Claude Code', formato: 'programa', url: '', modelo: 'sonnet' },
  { id: 'antigravity', nombre: 'Antigravity CLI', formato: 'programa', url: '', modelo: '' },
  { id: 'anthropic', nombre: 'Anthropic', formato: 'anthropic', url: 'https://api.anthropic.com', claves: 'https://platform.claude.com/settings/keys', modelo: 'claude-opus-5-6' },
  { id: 'openai', nombre: 'OpenAI', formato: 'responses', url: 'https://api.openai.com/v1', claves: 'https://platform.openai.com/api-keys', modelo: '' },
  { id: 'gemini', nombre: 'Google Gemini', formato: 'chat', url: 'https://generativelanguage.googleapis.com/v1beta/openai', claves: 'https://aistudio.google.com/apikey', modelo: 'gemini-3.8-flash' },
  { id: 'openrouter', nombre: 'OpenRouter', formato: 'chat', url: 'https://openrouter.ai/api/v1', claves: 'https://openrouter.ai/settings/keys', modelo: '' },
  { id: 'ollama', nombre: 'Ollama', formato: 'chat', url: 'http://localhost:11434/v1', modelo: '', local: true },
  { id: 'lmstudio', nombre: 'LM Studio', formato: 'chat', url: 'http://localhost:1234/v1', modelo: '', local: true },
  { id: 'otro', nombre: 'Otro', formato: 'chat', url: '', modelo: '' },
];
/** Nombres cortos: Claude Code los lleva siempre a la versión más nueva de cada uno. */
export const MODELOS_CLAUDE = ['haiku', 'sonnet', 'opus', 'fable'] as const;
export const servicioDe = (id: string): Servicio | undefined => SERVICIOS.find((s) => s.id === id);

/** Lo que hace falta para hablar con una IA. */
export interface Ajustes { servicio: string; url: string; modelo: string; clave: string; /** Solo Claude Code: puede usar su propia API key, que se paga aparte. */ conClave: boolean }
interface Guardado { url: string; modelo: string; clave?: string; conClave?: boolean }

const enEstePC = (host: string) => host === 'localhost' || host === '[::1]' || (isIP(host) === 4 && host.startsWith('127.'));
const enLaCasa = (host: string) => isIP(host) === 4 && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);

/** Devuelve la dirección lista para usar. Fuera de la red local, siempre cifrada. */
export function revisarUrl(texto: string, conClave: boolean): string {
  let u: URL;
  try { u = new URL(texto.trim()); } catch { throw new Error('La dirección no es válida. Cópiala de la documentación del servicio.'); }
  if (u.username || u.password || u.search || u.hash) throw new Error('La dirección no puede llevar claves ni parámetros. La API key va en su propio campo.');
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && (enEstePC(u.hostname) || enLaCasa(u.hostname)))) throw new Error('La dirección tiene que empezar con https. Sin eso, solo se permite un programa de este PC o de tu red.');
  if (conClave && u.protocol === 'http:' && !enEstePC(u.hostname)) throw new Error('Con esa dirección, la API key viajaría sin cifrar por tu red. Usa https, o deja la API key vacía.');
  return u.href.replace(/\/+$/, '').replace(/\/(chat\/completions|responses)$/, '');
}

export class ConfigIA {
  private servicio = 'claude-code';
  private readonly por = new Map<string, Guardado>();

  constructor(private readonly archivo: string, private readonly modeloClaude = 'sonnet') {
    try {
      const v = JSON.parse(readFileSync(archivo, 'utf8')) as { servicio?: unknown; por?: Record<string, Partial<Guardado>> };
      if (typeof v.servicio === 'string' && servicioDe(v.servicio)) this.servicio = v.servicio;
      for (const [id, g] of Object.entries(v.por ?? {})) {
        if (!servicioDe(id) || typeof g.url !== 'string' || typeof g.modelo !== 'string') continue;
        this.por.set(id, { url: g.url, modelo: g.modelo, ...(typeof g.clave === 'string' && g.clave ? { clave: g.clave } : {}), ...(g.conClave === true ? { conClave: true } : {}) });
      }
      chmodSync(archivo, 0o600);
    } catch { /* todavía no eligió, o está dañado: Claude Code */ }
  }

  get elegido(): Servicio { return servicioDe(this.servicio)!; }
  actual(): Ajustes { return this.de(this.servicio); }
  modeloDe(id: string): string { return this.de(id).modelo; }
  private de(id: string): Ajustes {
    const s = servicioDe(id)!, g = this.por.get(id);
    return { servicio: id, url: g?.url ?? s.url, modelo: g?.modelo ?? (id === 'claude-code' ? this.modeloClaude : s.modelo), clave: g?.clave ?? '', conClave: g?.conClave === true };
  }

  /** Para la página. De la clave solo dice si existe. */
  vista() {
    return { servicio: this.servicio, servicios: SERVICIOS.map((s) => { const { clave, ...a } = this.de(s.id); return { ...s, ...a, tieneClave: clave !== '' }; }) };
  }

  /** Junta lo escrito con lo guardado. Una clave guardada solo vale para el mismo sitio: cambiar la dirección no puede llevársela a otro. */
  completar(v: Ajustes): Ajustes {
    const s = servicioDe(v.servicio);
    if (!s) throw new Error('Ese servicio no está.');
    const modelo = v.modelo.trim();
    if (modelo.length > 200) throw new Error('El nombre del modelo es demasiado largo.');
    if (s.formato === 'programa') {
      const claude = s.id === 'claude-code';
      if (claude ? !(MODELOS_CLAUDE as readonly string[]).includes(modelo) && !/^claude-[a-z0-9.-]{1,60}$/.test(modelo) && modelo !== this.de(s.id).modelo : !/^([a-z0-9][\w.-]*)?$/i.test(modelo)) throw new Error('Ese modelo no está.');
      return { servicio: s.id, url: '', modelo, clave: '', conClave: claude && v.conClave };
    }
    let clave = v.clave.trim();
    if (clave && !/^[\x21-\x7e]{1,500}$/.test(clave)) throw new Error('La API key tiene espacios o letras que no corresponden. Cópiala de nuevo.');
    let url = revisarUrl(v.url, clave !== '');
    const antes = this.de(s.id);
    if (!clave && antes.clave && new URL(antes.url).origin === new URL(url).origin) { clave = antes.clave; url = revisarUrl(url, true); }
    return { servicio: s.id, url, modelo, clave, conClave: false };
  }

  /** La persona ya lo dejó listo: tiene su clave o, si no hace falta, su dirección. */
  configurado(id: string): boolean {
    const s = servicioDe(id), g = this.por.get(id);
    return !!s && (s.formato === 'programa' || !!g?.clave || (!!g?.url && (s.local === true || s.id === 'otro')));
  }
  /** Otro modelo con lo que ya está guardado. No recibe claves ni direcciones. */
  conModelo(id: string, modelo: string): Ajustes {
    const a = servicioDe(id) ? this.de(id) : null;
    if (!a || !(this.configurado(id) || servicioDe(id)!.local)) throw new Error('Configura primero ese servicio.');
    if (!modelo.trim() && id !== 'antigravity') throw new Error('Falta el modelo.');
    return this.completar({ ...a, modelo });
  }

  guardar(a: Ajustes): void {
    this.por.set(a.servicio, { url: a.url, modelo: a.modelo, ...(a.clave ? { clave: a.clave } : {}), ...(a.conClave ? { conClave: true } : {}) });
    this.servicio = a.servicio;
    this.escribir();
  }
  olvidarClave(id: string): void {
    const g = this.por.get(id);
    if (!g) return;
    delete g.clave;
    this.escribir();
  }
  private escribir(): void {
    mkdirSync(path.dirname(this.archivo), { recursive: true, mode: 0o700 });
    const nuevo = `${this.archivo}.nuevo`;
    writeFileSync(nuevo, JSON.stringify({ servicio: this.servicio, por: Object.fromEntries(this.por) }), { mode: 0o600 });
    chmodSync(nuevo, 0o600);
    renameSync(nuevo, this.archivo);
  }
}
