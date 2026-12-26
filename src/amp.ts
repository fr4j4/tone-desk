import { decodeProgram, type Program } from './program.js';
import { HEADER, liveChanges, parseReply, requestLive, requestMode, requestSlot, writeLive, writeSlot, type LiveChange, type Reply } from './messages.js';
import type { Slot } from './spec.js';
import type { Transport } from './transport.js';

export interface LiveState { mode: string; data: Uint8Array; program: Program }
export interface ApplyResult {
  /** 'whole' is a single message with the full program; 'parameters' is one message per value. */
  method: 'whole' | 'parameters';
  /** What the amp reports after applying. */
  program: Program;
  /** Fields where the amp's report differs from what was asked. */
  mismatches: { path: string; wanted: unknown }[];
  rejected: string[];
}

class Rejected extends Error {}

const READ_COMMANDS = new Set([0x10, 0x12, 0x1c]);

export class Amp {
  constructor(
    private readonly transport: Transport,
    private readonly options: { readOnly?: boolean; timeoutMs?: number; quietMs?: number } = {},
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
    return { method, program, mismatches: [...wrong].map(([path, wanted]) => ({ path, wanted })), rejected };
  }

  /** Makes the amp sound like `data` without storing it, then reads back what it reports. */
  async applyLive(data: Uint8Array): Promise<ApplyResult> {
    const goal = decodeProgram(data);
    try {
      await this.exchange(writeLive(data), 'ack');
      return await this.report('whole', goal, []);
    } catch (e) {
      if (!(e instanceof Rejected)) throw e;
    }
    // The amp refused the whole program: send it value by value.
    const rejected = await this.send(liveChanges((await this.readLive()).program, goal));
    return this.report('parameters', goal, rejected);
  }

  /** Changes one parameter. With a new model or pedal type, the amp picks the other values of that device. */
  async adjust(path: string, data: Uint8Array): Promise<ApplyResult> {
    const goal = decodeProgram(data);
    const relevant = (p: string) => p === path || (path === 'amp.model' && p === 'amp.volume');
    const rejected = await this.send(liveChanges((await this.readLive()).program, goal).filter((c) => relevant(c.path)));
    return this.report('parameters', goal, rejected, relevant);
  }

  /** Overwrites a slot and reads it back. Does not select it. */
  async writeSlot(slot: Slot, data: Uint8Array): Promise<{ verified: boolean }> {
    await this.exchange(writeSlot(slot, data), 'ack');
    return { verified: Buffer.compare(await this.readSlot(slot), data) === 0 };
  }
}
