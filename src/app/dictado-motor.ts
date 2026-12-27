/** El proceso que escucha: carga el modelo y pasa voz a texto. Va aparte para que un fallo suyo no cierre la app, y para soltar la memoria al terminar. */
import { createRequire } from 'node:module';
import path from 'node:path';

interface Reconocedor { createStream(): { acceptWaveform(o: { samples: Float32Array; sampleRate: number }): void }; decodeAsync(s: unknown): Promise<{ text: string }> }
interface Vad { acceptWaveform(m: Float32Array): void; isDetected(): boolean; isEmpty(): boolean; front(externo: boolean): { samples: Float32Array; start: number }; pop(): void }
interface Sherpa {
  OfflineRecognizer: { createAsync(c: object): Promise<Reconocedor> };
  Vad: new (c: object, segundos: number) => Vad;
  LinearResampler: new (de: number, a: number) => { resample(m: Float32Array): Float32Array };
}
type Pedido = { id: number; muestras: Int16Array; frecuencia: number } | { escuchar: number } | { trozo: Int16Array } | { callar: true };
const HZ = 16000, VENTANA = 512;
/** Audio que se agrega antes de cada frase: el separador se salta una primera palabra corta, como «hola», si después hay una pausa. */
const ANTES = HZ, MEMORIA = 40 * HZ;
/** Lo que el separador tarda en decidir que es voz, y cada cuánto se muestra lo que va de la frase. */
const DECIDE = 0.4 * HZ, CADA_MS = 500;

const [carpeta = '', hilos = '4'] = process.argv.slice(2);
const en = (f: string) => path.join(carpeta, 'modelo', f);

const sherpa = () => createRequire(import.meta.url)(path.join(carpeta, 'motor', 'sherpa-onnx-node', 'sherpa-onnx.js')) as Sherpa;
async function cargar(): Promise<Reconocedor> {
  return sherpa().OfflineRecognizer.createAsync({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      transducer: { encoder: en('encoder.int8.onnx'), decoder: en('decoder.int8.onnx'), joiner: en('joiner.int8.onnx') },
      tokens: en('tokens.txt'), modelType: 'nemo_transducer', numThreads: Number(hilos), provider: 'cpu', debug: 0,
    },
    decodingMethod: 'greedy_search',
  });
}

const motor = cargar();
motor.then(() => process.send?.({ listo: true }), (e: Error) => { process.send?.({ listo: false, error: e.message }); process.exitCode = 1; process.disconnect?.(); });
const decimales = (m: Int16Array) => Float32Array.from(m, (x) => x / 32768);
async function escribir(samples: Float32Array, sampleRate: number): Promise<string> {
  const r = await motor, s = r.createStream();
  s.acceptWaveform({ samples, sampleRate });
  return (await r.decodeAsync(s)).text.trim();
}

/** Separa las frases por los silencios. Lo que no es voz, como una guitarra, no llega al modelo. */
class Oreja {
  private readonly vad: Vad;
  private readonly convertir: (m: Float32Array) => Float32Array;
  private resto = new Float32Array(0);
  private hablando = false;
  /** Lo último que se oyó, desde la muestra `desde`. */
  private oido = new Float32Array(0);
  private desde = 0;
  private finAnterior = 0;
  private inicio = 0;
  private frase = 0;
  private ocupada = false;
  private ultima = 0;
  private turno = Promise.resolve();
  cerrada = false;
  constructor(frecuencia: number) {
    const s = sherpa();
    this.vad = new s.Vad({ sileroVad: { model: path.join(carpeta, 'voz', 'dist', 'silero_vad_v5.onnx'), threshold: 0.5, minSpeechDuration: 0.3, minSilenceDuration: 0.9, maxSpeechDuration: 30, windowSize: VENTANA }, sampleRate: HZ, numThreads: 1, provider: 'cpu', debug: 0 }, 60);
    if (frecuencia === HZ) this.convertir = (m) => m;
    else { const c = new s.LinearResampler(frecuencia, HZ); this.convertir = (m) => c.resample(m); }
  }
  dar(m: Int16Array): void {
    const nuevo = this.convertir(decimales(m)), todo = new Float32Array(this.resto.length + nuevo.length);
    todo.set(this.resto);
    todo.set(nuevo, this.resto.length);
    let i = 0;
    for (; i + VENTANA <= todo.length; i += VENTANA) this.vad.acceptWaveform(todo.slice(i, i + VENTANA));
    this.resto = todo.slice(i);
    const junto = new Float32Array(this.oido.length + i);
    junto.set(this.oido);
    junto.set(todo.subarray(0, i), this.oido.length);
    const sobra = Math.max(0, junto.length - MEMORIA);
    this.oido = junto.slice(sobra);
    this.desde += sobra;
    const si = this.vad.isDetected();
    if (si !== this.hablando) {
      this.hablando = si;
      if (si) this.inicio = Math.max(this.finAnterior, this.desde + this.oido.length - i - DECIDE - ANTES);
      avisar({ tipo: 'hablando', si });
    }
    while (!this.vad.isEmpty()) {
      const { samples: frase, start } = this.vad.front(false);
      this.vad.pop();
      const previo = this.oido.subarray(Math.max(0, Math.max(start - ANTES, this.finAnterior) - this.desde), Math.max(0, start - this.desde));
      this.finAnterior = this.inicio = start + frase.length;
      this.frase++;
      const samples = new Float32Array(previo.length + frase.length);
      samples.set(previo);
      samples.set(frase, previo.length);
      this.turno = this.turno.then(async () => { const texto = await escribir(samples, HZ); if (!this.cerrada) avisar({ tipo: 'frase', texto }); }).catch((e: Error) => console.error(`Dictado: ${e.message}`));
    }
    if (this.hablando) this.adelantar();
  }
  /** Escribe lo que va de la frase, para que se vea mientras habla. Una a la vez, para no atrasar el texto final. */
  private adelantar(): void {
    if (this.ocupada || Date.now() - this.ultima < CADA_MS) return;
    const { frase } = this, va = this.oido.slice(Math.max(0, this.inicio - this.desde));
    // Si ya calló, lo que viene es el texto final: otra vuelta lo atrasaría.
    const cola = fuerza(va.subarray(-0.3 * HZ)), todo = fuerza(va);
    if (cola < todo * 0.2) return;
    this.ocupada = true;
    this.turno = this.turno.then(async () => {
      if (this.cerrada || frase !== this.frase) return;
      const texto = await escribir(va, HZ);
      if (!this.cerrada && frase === this.frase) avisar({ tipo: 'parcial', texto });
    }).catch((e: Error) => console.error(`Dictado: ${e.message}`)).finally(() => { this.ocupada = false; this.ultima = Date.now(); });
  }
}
const fuerza = (m: Float32Array) => Math.sqrt(m.reduce((s, x) => s + x * x, 0) / Math.max(1, m.length));
const avisar = (oye: object) => process.send?.({ oye });
let oreja: Oreja | null = null;

process.on('message', (p: Pedido) => void (async () => {
  if ('escuchar' in p) { oreja = new Oreja(p.escuchar); return; }
  if ('trozo' in p) return oreja?.dar(p.trozo);
  if ('callar' in p) { if (oreja) oreja.cerrada = true; oreja = null; return; }
  try {
    process.send?.({ id: p.id, texto: await escribir(decimales(p.muestras), p.frecuencia) });
  } catch (e) { process.send?.({ id: p.id, error: (e as Error).message }); }
})());
// Si la app se cierra, este proceso también.
process.on('disconnect', () => process.exit());
