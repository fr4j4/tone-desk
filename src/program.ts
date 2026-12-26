import {
  AMP_FIELDS, AMP_MODEL_IDS, FLAGS_OFFSET, MODEL_OFFSET, NAME_SIZE, PEDALS, PEDAL_SLOTS, PROGRAM_SIZE,
  type FieldSpec, type PedalSlot, type PedalType, type Value,
} from './spec.js';

export interface Pedal { type: string; enabled: boolean; params: Record<string, Value> }
export interface Program {
  name: string;
  amp: Record<string, Value>;
  pedal1: Pedal;
  pedal2: Pedal;
  reverb: Pedal;
}
export interface PartialProgram {
  name?: string;
  amp?: Record<string, Value>;
  pedal1?: Partial<Pedal>;
  pedal2?: Partial<Pedal>;
  reverb?: Partial<Pedal>;
}

/** KORG 7-bit packing: one byte with the top bits, then up to 7 data bytes. */
export function pack7(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < data.length; i += 7) {
    const group = data.subarray(i, i + 7);
    out.push(group.reduce((top, b, bit) => top | ((b >> 7) << bit), 0), ...Array.from(group, (b) => b & 0x7f));
  }
  return Uint8Array.from(out);
}

export function unpack7(packed: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < packed.length; i += 8) {
    const top = packed[i]!;
    packed.subarray(i + 1, i + 8).forEach((b, bit) => out.push(b | (((top >> bit) & 1) << 7)));
  }
  return Uint8Array.from(out);
}

/** Converts a user value into the integer the amp uses. Throws if it is out of range. */
export function toRaw(spec: FieldSpec, value: Value, label: string): number {
  if (spec.kind === 'bool') {
    if (typeof value !== 'boolean') throw new Error(`${label}: se esperaba true o false, llegó ${JSON.stringify(value)}`);
    return value ? 1 : 0;
  }
  if (spec.kind === 'choice') {
    const i = spec.choices!.indexOf(value as string);
    if (i < 0) throw new Error(`${label}: "${value}" no es válido. Opciones: ${spec.choices!.join(', ')}`);
    return i;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < spec.min! || value > spec.max!) {
    throw new Error(`${label}: ${JSON.stringify(value)} está fuera de rango (${spec.min} a ${spec.max})`);
  }
  return Math.round(value * (spec.kind === 'level' ? 10 : spec.kind === 'hz' ? 1000 : 1));
}

function fromRaw(spec: FieldSpec, raw: number, label: string): Value {
  switch (spec.kind) {
    case 'bool': return raw !== 0;
    case 'level': return raw / 10;
    case 'hz': return raw / 1000;
    case 'ms': return raw;
    case 'choice': {
      const v = spec.choices![raw];
      if (v === undefined) throw new Error(`${label}: valor desconocido 0x${raw.toString(16)}`);
      return v;
    }
  }
}

export function pedalType(slot: PedalSlot, id: string): PedalType {
  const type = PEDALS[slot].types.find((t) => t.id === id);
  if (!type) throw new Error(`${slot}.type: "${id}" no es válido. Opciones: ${PEDALS[slot].types.map((t) => t.id).join(', ')}`);
  return type;
}

function dialAt(slot: PedalSlot, index: number): { offset: number; wide: boolean } {
  const { dialOffset, wideFirstDial } = PEDALS[slot];
  if (!wideFirstDial) return { offset: dialOffset + index, wide: false };
  return index === 0 ? { offset: dialOffset, wide: true } : { offset: dialOffset + 1 + index, wide: false };
}

function checkSize(data: Uint8Array): void {
  if (data.length !== PROGRAM_SIZE) throw new Error(`Programa de ${data.length} bytes; se esperaban ${PROGRAM_SIZE}`);
}

export function decodeProgram(data: Uint8Array): Program {
  checkSize(data);
  const amp: Record<string, Value> = {};
  const model = AMP_MODEL_IDS[data[MODEL_OFFSET]!];
  if (!model) throw new Error(`amp.model: valor desconocido 0x${data[MODEL_OFFSET]!.toString(16)}`);
  amp.model = model;
  for (const [key, f] of Object.entries(AMP_FIELDS)) amp[key] = fromRaw(f, data[f.offset]!, `amp.${key}`);

  const pedal = (slot: PedalSlot): Pedal => {
    const s = PEDALS[slot];
    const type = s.types[data[s.typeOffset]!];
    if (!type) throw new Error(`${slot}.type: valor desconocido 0x${data[s.typeOffset]!.toString(16)}`);
    const params: Record<string, Value> = {};
    Object.entries(type.params).forEach(([key, spec], i) => {
      const { offset, wide } = dialAt(slot, i);
      params[key] = fromRaw(spec, data[offset]! | (wide ? data[offset + 1]! << 8 : 0), `${slot}.${key}`);
    });
    return { type: type.id, enabled: (data[FLAGS_OFFSET]! & s.flag) !== 0, params };
  };
  return {
    name: Buffer.from(data.subarray(0, NAME_SIZE)).toString('latin1').replace(/[\0 ]+$/, ''),
    amp, pedal1: pedal('pedal1'), pedal2: pedal('pedal2'), reverb: pedal('reverb'),
  };
}

