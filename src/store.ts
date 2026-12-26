import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeProgram, encodeProgram, type Program } from './program.js';

export interface Tone {
  id: string;
  name: string;
  song: string;
  guitar: string;
  comments: string;
  program: Program;
  /** The 62 program bytes, in hex. Keeps what `program` does not describe. */
  raw: string;
}
export interface Snapshot { id: string; takenAt: string; reason: string; mode: string; program: Program; raw: string }

export const toHex = (data: Uint8Array): string => Buffer.from(data).toString('hex');
export const fromHex = (hex: string): Uint8Array => Uint8Array.from(Buffer.from(hex, 'hex'));

/** dist/src/store.js -> project folder */
export const PROJECT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** Bytes to send for a stored tone. Edits made by hand in `program` win over `raw`. */
export const toneBytes = (t: { program: Program; raw: string }): Uint8Array => encodeProgram(t.program, fromHex(t.raw));

export class Store {
  constructor(
    readonly libraryDir = path.join(PROJECT_DIR, 'data/library'),
    readonly dataDir = path.join(PROJECT_DIR, 'data'),
  ) {}

  private file(dir: string, id: string): string {
    if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(id)) throw new Error(`Identificador no válido: "${id}". Usa letras, números y guiones.`);
    return path.join(dir, `${id}.json`);
  }
  private read<T>(dir: string, id: string, what: string): T {
    const file = this.file(dir, id);
    if (!existsSync(file)) throw new Error(`No existe ${what} "${id}".`);
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  }
  private write(dir: string, id: string, value: unknown, overwrite = false): string {
    const file = this.file(dir, id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: overwrite ? 'w' : 'wx' });
    return file;
  }
  private ids(dir: string): string[] {
    return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort() : [];
  }
  /** Time-based id that does not collide with an existing file. */
  private stamp(dir: string, suffix: string): string {
    const base = `${new Date().toISOString().replace(/[:.]/g, '-')}-${suffix}`;
    let id = base;
    for (let n = 2; existsSync(path.join(dir, `${id}.json`)); n++) id = `${base}-${n}`;
    return id;
  }

  listTones(): Tone[] { return this.ids(this.libraryDir).map((id) => this.getTone(id)); }
  getTone(id: string): Tone { return this.read<Tone>(this.libraryDir, id, 'el tono'); }
  saveTone(tone: Omit<Tone, 'raw' | 'program'>, data: Uint8Array, overwrite = false): string {
    if (!overwrite && existsSync(this.file(this.libraryDir, tone.id))) {
      throw new Error(`Ya existe el tono "${tone.id}". Usa otro id, o overwrite: true para reemplazarlo.`);
    }
    return this.write(this.libraryDir, tone.id, { ...tone, program: decodeProgram(data), raw: toHex(data) }, overwrite);
  }

  private get snapshotDir(): string { return path.join(this.dataDir, 'snapshots'); }
  listSnapshots(): string[] { return this.ids(this.snapshotDir); }
  getSnapshot(id: string): Snapshot { return this.read<Snapshot>(this.snapshotDir, id, 'la copia'); }
  saveSnapshot(reason: string, mode: string, data: Uint8Array): Snapshot {
    const id = this.stamp(this.snapshotDir, reason);
    const snapshot: Snapshot = { id, takenAt: new Date().toISOString(), reason, mode, program: decodeProgram(data), raw: toHex(data) };
    this.write(this.snapshotDir, id, snapshot);
    return snapshot;
  }
}
