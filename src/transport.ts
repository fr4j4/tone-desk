import midi from '@julusian/midi';

export const PORT_NAME = 'Valvetronix X';

export interface Transport {
  send(message: Uint8Array): void;
  /** Only one listener at a time. */
  onMessage(listener: ((message: Uint8Array) => void) | null): void;
  close(): void;
}

export function openMidi(lib: Pick<typeof midi, 'Input' | 'Output'> = midi): Transport {
  const input = new lib.Input();
  const output = new lib.Output();
  // closePort() alone keeps an ALSA client alive, and the system runs out of them.
  const release = () => { input.destroy(); output.destroy(); };
  const find = (port: { getPortCount(): number; getPortName(i: number): string }) =>
    Array.from({ length: port.getPortCount() }, (_, i) => port.getPortName(i)).findIndex((n) => n.includes(PORT_NAME));
  const inPort = find(input);
  const outPort = find(output);
  if (inPort < 0 || outPort < 0) {
    release();
    throw new Error(`No encuentro el puerto MIDI "${PORT_NAME}". Revisa que el ampli esté encendido y conectado por USB.`);
  }
  let listener: ((message: Uint8Array) => void) | null = null;
  input.ignoreTypes(false, true, true);
  input.on('message', (_delta: number, message: number[]) => listener?.(Uint8Array.from(message)));
  input.openPort(inPort);
  output.openPort(outPort);
  return {
    send: (message) => void output.sendMessage(Array.from(message)),
    onMessage: (l) => { listener = l; },
    close: release,
  };
}
