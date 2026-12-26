import { decodeProgram, encodeProgram } from '../src/program.js';

export { FakeAmp } from '../src/fake-amp.js';

export const edited = (data: Uint8Array, edit: (p: ReturnType<typeof decodeProgram>) => void): Uint8Array => {
  const p = decodeProgram(data);
  edit(p);
  return encodeProgram(p, data);
};
