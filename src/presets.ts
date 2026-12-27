/** Biblioteca de presets: sonidos de artistas y canciones que vienen con el proyecto. Aparte de los tonos de la persona. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { completeProgram, encodeProgram, type PartialProgram, type Pedal } from './program.js';
import { AMP_FIELDS, PEDALS, PEDAL_SLOTS, type Value } from './spec.js';
import { PROJECT_DIR } from './store.js';

/**
 * - ajustes publicados: una revista publicó las perillas del equipo de esa grabación, y el preset las adapta.
 * - equipo conocido: la fuente nombra el equipo; las perillas son una estimación.
 * - aproximado: sugerencia de un sitio o deducción. El equipo real puede ser otro.
 */
export const CERTEZAS = ['ajustes publicados', 'equipo conocido', 'aproximado'] as const;
export type Certeza = (typeof CERTEZAS)[number];

/** Sonido completo, sin volumen: la app siempre conserva el que tiene el ampli. */
export interface ProgramaPreset { name: string; amp: Record<string, Value>; pedal1: Pedal; pedal2: Pedal; reverb: Pedal }
export interface Preset {
  id: string;
  nombre: string;
  /** Vacío si es un sonido general. */
  artista: string;
  /** Vacía si no es de una canción. */
  cancion: string;
  estilo: string;
  /** Qué pastilla o guitarra le va mejor. */
  guitarra: string;
  descripcion: string;
  certeza: Certeza;
  /** Lo que dice la fuente y qué se adaptó. */
  equipo: string;
  fuentes: { titulo: string; url: string }[];
  program: ProgramaPreset;
}

export const PRESETS_DIR = path.join(PROJECT_DIR, 'presets');

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const clavesIguales = (dadas: object, esperadas: string[]) => Object.keys(dadas).sort().join() === [...esperadas].sort().join();

/** Lanza un error si falta algo, si un valor está fuera de rango o si el preset trae volumen. */
export function validarPreset(v: unknown): Preset {
  if (!esObjeto(v)) throw new Error('El preset no es un objeto.');
  const quien = typeof v.id === 'string' ? v.id : 'sin id';
  const mal = (que: string): never => { throw new Error(`Preset "${quien}": ${que}`); };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(quien)) mal('el id solo admite minúsculas, números y guiones');
  for (const k of ['nombre', 'artista', 'cancion', 'estilo', 'guitarra', 'descripcion', 'equipo']) if (typeof v[k] !== 'string') mal(`falta ${k}`);
  for (const k of ['nombre', 'estilo', 'descripcion', 'equipo']) if (!(v[k] as string).trim()) mal(`${k} está vacío`);
  if (!CERTEZAS.includes(v.certeza as Certeza)) mal('certeza no válida');
  if (!Array.isArray(v.fuentes)) mal('faltan las fuentes');
  const fuentes = v.fuentes as unknown[];
  if (!fuentes.length) mal('necesita al menos una fuente');
  for (const f of fuentes) if (!esObjeto(f) || typeof f.titulo !== 'string' || !f.titulo || typeof f.url !== 'string' || !/^https:\/\/\S+$/.test(f.url)) mal('fuente no válida');

  const p = v.program;
  if (!esObjeto(p) || typeof p.name !== 'string' || !esObjeto(p.amp)) return mal('falta el sonido');
  if ('volume' in p.amp) mal('no puede traer volumen');
  if (!clavesIguales(p.amp, ['model', ...Object.keys(AMP_FIELDS).filter((k) => k !== 'volume')])) mal('los controles del ampli no están completos');
  for (const s of PEDAL_SLOTS) {
    const e = p[s];
    if (!esObjeto(e) || typeof e.enabled !== 'boolean' || !esObjeto(e.params)) return mal(`${s} no está completo`);
    const tipo = PEDALS[s].types.find((t) => t.id === e.type);
    if (!tipo) return mal(`${s}: tipo no válido`);
    if (!clavesIguales(e.params, Object.keys(tipo.params))) mal(`${s}: los controles no están completos`);
  }
  try { encodeProgram(completeProgram(p as PartialProgram)); } catch (e) { mal((e as Error).message); }
  return v as unknown as Preset;
}

/** Los textos de los presets en otro idioma: idiomas/<idioma>.json, por id. Lo que falte queda en español. */
export type Traduccion = Partial<Pick<Preset, 'nombre' | 'guitarra' | 'descripcion' | 'equipo'>>;
export function traducirPresets(presets: readonly Preset[], idioma: string, dir = PRESETS_DIR): Preset[] {
  let textos: Record<string, Traduccion> = {};
  try { textos = JSON.parse(readFileSync(path.join(dir, 'idiomas', `${idioma}.json`), 'utf8')) as typeof textos; } catch { /* idioma original, o sin traducir */ }
  return presets.map((x) => {
    const de = Object.hasOwn(textos, x.id) ? textos[x.id]! : {};
    const texto = (k: keyof Traduccion) => (typeof de[k] === 'string' && de[k].trim() ? de[k] : x[k]);
    return { ...x, nombre: texto('nombre'), guitarra: texto('guitarra'), descripcion: texto('descripcion'), equipo: texto('equipo') };
  });
}

/** Lee todos los archivos de la carpeta, uno por estilo. Lo que esté dañado se salta y se informa en `alFallar`. */
export function cargarPresets(dir = PRESETS_DIR, alFallar: (mensaje: string) => void = () => undefined): Preset[] {
  const out = new Map<string, Preset>();
  if (!existsSync(dir)) return [];
  for (const archivo of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    let lista: unknown;
    try {
      lista = JSON.parse(readFileSync(path.join(dir, archivo), 'utf8'));
      if (!Array.isArray(lista)) throw new Error('se esperaba una lista');
    } catch (e) { alFallar(`${archivo}: ${(e as Error).message}`); continue; }
    for (const v of lista as unknown[]) {
      try {
        const p = validarPreset(v);
        if (out.has(p.id)) throw new Error(`Preset "${p.id}": id repetido`);
        out.set(p.id, p);
      } catch (e) { alFallar(`${archivo}: ${(e as Error).message}`); }
    }
  }
  return [...out.values()];
}
