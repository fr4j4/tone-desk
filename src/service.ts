import { Amp, withVolumeOf, type ApplyResult, type LiveState } from './amp.js';
import { completeProgram, decodeProgram, encodeProgram, type PartialProgram, type Program } from './program.js';
import { PEDAL_SLOTS, type PedalSlot, type Slot, type Value } from './spec.js';
import { Store, toneBytes } from './store.js';
import type { Transport } from './transport.js';

/** Where a tone comes from: the library, an inline description, a safety copy, or the amp itself. */
export interface Source { toneId?: string; program?: PartialProgram; snapshotId?: string; live?: boolean }

export class Service {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly store: Store,
    private readonly open: () => Transport | Promise<Transport>,
    private readonly readOnly = false,
  ) {}

  /** One operation at a time. The MIDI port is only held while it runs. */
  private withAmp<T>(work: (amp: Amp) => Promise<T>): Promise<T> {
    const run = async () => {
      const amp = new Amp(await this.open(), { readOnly: this.readOnly });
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

  private guardWrite(): void {
    if (this.readOnly) throw new Error('Modo solo lectura (VOX_READ_ONLY=1): no se envió nada al ampli.');
  }

  readLive() { return this.withAmp((amp) => amp.readLive()); }
  readSlot(slot: Slot) { return this.withAmp(async (amp) => decodeProgram(await amp.readSlot(slot))); }

  /** The amp keeps its current volume: only the person changes it, with the knob. */
  tryTone(source: Source) {
    this.guardWrite();
    return this.withAmp(async (amp) => {
      const base = await this.resolve(source, amp);
      const now = await amp.readLive();
      return this.apply(amp, 'antes-de-probar', now, base);
    });
  }

  private async apply(amp: Amp, reason: string, now: LiveState, wanted: Uint8Array) {
    const data = withVolumeOf(wanted, now.data);
    const asked = decodeProgram(wanted).amp.volume;
    const mayBeLouder = louderSettings(now.program, decodeProgram(data));
    const snapshot = this.store.saveSnapshot(reason, now.mode, now.data);
    return {
      snapshotId: snapshot.id, ...(await amp.applyLive(data)),
      ...(asked !== now.program.amp.volume ? { ignoredVolume: asked } : {}), mayBeLouder,
    };
  }

  adjust(path: string, value: Value): Promise<{ snapshotId: string; mayBeLouder: string[] } & ApplyResult> {
    this.guardWrite();
    if (path === 'amp.volume') {
      return Promise.reject(new Error('El volumen está bloqueado: solo lo cambia la persona, con la perilla del ampli. No se envió nada.'));
    }
    return this.withAmp(async (amp) => {
      const now = await amp.readLive();
      const target = completeProgram(changeFor(path, value), now.program);
      const data = encodeProgram(target, now.data);
      // A model on its own would load its own values, volume included. The whole tone goes in one message instead.
      if (path === 'amp.model') return this.apply(amp, 'antes-de-ajustar', now, data);
      const snapshot = this.store.saveSnapshot('antes-de-ajustar', now.mode, now.data);
      return { snapshotId: snapshot.id, ...(await amp.adjust(path, data)), mayBeLouder: louderSettings(now.program, decodeProgram(data)) };
    });
  }

  saveTone(meta: { id: string; name: string; song: string; guitar: string; comments: string }, source: Source, overwrite = false) {
    const save = (data: Uint8Array) => this.store.saveTone(meta, data, overwrite);
    if (source.live) return this.withAmp(async (amp) => save(await this.resolve(source, amp)));
    return this.resolve(source, undefined as never).then(save);
  }

  /**
   * Without the exact confirmation phrase it only reports what would be replaced.
   * The slot never gets a higher volume than the amp has now.
   */
  saveToSlot(slot: Slot, source: Source, opts: { confirm?: string; name?: string } = {}) {
    this.guardWrite();
    return this.withAmp(async (amp) => {
      const base = await this.resolve(source, amp);
      const next = decodeProgram(base);
      if (opts.name !== undefined) next.name = opts.name;
      const live = await amp.readLive();
      next.amp.volume = Math.min(next.amp.volume as number, live.program.amp.volume as number);
      const data = encodeProgram(next, base);
      const old = await amp.readSlot(slot);
      const phrase = `GUARDAR EN ${slot}`;
      const summary = { slot, replaces: decodeProgram(old), saves: decodeProgram(data) };
      if (opts.confirm !== phrase) {
        return { saved: false as const, ...summary, next: `No se escribió nada. Muéstrale esto a la persona y, si acepta, repite con confirm: "${phrase}".` };
      }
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

const LOUDNESS: [PedalSlot | 'amp', string][] = [
  ['amp', 'gain'], ['amp', 'treble'], ['amp', 'middle'], ['amp', 'bass'], ['amp', 'presence'], ['amp', 'resonance'], ['amp', 'midBoost'],
  ['pedal1', 'drive'], ['pedal1', 'level'], ['pedal2', 'level'], ['pedal2', 'feedback'], ['reverb', 'mix'],
];

/** Changes that can sound louder at the same volume. A hint only: nothing here measures loudness. */
export function louderSettings(from: Program, to: Program): string[] {
  const out: string[] = from.amp.model !== to.amp.model ? ['amp.model'] : [];
  for (const slot of PEDAL_SLOTS) {
    if (to[slot].enabled && (!from[slot].enabled || from[slot].type !== to[slot].type)) out.push(`${slot}.type`);
  }
  for (const [device, key] of LOUDNESS) {
    if (device !== 'amp' && (!to[device].enabled || out.includes(`${device}.type`))) continue;
    const a = device === 'amp' ? from.amp[key] : from[device].params[key];
    const b = device === 'amp' ? to.amp[key] : to[device].params[key];
    if (Number(b) > Number(a)) out.push(`${device}.${key}`);
  }
  return out;
}

export function changeFor(path: string, value: Value): PartialProgram {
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
