/** Qué avisos quiere seguir viendo la persona antes de un cambio. Se recuerda entre arranques; la IA no puede tocarlo. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const AVISOS = ['activar', 'guardar', 'sueltos', 'tonos', 'ia'] as const;
export type NombreAviso = (typeof AVISOS)[number];
export const esAviso = (v: unknown): v is NombreAviso => AVISOS.includes(v as NombreAviso);

export class Avisos {
  private readonly apagados = new Set<NombreAviso>();

  /** Sin archivo, o con uno dañado, se muestran todos. */
  constructor(private readonly archivo: string | null = null) {
    if (!archivo) return;
    try {
      const v = JSON.parse(readFileSync(archivo, 'utf8')) as { apagados?: unknown };
      if (Array.isArray(v.apagados)) for (const a of v.apagados) if (esAviso(a)) this.apagados.add(a);
    } catch { /* primer arranque, o archivo dañado */ }
  }

  mostrar(a: NombreAviso): boolean { return !this.apagados.has(a); }
  todos(): Record<NombreAviso, boolean> { return Object.fromEntries(AVISOS.map((a) => [a, this.mostrar(a)])) as Record<NombreAviso, boolean>; }
  poner(a: NombreAviso, mostrar: boolean): void {
    if (mostrar) this.apagados.delete(a); else this.apagados.add(a);
    if (!this.archivo) return;
    mkdirSync(path.dirname(this.archivo), { recursive: true });
    const nuevo = `${this.archivo}.nuevo`;
    writeFileSync(nuevo, JSON.stringify({ apagados: [...this.apagados] }), { mode: 0o600 });
    renameSync(nuevo, this.archivo);
  }
}
