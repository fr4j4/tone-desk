import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Amp } from '../src/amp.js';
import { cargarPresets, validarPreset } from '../src/presets.js';
import { completeProgram, decodeProgram, encodeProgram } from '../src/program.js';
import { AMP_MODELS } from '../src/spec.js';
import { FakeAmp } from './fake-amp.js';
import { bytes } from './fixtures.js';

const fallos: string[] = [];
const presets = cargarPresets(undefined, (m) => fallos.push(m));

test('todos los presets del proyecto son válidos y no se repiten', () => {
  assert.deepEqual(fallos, []);
  assert.ok(presets.length >= 10);
  const titulos = presets.map((p) => `${p.artista}|${p.cancion}|${p.nombre}`);
  assert.equal(new Set(titulos).size, titulos.length);
});

test('cada preset vuelve igual después de codificarlo, y sin volumen propio', () => {
  for (const { id, program } of presets) {
    assert.ok(!('volume' in program.amp), id);
    const { amp: { volume: _v, ...amp }, ...resto } = decodeProgram(encodeProgram(completeProgram(program)));
    assert.deepEqual({ ...resto, amp }, program, id);
  }
});

test('ningún preset lleva a un extremo lo que puede sonar de golpe', () => {
  for (const { id, program: { amp, pedal1, pedal2 } } of presets) {
    if (pedal1.enabled && 'level' in pedal1.params) assert.ok(Number(pedal1.params.level) <= 7, `${id}: nivel del pedal 1`);
    // Con muchas repeticiones, un eco se realimenta y crece solo.
    if (pedal2.enabled && 'feedback' in pedal2.params) assert.ok(Number(pedal2.params.feedback) <= 6, `${id}: repeticiones`);
    if (!AMP_MODELS.find((m) => m.id === amp.model)!.brightCap) assert.equal(amp.brightCap, false, `${id}: ese ampli no tiene brillo extra`);
  }
});

test('cargar presets uno tras otro en el ampli simulado conserva el volumen', async () => {
  const fake = new FakeAmp(bytes('live'), []);
  const amp = new Amp(fake, { quietMs: 1 });
  const antes = (await amp.readLive()).program.amp.volume;
  for (const { id, program } of presets) {
    const r = await amp.applyLive(encodeProgram(completeProgram(program)));
    assert.deepEqual([r.volume, r.mismatches, r.rejected], [antes, [], []], id);
  }
});

test('un archivo o un preset dañado no impide leer los demás', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'presets-'));
  try {
    const bueno = presets[0]!;
    writeFileSync(path.join(dir, 'a.json'), '{ roto');
    writeFileSync(path.join(dir, 'b.json'), JSON.stringify([{ ...bueno, id: 'Mal Id' }, bueno, bueno]));
    const avisos: string[] = [];
    assert.deepEqual(cargarPresets(dir, (m) => avisos.push(m)).map((p) => p.id), [bueno.id]);
    assert.equal(avisos.length, 3);
  } finally { rmSync(dir, { recursive: true }); }
});

test('rechaza un preset con volumen, sin fuente o con un valor fuera de rango', () => {
  const p = presets[0]!;
  const con = (amp: object) => ({ ...p, program: { ...p.program, amp: { ...p.program.amp, ...amp } } });
  assert.throws(() => validarPreset(con({ volume: 5 })), /volumen/);
  assert.throws(() => validarPreset(con({ gain: 11 })), /rango/);
  assert.throws(() => validarPreset({ ...p, fuentes: [] }), /fuente/);
});
