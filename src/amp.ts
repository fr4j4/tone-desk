import { decodeProgram, type Program } from './program.js';
import { HEADER, liveChanges, parseReply, requestLive, requestMode, requestSlot, writeLive, writeSlot, type LiveChange, type Reply } from './messages.js';
import { AMP_FIELDS, PEDAL_SLOTS, type Slot } from './spec.js';
import type { Transport } from './transport.js';

export interface LiveState { mode: string; data: Uint8Array; program: Program }
export interface ApplyResult {
  /** 'whole' is a single message with the full program; 'parameters' is one message per value. */
  method: 'whole' | 'parameters';
  /** What the amp reports after applying. */
  program: Program;
  /** The volume the amp had, and still has: this program never changes it. */
  volume: number;
  /** Fields where the amp's report differs from what was asked. */
  mismatches: { path: string; wanted: unknown }[];
  rejected: string[];
}

class Rejected extends Error {}

const VOLUME = AMP_FIELDS.volume!.offset;

/** `data` with the volume byte of `reference`. */
export function withVolumeOf(data: Uint8Array, reference: Uint8Array): Uint8Array {
  const out = Uint8Array.from(data);
  out[VOLUME] = reference[VOLUME]!;
  return out;
}

const READ_COMMANDS = new Set([0x10, 0x12, 0x1c]);

export class Amp {
  constructor(
    private readonly transport: Transport,
    private readonly options: { readOnly?: boolean; timeoutMs?: number; quietMs?: number; /** Up to this many changes go one by one, without resending the volume. */ few?: number } = {},
  ) {}

  close(): void { this.transport.close(); }

  private exchange<K extends Reply['kind']>(message: Uint8Array, wanted: K, accept: (r: Extract<Reply, { kind: K }>) => boolean = () => true): Promise<Extract<Reply, { kind: K }>> {
    if (this.options.readOnly && !READ_COMMANDS.has(message[HEADER.length]!)) {
      return Promise.reject(new Error('Modo solo lectura: no se envió nada al ampli.'));
    }
    return new Promise((resolve, reject) => {
      const finish = (act: () => void) => { clearTimeout(timer); this.transport.onMessage(null); act(); };
      const timer = setTimeout(() => finish(() => reject(new Error('El ampli no respondió a tiempo.'))), this.options.timeoutMs ?? 1500);
      this.transport.onMessage((m) => {
        const reply = parseReply(m);
        if (reply.kind === 'error') {
          finish(() => reject(new Rejected(`El ampli rechazó el mensaje (código 0x${reply.code.toString(16)}).`)));
        } else if (reply.kind === wanted && accept(reply as Extract<Reply, { kind: K }>)) {
          finish(() => resolve(reply as Extract<Reply, { kind: K }>));
        } // anything else is a notification from the amp, such as a turned knob
      });
      try { this.transport.send(message); } catch (e) { finish(() => reject(e)); }
    });
  }

  async readLive(): Promise<LiveState> {
    const { mode } = await this.exchange(requestMode(), 'mode');
    const { data } = await this.exchange(requestLive(), 'live');
    return { mode, data, program: decodeProgram(data) };
  }

  async readSlot(slot: Slot): Promise<Uint8Array> {
    return (await this.exchange(requestSlot(slot), 'slot', (r) => r.slot === slot)).data;
  }

  /** Changing a pedal type or model makes the amp announce its own values. Waits until that burst ends. */
  private settle(): Promise<void> {
    const quiet = this.options.quietMs ?? 150;
    return new Promise((resolve) => {
      const done = () => { clearTimeout(idle); clearTimeout(limit); this.transport.onMessage(null); resolve(); };
      let idle = setTimeout(done, quiet);
      const limit = setTimeout(done, this.options.timeoutMs ?? 1500);
      this.transport.onMessage(() => { clearTimeout(idle); idle = setTimeout(done, quiet); });
    });
  }

  private async send(changes: LiveChange[]): Promise<string[]> {
    const rejected: string[] = [];
    for (const change of changes) {
      try {
        await this.exchange(change.message, 'ack');
      } catch (e) {
        if (this.options.readOnly) throw e;
        rejected.push(`${change.path}: ${(e as Error).message}`);
      }
      if (change.path.endsWith('.type') || change.path === 'amp.model') await this.settle();
    }
    return rejected;
  }

  private async report(method: ApplyResult['method'], goal: Program, rejected: string[], relevant: (path: string) => boolean = () => true): Promise<ApplyResult> {
    const { program } = await this.readLive();
    const wrong = new Map(liveChanges(program, goal).filter((c) => relevant(c.path)).map((c) => [c.path, c.value]));
    return { method, program, volume: program.amp.volume as number, mismatches: [...wrong].map(([path, wanted]) => ({ path, wanted })), rejected };
  }

  /**
   * Makes the amp sound like `data` without storing it, then reads back what it reports.
   * The volume in `data` is ignored: the one read from the amp just before is sent instead.
   */
  async applyLive(data: Uint8Array): Promise<ApplyResult> {
    const now = await this.readLive();
    data = withVolumeOf(data, now.data);
    const goal = decodeProgram(data);
    const changes = liveChanges(now.program, goal);
    if (changes.length <= (this.options.few ?? -1) && !changes.some((c) => c.path === 'amp.model' || c.path === 'amp.volume' || c.path.endsWith('.type'))) {
      return this.report('parameters', goal, await this.send(changes));
    }
    try {
      await this.exchange(writeLive(data), 'ack');
      // The amp may still announce its own values for a new model or pedal type.
      if (now.program.amp.model !== goal.amp.model || PEDAL_SLOTS.some((s) => now.program[s].type !== goal[s].type)) await this.settle();
      return await this.report('whole', goal, []);
    } catch (e) {
      if (!(e instanceof Rejected)) throw e;
    }
    // The amp refused the whole program. Sending only a new model could load that model's own volume.
    if (now.program.amp.model !== goal.amp.model) {
      throw new Error('El ampli rechazó el tono completo. No se cambió el modelo por separado, porque el volumen podría saltar.');
    }
    return this.report('parameters', goal, await this.send(changes));
  }

  /** Changes one parameter, never the volume or the model. With a new pedal type, the amp picks the other values of that pedal. */
  async adjust(path: string, data: Uint8Array): Promise<ApplyResult> {
    const goal = decodeProgram(data);
    if (path === 'amp.volume' || path === 'amp.model') throw new Error(`${path} no se cambia por separado.`);
    const relevant = (p: string) => p === path;
    const rejected = await this.send(liveChanges((await this.readLive()).program, goal).filter((c) => relevant(c.path)));
    return this.report('parameters', goal, rejected, relevant);
  }

  /** Overwrites a slot and reads it back. Does not select it. */
  async writeSlot(slot: Slot, data: Uint8Array): Promise<{ verified: boolean }> {
    await this.exchange(writeSlot(slot, data), 'ack');
    return { verified: Buffer.compare(await this.readSlot(slot), data) === 0 };
  }
}
