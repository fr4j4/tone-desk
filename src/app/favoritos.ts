/** Lo que la persona marcó con estrella. Va aparte para no cambiar el formato de los tonos. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export type Clase = 'tono' | 'efecto';
export const esClase = (v: unknown): v is Clase => v === 'tono' || v === 'efecto';

export class Favoritos {
  private readonly marcados: Record<Clase | 'preset', Set<string>> = { tono: new Set(), efecto: new Set(), preset: new Set() };

  constructor(private readonly archivo: string) {
    try {
      const v = JSON.parse(readFileSync(archivo, 'utf8')) as Record<string, unknown>;
      for (const c of ['tono', 'efecto', 'preset'] as const) if (Array.isArray(v[c])) for (const id of v[c]) if (typeof id === 'string') this.marcados[c].add(id);
    } catch { /* todavía no hay, o está dañado */ }
  }

  tiene(c: Clase, id: string): boolean { return this.marcados[c].has(id); }
  lista(c: Clase | 'preset'): string[] { return [...this.marcados[c]]; }
  poner(c: Clase | 'preset', id: string, si: boolean): void {
    if (si) this.marcados[c].add(id); else this.marcados[c].delete(id);
    mkdirSync(path.dirname(this.archivo), { recursive: true });
    const nuevo = `${this.archivo}.nuevo`;
    writeFileSync(nuevo, JSON.stringify({ tono: [...this.marcados.tono], efecto: [...this.marcados.efecto], preset: [...this.marcados.preset] }));
    renameSync(nuevo, this.archivo);
  }
}
