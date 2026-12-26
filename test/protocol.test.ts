import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveChanges, parseReply, requestLive, requestMode, requestSlot, writeLive, writeSlot } from '../src/messages.js';
import { completeProgram, decodeProgram, encodeProgram, pack7, type PartialProgram } from '../src/program.js';
import { AMP_MODEL_IDS, PEDALS, PEDAL_SLOTS, SLOTS } from '../src/spec.js';
import { edited } from './fake-amp.js';
import { GOLDEN, bytes, hex } from './fixtures.js';

for (const slot of SLOTS) {
  test(`${slot} sintético: codificar, enviar, leer y recodificar devuelve los mismos bytes`, () => {
    const reply = parseReply(writeSlot(slot, bytes(slot)));
    assert.ok(reply.kind === 'slot' && reply.slot === slot);
    assert.deepEqual(encodeProgram(decodeProgram(reply.data), reply.data), bytes(slot));
    assert.deepEqual(encodeProgram(decodeProgram(reply.data)), bytes(slot));
  });
}

test('sonido actual: ida y vuelta idéntica', () => {
  const reply = parseReply(writeLive(bytes('live')));
  assert.ok(reply.kind === 'live');
  assert.deepEqual(encodeProgram(decodeProgram(reply.data), reply.data), bytes('live'));
});

test('todos los modelos, pedales y reverbs se codifican y decodifican', () => {
  const same = (p: PartialProgram) => { const full = completeProgram(p); assert.deepEqual(decodeProgram(encodeProgram(full)), full); };
  assert.deepEqual([AMP_MODEL_IDS.length, PEDALS.pedal1.types.length, PEDALS.pedal2.types.length, PEDALS.reverb.types.length], [20, 10, 7, 4]);
  for (const model of AMP_MODEL_IDS) same({ amp: { model } });
  for (const slot of PEDAL_SLOTS) for (const { id } of PEDALS[slot].types) same({ [slot]: { type: id, enabled: true } });
});

test('mensaje de referencia escrito desde el PDF: Chorus y Tremolo tienen cada uno sus propios valores', () => {
  const reply = parseReply(GOLDEN);
  assert.ok(reply.kind === 'slot' && reply.slot === 'A2');
  const p = decodeProgram(reply.data);
  assert.equal(p.name, 'GOLDEN CHORUS');
  assert.deepEqual(p.amp, {
    model: 'BOUTIQUE_CL', noiseReduction: 1.5, gain: 4.1, treble: 6.2, middle: 5.3, bass: 2.8, volume: 4.7, presence: 1.9, resonance: 7.5,
    brightCap: true, lowCut: false, midBoost: true, tubeBias: 'HOT', ampClass: 'AB',
  });
  assert.deepEqual(p.pedal1, { type: 'CHORUS', enabled: true, params: { speedHz: 7.35, depth: 8.1, manual: 4.4, mix: 6.7, lowCut: true, highCut: false } });
  assert.deepEqual(p.pedal2, { type: 'TREMOLO', enabled: true, params: { speedHz: 4.5, depth: 7.2, duty: 5.8, shape: 0.9, level: 8.3 } });
  assert.deepEqual(p.reverb, { type: 'SPRING', enabled: true, params: { mix: 3.1, time: 6.4, preDelayMs: 70, lowDamp: 1.2, highDamp: 4.9 } });
  assert.deepEqual(writeSlot('A2', encodeProgram(p)), GOLDEN);
});

test('empaquetado: el bit alto de cada byte va en el primer byte del grupo', () => {
  assert.equal(hex(pack7(Uint8Array.of(0x80, 1, 0, 0, 0, 0xff, 0, 0x81))), '21 00 01 00 00 00 7f 00 01 01');
});

test('A2: cambiar el Chorus no toca el pedal 2', () => {
  const next = edited(bytes('A2'), (p) => { p.pedal1.params.depth = 9; p.pedal1.params.speedHz = 0.2; });
  assert.deepEqual(decodeProgram(next).pedal2, decodeProgram(bytes('A2')).pedal2);
  assert.equal(decodeProgram(next).pedal1.params.speedHz, 0.2);
});

