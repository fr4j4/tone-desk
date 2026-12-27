/** Dictado: pasa la voz a texto en este PC. Es opcional, y solo se descarga cuando la persona lo pide. */
import { type ChildProcess, execFile, fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { createReadStream, createWriteStream, linkSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { entornoBase } from './programa.js';

export interface Archivo { url: string; bytes: number; /** Como lo publica npm: «sha512-…» o «sha256-…», en base64. */ suma: string; /** Dónde queda. Un .tgz se abre en esa carpeta. */ destino: string }
export interface Paquete { version: string; archivos: Archivo[] }
export type EstadoDictado = { estado: 'no-disponible' | 'falta' | 'listo'; bytes: number } | { estado: 'bajando'; bytes: number; avance: number };

export type Oido = { tipo: 'hablando'; si: boolean } | { tipo: 'parcial' | 'frase'; texto: string } | { tipo: 'fin' };
export interface Escucha { dar(trozo: Int16Array): void; cerrar(): void }

export const SEGUNDOS_MAX = 60;
const OCIOSO_MS = 5 * 60_000, CARGA_MS = 60_000, TURNO_MS = 60_000;
const MOTOR = fileURLToPath(new URL('./dictado-motor.js', import.meta.url));
const SIN_DESCARGA = 'No se pudo descargar el dictado. Revisa internet y el espacio en disco, y prueba otra vez.';
const SIN_MOTOR = 'El dictado no pudo arrancar. Quítalo en Configuración y descárgalo de nuevo.';
const SIN_RESPUESTA = 'El dictado dejó de responder. Prueba otra vez.';

const npm = (nombre: string, bytes: number, suma: string): Archivo => ({ url: `https://registry.npmjs.org/${nombre}/-/${nombre}-2.0.4.tgz`, bytes, suma, destino: `motor/${nombre}` });
const ENVOLTORIO = npm('sherpa-onnx-node', 15_399, 'sha512-VAwp1vsgjFH7k9OyLiAldKujzEGW7fUqXxBLgYfxIA4nQoJL5sHbpuMA+xfT0bo6XIIlOMPQUMTHaVR96++BhA==');
const NATIVO: Record<string, Archivo> = {
  'linux-x64': npm('sherpa-onnx-linux-x64', 11_957_555, 'sha512-jN2ZD8zg7WNLJtE9+qBytyQ6okyppEEfnjOZYE2dRQL1fLlfCwpA94y2W1RoF99dI6KxYHanvWILIqs0jsRSBQ=='),
  'linux-arm64': npm('sherpa-onnx-linux-arm64', 14_753_238, 'sha512-iou2bxfwlEhQ+mx5D44dBL3RtpkZGdPmpFUrNEy2wORZRVJHZKSI4o+GyafWw/IkCpRF9eCGGZtFM0K1Nx6eMA=='),
};
const VERSION = 'parakeet-tdt-0.6b-v3-int8 sherpa-onnx-2.0.4 silero-vad-5';
/** Silero VAD (MIT), que distingue la voz de lo demás. Viene dentro de este paquete. */
const VOZ: Archivo = { url: 'https://registry.npmjs.org/@ricky0123/vad-web/-/vad-web-0.0.31.tgz', bytes: 5471324, suma: 'sha512-ePVq8TvB21sdHSxVMZOEIf9JVa7MAYpaIaNXeGgsPOiMCN8xbPCdF2LS5aYj7VRR3ZxzutedgV9ZplV65IA1Fg==', destino: 'voz' };
/** Parakeet TDT 0.6B v3, de NVIDIA (CC-BY-4.0), convertido por el proyecto sherpa-onnx. La dirección lleva la versión exacta. */
const modelo = (nombre: string, bytes: number, suma: string): Archivo => ({ url: `https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/1b9656b62082e659d631466eedad15e7fa75b2e0/${nombre}`, bytes, suma, destino: `modelo/${nombre}` });
const MODELO: Archivo[] = [
  modelo('encoder.int8.onnx', 653_312_901, 'sha256-dXRtfYw8OG6xLkqFP5e8ghxXfyY1q6B4d37TRmxd/S8='),
  modelo('decoder.int8.onnx', 11_845_274, 'sha256-AiKoYUcpnU3ukO35W20Tgn7bQq2LfJzwslgvAwk3wLU='),
  modelo('joiner.int8.onnx', 6_355_277, 'sha256-y9AvNpbplElwER+0OdnD/TZagDdFZfE/K5xwB9JT/Jg='),
  modelo('tokens.txt', 93_939, 'sha256-1YVEZ56kvGrFY9H1Ret9R0vWz6Rn8KbiwdwcfTfjw10='),
];


/** Lo que baja este PC, o nulo si no hay un motor para él. */
export function paqueteDe(plataforma: string = process.platform, arq: string = process.arch): Paquete | null {
  const nativo = NATIVO[`${plataforma}-${arq}`];
  return nativo ? { version: VERSION, archivos: [ENVOLTORIO, nativo, VOZ, ...MODELO] } : null;
}

export class Dictado extends EventEmitter {
  private bajada: { control: AbortController; hecho: number } | null = null;
  private proceso: ChildProcess | null = null;
  private listo: Promise<void> | null = null;
  private espera: { id: number; bien: (t: string) => void; mal: (e: Error) => void } | null = null;
  private oye: ((s: Oido) => void) | null = null;
  private ocioso: NodeJS.Timeout | undefined;
  private turno = 0;
  private hay: boolean;

  constructor(private readonly carpeta: string, private readonly paquete: Paquete | null = paqueteDe(), private readonly motor = MOTOR, private readonly ociosoMs = OCIOSO_MS) {
    super();
    this.hay = this.instalado();
  }

  private get total(): number { return this.paquete?.archivos.reduce((n, a) => n + a.bytes, 0) ?? 0; }
  /** La marca se escribe al final: una descarga a medias no cuenta. */
  private instalado(): boolean {
    try { return readFileSync(path.join(this.carpeta, 'version'), 'utf8') === this.paquete?.version; } catch { return false; }
  }
  /** Un archivo que ya está, de una versión anterior, no se baja otra vez. */
  private esta(a: Archivo): boolean {
    try { return !a.url.endsWith('.tgz') && statSync(path.join(this.carpeta, a.destino)).size === a.bytes; } catch { return false; }
  }
  private get falta(): number { return this.paquete!.archivos.filter((a) => !this.esta(a)).reduce((n, a) => n + a.bytes, 0); }
  estado(): EstadoDictado {
    const bytes = this.total;
    if (!this.paquete) return { estado: 'no-disponible', bytes };
    if (this.bajada) return { estado: 'bajando', bytes, avance: Math.min(99, Math.floor(this.bajada.hecho / bytes * 100)) };
    return this.hay ? { estado: 'listo', bytes } : { estado: 'falta', bytes: this.falta };
  }

  /** Empieza la descarga y vuelve enseguida. El avance y el final llegan por `cambio`; un fallo, por `fallo`. */
  descargar(): void {
    if (!this.paquete) throw new Error('El dictado no está para este sistema.');
    if (this.bajada || this.hay) return;
    const b = this.bajada = { control: new AbortController(), hecho: 0 };
    this.emit('cambio');
    this.bajar(this.paquete, b).then(() => { this.hay = true; }, (e: Error) => {
      if (b.control.signal.aborted) return;
      console.error(`Dictado: ${e.message}`);
      this.emit('fallo', SIN_DESCARGA);
    }).finally(() => { this.bajada = null; this.emit('cambio'); });
  }
  private async bajar(p: Paquete, b: { control: AbortController; hecho: number }): Promise<void> {
    const parcial = `${this.carpeta}.parcial`, { signal } = b.control;
    rmSync(parcial, { recursive: true, force: true });
    try {
      for (const a of p.archivos) {
        const destino = path.join(parcial, a.destino), comprimido = a.url.endsWith('.tgz'), archivo = comprimido ? `${destino}.tgz` : destino;
        mkdirSync(comprimido ? destino : path.dirname(destino), { recursive: true });
        if (await this.reusar(a, destino)) { b.hecho += a.bytes; this.emit('cambio'); continue; }
        const r = await fetch(a.url, { signal });
        if (!r.ok || !r.body) throw new Error(`${a.url} respondió ${r.status}`);
        const [tipo, ...resto] = a.suma.split('-'), suma = createHash(tipo!);
        let largo = 0;
        const contar = new Transform({ transform: (d: Buffer, _, sigue) => {
          suma.update(d);
          largo += d.length;
          const antes = this.estado();
          b.hecho += d.length;
          const ahora = this.estado();
          if (antes.estado === 'bajando' && ahora.estado === 'bajando' && antes.avance !== ahora.avance) this.emit('cambio');
          sigue(largo > a.bytes ? new Error(`${a.url} es más grande de lo esperado`) : null, d);
        } });
        await pipeline(r.body, contar, createWriteStream(archivo), { signal });
        if (suma.digest('base64') !== resto.join('-')) throw new Error(`${a.url} no es el archivo esperado`);
        if (comprimido) {
          await promisify(execFile)('tar', ['-xzf', archivo, '-C', destino, '--strip-components=1', '--no-same-owner'], { signal });
          rmSync(archivo);
        }
      }
      signal.throwIfAborted();
      writeFileSync(path.join(parcial, 'version'), p.version);
      rmSync(this.carpeta, { recursive: true, force: true });
      renameSync(parcial, this.carpeta);
    } catch (e) {
      rmSync(parcial, { recursive: true, force: true });
      throw e;
    }
  }
  private async reusar(a: Archivo, destino: string): Promise<boolean> {
    if (!this.esta(a)) return false;
    const [tipo, ...resto] = a.suma.split('-'), suma = createHash(tipo!), viejo = path.join(this.carpeta, a.destino);
    for await (const d of createReadStream(viejo)) suma.update(d as Buffer);
    if (suma.digest('base64') !== resto.join('-')) return false;
    linkSync(viejo, destino);
    return true;
  }
  cancelar(): void { this.bajada?.control.abort(); }
  quitar(): void {
    if (this.bajada) throw new Error('El dictado se está descargando. Cancela la descarga primero.');
    if (this.oye) throw new Error('Termina primero la conversación por voz.');
    this.apagar();
    rmSync(this.carpeta, { recursive: true, force: true });
    this.hay = false;
    this.emit('cambio');
  }

  /** Arranca el motor si hace falta. La página lo pide al empezar a grabar: así ya está cargado al terminar de hablar. */
  preparar(): Promise<void> {
    if (!this.hay) return Promise.reject(new Error('Descarga primero el dictado, en Configuración.'));
    clearTimeout(this.ocioso);
    if (this.listo) { this.descansar(); return this.listo; }
    const hijo = fork(this.motor, [this.carpeta, String(Math.max(1, Math.min(4, availableParallelism())))], { env: entornoBase(process.env), serialization: 'advanced', stdio: ['ignore', 'ignore', 'inherit', 'ipc'], execArgv: [] });
    this.proceso = hijo;
    const listo = new Promise<void>((bien, mal) => {
      const reloj = setTimeout(() => { mal(new Error(SIN_MOTOR)); hijo.kill('SIGKILL'); }, CARGA_MS);
      const falla = (motivo: string) => { clearTimeout(reloj); console.error(`Dictado: ${motivo}`); mal(new Error(SIN_MOTOR)); };
      hijo.on('message', (m: { oye?: Oido; listo?: boolean; error?: string; id?: number; texto?: string }) => {
        if (m.listo !== undefined) { if (m.listo) { clearTimeout(reloj); bien(); } else falla(m.error ?? ''); return; }
        if (m.oye) return this.oye?.(m.oye);
        const e = this.espera;
        if (!e || e.id !== m.id) return;
        this.espera = null;
        if (m.error === undefined) e.bien(m.texto ?? ''); else { console.error(`Dictado: ${m.error}`); e.mal(new Error(SIN_RESPUESTA)); }
      });
      hijo.on('error', (e) => falla(e.message));
      hijo.on('exit', (c, s) => {
        falla(`el motor terminó (${c ?? s})`);
        if (this.proceso !== hijo) return;
        this.proceso = this.listo = null;
        this.espera?.mal(new Error(SIN_RESPUESTA));
        this.espera = null;
        this.sordo();
      });
    });
    this.listo = listo;
    listo.catch(() => { if (this.listo === listo) { this.listo = null; hijo.kill('SIGKILL'); } });
    this.descansar();
    return listo;
  }
  private descansar(): void {
    clearTimeout(this.ocioso);
    this.ocioso = setTimeout(() => (this.espera || this.oye ? this.descansar() : this.apagar()), this.ociosoMs);
    this.ocioso.unref();
  }
  private apagar(): void {
    clearTimeout(this.ocioso);
    const p = this.proceso;
    this.proceso = this.listo = null;
    this.espera?.mal(new Error(SIN_RESPUESTA));
    this.espera = null;
    p?.kill('SIGKILL');
    this.sordo();
  }
  private sordo(): void { const oye = this.oye; this.oye = null; oye?.({ tipo: 'fin' }); }

  /** Escucha sin parar y avisa de cada frase. Una a la vez. */
  async escuchar(frecuencia: number, alOir: (s: Oido) => void): Promise<Escucha> {
    if (this.oye) throw new Error('Ya hay una conversación por voz abierta.');
    this.oye = alOir;
    try { await this.preparar(); } catch (e) { this.oye = null; throw e; }
    if (this.oye !== alOir) throw new Error(SIN_RESPUESTA);
    const p = this.proceso!;
    p.send({ escuchar: frecuencia });
    return {
      dar: (trozo) => { if (this.oye === alOir) p.send({ trozo }); },
      cerrar: () => { if (this.oye !== alOir) return; this.oye = null; p.send({ callar: true }); this.descansar(); },
    };
  }

  /** El audio queda en memoria: ni se guarda ni sale de este PC. */
  async transcribir(muestras: Int16Array, frecuencia: number): Promise<string> {
    if (this.espera) throw new Error('Todavía se está escribiendo lo anterior. Espera un momento.');
    const id = ++this.turno;
    let reloj: NodeJS.Timeout | undefined;
    const respuesta = new Promise<string>((bien, mal) => { this.espera = { id, bien, mal }; });
    respuesta.catch(() => undefined);
    try {
      await this.preparar();
      this.proceso!.send({ id, muestras, frecuencia });
      reloj = setTimeout(() => this.apagar(), TURNO_MS);
      return await respuesta;
    } finally {
      clearTimeout(reloj);
      if (this.espera && (this.espera as { id: number }).id === id) this.espera = null;
      if (this.proceso) this.descansar();
    }
  }
  cerrar(): void { this.cancelar(); this.apagar(); }
}
