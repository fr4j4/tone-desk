import assert from 'node:assert/strict';
import { test } from 'node:test';
import midi from '@julusian/midi';
import { openMidi } from '../src/transport.js';

function fakeLib(ports: string[]) {
  let alive = 0;
  class Port {
    constructor() { alive++; }
    getPortCount() { return ports.length; }
    getPortName(i: number) { return ports[i]!; }
    ignoreTypes() {} openPort() {} on() {} closePort() {} sendMessage() {}
    destroy() { alive--; }
  }
  return { lib: { Input: Port, Output: Port } as unknown as Pick<typeof midi, 'Input' | 'Output'>, alive: () => alive };
}

test('cerrar el puerto libera los clientes MIDI, también si no aparece el ampli', () => {
  const amp = fakeLib(['Midi Through', 'Valvetronix X:Valvetronix X _ CTRL 28:0']);
  openMidi(amp.lib).close();
  assert.equal(amp.alive(), 0);
  const none = fakeLib(['Midi Through']);
  assert.throws(() => openMidi(none.lib), /No encuentro el puerto/);
  assert.equal(none.alive(), 0);
});
