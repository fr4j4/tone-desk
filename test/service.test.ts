import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Amp } from '../src/amp.js';
import { decodeProgram, encodeProgram } from '../src/program.js';
import { createServer } from '../src/server.js';
import { Service } from '../src/service.js';
import { SLOTS } from '../src/spec.js';
import { Store, toneBytes } from '../src/store.js';
import { FakeAmp, edited } from './fake-amp.js';
import { bytes } from './fixtures.js';

function setup(readOnly = false) {
  const dir = mkdtempSync(path.join(tmpdir(), 'vox-ai-'));
  const store = new Store(path.join(dir, 'library'), path.join(dir, 'data'));
  const amp = new FakeAmp(bytes('live'), SLOTS.map((s) => bytes(s)));
  const meta = { name: 'A2', song: '', guitar: '', comments: '' };
  for (const slot of ['A2', 'B1'] as const) store.saveTone({ ...meta, id: slot.toLowerCase() }, bytes(slot));
  return { store, amp, service: new Service(store, () => { amp.open++; return amp; }, readOnly) };
}

test('probar un tono: copia antes, conserva el volumen, no toca espacios y se puede deshacer', async () => {
  const { store, amp, service } = setup();
  const before = amp.live;
  const r = await service.tryTone({ toneId: 'a2' });
  assert.equal(r.method, 'whole');
  assert.deepEqual(r.mismatches, []);
  assert.deepEqual(amp.live, edited(bytes('A2'), (p) => { p.amp.volume = 0; }));
  assert.deepEqual(toneBytes(store.getSnapshot(r.snapshotId)), before);
  assert.deepEqual(amp.slots, SLOTS.map((s) => bytes(s)));
  await service.tryTone({ snapshotId: r.snapshotId }, 'tone');
  assert.deepEqual(amp.live, before);
  assert.equal(amp.open, 0);
});

test('subir el volumen de golpe exige allowLouder', async () => {
  const { amp, service } = setup();
  await assert.rejects(service.tryTone({ toneId: 'b1' }, 'tone'), /de 0 a 10/);
  await assert.rejects(service.adjust('amp.volume', 5), /allowLouder/);
  assert.equal(amp.writes.length, 0);
  await service.adjust('amp.volume', 1);
  await service.tryTone({ toneId: 'b1' }, 'tone', true);
  assert.equal(decodeProgram(amp.live).amp.volume, 10);
});

test('un tono no válido no envía nada', async () => {
  const { amp, store, service } = setup();
  await assert.rejects(service.tryTone({ program: { amp: { gain: 99 } } }), /fuera de rango/);
  await assert.rejects(service.tryTone({}), /exactamente un origen/);
  await assert.rejects(service.adjust('pedal1.speedHz', 1), /no existe/);
  await assert.rejects(service.adjust('gain', 1), /Parámetro no válido/);
  assert.equal(amp.writes.length, 0);
  assert.equal(store.listSnapshots().length, 0);
});

test('si el ampli rechaza el tono completo, lo envía por parámetros y espera la ráfaga de cada pedal', async () => {
  const { amp, service } = setup();
  amp.refuseWhole = true;
  const r = await service.tryTone({ toneId: 'a2' });
  assert.equal(r.method, 'parameters');
  assert.deepEqual(r.rejected, []);
  assert.deepEqual(r.mismatches, []);
  assert.deepEqual(decodeProgram(amp.live).pedal1, decodeProgram(bytes('A2')).pedal1);
  assert.deepEqual(decodeProgram(amp.live).pedal2, decodeProgram(bytes('A2')).pedal2);
});

test('sin esperar la ráfaga, los valores del ampli pisarían los nuestros', async () => {
  const { amp } = setup();
  amp.refuseWhole = true;
  const r = await new Amp(amp, { quietMs: 0 }).applyLive(bytes('A2'));
  await new Promise((done) => setTimeout(done, 60));
  assert.notDeepEqual(decodeProgram(amp.live).pedal2, decodeProgram(bytes('A2')).pedal2);
  assert.equal(r.method, 'parameters');
});

test('ajustar un parámetro envía un solo cambio', async () => {
  const { amp, service } = setup();
  const r = await service.adjust('amp.gain', 4.5);
  assert.equal(amp.writes.length, 1);
  assert.deepEqual(r.mismatches, []);
  assert.deepEqual(amp.live, edited(bytes('live'), (p) => { p.amp.gain = 4.5; }));
});

