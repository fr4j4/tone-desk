import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeProgram, encodeProgram, type Pedal, type Program } from './program.js';
import { PEDALS, PEDAL_SLOTS, type PedalSlot } from './spec.js';

export interface Tone {
  id: string;
  name: string;
  song: string;
  guitar: string;
  comments: string;
  artist?: string;
  /** A preset category, or one the person typed. */
  style?: string;
  program: Program;
  /** The 62 program bytes, in hex. Keeps what `program` does not describe. */
  raw: string;
}
/** What the person may write about a tone. */
export type ToneNotes = Partial<Pick<Tone, 'song' | 'artist' | 'style' | 'guitar' | 'comments'>>;
/** One effect with its settings, on its own. It only fits the amp section it came from. */
export interface Effect { id: string; name: string; slot: PedalSlot; type: string; params: Pedal['params'] }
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
  getTone(id: string): Tone { return this.read<Tone>(this.libraryDir, id, 'el preset'); }
  saveTone(tone: Omit<Tone, 'raw' | 'program'>, data: Uint8Array, overwrite = false): string {
    if (!overwrite && existsSync(this.file(this.libraryDir, tone.id))) {
      throw new Error(`Ya existe el preset "${tone.id}". Usa otro id, o overwrite: true para reemplazarlo.`);
    }
    return this.write(this.libraryDir, tone.id, { ...tone, program: decodeProgram(data), raw: toHex(data) }, overwrite);
  }

  private get effectDir(): string { return path.join(this.dataDir, 'effects'); }
  /** Files that do not describe a known effect are skipped, so one bad file does not hide the rest. */
  listEffects(): Effect[] {
    return this.ids(this.effectDir).flatMap((id) => { try { return [this.getEffect(id)]; } catch { return []; } });
  }
  getEffect(id: string): Effect {
    const e = this.read<Effect>(this.effectDir, id, 'el efecto');
    if (!PEDAL_SLOTS.includes(e.slot) || !PEDALS[e.slot].types.some((t) => t.id === e.type)) throw new Error(`El efecto "${id}" no es válido.`);
    return { ...e, id };
  }
  saveEffect(effect: Effect): string { return this.write(this.effectDir, effect.id, effect); }

  private dirOf(what: 'tone' | 'effect'): string { return what === 'tone' ? this.libraryDir : this.effectDir; }
  private get trashDir(): string { return path.join(this.dataDir, 'papelera'); }
  /** Nothing is erased: the file goes to data/papelera. Returns the key that brings it back. */
  trash(what: 'tone' | 'effect', id: string): string {
    const file = this.file(this.dirOf(what), id);
    if (!existsSync(file)) throw new Error('Ya no existe.');
    mkdirSync(this.trashDir, { recursive: true });
    const key = this.stamp(this.trashDir, `${what}-${id}`);
    renameSync(file, path.join(this.trashDir, `${key}.json`));
    return key;
  }
  /** Brings a file back, unless its place is taken. */
  untrash(what: 'tone' | 'effect', id: string, key: string): void {
    const from = this.file(this.trashDir, key), to = this.file(this.dirOf(what), id);
    if (!key.includes(`-${what}-`) || !existsSync(from) || (JSON.parse(readFileSync(from, 'utf8')) as { id?: string }).id !== id) throw new Error('Ya no está en la papelera.');
    if (existsSync(to)) throw new Error('Ya hay otro con ese nombre interno.');
    renameSync(from, to);
  }
  /** Replaces a file through a temporary one. The previous version stays in data/papelera. */
  private replace(what: 'tone' | 'effect', id: string, value: unknown): void {
    const file = this.file(this.dirOf(what), id);
    mkdirSync(this.trashDir, { recursive: true });
    copyFileSync(file, path.join(this.trashDir, `${this.stamp(this.trashDir, `${what}-${id}`)}.json`));
    writeFileSync(`${file}.nuevo`, JSON.stringify(value, null, 2) + '\n');
    renameSync(`${file}.nuevo`, file);
  }
  updateTone(id: string, data: Uint8Array): void { this.replace('tone', id, { ...this.getTone(id), program: decodeProgram(data), raw: toHex(data) }); }
  rename(what: 'tone' | 'effect', id: string, name: string, notes: ToneNotes = {}): void {
    const now = what === 'tone' ? this.getTone(id) : this.getEffect(id);
    this.replace(what, id, { ...now, name, ...(what === 'tone' ? notes : {}) });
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
