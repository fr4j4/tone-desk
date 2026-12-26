import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { parseReply, writeLive, writeSlot } from '../src/messages.js';
import { decodeProgram, encodeProgram } from '../src/program.js';
import { PROJECT_DIR } from '../src/store.js';

// Real replies from someone's amp. They are not part of the repository, so this is skipped without them.
const dir = path.join(PROJECT_DIR, 'personal/fixtures');
const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^([AB][1-4]|live)\.syx$/.test(f)).sort() : [];

test('respaldos reales', { skip: files.length ? false : 'no hay respaldos en personal/fixtures' }, async (t) => {
  for (const name of files) {
    await t.test(`${name}: decodificar y recodificar devuelve los mismos bytes`, () => {
      const message = Uint8Array.from(readFileSync(path.join(dir, name)));
      const reply = parseReply(message);
      assert.ok(reply.kind === 'slot' || reply.kind === 'live');
      const again = encodeProgram(decodeProgram(reply.data), reply.data);
      assert.deepEqual(reply.kind === 'slot' ? writeSlot(reply.slot, again) : writeLive(again), message);
    });
  }
});
