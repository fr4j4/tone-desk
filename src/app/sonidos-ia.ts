/**
 * Los últimos sonidos que preparó el asistente, uno por respuesta. Sirven para guardarlos o volver a ponerlos
 * aunque la persona ya haya probado otro. No son tonos: solo los que ella guarda pasan a la biblioteca.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodeProgram, encodeProgram, type Program } from '../program.js';
import { fromHex, toHex } from '../store.js';

/** `id`: el del turno, que es también el del mensaje. */
export interface SonidoIA { id: string; nombre: string; program: Program }
const MAXIMO = 60;

export class SonidosIA {
  private lista: SonidoIA[] = [];

  constructor(private readonly archivo: string) {
    try {
      const v = JSON.parse(readFileSync(archivo, 'utf8')) as { id: string; nombre: string; datos: string }[];
      this.lista = v.map(({ id, nombre, datos }) => ({ id, nombre, program: decodeProgram(fromHex(datos)) }));
    } catch { /* todavía no hay, o está dañado */ }
  }

  todos(): readonly SonidoIA[] { return this.lista; }
  buscar(id: string): SonidoIA | undefined { return this.lista.find((x) => x.id === id); }
  poner(s: SonidoIA): void { this.lista = [...this.lista.filter((x) => x.id !== s.id), s].slice(-MAXIMO); this.anotar(); }
  quitar(id: string): void { if (!this.buscar(id)) return; this.lista = this.lista.filter((x) => x.id !== id); this.anotar(); }

  private anotar(): void {
    try {
      mkdirSync(path.dirname(this.archivo), { recursive: true });
      const nuevo = `${this.archivo}.nuevo`;
      writeFileSync(nuevo, JSON.stringify(this.lista.map(({ id, nombre, program }) => ({ id, nombre, datos: toHex(encodeProgram(program)) }))), { mode: 0o600 });
      renameSync(nuevo, this.archivo);
    } catch (e) { console.error(`No pude recordar los sonidos del asistente: ${(e as Error).message}`); }
  }
}
