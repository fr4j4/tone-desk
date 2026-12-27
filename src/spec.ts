/**
 * Field layout of a VOX VT20X/VT40X/VT100X program, as offsets into the 62-byte
 * unpacked block (the same layout as one VTXPROG entry).
 *
 * Primary source: "VOX Valvetronix X MIDI IMPLEMENTATION", version 1.0 (31 Jul 2015).
 * Default values and descriptions: https://github.com/tmarsteel/vox-amp-librarian
 * (MIT, (c) 2023 Tobias Marstaller). See docs/en/protocol.md for where they disagree.
 */
export const PROGRAM_SIZE = 0x3e;

export type Value = number | boolean | string;

export interface FieldSpec {
  kind: 'level' | 'hz' | 'ms' | 'bool' | 'choice';
  default: Value;
  /** Range in user units. Only for numeric kinds. */
  min?: number;
  max?: number;
  choices?: readonly string[];
}

const level = (def: number): FieldSpec => ({ kind: 'level', default: def, min: 0, max: 10 });
const hz = (min: number, max: number): FieldSpec => ({ kind: 'hz', default: min, min, max });
const ms = (min: number, max: number): FieldSpec => ({ kind: 'ms', default: min, min, max });
const bool = (def = false): FieldSpec => ({ kind: 'bool', default: def });
const choice = (choices: readonly string[], def: string): FieldSpec => ({ kind: 'choice', default: def, choices });

/** Index is the byte value used by the amp. */
export const AMP_MODELS = [
  { id: 'DELUXE_CL_VIBRATO', about: "Fender '65 Deluxe Reverb, canal Vibrato", brightCap: true },
  { id: 'DELUXE_CL_NORMAL', about: "Fender '65 Deluxe Reverb, canal Normal", brightCap: false },
  { id: 'TWEED_4X10_BRIGHT', about: 'Fender Bassman 4x10, canal Bright', brightCap: true },
  { id: 'TWEED_4X10_NORMAL', about: 'Fender Bassman 4x10, canal Normal', brightCap: false },
  { id: 'BOUTIQUE_CL', about: 'Overdrive Special, canal limpio', brightCap: true },
  { id: 'BOUTIQUE_OD', about: 'Overdrive Special, canal overdrive', brightCap: true },
  { id: 'VOX_AC30', about: 'VOX AC30', brightCap: true },
  { id: 'VOX_AC30TB', about: 'VOX AC30 Top Boost', brightCap: true },
  { id: 'BRIT_1959_TREBLE', about: 'Marshall 1959, canal Treble', brightCap: true },
  { id: 'BRIT_1959_NORMAL', about: 'Marshall 1959, canal Normal', brightCap: false },
  { id: 'BRIT_800', about: 'Marshall JCM800', brightCap: true },
  { id: 'BRIT_VM', about: 'Marshall JVM410', brightCap: true },
  { id: 'SL_OD', about: 'Soldano SLO-100', brightCap: true },
  { id: 'DOUBLE_REC', about: 'Mesa Boogie Dual Rectifier', brightCap: true },
  { id: 'CALI_ELATION', about: 'Cali Elation', brightCap: true },
  { id: 'ERUPT_III_CH2', about: 'EVH 5150 III, canal 2', brightCap: false },
  { id: 'ERUPT_III_CH3', about: 'EVH 5150 III, canal 3', brightCap: true },
  { id: 'BOUTIQUE_METAL', about: 'Diezel VH4', brightCap: false },
  { id: 'BRIT_OR_MKII', about: 'Orange', brightCap: true },
  { id: 'ORIGINAL_CL', about: 'VOX VTX limpio original', brightCap: true },
] as const;
export const AMP_MODEL_IDS: readonly string[] = AMP_MODELS.map((m) => m.id);

export const NAME_SIZE = 16;
export const FLAGS_OFFSET = 0x11;
export const MODEL_OFFSET = 0x12;

