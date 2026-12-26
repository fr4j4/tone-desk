/**
 * Compares the amp with a backup folder of raw replies, using read requests only.
 * Usage: node dist/src/check-readonly.js <folder with A1.syx ... B4.syx and live.syx>
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Amp } from './amp.js';
import { liveChanges, parseReply } from './messages.js';
import { decodeProgram } from './program.js';
import { SLOTS } from './spec.js';
import { abrirAmpli } from './candado.js';

const dir = process.argv[2];
if (!dir) throw new Error('Falta la carpeta del respaldo');
const backup = (name: string): Uint8Array => {
  const r = parseReply(readFileSync(path.join(dir, `${name}.syx`)));
  if (r.kind !== 'slot' && r.kind !== 'live') throw new Error(`Respaldo no válido: ${name}`);
  return r.data;
};
const amp = new Amp(await abrirAmpli(), { readOnly: true });
try {
  for (const slot of SLOTS) {
    const same = Buffer.compare(await amp.readSlot(slot), backup(slot)) === 0;
    console.log(`${slot}: ${same ? 'igual al respaldo' : 'DISTINTO'}`);
    if (!same) process.exitCode = 1;
  }
  const live = await amp.readLive();
  const same = Buffer.compare(live.data, backup('live')) === 0;
  console.log(`Sonido actual (${live.mode}): ${same ? 'igual al respaldo' : 'DISTINTO'}`);
  if (!same) {
    process.exitCode = 1;
    for (const c of liveChanges(decodeProgram(backup('live')), live.program)) console.log(`  ${c.path} ahora es ${c.value}`);
  }
} finally {
  amp.close();
}
