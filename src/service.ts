import { Amp, type ApplyResult } from './amp.js';
import { completeProgram, decodeProgram, encodeProgram, type PartialProgram, type Program } from './program.js';
import { PEDAL_SLOTS, type PedalSlot, type Slot, type Value } from './spec.js';
import { Store, toneBytes } from './store.js';
import type { Transport } from './transport.js';

/** Raising the volume by more than this needs allowLouder. */
export const MAX_VOLUME_STEP = 1;

/** Where a tone comes from: the library, an inline description, a safety copy, or the amp itself. */
export interface Source { toneId?: string; program?: PartialProgram; snapshotId?: string; live?: boolean }

export class Service {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly store: Store,
    private readonly open: () => Transport,
    private readonly readOnly = false,
  ) {}

  /** One operation at a time. The MIDI port is only held while it runs. */
  private withAmp<T>(work: (amp: Amp) => Promise<T>): Promise<T> {
    const run = async () => {
      const amp = new Amp(this.open(), { readOnly: this.readOnly });
      try { return await work(amp); } finally { amp.close(); }
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async resolve(source: Source, amp: Amp): Promise<Uint8Array> {
    const given = [source.toneId, source.program, source.snapshotId, source.live || undefined].filter((v) => v !== undefined);
    if (given.length !== 1) throw new Error('Indica exactamente un origen para el tono.');
    if (source.toneId !== undefined) return toneBytes(this.store.getTone(source.toneId));
    if (source.snapshotId !== undefined) return toneBytes(this.store.getSnapshot(source.snapshotId));
    if (source.program) return encodeProgram(completeProgram(source.program));
    return (await amp.readLive()).data;
  }

  private checkVolume(now: Program, next: Program, allowLouder: boolean): void {
    const from = now.amp.volume as number;
    const to = next.amp.volume as number;
    if (to > from + MAX_VOLUME_STEP && !allowLouder) {
      throw new Error(`El volumen subiría de ${from} a ${to}. No se cambió nada. Confírmalo con la persona y usa allowLouder: true, o sube de a ${MAX_VOLUME_STEP}.`);
    }
  }

  private guardWrite(): void {
    if (this.readOnly) throw new Error('Modo solo lectura (VOX_READ_ONLY=1): no se envió nada al ampli.');
  }

  readLive() { return this.withAmp((amp) => amp.readLive()); }
  readSlot(slot: Slot) { return this.withAmp(async (amp) => decodeProgram(await amp.readSlot(slot))); }

  /** volume 'keep' leaves the amp's volume alone, 'tone' uses the tone's own. */
  tryTone(source: Source, volume: 'keep' | 'tone' | number = 'keep', allowLouder = false) {
    this.guardWrite();
    return this.withAmp(async (amp) => {
      const base = await this.resolve(source, amp);
      const target = decodeProgram(base);
      const now = await amp.readLive();
      if (volume !== 'tone') target.amp.volume = volume === 'keep' ? now.program.amp.volume! : volume;
      this.checkVolume(now.program, target, allowLouder);
      const data = encodeProgram(target, base); // validates before anything is sent
      const snapshot = this.store.saveSnapshot('antes-de-probar', now.mode, now.data);
      return { snapshotId: snapshot.id, ...(await amp.applyLive(data)) };
    });
  }

  adjust(path: string, value: Value, allowLouder = false): Promise<{ snapshotId: string } & ApplyResult> {
    this.guardWrite();
    return this.withAmp(async (amp) => {
      const now = await amp.readLive();
      const target = completeProgram(changeFor(path, value), now.program);
      this.checkVolume(now.program, target, allowLouder);
      const data = encodeProgram(target, now.data);
      const snapshot = this.store.saveSnapshot('antes-de-ajustar', now.mode, now.data);
      return { snapshotId: snapshot.id, ...(await amp.adjust(path, data)) };
    });
  }

  saveTone(meta: { id: string; name: string; song: string; guitar: string; comments: string }, source: Source, overwrite = false) {
    const save = (data: Uint8Array) => this.store.saveTone(meta, data, overwrite);
    if (source.live) return this.withAmp(async (amp) => save(await this.resolve(source, amp)));
    return this.resolve(source, undefined as never).then(save);
  }

  /** Without the exact confirmation phrase it only reports what would be replaced. */
  saveToSlot(slot: Slot, source: Source, opts: { confirm?: string; name?: string; volume?: number } = {}) {
    this.guardWrite();
    return this.withAmp(async (amp) => {
      const base = await this.resolve(source, amp);
      const next = decodeProgram(base);
      if (opts.name !== undefined) next.name = opts.name;
      if (opts.volume !== undefined) next.amp.volume = opts.volume;
      const data = encodeProgram(next, base);
      const old = await amp.readSlot(slot);
      const phrase = `GUARDAR EN ${slot}`;
      const summary = { slot, replaces: decodeProgram(old), saves: decodeProgram(data) };
      if (opts.confirm !== phrase) {
        return { saved: false as const, ...summary, next: `No se escribió nada. Muéstrale esto a la persona y, si acepta, repite con confirm: "${phrase}".` };
      }
      const live = await amp.readLive();
      const slotBackup = this.store.saveSnapshot(`respaldo-${slot}`, `slot ${slot}`, old);
      const liveBackup = this.store.saveSnapshot('antes-de-guardar', live.mode, live.data);
      const { verified } = await amp.writeSlot(slot, data);
      const after = await amp.readLive();
      return {
        saved: true as const, verified, slotBackupId: slotBackup.id, liveSnapshotId: liveBackup.id,
        currentSoundChanged: Buffer.compare(after.data, live.data) !== 0, ...summary,
      };
    });
  }
}

function changeFor(path: string, value: Value): PartialProgram {
  const [device, key, extra] = path.split('.');
  if (key && extra === undefined) {
    if (device === 'amp') return { amp: { [key]: value } };
    if (PEDAL_SLOTS.includes(device as PedalSlot)) {
      if (key === 'type') return { [device!]: { type: String(value) } };
      if (key === 'enabled') {
        if (typeof value !== 'boolean') throw new Error(`${path}: se esperaba true o false`);
        return { [device!]: { enabled: value } };
      }
      return { [device!]: { params: { [key]: value } } };
    }
  }
  throw new Error(`Parámetro no válido: "${path}". Ejemplos: amp.gain, pedal1.enabled, pedal2.timeMs, reverb.mix`);
}