/** Fills in what a hand-written tone leaves out. `base` supplies the rest, or the defaults do. */
export function completeProgram(input: PartialProgram, base?: Program): Program {
  const knownAmp = new Set(['model', ...Object.keys(AMP_FIELDS)]);
  for (const key of Object.keys(input.amp ?? {})) {
    if (!knownAmp.has(key)) throw new Error(`amp.${key} no existe. Opciones: ${[...knownAmp].join(', ')}`);
  }
  const amp: Record<string, Value> = { model: 'ORIGINAL_CL' };
  for (const [key, f] of Object.entries(AMP_FIELDS)) amp[key] = f.default;
  Object.assign(amp, base?.amp, input.amp);

  const pedal = (slot: PedalSlot): Pedal => {
    const given = input[slot];
    const old = base?.[slot];
    const type = pedalType(slot, given?.type ?? old?.type ?? PEDALS[slot].types[0]!.id);
    for (const key of Object.keys(given?.params ?? {})) {
      if (!(key in type.params)) throw new Error(`${slot}.${key} no existe en ${type.id}. Opciones: ${Object.keys(type.params).join(', ')}`);
    }
    const defaults = Object.fromEntries(Object.entries(type.params).map(([k, s]) => [k, s.default]));
    const params = { ...defaults, ...(old?.type === type.id ? old.params : {}), ...given?.params };
    return { type: type.id, enabled: given?.enabled ?? old?.enabled ?? false, params };
  };
  return {
    name: input.name ?? base?.name ?? '',
    amp, pedal1: pedal('pedal1'), pedal2: pedal('pedal2'), reverb: pedal('reverb'),
  };
}

/**
 * Encodes a program on top of `base`. Only bytes whose decoded value changed are touched,
 * so bytes we do not understand survive a decode/encode cycle.
 */
export function encodeProgram(program: Program, base?: Uint8Array): Uint8Array {
  const out = new Uint8Array(PROGRAM_SIZE);
  let before: Program | undefined;
  if (base) {
    checkSize(base);
    out.set(base);
    before = decodeProgram(base);
  }
  if (program.name !== before?.name) {
    if (!/^[\x20-\x7e]{0,16}$/.test(program.name)) throw new Error('El nombre admite hasta 16 caracteres ASCII, sin tildes');
    out.set(Buffer.from(program.name.padEnd(NAME_SIZE), 'latin1'), 0);
  }
  if (program.amp.model !== before?.amp.model) {
    const model = AMP_MODEL_IDS.indexOf(program.amp.model as string);
    if (model < 0) throw new Error(`amp.model: "${program.amp.model}" no es válido. Opciones: ${AMP_MODEL_IDS.join(', ')}`);
    out[MODEL_OFFSET] = model;
  }
  for (const [key, f] of Object.entries(AMP_FIELDS)) {
    if (program.amp[key] !== before?.amp[key]) out[f.offset] = toRaw(f, program.amp[key]!, `amp.${key}`);
  }
  for (const slot of PEDAL_SLOTS) {
    const s = PEDALS[slot];
    const now = program[slot];
    const old = before?.[slot];
    const type = pedalType(slot, now.type);
    const sameType = old?.type === now.type;
    if (!sameType) {
      out[s.typeOffset] = s.types.indexOf(type);
      out.fill(0, s.dialOffset, s.dialOffset + (s.wideFirstDial ? 7 : 5));
    }
    if (now.enabled !== old?.enabled) {
      out[FLAGS_OFFSET] = now.enabled ? out[FLAGS_OFFSET]! | s.flag : out[FLAGS_OFFSET]! & ~s.flag;
    }
    Object.entries(type.params).forEach(([key, spec], i) => {
      const value = now.params[key];
      if (value === undefined) throw new Error(`Falta ${slot}.${key}`);
      if (sameType && value === old!.params[key]) return;
      const raw = toRaw(spec, value, `${slot}.${key}`);
      const { offset, wide } = dialAt(slot, i);
      out[offset] = raw & 0xff;
      if (wide) out[offset + 1] = raw >> 8;
    });
  }
  return out;
}