/** `live` is the dial number in "amp dial turned"; noise reduction has its own message. */
export const AMP_FIELDS: Record<string, FieldSpec & { offset: number; live: number | 'noise' }> = {
  noiseReduction: { ...level(3), offset: 0x10, live: 'noise' },
  gain: { ...level(5), offset: 0x13, live: 0x00 },
  treble: { ...level(5), offset: 0x14, live: 0x01 },
  middle: { ...level(5), offset: 0x15, live: 0x02 },
  bass: { ...level(5), offset: 0x16, live: 0x03 },
  volume: { ...level(5), offset: 0x17, live: 0x04 },
  presence: { ...level(2), offset: 0x18, live: 0x05 },
  resonance: { ...level(7.5), offset: 0x19, live: 0x06 },
  brightCap: { ...bool(true), offset: 0x1a, live: 0x07 },
  lowCut: { ...bool(), offset: 0x1b, live: 0x08 },
  midBoost: { ...bool(), offset: 0x1c, live: 0x09 },
  tubeBias: { ...choice(['OFF', 'COLD', 'HOT'], 'OFF'), offset: 0x1d, live: 0x0a },
  ampClass: { ...choice(['A', 'AB'], 'A'), offset: 0x1e, live: 0x0b },
};

export interface PedalType {
  id: string;
  /** Position in the object is the dial index, both in the program and in live messages. */
  params: Record<string, FieldSpec>;
}

const drive = (id: string): PedalType => ({
  id,
  params: { drive: level(5), tone: level(6.7), level: level(5.7), treble: level(5), middle: level(5), bass: level(5) },
});
const phaser = (id: string): PedalType => ({
  id,
  params: { speedHz: hz(0.1, 10), resonance: level(5), manual: level(7.7), depth: level(0) },
});
const delay = (id: string): PedalType => ({
  id,
  params: { timeMs: ms(30, 1200), level: level(5), feedback: level(7.7), tone: level(5), modSpeed: level(0.1), modDepth: level(0) },
});
const reverb = (id: string): PedalType => ({
  id,
  params: { mix: level(7.5), time: level(4.5), preDelayMs: ms(0, 70), lowDamp: level(3.6), highDamp: level(2.5) },
});

export type PedalSlot = 'pedal1' | 'pedal2' | 'reverb';
export const PEDAL_SLOTS: readonly PedalSlot[] = ['pedal1', 'pedal2', 'reverb'];

export interface PedalSlotSpec {
  typeOffset: number;
  dialOffset: number;
  /** The first dial is a little-endian 16-bit value. */
  wideFirstDial: boolean;
  flag: number;
  /** Slot id in "enabled" and "type changed" messages. */
  liveSlot: number;
  /** Slot id in "effect dial turned" messages. */
  liveDialSlot: number;
  /** Index is the byte value used by the amp. */
  types: readonly PedalType[];
}

export const PEDALS: Record<PedalSlot, PedalSlotSpec> = {
  pedal1: {
    typeOffset: 0x1f, dialOffset: 0x20, wideFirstDial: true, flag: 0x02, liveSlot: 0x01, liveDialSlot: 0x05,
    types: [
      { id: 'COMP', params: { sens: level(5), level: level(6.7), attack: level(5.7), voice: choice(['ONE', 'TWO', 'THREE'], 'TWO') } },
      { id: 'CHORUS', params: { speedHz: hz(0.1, 10), depth: level(6.7), manual: level(5.7), mix: level(1), lowCut: bool(), highCut: bool() } },
      ...['TUBE_OD', 'GOLD_DRIVE', 'TREBLE_BOOST', 'RC_TURBO', 'ORANGE_DIST', 'FAT_DIST', 'BRIT_LEAD', 'FUZZ'].map(drive),
    ],
  },
  pedal2: {
    typeOffset: 0x27, dialOffset: 0x28, wideFirstDial: true, flag: 0x04, liveSlot: 0x02, liveDialSlot: 0x06,
    types: [
      { id: 'FLANGER', params: { speedHz: hz(0.1, 5), depth: level(5), manual: level(7.7), lowCut: bool(), highCut: bool(), resonance: level(3.5) } },
      ...['BLK_PHASER', 'ORG_PHASER_1', 'ORG_PHASER_2'].map(phaser),
      { id: 'TREMOLO', params: { speedHz: hz(1.65, 10), depth: level(5), duty: level(7.7), shape: level(0), level: level(1) } },
      ...['TAPE_ECHO', 'ANALOG_DELAY'].map(delay),
    ],
  },
  reverb: {
    typeOffset: 0x37, dialOffset: 0x38, wideFirstDial: false, flag: 0x10, liveSlot: 0x04, liveDialSlot: 0x08,
    types: ['ROOM', 'SPRING', 'HALL', 'PLATE'].map(reverb),
  },
};

export const SLOTS = ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4'] as const;
export type Slot = (typeof SLOTS)[number];
