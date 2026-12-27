/** El proceso que escucha: carga el modelo y pasa voz a texto. Va aparte para que un fallo suyo no cierre la app, y para soltar la memoria al terminar. */
import { createRequire } from 'node:module';
import path from 'node:path';

interface Reconocedor { createStream(): { acceptWaveform(o: { samples: Float32Array; sampleRate: number }): void }; decodeAsync(s: unknown): Promise<{ text: string }> }
type Pedido = { id: number; muestras: Int16Array; frecuencia: number };

const [carpeta = '', hilos = '4'] = process.argv.slice(2);
const en = (f: string) => path.join(carpeta, 'modelo', f);

async function cargar(): Promise<Reconocedor> {
  const { OfflineRecognizer } = createRequire(import.meta.url)(path.join(carpeta, 'motor', 'sherpa-onnx-node', 'sherpa-onnx.js')) as { OfflineRecognizer: { createAsync(c: object): Promise<Reconocedor> } };
  return OfflineRecognizer.createAsync({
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
process.on('message', (p: Pedido) => void (async () => {
  try {
    const r = await motor, s = r.createStream();
    s.acceptWaveform({ samples: Float32Array.from(p.muestras, (x) => x / 32768), sampleRate: p.frecuencia });
    process.send?.({ id: p.id, texto: (await r.decodeAsync(s)).text.trim() });
  } catch (e) { process.send?.({ id: p.id, error: (e as Error).message }); }
})());
// Si la app se cierra, este proceso también.
process.on('disconnect', () => process.exit());
