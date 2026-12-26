/** npm run app -- [--red] [--puerto 4040] [--datos carpeta] [--copiar-biblioteca carpeta] */
import { cpSync, existsSync, mkdirSync, readdirSync, realpathSync } from 'node:fs';
import { homedir, networkInterfaces } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import qrcode from 'qrcode-generator';
import { FakeAmp } from '../fake-amp.js';
import { SLOTS } from '../spec.js';
import { PROJECT_DIR, Store } from '../store.js';
import { Asistente } from './asistente.js';
import { Claude } from './claude.js';
import { bytesEjemplo, sembrar } from './ejemplos.js';
import { Estudio } from './estudio.js';
import { ServidorApp } from './servidor.js';

const salir = (m: string): never => { console.error(m); process.exit(1); };

const { values: o } = (() => {
  try {
    return parseArgs({ options: {
      ampli: { type: 'boolean', default: false }, red: { type: 'boolean', default: false }, puerto: { type: 'string', default: '4040' },
      datos: { type: 'string', default: path.join(PROJECT_DIR, 'data-simulador') }, 'copiar-biblioteca': { type: 'string' },
    } });
  } catch (e) { return salir((e as Error).message); }
})();
if (o.ampli) salir('Esta versión solo funciona con el simulador. Todavía no se conecta a un ampli real, y no se envió nada. Ábrela sin --ampli.');
const puerto = Number(o.puerto);
if (!Number.isInteger(puerto) || puerto < 0 || puerto > 65535) salir('El puerto no es válido.');

// La biblioteca real nunca se usa como carpeta del simulador.
const datos = path.resolve(o.datos);
mkdirSync(datos, { recursive: true });
if (path.basename(realpathSync(datos)) === 'data') salir('El simulador no puede usar una carpeta "data": ahí está la biblioteca real.');
const store = new Store(path.join(datos, 'library'), datos);
if (o['copiar-biblioteca']) {
  mkdirSync(store.libraryDir, { recursive: true });
  for (const f of readdirSync(o['copiar-biblioteca']).filter((x) => x.endsWith('.json'))) {
    const destino = path.join(store.libraryDir, f);
    if (!existsSync(destino)) cpSync(path.join(o['copiar-biblioteca'], f), destino);
  }
}
sembrar(store);

const ampli = new FakeAmp(bytesEjemplo(0), SLOTS.map((_, i) => bytesEjemplo(i)));
const estudio = new Estudio(store, () => { ampli.open++; return ampli; });
const estadoLocal = process.env.XDG_STATE_HOME ?? path.join(homedir(), '.local/state');
const asistente = new Asistente(estudio, new Claude(path.join(estadoLocal, 'vox-ai/asistente'), process.env.VOX_IA_MODELO ? { modelo: process.env.VOX_IA_MODELO } : {}));
const servidor = new ServidorApp(estudio, asistente);

let red: string | undefined;
if (o.red) {
  red = Object.entries(networkInterfaces()).filter(([n]) => !/^(docker|br-|veth|virbr|tun|tap|wg|tailscale)/.test(n)).flatMap(([, d]) => d ?? [])
    .find((d) => d.family === 'IPv4' && !d.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(d.address))?.address;
  if (!red) salir('No encuentro una red local (wifi o cable) para conectar el teléfono.');
}
await estudio.iniciar(4000);
try { await servidor.abrir({ puerto, ...(red ? { red } : {}) }); } catch (e) {
  salir((e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `El puerto ${puerto} está ocupado. ¿Ya está abierta la app? Prueba con --puerto 4041.` : (e as Error).message);
}
void asistente.comprobar();

console.log(`\nSIMULADOR: no hay ningún ampli conectado.\n\nAbre en este PC:  ${servidor.url}`);
if (servidor.urlRed) {
  const enlace = `${servidor.urlRed}/entrar?codigo=${servidor.codigo}`;
  const qr = qrcode(0, 'M');
  qr.addData(enlace);
  qr.make();
  console.log(`\nDesde el teléfono, en la misma red: ${servidor.urlRed}\nCódigo: ${servidor.codigo}\n\n${qr.createASCII(1, 2)}\nQuien tenga este código controla la app. Usa --red solo en una red de confianza.`);
}
console.log('\nPara cerrar: Ctrl+C\n');

let cerrando = false;
const cerrar = async () => {
  if (cerrando) process.exit(1);
  cerrando = true;
  await asistente.cerrar();
  estudio.cerrar();
  await servidor.cerrar();
  process.exit(0);
};
process.on('SIGINT', () => void cerrar());
process.on('SIGTERM', () => void cerrar());
