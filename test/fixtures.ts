import { completeProgram, encodeProgram } from '../src/program.js';
import { AMP_MODEL_IDS, PEDALS, SLOTS, type Slot } from '../src/spec.js';
import { edited } from './fake-amp.js';

/** Invented programs. Together they use every pedal and reverb slot type at least once. */
const synthetic = (i: number): Uint8Array => encodeProgram(completeProgram({
  name: `Sintetico ${i}`,
  amp: { model: AMP_MODEL_IDS[(i * 5) % 20]!, gain: i, treble: 10 - i, volume: 5, tubeBias: ['OFF', 'COLD', 'HOT'][i % 3]!, ampClass: i % 2 ? 'AB' : 'A' },
  pedal1: { type: PEDALS.pedal1.types[i]!.id, enabled: i % 2 === 0 },
  pedal2: { type: PEDALS.pedal2.types[i % 7]!.id, enabled: i % 3 === 0 },
  reverb: { type: PEDALS.reverb.types[i % 4]!.id, enabled: i % 4 !== 0 },
}));

/** Written by hand from the tables of the official MIDI document, not with this project's encoder. */
export const GOLDEN = Uint8Array.from(Buffer.from(
  'f042300001344c000100474f4c44454e200043484f525553200020200f1604293e00351c2f134b01001001020101361c51202c43010004141100483a09530000000000000000000001001f40460c3100f7', 'hex'));

const programs = Object.fromEntries(SLOTS.map((s, i) => [s, synthetic(i)])) as Record<Slot, Uint8Array>;
programs.A2 = encodeProgram(completeProgram({
  name: 'Coro y tremolo', amp: { model: 'BRIT_OR_MKII', volume: 5 },
  pedal1: { type: 'CHORUS', enabled: true, params: { speedHz: 6.4, depth: 2, manual: 4, mix: 6, highCut: true } },
  pedal2: { type: 'TREMOLO', enabled: true, params: { speedHz: 3.3, depth: 7, duty: 3, shape: 1, level: 8 } },
}));
programs.B1 = edited(programs.B1, (p) => { p.name = 'Muy fuerte'; p.amp.volume = 10; });

/** `live` is B1 with unsaved changes, another pedal 2 and the volume at zero. */
const live = edited(programs.B1, (p) => { p.amp.volume = 0; p.amp.treble = 7; p.pedal2 = completeProgram({ pedal2: { type: 'TAPE_ECHO', enabled: true } }).pedal2; });
export const bytes = (name: Slot | 'live'): Uint8Array => Uint8Array.from(name === 'live' ? live : programs[name]);
export const hex = (m: Uint8Array): string => Buffer.from(m).toString('hex').replace(/(..)(?=.)/g, '$1 ');
