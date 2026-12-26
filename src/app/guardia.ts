/**
 * Última revisión antes del ampli, y dueña de la única conexión. No confía en el resto de la app:
 * mira cada mensaje que sale. Lo que no está permitido aquí no llega, venga de donde venga.
 */
import { HEADER, parseReply } from '../messages.js';
import { unpack7 } from '../program.js';
import { AMP_FIELDS } from '../spec.js';
import type { Transport } from '../transport.js';

const LECTURAS: Record<number, string> = { 0x12: 'leer modo', 0x10: 'leer sonido', 0x1c: 'leer programa' };
const VOLUMEN = AMP_FIELDS.volume!.offset;
const SIN_RESPUESTA_MS = 1400;

export class Prohibido extends Error {}
export type Uso = 'sonido' | 'volumen';
export type Registro = (sentido: 'sale' | 'llega' | 'negado', mensaje: Uint8Array, nota: string) => void;

export class Guardia {
  soloLectura = false;
  /** Lo decide el volumen: si se puede subir hasta ahí. */
  puedeSubir: (volumen: number) => boolean = () => false;
  /** Un mensaje que nadie pidió, por ejemplo una perilla del ampli. */
  alAviso: () => void = () => undefined;
  private puerto: Transport | null = null;
  private oyente: ((m: Uint8Array) => void) | null = null;
  private volumen: number | null = null;
  private pendiente = 0;
  private falloAbrir = false;

  constructor(private readonly fabrica: () => Transport, private readonly registro: Registro = () => undefined) {}

  /** El ampli dejó de contestar, o no se pudo abrir. */
  get perdida(): boolean { return this.falloAbrir || (this.pendiente > 0 && Date.now() - this.pendiente > SIN_RESPUESTA_MS); }

  abrir(uso: Uso): Transport {
    const puerto = this.conectar();
    return {
      send: (m) => {
        if (this.perdida) throw new Error('El ampli no responde.');
        const copia = Uint8Array.from(m);
        try { this.revisar(copia, uso); } catch (e) { this.registro('negado', copia, (e as Error).message); throw e; }
        this.registro('sale', copia, LECTURAS[copia[6]!] ?? 'cambio');
        this.pendiente = Date.now();
        try { puerto.send(copia); } catch (e) { this.falloAbrir = true; throw e; }
      },
      onMessage: (l) => { this.oyente = l; },
      close: () => { this.oyente = null; },
    };
  }

  cerrar(): void {
    const p = this.puerto;
    this.puerto = null; this.oyente = null; this.volumen = null; this.pendiente = 0; this.falloAbrir = false;
    p?.close();
  }

  private conectar(): Transport {
    if (this.puerto) return this.puerto;
    try { this.puerto = this.fabrica(); this.falloAbrir = false; } catch (e) { this.falloAbrir = true; throw e; }
    const propio = this.puerto;
    propio.onMessage((m) => {
      if (this.puerto !== propio) return;
      this.pendiente = 0;
      const r = parseReply(m);
      if (r.kind === 'live') this.volumen = r.data[VOLUMEN]!;
      // La persona movió el volumen en el ampli.
      if (m[6] === 0x41 && m[7] === 0x04 && m[8] === 0x04) this.volumen = m[9]! | (m[10]! << 7);
      this.registro('llega', m, r.kind);
      if (this.oyente) this.oyente(m); else this.alAviso();
    });
    return propio;
  }

  private revisar(m: Uint8Array, uso: Uso): void {
    if (!HEADER.every((b, i) => m[i] === b) || m.at(-1) !== 0xf7) throw new Prohibido('Mensaje desconocido. No se envió.');
    const orden = m[6]!;
    if (orden in LECTURAS) return;
    if (orden !== 0x40 && orden !== 0x41) throw new Prohibido('Esta app no escribe en las memorias del ampli. No se envió nada.');
    if (this.volumen === null) throw new Prohibido('Falta leer el volumen del ampli. No se envió nada.');

    if (orden === 0x41 && m[7] === 0x04 && m[8] === 0x04) {
      if (uso !== 'volumen') throw new Prohibido('El volumen solo se mueve con sus botones. No se envió nada.');
      const v = m[9]! | (m[10]! << 7);
      // Bajar se permite siempre, también en solo lectura.
      if (v > this.volumen && (this.soloLectura || v - this.volumen > 1 || !this.puedeSubir(v / 10))) throw new Prohibido('Esa subida de volumen no está permitida. No se envió nada.');
      this.volumen = v;
      return;
    }
    if (uso === 'volumen') throw new Prohibido('Los botones de volumen solo mueven el volumen. No se envió nada.');
    if (this.soloLectura) throw new Prohibido('La app está en solo lectura. No se envió nada.');
    if (orden === 0x40 && unpack7(m.subarray(7, -1))[VOLUMEN] !== this.volumen) throw new Prohibido('Ese sonido traía otro volumen. No se envió nada.');
    if (orden === 0x41 && m[7] === 0x03 && m[8] === 0x00) throw new Prohibido('El tipo de ampli no se cambia por separado. No se envió nada.');
  }
}
