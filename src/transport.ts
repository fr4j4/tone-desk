import midi from '@julusian/midi';

export const PORT_NAME = 'Valvetronix X';

export interface Transport {
  send(message: Uint8Array): void;
  /** Only one listener at a time. */
  onMessage(listener: ((message: Uint8Array) => void) | null): void;
  close(): void;
}

export type MidiLib = Pick<typeof midi, 'Input' | 'Output'>;
type Port = { getPortCount(): number; getPortName(i: number): string };
/** ALSA adds client and port numbers, which change each time the amp is plugged in. */
const names = (port: Port) => Array.from({ length: port.getPortCount() }, (_, i) => port.getPortName(i).replace(/ \d+:\d+$/, ''));

/** Ports that can both send and receive. Opens none of them. */
export function listPorts(lib: MidiLib = midi): string[] {
  const input = new lib.Input();
  const output = new lib.Output();
  try {
    const out = new Set(names(output));
    return [...new Set(names(input))].filter((n) => out.has(n) && !n.startsWith('Midi Through'));
  } finally { input.destroy(); output.destroy(); }
}

/** `name`: a whole name from `listPorts`. Without it, the amp's own port. */
export function openMidi(lib: MidiLib = midi, name?: string): Transport {
  const input = new lib.Input();
  const output = new lib.Output();
  // closePort() alone keeps an ALSA client alive, and the system runs out of them.
  const release = () => { input.destroy(); output.destroy(); };
  const find = (port: Port) => names(port).findIndex((n) => (name === undefined ? n.includes(PORT_NAME) : n === name));
  const inPort = find(input);
  const outPort = find(output);
  if (inPort < 0 || outPort < 0) {
    release();
    throw new Error(`No encuentro el puerto MIDI "${name ?? PORT_NAME}". Revisa que el ampli esté encendido y conectado por USB.`);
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
