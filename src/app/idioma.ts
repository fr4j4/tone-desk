/** El idioma de la app. Lo elige la persona, se recuerda entre arranques y vale para todas sus pantallas. */
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PROJECT_DIR } from '../store.js';

/** `paraIA`: cómo se llama el idioma, en español. `textos`: español -> traducción. El español no lleva textos. */
interface Archivo { nombre: string; pregunta: string; paraIA: string; textos: Record<string, string> }
export const ORIGINAL = 'es';
const CARPETA = path.join(PROJECT_DIR, 'web', 'idiomas');
/** Cada archivo web/idiomas/<id>.json es un idioma. El original va primero. */
export const IDIOMAS = new Map<string, Archivo>(readdirSync(CARPETA).filter((f) => f.endsWith('.json')).sort((a, b) => Number(b === 'es.json') - Number(a === 'es.json') || a.localeCompare(b))
  .map((f) => [f.slice(0, -5), JSON.parse(readFileSync(path.join(CARPETA, f), 'utf8')) as Archivo]));

export const textoEn = (idioma: string, texto: string): string => { const t = IDIOMAS.get(idioma)?.textos; return t && Object.hasOwn(t, texto) ? t[texto]! : texto; };

export class Idioma {
  /** Nulo mientras la persona no elija. */
  elegido: string | null = null;

  constructor(private readonly archivo: string) {
    try {
      const v = JSON.parse(readFileSync(archivo, 'utf8')) as { idioma?: unknown };
      if (typeof v.idioma === 'string' && IDIOMAS.has(v.idioma)) this.elegido = v.idioma;
    } catch { /* todavía no eligió, o está dañado */ }
  }

  get actual(): string { return this.elegido ?? ORIGINAL; }
  /** Antes de elegir, el que prefiera el navegador. */
  para(aceptados = ''): string {
    if (this.elegido) return this.elegido;
    return aceptados.split(',').map((x) => x.trim().slice(0, 2).toLowerCase()).find((x) => IDIOMAS.has(x)) ?? ORIGINAL;
  }
  poner(idioma: string): void {
    mkdirSync(path.dirname(this.archivo), { recursive: true });
    const nuevo = `${this.archivo}.nuevo`;
    writeFileSync(nuevo, JSON.stringify({ idioma }));
    renameSync(nuevo, this.archivo);
    this.elegido = idioma;
  }
}

const seguro = (t: string) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** Traduce los textos y las etiquetas de una página fija. */
export function traducirPagina(html: string, idioma: string): string {
  if (idioma === ORIGINAL) return html;
  return html.replace('<html lang="es">', `<html lang="${idioma}">`)
    .replace(/>([^<>]*[^<>\s][^<>]*)</g, (todo, dentro: string) => { const x = dentro.trim(); return todo.replace(x, () => seguro(textoEn(idioma, x))); })
    .replace(/ (aria-label|title|placeholder)="([^"]+)"/g, (_, k: string, x: string) => ` ${k}="${seguro(textoEn(idioma, x))}"`);
}
