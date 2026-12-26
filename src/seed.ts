/**
 * Fills the library with a backup of the amp. Existing tones are left alone.
 * Usage: node dist/src/seed.js <folder with A1.syx ... B4.syx>
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseReply } from './messages.js';
import { decodeProgram } from './program.js';
import { SLOTS } from './spec.js';
import { Store } from './store.js';

const dir = process.argv[2];
if (!dir) throw new Error('Falta la carpeta del respaldo');
const store = new Store();
for (const slot of SLOTS) {
  const reply = parseReply(readFileSync(path.join(dir, `${slot}.syx`)));
  if (reply.kind !== 'slot' || reply.slot !== slot) throw new Error(`Respaldo no válido: ${slot}`);
  const { name } = decodeProgram(reply.data);
  const id = `respaldo-${slot.toLowerCase()}`;
  try {
    console.log(store.saveTone({ id, name: `${slot}: ${name}`, song: '', guitar: '', comments: `Respaldo del espacio ${slot}.` }, reply.data));
  } catch (e) {
    console.log(`${id}: ${(e as Error).message}`);
  }
}