test('los bytes desconocidos sobreviven a una edición', () => {
  const data = bytes('A1');
  data[0x2f] = 0xab; data[0x3d] = 0x12; data[0x11]! |= 0x88;
  const next = edited(data, (p) => { p.amp.gain = 1; p.pedal1.enabled = false; });
  const changed = [...data.keys()].filter((i) => data[i] !== next[i]);
  assert.deepEqual(changed, [0x11, 0x13]);
  assert.equal(next[0x11], data[0x11]! & ~0x02);
});

test('un tono incompleto toma valores por defecto y rechaza lo que no existe', () => {
  const p = completeProgram({ amp: { model: 'BRIT_800', gain: 8 }, pedal2: { type: 'TAPE_ECHO', enabled: true, params: { timeMs: 400 } } });
  assert.deepEqual(decodeProgram(encodeProgram(p)), p);
  const bad: [PartialProgram, RegExp][] = [
    [{ amp: { gain: 11 } }, /fuera de rango/], [{ amp: { gian: 1 } }, /no existe/], [{ amp: { model: 'X' } }, /no es válido/],
    [{ pedal2: { type: 'CHORUS' } }, /no es válido/], [{ pedal1: { type: 'COMP', params: { drive: 1 } } }, /no existe/],
    [{ reverb: { params: { preDelayMs: 71 } } }, /fuera de rango/], [{ name: 'Canción' }, /ASCII/],
  ];
  for (const [input, error] of bad) assert.throws(() => encodeProgram(completeProgram(input)), error);
});

const live = (from: PartialProgram, to: PartialProgram) =>
  liveChanges(completeProgram(from), completeProgram(to)).map((c) => `${c.path}: ${hex(c.message.subarray(6, -1))}`);

test('peticiones de lectura', () => {
  assert.equal(hex(requestMode()), 'f0 42 30 00 01 34 12 f7');
  assert.equal(hex(requestLive()), 'f0 42 30 00 01 34 10 f7');
  assert.equal(hex(requestSlot('B4')), 'f0 42 30 00 01 34 1c 00 07 f7');
});

test('índices en vivo del Phaser: resonance 01, manual 02, depth 03, y ningún 04', () => {
  for (const type of ['BLK_PHASER', 'ORG_PHASER_1', 'ORG_PHASER_2']) {
    assert.deepEqual(live({ pedal2: { type } }, { pedal2: { type, params: { speedHz: 10, resonance: 1, manual: 2, depth: 3 } } }), [
      'pedal2.speedHz: 41 06 00 10 4e', 'pedal2.resonance: 41 06 01 0a 00', 'pedal2.manual: 41 06 02 14 00', 'pedal2.depth: 41 06 03 1e 00',
    ]);
  }
});

test('índices en vivo de los delays: mod speed 04, mod depth 05', () => {
  for (const type of ['TAPE_ECHO', 'ANALOG_DELAY']) {
    assert.deepEqual(live({ pedal2: { type } }, { pedal2: { type, params: { timeMs: 1200, modSpeed: 1, modDepth: 2 } } }), [
      'pedal2.timeMs: 41 06 00 30 09', 'pedal2.modSpeed: 41 06 04 0a 00', 'pedal2.modDepth: 41 06 05 14 00',
    ]);
  }
});

test('mensajes en vivo del ampli, reverb y activación de pedales', () => {
  assert.deepEqual(live({}, { amp: { noiseReduction: 10, tubeBias: 'HOT', ampClass: 'AB' }, pedal1: { enabled: true }, reverb: { enabled: true, params: { preDelayMs: 70 } } }), [
    'amp.noiseReduction: 41 01 00 64 00', 'amp.tubeBias: 41 04 0a 02 00', 'amp.ampClass: 41 04 0b 01 00',
    'pedal1.enabled: 41 02 01 01 00', 'reverb.preDelayMs: 41 08 02 46 00', 'reverb.enabled: 41 02 04 01 00',
  ]);
});

test('respuestas: ACK, errores, modo y mensajes ajenos', () => {
  const r = (h: string) => parseReply(Uint8Array.from(Buffer.from(`f04230000134${h}f7`, 'hex')));
  assert.deepEqual(r('23'), { kind: 'ack' });
  assert.deepEqual(r('24'), { kind: 'error', code: 0x24 });
  assert.deepEqual(r('420004'), { kind: 'mode', mode: 'slot B1' });
  assert.deepEqual(r('4104054000'), { kind: 'other' });
  assert.deepEqual(parseReply(Uint8Array.of(0x90, 60, 1)), { kind: 'other' });
});
