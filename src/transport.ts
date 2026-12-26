import midi from '@julusian/midi';

export const PORT_NAME = 'Valvetronix X';

export interface Transport {
  send(message: Uint8Array): void;
  /** Only one listener at a time. */
  onMessage(listener: ((message: Uint8Array) => void) | null): void;
  close(): void;
}

export function openMidi(): Transport {
  const input = new midi.Input();
  const output = new midi.Output();
  const find = (port: { getPortCount(): number; getPortName(i: number): string }) =>
    Array.from({ length: port.getPortCount() }, (_, i) => port.getPortName(i)).findIndex((n) => n.includes(PORT_NAME));
  const inPort = find(input);
  const outPort = find(output);
  if (inPort < 0 || outPort < 0) {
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
    close: () => { input.closePort(); output.closePort(); },
  };
}
