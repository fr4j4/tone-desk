/**
 * Volumen: el único código que lo mueve, y solo lo llama una acción de la persona en la página.
 * Va aparte a propósito: Amp, Service y el servidor MCP siguen sin poder cambiarlo.
 */
import { Amp, type LiveState } from '../amp.js';
import { liveChanges, parseReply } from '../messages.js';
import type { Transport } from '../transport.js';
import type { Cola } from './cola.js';

export const PASO = 0.5;
/** Cuánto puede crecer el tope con cada confirmación. */
export const PASO_TOPE = 1;
const ESCALON = 0.1;

export class ErrorVolumen extends Error {}
const BLOQUEADO = 'El volumen está bloqueado. Muévelo en el ampli, o quita el bloqueo bajo las perillas.';
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const redondo = (n: number) => Math.round(n * 10) / 10;

export class Volumen {
  /** Vacío hasta leer el ampli por primera vez: sin tope conocido no se puede subir. */
  tope: number | null = null;
  subiendo = false;
  /** Puesto en cada arranque. Mientras está, la app no mueve el volumen, ni para bajarlo, y no sube el tope. */
  bloqueado = true;
  private orden = 0;

  constructor(
    private readonly abrir: () => Transport,
    private readonly cola: Cola,
    private readonly alCambiar: (volumen: number) => void,
    private readonly pausaMs = 70,
    /** Puede negarse lanzando un error, por ejemplo si el ampli cambió de programa. */
    private readonly alLeer: (live: LiveState) => void = () => undefined,
  ) {}

  /** El tope parte en el volumen que ya tenía el ampli. */
  iniciar(volumen: number): void { this.tope ??= volumen; }

  bloquear(si: boolean): void {
    if (si) this.orden++;
    this.bloqueado = si;
  }
  /** Tras reconectar o cambiar de programa: bloqueado, y con el tope más bajo de los dos. */
  reiniciar(volumen: number | null): void {
    this.bloquear(true);
    if (volumen !== null) this.tope = Math.min(this.tope ?? volumen, volumen);
  }

  /** Baja de inmediato: interrumpe una subida en curso y pasa delante de todo lo que espera. */
  bajar(cuanto: number): Promise<number> {
    if (this.bloqueado) return Promise.reject(new ErrorVolumen(BLOQUEADO));
    if (!Number.isFinite(cuanto) || cuanto <= 0) return Promise.reject(new ErrorVolumen('Indica cuánto bajar.'));
    this.orden++;
    return this.cola.hacer(() => this.conPuerto(async (puerto, amp) => {
      const { program } = await amp.readLive();
      const actual = program.amp.volume as number;
      const nuevo = Math.max(0, redondo(actual - cuanto));
      if (nuevo < actual) await this.enviar(puerto, program, nuevo);
      return this.confirmar(amp);
    }), true);
  }

  /** Sube medio punto como máximo, de a poco y nunca por encima del tope. */
  subir(): Promise<number> {
    if (this.bloqueado) return Promise.reject(new ErrorVolumen(BLOQUEADO));
    if (this.tope === null) return Promise.reject(new ErrorVolumen('Todavía no se leyó el volumen del ampli.'));
    if (this.subiendo) return Promise.reject(new ErrorVolumen('El volumen ya está subiendo. Espera un momento.'));
    this.subiendo = true;
    const orden = ++this.orden;
    return this.cola.hacer(() => this.conPuerto(async (puerto, amp) => {
      const live = await amp.readLive();
      this.alLeer(live);
      const { program } = live;
      let actual = program.amp.volume as number;
      const meta = Math.min(redondo(actual + PASO), this.tope!);
      if (actual >= meta) throw new ErrorVolumen('El volumen ya está en el tope.');
      while (actual < meta && orden === this.orden) {
        const siguiente = Math.min(meta, redondo(actual + ESCALON));
        await this.enviar(puerto, { ...program, amp: { ...program.amp, volume: actual } }, siguiente);
        actual = siguiente;
        this.alCambiar(actual);
        await espera(this.pausaMs);
      }
      return this.confirmar(amp);
    })).finally(() => { this.subiendo = false; });
  }

  /** Bajar el tope es libre. Subirlo exige confirmar, y de a un punto. */
  fijarTope(nuevo: number, desde: number, confirmado: boolean): number {
    if (this.tope === null) throw new ErrorVolumen('Todavía no se leyó el volumen del ampli.');
    if (!Number.isFinite(nuevo) || nuevo < 0 || nuevo > 10) throw new ErrorVolumen('El tope va de 0 a 10.');
    if (desde !== this.tope) throw new ErrorVolumen('El tope cambió en otra pantalla. Míralo y vuelve a intentarlo.');
    if (nuevo > this.tope) {
      if (this.bloqueado) throw new ErrorVolumen(BLOQUEADO);
      if (!confirmado) throw new ErrorVolumen('Subir el tope necesita tu confirmación.');
      if (redondo(nuevo - this.tope) > PASO_TOPE) throw new ErrorVolumen(`El tope sube de a ${PASO_TOPE} punto como máximo.`);
    }
    // Un tope más bajo también detiene una subida en curso.
    if (nuevo < this.tope) this.orden++;
    this.tope = redondo(nuevo);
    return this.tope;
  }

  private async conPuerto<T>(trabajo: (puerto: Transport, amp: Amp) => Promise<T>): Promise<T> {
    const puerto = this.abrir();
    try { return await trabajo(puerto, new Amp(puerto)); } finally { puerto.close(); }
  }

  private async confirmar(amp: Amp): Promise<number> {
    const v = (await amp.readLive()).program.amp.volume as number;
    this.alCambiar(v);
    return v;
  }

  private enviar(puerto: Transport, program: Parameters<typeof liveChanges>[0], nuevo: number): Promise<void> {
    const [cambio, ...resto] = liveChanges(program, { ...program, amp: { ...program.amp, volume: nuevo } });
    if (cambio?.path !== 'amp.volume' || resto.length) return Promise.reject(new Error('Mensaje de volumen inesperado.'));
    return new Promise((resolve, reject) => {
      const fin = (error?: Error) => { clearTimeout(reloj); puerto.onMessage(null); if (error) reject(error); else resolve(); };
      const reloj = setTimeout(() => fin(new Error('El ampli no respondió al cambio de volumen.')), 1500);
      puerto.onMessage((m) => {
        const r = parseReply(m);
        if (r.kind === 'ack') fin();
        else if (r.kind === 'error') fin(new Error('El ampli rechazó el cambio de volumen.'));
      });
      try { puerto.send(cambio.message); } catch (e) { fin(e as Error); }
    });
  }
}
