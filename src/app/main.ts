/** npm run app -- [--red] [--puerto 4040] [--datos carpeta] [--ampli] [--copiar-biblioteca carpeta] */
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { homedir, networkInterfaces } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import qrcode from 'qrcode-generator';
import { servidoresSinCandado, tomarCandado } from '../candado.js';
import { FakeAmp } from '../fake-amp.js';
import { SLOTS } from '../spec.js';
import { PROJECT_DIR, Store } from '../store.js';
import { Asistente } from './asistente.js';
import { bytesEjemplo, sembrar } from './ejemplos.js';
import { Avisos } from './avisos.js';
import { Conexion } from './conexion.js';
import { Dictado } from './dictado.js';
import { Estudio } from './estudio.js';
import type { Registro } from './guardia.js';
import { ConfigIA } from './ia-config.js';
import { Proveedores } from './proveedores.js';
import { ServidorApp } from './servidor.js';

const salir = (m: string): never => { console.error(m); process.exit(1); };

const { values: o } = (() => {
  try {
    return parseArgs({ options: {
      ampli: { type: 'boolean', default: false }, red: { type: 'boolean', default: false }, puerto: { type: 'string', default: '4040' },
      datos: { type: 'string' }, 'copiar-biblioteca': { type: 'string' },
    } });
  } catch (e) { return salir((e as Error).message); }
})();
const puerto = Number(o.puerto);
if (!Number.isInteger(puerto) || puerto < 0 || puerto > 65535) salir('El puerto no es válido.');

const estadoLocal = path.join(process.env.XDG_STATE_HOME ?? path.join(homedir(), '.local/state'), 'vox-ai');
const sello = new Date().toISOString().replace(/[:.]/g, '-');

/** La biblioteca de la persona. En una copia de trabajo de Git, la de la carpeta principal. */
function datosReales(): string {
  try {
    const m = /^gitdir: (.+)\/\.git\/worktrees\/[^/]+\s*$/.exec(readFileSync(path.join(PROJECT_DIR, '.git'), 'utf8'));
    if (m) return path.join(m[1]!, 'data');
  } catch { /* .git es una carpeta, o no hay */ }
  return path.join(PROJECT_DIR, 'data');
}

function simulador(): Estudio {
  // La biblioteca real nunca se usa como carpeta del simulador.
  const datos = path.resolve(o.datos ?? path.join(PROJECT_DIR, 'data-simulador'));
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
  return new Estudio(store, () => { ampli.open++; return ampli; }, 60, { avisos: new Avisos(path.join(datos, 'avisos.json')) });
}

/** Todo lo que sale y llega, para poder revisarlo después. Las respuestas repetidas se resumen. */
function registroMidi(): Registro {
  mkdirSync(estadoLocal, { recursive: true, mode: 0o700 });
  const archivo = path.join(estadoLocal, `midi-${sello}.jsonl`);
  const ultimas = new Map<string, string>();
  let largo = 0;
  console.log(`Registro de mensajes: ${archivo}`);
  return (sentido, m, nota) => {
    const hex = Buffer.from(m).toString('hex');
    const rutina = sentido === 'sale' ? nota.startsWith('leer') : ultimas.get(nota) === hex;
    if (sentido === 'llega') ultimas.set(nota, hex);
    if (rutina && largo > 20e6) return;
    const linea = JSON.stringify({ t: new Date().toISOString(), sentido, nota, ...(rutina && sentido === 'llega' ? { igual: true } : { hex }) }) + '\n';
    largo += linea.length;
    appendFileSync(archivo, linea, { mode: 0o600 });
  };
}

async function ampliReal(): Promise<Estudio> {
  const impedimento = () => {
    const pids = servidoresSinCandado();
    return pids.length ? `Hay un servidor vox-ai anterior abierto (proceso ${pids.join(', ')}), que podría usar el ampli a la vez. Cierra ese Claude Code.` : null;
  };
  const traba = impedimento();
  if (traba) salir(traba);
  try { await tomarCandado(); } catch (e) { salir((e as Error).message); }
  const datos = path.resolve(o.datos ?? datosReales());
  if (!existsSync(datos)) {
    if (o.datos) salir(`No encuentro la biblioteca en ${datos}.`);
    // La primera vez todavía no hay nada guardado.
    mkdirSync(datos, { recursive: true });
    console.log('Biblioteca nueva, vacía.');
  }
  const respaldo = path.join(estadoLocal, 'respaldos', `data-${sello}`);
  mkdirSync(path.dirname(respaldo), { recursive: true, mode: 0o700 });
  cpSync(datos, respaldo, { recursive: true, errorOnExist: true, force: false });
  console.log(`Biblioteca: ${datos}\nRespaldo de la biblioteca: ${respaldo}`);
  const conexion = new Conexion(path.join(estadoLocal, 'conexion.json'));
  return new Estudio(new Store(path.join(datos, 'library'), datos), () => conexion.abrir(), 60, { real: true, conexion, avisos: new Avisos(path.join(estadoLocal, 'avisos.json')), registro: registroMidi(), impedimento });
}

const estudio = o.ampli ? await ampliReal() : simulador();
// Fuera de la biblioteca, que se copia en cada respaldo: aquí puede haber una API key.
const ia = new Proveedores(new ConfigIA(path.join(estadoLocal, 'ia.json'), process.env.VOX_IA_MODELO), path.join(estadoLocal, 'asistente'));
const asistente = new Asistente(estudio, ia, path.join(estudio.store.dataDir, 'asistente.json'));
// Es un programa descargado, no datos de la persona: no entra en los respaldos.
const dictado = new Dictado(path.join(process.env.XDG_DATA_HOME ?? path.join(homedir(), '.local/share'), 'vox-ai', 'dictado'));
const servidor = new ServidorApp(estudio, asistente, ia, dictado);

let red: string | undefined;
if (o.red) {
  red = Object.entries(networkInterfaces()).filter(([n]) => !/^(docker|br-|veth|virbr|tun|tap|wg|tailscale)/.test(n)).flatMap(([, d]) => d ?? [])
    .find((d) => d.family === 'IPv4' && !d.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(d.address))?.address;
  if (!red) salir('No encuentro una red local (wifi o cable) para conectar el teléfono.');
}
try { await estudio.iniciar(4000); } catch (e) { salir((e as Error).message); }
try { await servidor.abrir({ puerto, ...(red ? { red } : {}) }); } catch (e) {
  salir((e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `El puerto ${puerto} está ocupado. ¿Ya está abierta la app? Prueba con --puerto 4041.` : (e as Error).message);
}
void asistente.comprobar();

const inicial = estudio.estado().conexion;
if (!inicial.ok) console.log(`\n${inicial.error ?? 'Sin conexión con el ampli.'} La app se conecta sola cuando aparezca.`);
console.log(`${o.ampli ? `\nAMPLI REAL. ${!inicial.ok ? 'Sin conexión todavía.' : estudio.estado().conexion.soloLectura ? 'En solo lectura hasta que actives los cambios en la página.' : 'Los cambios están activados, porque apagaste ese aviso. El volumen parte bloqueado.'}` : '\nSIMULADOR: no hay ningún ampli conectado.'}\n\nAbre en este PC:  ${servidor.url}`);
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
  dictado.cerrar();
  estudio.cerrar();
  await servidor.cerrar();
  process.exit(0);
};
process.on('SIGINT', () => void cerrar());
process.on('SIGTERM', () => void cerrar());
