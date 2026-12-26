import { HEADER } from './messages.js';
import { pack7, unpack7 } from './program.js';
import { PEDALS, PEDAL_SLOTS } from './spec.js';
import type { Transport } from './transport.js';

/**
 * Stand-in for the amp, following the official MIDI document. It also assumes the worst
 * reported case: values announced after a pedal type change land late, overwriting others.
 */
export class FakeAmp implements Transport {
  received: Uint8Array[] = [];
  refuseWhole = false;
  /** Switched off or unplugged. */
  mute = false;
  mode = [0, 4];
  open = 0;
  private listener: ((m: Uint8Array) => void) | null = null;

  constructor(public live: Uint8Array, public slots: Uint8Array[]) {}

  /** Commands received, without the read requests. */
  get writes(): Uint8Array[] { return this.received.filter((m) => ![0x10, 0x12, 0x1c].includes(m[6]!)); }
  onMessage(l: ((m: Uint8Array) => void) | null): void { this.listener = l; }
  close(): void { this.open--; }

  /** Something the amp says on its own, such as a turned knob. */
  announce(...body: number[]): void { this.emit(...body); }

  private emit(...body: number[]): void {
    const m = Uint8Array.from([...HEADER, ...body, 0xf7]);
    setImmediate(() => this.listener?.(m));
  }

  send(message: Uint8Array): void {
    if (this.mute) return;
    this.received.push(message);
    // The app runs for hours on this simulator.
    if (this.received.length > 20000) this.received.splice(0, 10000);
    const b = message.subarray(6, -1);
    switch (b[0]) {
      case 0x12: return this.emit(0x42, ...this.mode);
      case 0x10: return this.emit(0x40, ...pack7(this.live));
      case 0x1c: return this.emit(0x4c, 0, b[2]!, ...pack7(this.slots[b[2]!]!));
      case 0x40:
        if (this.refuseWhole) return this.emit(0x24);
        this.live = unpack7(b.subarray(1));
        return this.emit(0x23);
      case 0x4c:
        this.slots[b[2]!] = unpack7(b.subarray(3));
        return this.emit(0x23);
      case 0x41: return this.change(b[1]!, b[2]!, b[3]! | (b[4]! << 7));
      default: return this.emit(0x26);
    }
  }

  private change(id: number, sub: number, value: number): void {
    const set = (offset: number, v = value) => { this.live = Uint8Array.from(this.live); this.live[offset] = v; };
    if (id === 0x01) set(0x10);
    else if (id === 0x04) set(0x13 + sub);
    else if (id === 0x02) set(0x11, value ? this.live[0x11]! | (1 << sub) : this.live[0x11]! & ~(1 << sub));
    else if (id === 0x03 && sub === 0) set(0x12);
    else if (id === 0x03) {
      const slot = PEDAL_SLOTS.find((s) => PEDALS[s].liveSlot === sub)!;
      set(PEDALS[slot].typeOffset);
      this.emit(0x23);
      const dials = slot === 'reverb' ? 5 : 6;
      for (let i = 0; i < dials; i++) {
        setTimeout(() => {
          this.dial(PEDALS[slot].liveDialSlot, i, i === 0 && slot !== 'reverb' ? 100 : 1);
          this.emit(0x41, PEDALS[slot].liveDialSlot, i, 1, 0);
        }, 5 * (i + 1));
      }
      return;
    } else if (!this.dial(id, sub, value)) return this.emit(0x24);
    this.emit(0x23);
  }

  /** Refuses dials that the current pedal does not have, as the real amp is reported to do. */
  private dial(id: number, index: number, value: number): boolean {
    const slot = PEDAL_SLOTS.find((s) => PEDALS[s].liveDialSlot === id)!;
    const s = PEDALS[slot];
    const count = Object.keys(s.types[this.live[s.typeOffset]!]!.params).length;
    if (index >= count) return false;
    this.live = Uint8Array.from(this.live);
    if (!s.wideFirstDial) this.live[s.dialOffset + index] = value;
    else if (index === 0) { this.live[s.dialOffset] = value & 0xff; this.live[s.dialOffset + 1] = value >> 8; }
    else this.live[s.dialOffset + 1 + index] = value;
    return true;
  }
}
