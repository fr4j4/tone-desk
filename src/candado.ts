/**
 * Un solo programa a la vez puede usar el ampli. ALSA dejaría abrir el puerto dos veces y mezclaría las respuestas.
 * Es un socket abstracto de Linux: el sistema lo entrega a uno solo y lo suelta si el programa se cae.
 */
import { existsSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { openMidi, type Transport } from './transport.js';

const NOMBRE = '\0vox-ai-midi';
export const OCUPADO = 'Otro programa de vox-ai está usando el ampli. Ciérralo y vuelve a intentarlo.';

function intentar(nombre: string): Promise<(() => void) | null> {
  return new Promise((resolve, reject) => {
    const s = createServer((c) => c.destroy());
    s.once('error', (e: NodeJS.ErrnoException) => (e.code === 'EADDRINUSE' ? resolve(null) : reject(e)));
    s.listen(nombre, () => { s.unref(); resolve(() => { s.close(); }); });
  });
}

/** Espera un poco, por si el otro programa está terminando una operación corta. */
export async function tomarCandado(esperaMs = 2000, nombre = NOMBRE): Promise<() => void> {
  if (process.platform !== 'linux') throw new Error('El candado del ampli solo funciona en Linux.');
  for (const fin = Date.now() + esperaMs; ;) {
    const soltar = await intentar(nombre);
    if (soltar) return soltar;
    if (Date.now() >= fin) throw new Error(OCUPADO);
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** Abre el puerto con el candado puesto, y suelta ambos al cerrar. */
export async function abrirAmpli(abrir: () => Transport = openMidi, esperaMs?: number, nombre?: string): Promise<Transport> {
  const soltar = await tomarCandado(esperaMs, nombre);
  try {
    const t = abrir();
    return { send: (m) => t.send(m), onMessage: (l) => t.onMessage(l), close: () => { try { t.close(); } finally { soltar(); } } };
  } catch (e) { soltar(); throw e; }
}

/** Servidores MCP vox-ai anteriores al candado: no lo respetan, así que hay que cerrarlos. */
export function servidoresSinCandado(proc = '/proc'): number[] {
  const out: number[] = [];
  for (const pid of readdirSync(proc).filter((d) => /^\d+$/.test(d))) {
    try {
      const args = readFileSync(path.join(proc, pid, 'cmdline'), 'utf8').split('\0');
      const main = args.find((a) => /(^|\/)src\/main\.js$/.test(a));
      if (!main) continue;
      const archivo = path.resolve(readlinkSync(path.join(proc, pid, 'cwd')), main);
      const paquete = JSON.parse(readFileSync(path.resolve(path.dirname(archivo), '../../package.json'), 'utf8')) as { name?: string };
      if (paquete.name === 'vox-ai' && !existsSync(path.join(path.dirname(archivo), 'candado.js'))) out.push(Number(pid));
    } catch { /* terminó, o es de otro usuario */ }
  }
  return out;
}
