import { AMP_FIELDS, AMP_MODEL_IDS, AMP_MODELS, PEDALS, PEDAL_SLOTS, SLOTS, type PedalSlot, type Slot, type Value } from './spec.js';
import { pack7, pedalType, toRaw, unpack7, type Program } from './program.js';

export const HEADER = [0xf0, 0x42, 0x30, 0x00, 0x01, 0x34] as const;
const sysex = (...body: number[]): Uint8Array => Uint8Array.from([...HEADER, ...body, 0xf7]);
/** Live values are 14-bit: low 7 bits, then high 7 bits. */
const v14 = (raw: number): [number, number] => [raw & 0x7f, (raw >> 7) & 0x7f];

export const requestMode = (): Uint8Array => sysex(0x12);
export const requestLive = (): Uint8Array => sysex(0x10);
export const requestSlot = (slot: Slot): Uint8Array => sysex(0x1c, 0x00, SLOTS.indexOf(slot));
/** Stores a program in the amp's internal memory. Does not select the slot. */
export const writeSlot = (slot: Slot, data: Uint8Array): Uint8Array => sysex(0x4c, 0x00, SLOTS.indexOf(slot), ...pack7(data));
/** Loads a whole program into the current sound. Nothing is stored. */
export const writeLive = (data: Uint8Array): Uint8Array => sysex(0x40, ...pack7(data));

export type Reply =
  | { kind: 'ack' }
  | { kind: 'error'; code: number }
  | { kind: 'mode'; mode: string }
  | { kind: 'live'; data: Uint8Array }
  | { kind: 'slot'; slot: Slot; data: Uint8Array }
  | { kind: 'other' };

export function parseReply(m: Uint8Array): Reply {
  if (!HEADER.every((b, i) => m[i] === b) || m.at(-1) !== 0xf7) return { kind: 'other' };
  const b = m.subarray(HEADER.length, -1);
  if (b[0] === 0x23 && b.length === 1) return { kind: 'ack' };
  if ((b[0] === 0x24 || b[0] === 0x26) && b.length === 1) return { kind: 'error', code: b[0] };
  if (b[0] === 0x42 && b.length === 3) {
    const mode = b[1] === 0 ? `slot ${SLOTS[b[2]!] ?? '?'}` : b[1] === 1 ? `preset ${b[2]}` : b[1] === 2 ? 'manual' : `desconocido ${b[1]}`;
    return { kind: 'mode', mode };
  }
  if (b[0] === 0x40 && b.length === 72) return { kind: 'live', data: unpack7(b.subarray(1)) };
  if (b[0] === 0x4c && b[1] === 0x00 && b.length === 74 && SLOTS[b[2]!]) return { kind: 'slot', slot: SLOTS[b[2]!]!, data: unpack7(b.subarray(3)) };
  return { kind: 'other' };
}

export interface LiveChange { path: string; value: Value; message: Uint8Array }

/**
 * Live messages that take the amp from one sound to another. Changing a model or pedal type
 * makes the amp load its own values for that device, so all of its fields are sent again.
 * The program name cannot be changed live.
 */
export function liveChanges(from: Program, to: Program): LiveChange[] {
  const out: LiveChange[] = [];
  const add = (path: string, value: Value, ...body: number[]) => out.push({ path, value, message: sysex(0x41, ...body) });

  const newModel = from.amp.model !== to.amp.model;
  const model = AMP_MODEL_IDS.indexOf(to.amp.model as string);
  const ampField = (key: string) => {
    const f = AMP_FIELDS[key]!;
    const raw = toRaw(f, to.amp[key]!, `amp.${key}`);
    if (f.live === 'noise') add(`amp.${key}`, to.amp[key]!, 0x01, 0x00, ...v14(raw));
    else add(`amp.${key}`, to.amp[key]!, 0x04, f.live, ...v14(raw));
  };
  // Volume first, and again right after a model change, so the sound never jumps on the way.
  if (newModel || from.amp.volume !== to.amp.volume) ampField('volume');
  if (newModel) {
    add('amp.model', to.amp.model!, 0x03, 0x00, model, 0x00);
    ampField('volume');
  }
  for (const key of Object.keys(AMP_FIELDS)) {
    if (key === 'volume' || (key === 'brightCap' && !AMP_MODELS[model]!.brightCap)) continue;
    if (newModel || from.amp[key] !== to.amp[key]) ampField(key);
  }
  for (const slot of PEDAL_SLOTS as readonly PedalSlot[]) {
    const s = PEDALS[slot];
    const type = pedalType(slot, to[slot].type);
    const newType = from[slot].type !== to[slot].type;
    if (newType) add(`${slot}.type`, type.id, 0x03, s.liveSlot, s.types.indexOf(type), 0x00);
    Object.entries(type.params).forEach(([key, spec], i) => {
      const value = to[slot].params[key]!;
      if (newType || from[slot].params[key] !== value) {
        add(`${slot}.${key}`, value, s.liveDialSlot, i, ...v14(toRaw(spec, value, `${slot}.${key}`)));
      }
    });
    if (newType || from[slot].enabled !== to[slot].enabled) {
      add(`${slot}.enabled`, to[slot].enabled, 0x02, s.liveSlot, to[slot].enabled ? 1 : 0, 0x00);
    }
  }
  return out;
}