test('cambiar el tipo de pedal deja los valores que pone el ampli', async () => {
  const { amp, service } = setup();
  const r = await service.adjust('pedal2.type', 'ORG_PHASER_1');
  assert.equal(amp.writes.length, 1);
  assert.deepEqual(r.mismatches, []);
  assert.deepEqual(r.program.pedal2, { type: 'ORG_PHASER_1', enabled: true, params: { speedHz: 0.1, resonance: 0.1, manual: 0.1, depth: 0.1 } });
});

test('guardar en un espacio exige la frase exacta, respalda antes y no cambia de programa', async () => {
  const { amp, store, service } = setup();
  for (const confirm of [undefined, 'sí', 'GUARDAR EN B2']) {
    const r = await service.saveToSlot('B3', { toneId: 'a2' }, confirm === undefined ? {} : { confirm });
    assert.equal(r.saved, false);
  }
  assert.equal(amp.writes.length, 0);
  const r = await service.saveToSlot('B3', { toneId: 'a2' }, { confirm: 'GUARDAR EN B3', name: 'Prueba' });
  assert.ok(r.saved && r.verified && !r.currentSoundChanged);
  assert.equal(amp.writes.length, 1);
  assert.deepEqual(amp.slots[6], edited(bytes('A2'), (p) => { p.name = 'Prueba'; }));
  assert.deepEqual(toneBytes(store.getSnapshot(r.slotBackupId)), bytes('B3'));
  assert.deepEqual(toneBytes(store.getSnapshot(r.liveSnapshotId)), bytes('live'));
  assert.deepEqual(amp.live, bytes('live'));
});

test('modo solo lectura: lee, pero no envía cambios', async () => {
  const { amp, service } = setup(true);
  assert.equal((await service.readLive()).mode, 'slot B1');
  assert.deepEqual(encodeProgram(await service.readSlot('A2')), bytes('A2'));
  assert.throws(() => service.tryTone({ toneId: 'a2' }), /solo lectura/);
  assert.throws(() => service.adjust('amp.gain', 1), /solo lectura/);
  assert.throws(() => service.saveToSlot('B3', { toneId: 'a2' }, { confirm: 'GUARDAR EN B3' }), /solo lectura/);
  await assert.rejects(new Amp(amp, { readOnly: true }).applyLive(bytes('A2')), /solo lectura/);
  assert.equal(amp.writes.length, 0);
});

test('biblioteca: no sobrescribe sin permiso, respeta ediciones a mano y rechaza rutas', () => {
  const { store } = setup();
  const meta = { id: 'a2', name: '', song: '', guitar: '', comments: '' };
  assert.throws(() => store.saveTone(meta, bytes('A1')), /Ya existe/);
  assert.throws(() => store.getTone('../../etc/passwd'), /no válido/);
  const tone = store.getTone('a2');
  tone.program.amp.gain = 9;
  assert.deepEqual(toneBytes(tone), edited(bytes('A2'), (p) => { p.amp.gain = 9; }));
});

test('servidor MCP: herramientas, lectura, prueba y guardado sin confirmar', async () => {
  const { amp, service } = setup();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0' });
  await Promise.all([createServer(service).connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { error: r.isError === true, text: (r.content as { text: string }[])[0]!.text };
  };
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'adjust_parameter', 'get_tone', 'list_options', 'list_snapshots', 'list_tones', 'read_current_tone',
    'read_slot', 'restore_live', 'save_to_slot', 'save_tone', 'try_tone',
  ]);
  assert.match(tools.find((t) => t.name === 'save_to_slot')!.description!, /solo si la persona confirmó/);
  assert.equal(JSON.parse((await call('read_current_tone')).text).program.name, 'Muy fuerte');
  assert.equal(JSON.parse((await call('list_tones')).text).length, 2);
  assert.equal((await call('save_tone', { id: 'actual', name: 'Actual', live: true })).error, false);
  assert.equal(JSON.parse((await call('save_to_slot', { slot: 'B3', toneId: 'actual' })).text).saved, false);
  assert.equal(amp.writes.length, 0);
  const tried = JSON.parse((await call('try_tone', { program: { amp: { model: 'BRIT_800' } } })).text);
  assert.equal(tried.program.amp.volume, 0);
  assert.equal((await call('restore_live', { snapshotId: tried.snapshotId })).error, false);
  assert.deepEqual(amp.live, bytes('live'));
  assert.equal((await call('get_tone', { id: 'nada' })).error, true);
  await client.close();
});
