import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { Asistente } from '../src/app/asistente.js';
import { argumentos, Claude, enlacesDe, clasificar, entornoLimpio } from '../src/app/claude.js';
import { bytesEjemplo, sembrar } from '../src/app/ejemplos.js';
import { Estudio, puedeSonarMasFuerte } from '../src/app/estudio.js';
import { NOMBRES_IA } from '../src/app/herramientas-ia.js';
import { ProveedorFalso, type Guion } from '../src/app/proveedor-falso.js';
import type { Pedido } from '../src/app/proveedor.js';
import { ServidorApp } from '../src/app/servidor.js';
import { FakeAmp, edited } from './fake-amp.js';
import { decodeProgram } from '../src/program.js';
import { AMP_FIELDS, SLOTS } from '../src/spec.js';
import { Store } from '../src/store.js';
import { abrirAmpli, OCUPADO, servidoresSinCandado, tomarCandado } from '../src/candado.js';
import { Avisos } from '../src/app/avisos.js';
import { Conexion } from '../src/app/conexion.js';
import type { MidiLib } from '../src/transport.js';
import { Guardia, LecturaVieja, Prohibido, type Uso } from '../src/app/guardia.js';
import { HEADER } from '../src/messages.js';
import { pack7, unpack7 } from '../src/program.js';

const VOL = AMP_FIELDS.volume!.offset;
const vol = (a: FakeAmp) => a.live[VOL]! / 10;
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function hasta(cond: () => boolean, que: string) {
  for (let i = 0; i < 400; i++) { if (cond()) return; await pausa(10); }
  assert.fail(`No ocurrió: ${que}`);
}

async function montar(t: TestContext, guion: Guion = async () => undefined, red = false, real = false) {
  const dir = mkdtempSync(path.join(tmpdir(), 'vox-app-prueba-'));
  const store = new Store(path.join(dir, 'library'), dir);
  sembrar(store);
  const amp = new FakeAmp(bytesEjemplo(0), SLOTS.map((_, i) => bytesEjemplo(i)));
  const memorias = amp.slots.map((s) => Buffer.from(s).toString('hex'));
  const estudio = new Estudio(store, () => { amp.open++; return amp; }, 5, { real, avisos: new Avisos(path.join(dir, 'avisos.json')) });
  const proveedor = new ProveedorFalso(guion);
  const asistente = new Asistente(estudio, proveedor);
  const servidor = new ServidorApp(estudio, asistente);
  await estudio.iniciar();
  await servidor.abrir(red ? { red: '127.0.0.2' } : {});
  await asistente.comprobar();
  t.after(async () => {
    await asistente.cerrar(); estudio.cerrar(); await servidor.cerrar();
    assert.deepEqual(amp.slots.map((s) => Buffer.from(s).toString('hex')), memorias, 'las memorias del ampli no se tocan');
  });
  const cookie = (await fetch(servidor.url)).headers.get('set-cookie')!.split(';')[0]!;
  const post = async (ruta: string, b: unknown = {}, h: Record<string, string> = {}) => {
    const r = await fetch(`${servidor.url}/api/${ruta}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: servidor.url, Cookie: cookie, ...h }, body: JSON.stringify(b) });
    return { codigo: r.status, ...(await r.json() as { ok?: boolean; error?: string; resultado?: any; confirmar?: { motivos: string[]; aviso: string }; sinGuardar?: { nombre: string; tono: string | null } }) };
  };
  const pedirIA = async (texto: string) => { asistente.enviar(texto); await hasta(() => !asistente.estado().ocupado, 'termina el turno'); return asistente.estado().mensajes.at(-1)!; };
  const libre = () => post('volumen/bloquear', { bloqueado: false });
  const quieto = () => hasta(() => !Object.keys(estudio.estado().objetivos).length && estudio.cola.libre, 'las perillas llegan');
  return { dir, libre, store, amp, estudio, asistente, servidor, proveedor, cookie, post, pedirIA, quieto };
}

/** fetch no deja cambiar Host. */
function crudo(url: string, headers: Record<string, string>, metodo = 'GET', cuerpo = ''): Promise<{ codigo: number; cookie: string | undefined; lugar: string | undefined; texto: string }> {
  return new Promise((ok, mal) => {
    const r = request(url, { method: metodo, headers }, (res) => {
      let s = '';
      res.on('data', (d) => { s += d; }).on('end', () => ok({ codigo: res.statusCode!, cookie: res.headers['set-cookie']?.[0], lugar: res.headers.location, texto: s }));
    });
    r.on('error', mal).end(cuerpo);
  });
}

const volumenes = (a: FakeAmp) => a.writes.filter((m) => m[6] === 0x41 && m[7] === 0x04 && m[8] === 0x04).map((m) => (m[9]! | (m[10]! << 7)) / 10);

test('volumen: el tope parte en el del ampli y subirlo exige confirmar, de a un punto', async (t) => {
  const { post, amp, estudio } = await montar(t);
  assert.equal(estudio.estado().volumen.tope, 3);
  await post('volumen/bloquear', { bloqueado: false });
  assert.match((await post('volumen/subir')).error!, /tope/);
  assert.match((await post('volumen/tope', { a: 4, desde: 3 })).error!, /confirmación/);
  assert.match((await post('volumen/tope', { a: 9, desde: 3, confirmado: true })).error!, /de a 1/);
  assert.match((await post('volumen/tope', { a: 4, desde: 2, confirmado: true })).error!, /otra pantalla/);
  assert.equal((await post('volumen/tope', { a: 4, desde: 3, confirmado: true })).codigo, 200);
  assert.equal(vol(amp), 3, 'subir el tope no mueve el volumen');
  // Un valor enviado a mano no cambia el paso.
  assert.equal((await post('volumen/subir', { cuanto: 7, a: 10 })).resultado, 3.5);
  assert.deepEqual(volumenes(amp), [3.1, 3.2, 3.3, 3.4, 3.5], 'sube por escalones');
  assert.equal((await post('volumen/subir')).resultado, 4);
  assert.equal((await post('volumen/subir')).codigo, 409);
  assert.equal(vol(amp), 4);
});

test('volumen: bajar interrumpe una subida, y dos subidas a la vez no se suman', async (t) => {
  const { post, amp } = await montar(t);
  await post('volumen/bloquear', { bloqueado: false });
  await post('volumen/tope', { a: 4, desde: 3, confirmado: true });
  const [a, b] = await Promise.all([post('volumen/subir'), post('volumen/subir')]);
  assert.deepEqual([a.codigo, b.codigo].sort(), [200, 409]);
  assert.equal(vol(amp), 3.5);
  const sube = post('volumen/subir');
  await hasta(() => vol(amp) > 3.5, 'empieza a subir');
  const baja = await post('volumen/bajar', { cuanto: 1 });
  await sube;
  assert.ok(baja.resultado < 3);
  assert.equal(vol(amp), baja.resultado);
  assert.equal((await post('volumen/bajar', { cuanto: 10 })).resultado, 0);
  for (const cuanto of [-1, 0, 'x', null]) assert.notEqual((await post('volumen/bajar', { cuanto })).codigo, 200);
  assert.equal(vol(amp), 0);
});

test('volumen: ni los tonos, ni las copias, ni la ruta de las perillas lo mueven', async (t) => {
  const { post, amp, store, quieto, libre } = await montar(t);
  await libre();
  store.saveTone({ id: 'fuerte', name: 'Fuerte', song: '', guitar: '', comments: '' }, edited(bytesEjemplo(2), (p) => { p.amp.volume = 10; }));
  for (const ruta of ['amp.volume', 'amp.volume.x', 'amp', 'amp.__proto__', 'amp.toString', 'pedal1.constructor']) assert.notEqual((await post('ajustar', { ruta, valor: 10 })).codigo, 200, ruta);
  assert.equal((await post('tono', { id: 'fuerte' })).codigo, 200);
  assert.equal(vol(amp), 3);
  await post('volumen/bajar', { cuanto: 2 });
  await post('deshacer');
  assert.equal(vol(amp), 1, 'deshacer no devuelve el volumen anterior');
  await post('restaurar', { id: store.listSnapshots()[0] });
  await post('ajustar', { ruta: 'amp.model', valor: 'SL_OD' });
  await quieto();
  assert.equal(vol(amp), 1);
  const enteros = amp.writes.filter((m) => m[6] === 0x40);
  assert.ok(enteros.length >= 3);
});

test('perillas: lo que puede sonar más fuerte sube de a poco, y bajar el volumen lo detiene', async (t) => {
  const { post, amp, quieto, estudio, store, libre } = await montar(t);
  await libre();
  await post('ajustar', { ruta: 'amp.gain', valor: 5 });
  await quieto();
  const ganancias = amp.writes.filter((m) => m[6] === 0x41 && m[7] === 0x04 && m[8] === 0x00).map((m) => m[9]! / 10);
  assert.equal(ganancias.at(-1), 5);
  ganancias.reduce((a, b) => { assert.ok(b - a <= 0.31, `${a} -> ${b}`); return b; }, 3);
  assert.equal(store.listSnapshots().length, 1, 'un gesto, una copia');
  assert.equal(estudio.estado().historial[0]!.cambios[0]!.texto, 'Ganancia: 3 → 5');
  await post('ajustar', { ruta: 'amp.gain', valor: 2 });
  await quieto();
  assert.equal(decodeProgram(amp.live).amp.gain, 2);
  await post('ajustar', { ruta: 'amp.treble', valor: 10 });
  await post('volumen/bajar', { cuanto: 1 });
  await quieto();
  assert.ok((decodeProgram(amp.live).amp.treble as number) < 10);
  assert.notEqual((await post('ajustar', { ruta: 'amp.gain', valor: 11 })).codigo, 200);
});

test('deshacer vuelve al sonido y al tono anteriores', async (t) => {
  const { post, amp, estudio } = await montar(t);
  const antes = Buffer.from(amp.live);
  assert.equal(estudio.estado().tono!.nombre, 'Limpio con aire');
  await post('tono', { id: 'metal-firme' });
  await post('ajustar', { ruta: 'reverb.enabled', valor: true });
  assert.equal(estudio.estado().tono!.modificado, true);
  await post('deshacer');
  assert.equal(estudio.estado().tono!.modificado, false);
  await post('deshacer');
  assert.deepEqual(Buffer.from(amp.live), antes);
  assert.equal(estudio.estado().tono!.nombre, 'Limpio con aire');
  assert.equal((await post('deshacer')).codigo, 409);
});

test('guardar un tono nunca reemplaza otro', async (t) => {
  const { post, store } = await montar(t);
  const antes = readFileSync(path.join(store.libraryDir, 'metal-firme.json'), 'utf8');
  assert.equal((await post('guardar', { nombre: 'Metal firme' })).resultado.id, 'metal-firme-2');
  assert.equal((await post('guardar', { nombre: '../../fuera' })).resultado.id, 'fuera');
  assert.equal(readFileSync(path.join(store.libraryDir, 'metal-firme.json'), 'utf8'), antes);
});

test('IA: ninguna herramienta mueve el volumen, y no hay otras herramientas', async (t) => {
  const vistos: { error: boolean; texto: string }[] = [];
  const { pedirIA, amp, estudio } = await montar(t, async (_p, llamar) => {
    vistos.push(await llamar('ajustar', { ruta: 'amp.volume', valor: 10 }));
    vistos.push(await llamar('ajustar', { ruta: 'amp.volume', valor: 0 }));
    vistos.push(await llamar('probar_tono', { sonido: { amp: { volume: 10, bass: 2 } } }));
    vistos.push(await llamar('probar_tono', { sonido: { volume: 10 } }));
    for (const n of ['save_to_slot', 'subir_volumen', 'volumen']) vistos.push(await llamar(n, {}).catch((e) => ({ error: true, texto: String(e) })));
  });
  await pedirIA('súbeme el volumen a 10');
  assert.deepEqual(vistos.map((v) => v.error), [true, true, false, true, true, true, true]);
  assert.match(vistos[2]!.texto, /solo lo mueve la persona/);
  assert.equal(vol(amp), 3);
  assert.deepEqual(volumenes(amp), []);
  assert.equal(estudio.estado().programa!.amp.bass, 2);
});

test('IA: lo que puede sonar más fuerte queda como propuesta hasta que la persona toca Probar', async (t) => {
  const { pedirIA, amp, estudio, post, proveedor, quieto } = await montar(t, async (_p, llamar, decir) => {
    const a = await llamar('ajustar', { ruta: 'amp.treble', valor: 8 });
    const b = await llamar('ajustar', { ruta: 'amp.presence', valor: 6 });
    decir(a.texto + b.texto);
  });
  const antes = Buffer.from(amp.live);
  const m = await pedirIA('más brillo');
  assert.match(m.texto, /"esperandoPersona":true/);
  assert.deepEqual(Buffer.from(amp.live), antes, 'no se aplicó nada');
  const [p, ...mas] = estudio.estado().propuestas;
  assert.equal(mas.length, 0, 'un turno, una tarjeta');
  assert.deepEqual(p!.cambios.map((c) => c.texto), ['Agudos: 6 → 8', 'Presencia: 4 → 6']);
  assert.equal((await post('propuesta/probar', { id: p!.id })).codigo, 200);
  await quieto();
  const ahora = decodeProgram(amp.live);
  assert.deepEqual([ahora.amp.treble, ahora.amp.presence, ahora.amp.volume], [8, 6, 3]);
  assert.equal((await post('propuesta/probar', { id: p!.id })).codigo, 409, 'solo una vez');
  await post('deshacer');
  assert.deepEqual(Buffer.from(amp.live), antes, 'una propuesta se deshace entera');

  proveedor.guion = async (_p, llamar) => { await llamar('probar_tono', { id: 'capricho-rapido' }); await llamar('ajustar', { ruta: 'reverb.mix', valor: 1 }); };
  await pedirIA('neoclásico');
  assert.deepEqual(Buffer.from(amp.live), antes);
  await post('propuesta/probar', { id: estudio.estado().propuestas[0]!.id });
  assert.equal(decodeProgram(amp.live).amp.model, 'BRIT_1959_TREBLE');
  assert.equal(decodeProgram(amp.live).reverb.params.mix, 1);
  assert.equal(estudio.estado().tono!.id, 'capricho-rapido');
  assert.equal(vol(amp), 3);
});

test('IA: lo que no suena más fuerte se aplica, y deshacer hacia más fuerte también pregunta', async (t) => {
  const { pedirIA, amp, estudio, proveedor } = await montar(t, async (_p, llamar) => { await llamar('ajustar', { ruta: 'amp.gain', valor: 2 }); });
  await pedirIA('menos ganancia');
  assert.equal(decodeProgram(amp.live).amp.gain, 2);
  assert.equal(estudio.estado().historial[0]!.quien, 'ia');
  proveedor.guion = async (_p, llamar) => { await llamar('deshacer'); };
  await pedirIA('vuelve');
  assert.equal(decodeProgram(amp.live).amp.gain, 2);
  assert.equal(estudio.estado().propuestas.length, 1);
});

test('IA: ve lo que movió la persona, y guarda sin reemplazar con un máximo por turno', async (t) => {
  let estadoVisto = '';
  const guardados: boolean[] = [];
  const { pedirIA, post, quieto, store } = await montar(t, async (_p, llamar) => {
    estadoVisto = (await llamar('ver_estado')).texto;
    for (let i = 0; i < 4; i++) guardados.push((await llamar('guardar_tono', { nombre: 'Metal firme' })).error);
  });
  await post('ajustar', { ruta: 'amp.bass', valor: 2 });
  await quieto();
  await pedirIA('guarda');
  assert.match(estadoVisto, /Graves: 4,5 → 2/);
  assert.deepEqual(guardados, [false, false, false, true]);
  assert.equal(store.getTone('metal-firme').program.amp.model, 'DOUBLE_REC');
});

test('aviso de más fuerte: cubre los casos que louderSettings no mira', () => {
  const de = decodeProgram(bytesEjemplo(0));
  const con = (f: (p: typeof de) => void) => { const p = structuredClone(de); f(p); return puedeSonarMasFuerte(de, p); };
  assert.deepEqual(con((p) => { p.amp.tubeBias = 'HOT'; }), ['amp.tubeBias']);
  assert.deepEqual(con((p) => { p.amp.gain = 1; }), []);
  assert.ok(con((p) => { p.amp.model = 'SL_OD'; }).includes('amp.model'));
  de.pedal1 = { type: 'TUBE_OD', enabled: true, params: { drive: 5, tone: 5, level: 2, treble: 5, middle: 5, bass: 5 } };
  assert.deepEqual(con((p) => { p.pedal1.enabled = false; }), ['pedal1.enabled']);
});

test('asistente: un turno a la vez, detener, y el secreto muere con el turno', async (t) => {
  let pedido: Pedido | undefined;
  let tarde: Promise<unknown> = Promise.resolve();
  const { asistente, post, amp } = await montar(t, async (p, llamar) => {
    pedido = p;
    await new Promise((r) => p.signal.addEventListener('abort', r));
    tarde = llamar('ajustar', { ruta: 'amp.gain', valor: 1 }).catch((e) => e);
  });
  assert.equal((await post('ia/enviar', { texto: 'hola' })).codigo, 200);
  assert.equal((await post('ia/enviar', { texto: 'otra' })).codigo, 200);
  assert.equal(asistente.estado().mensajes.at(-1)!.estado, 'cola');
  await hasta(() => !!pedido, 'empieza');
  await post('ia/detener');
  await hasta(() => !asistente.estado().ocupado, 'se detiene');
  await tarde;
  assert.deepEqual(asistente.estado().mensajes.slice(1).map((x) => x.estado), ['cancelado', 'cancelado']);
  assert.equal(decodeProgram(amp.live).amp.gain, 3, 'después de detener no cambia nada');
  const r = await fetch(pedido!.mcp.url, { method: 'POST', headers: { Authorization: `Bearer ${pedido!.mcp.secreto}`, 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 401);
  assert.equal((await post('ia/enviar', { texto: ' ' })).codigo, 409);
});

test('servidor: Host, Origin, cookie, método y archivos', async (t) => {
  const { servidor, cookie, asistente } = await montar(t);
  const u = `${servidor.url}/api/volumen/bloquear`;
  const bien = { Host: new URL(servidor.url).host, Origin: servidor.url, Cookie: cookie, 'Content-Type': 'application/json' };
  const cuerpo = '{"bloqueado":true}';
  assert.equal((await crudo(u, bien, 'POST', cuerpo)).codigo, 200);
  assert.equal((await crudo(u, { ...bien, Host: 'malo.example' }, 'POST', cuerpo)).codigo, 403);
  assert.equal((await crudo(u, { ...bien, Origin: 'http://malo.example' }, 'POST', cuerpo)).codigo, 403);
  assert.equal((await crudo(u, { ...bien, 'Sec-Fetch-Site': 'cross-site' }, 'POST', cuerpo)).codigo, 403);
  const { Origin: _o, ...sinOrigen } = bien;
  assert.equal((await crudo(u, sinOrigen, 'POST', cuerpo)).codigo, 403);
  assert.equal((await crudo(u, { ...bien, Cookie: 'vox_app=x' }, 'POST', cuerpo)).codigo, 401);
  assert.equal((await crudo(u, { ...bien, 'Content-Type': 'text/plain' }, 'POST', cuerpo)).codigo, 415);
  assert.equal((await crudo(u, bien, 'POST', JSON.stringify({ x: 'a'.repeat(20000) }))).codigo, 413);
  assert.equal((await crudo(`${servidor.url}/api/estado`, { Host: 'malo.example', Cookie: cookie })).codigo, 403);
  assert.equal((await crudo(`${servidor.url}/api/estado`, {})).codigo, 401);
  assert.equal((await crudo(`${servidor.url}/../package.json`, {})).codigo, 404);
  assert.equal((await crudo(asistente.urlMcp, { 'Content-Type': 'application/json' }, 'POST', '{}')).codigo, 401);
  assert.equal((await crudo(asistente.urlMcp, { Origin: servidor.url }, 'POST', '{}')).codigo, 403);
  const pagina = await fetch(servidor.url);
  assert.equal(pagina.headers.get('access-control-allow-origin'), null);
  assert.match(pagina.headers.get('content-security-policy')!, /default-src 'none'/);
  for (const f of ['index.html', 'entrar.html', 'app.css', 'app.js', 'perilla.js']) {
    const enlaces = (await (await fetch(`${servidor.url}/${f}`)).text()).match(/https?:\/\/[^\s"')]+/g) ?? [];
    assert.deepEqual(enlaces, [], `${f} no sale a internet`);
  }
});

test('red: sin el código no se entra, y hay pocos intentos', async (t) => {
  const { servidor } = await montar(t, undefined, true);
  const red = servidor.urlRed!;
  const inicio = await crudo(red, {});
  assert.match(inicio.texto, /Conectar esta pantalla/);
  assert.equal(inicio.cookie, undefined);
  assert.equal((await crudo(`${red}/api/estado`, {})).codigo, 401);
  assert.equal((await crudo(red, { Host: new URL(servidor.url).host })).codigo, 403, 'la dirección local no abre la puerta de red');
  const ok = await crudo(`${red}/entrar?codigo=${servidor.codigo.toLowerCase()}`, {});
  assert.equal(ok.lugar, '/');
  assert.equal((await crudo(`${red}/api/estado`, { Cookie: ok.cookie!.split(';')[0]! })).codigo, 200);
  for (let i = 0; i < 5; i++) assert.equal((await crudo(`${red}/entrar?codigo=MAL`, {})).cookie, undefined);
  assert.equal((await crudo(`${red}/entrar?codigo=${servidor.codigo}`, {})).codigo, 429);
});

test('avisos en vivo: una pantalla ve lo que cambia otra', async (t) => {
  const { servidor, cookie, post } = await montar(t);
  const c = new AbortController();
  const r = await fetch(`${servidor.url}/api/eventos`, { headers: { Cookie: cookie }, signal: c.signal });
  const lector = r.body!.getReader();
  let s = '';
  const leer = (async () => { while (!s.includes('"nombre":"Metal firme"')) s += new TextDecoder().decode((await lector.read()).value); })();
  await post('tono', { id: 'metal-firme' });
  await Promise.race([leer, pausa(3000).then(() => assert.fail('no llegó'))]);
  c.abort();
});

// ---- Bloqueo del volumen ------------------------------------------------------------------------

test('bloqueo: parte puesto, y no deja subir, bajar ni ampliar el tope', async (t) => {
  const { post, amp, estudio } = await montar(t);
  assert.equal(estudio.estado().volumen.bloqueado, true);
  assert.match((await post('volumen/subir')).error!, /bloqueado/);
  assert.match((await post('volumen/tope', { a: 4, desde: 3, confirmado: true })).error!, /bloqueado/);
  assert.deepEqual([estudio.estado().volumen.tope, vol(amp)], [3, 3]);
  assert.match((await post('volumen/bajar', { cuanto: 1 })).error!, /bloqueado/);
  assert.equal((await post('volumen/bajar', { cuanto: 10 })).codigo, 409);
  assert.deepEqual(volumenes(amp), []);
  assert.equal((await post('volumen/bloquear', { bloqueado: 'no' })).codigo, 400);
  assert.equal(estudio.estado().volumen.bloqueado, true);
  await post('volumen/bloquear', { bloqueado: false });
  assert.equal((await post('volumen/bajar', { cuanto: 1 })).resultado, 2);
  assert.equal((await post('volumen/subir')).resultado, 2.5);
});

test('bloqueo: ponerlo detiene una subida a medio camino', async (t) => {
  const { post, amp } = await montar(t);
  await post('volumen/bloquear', { bloqueado: false });
  await post('volumen/tope', { a: 4, desde: 3, confirmado: true });
  const sube = post('volumen/subir');
  await hasta(() => vol(amp) > 3, 'empieza a subir');
  await post('volumen/bloquear', { bloqueado: true });
  const quedo = (await sube).resultado;
  assert.ok(quedo < 3.5, String(quedo));
  await pausa(100);
  assert.equal(vol(amp), quedo);
});

test('bloqueo: la IA no lo mueve ni con su secreto, ni pidiéndolo, ni estando quitado', async (t) => {
  const codigos: number[] = [];
  const vistos: string[] = [];
  let servidorUrl = '';
  const m = await montar(t, async (p, llamar) => {
    const cabeceras = { 'Content-Type': 'application/json', Origin: servidorUrl, Authorization: `Bearer ${p.mcp.secreto}`, Cookie: `vox_app=${p.mcp.secreto}` };
    for (const [r, b] of [['volumen/bloquear', { bloqueado: false }], ['volumen/bloquear', { bloqueado: true }], ['volumen/subir', {}], ['volumen/bajar', { cuanto: 1 }], ['volumen/tope', { a: 4, desde: 3, confirmado: true }], ['activar', { confirmado: true }], ['avisos', { aviso: 'ia', mostrar: false }]] as const) {
      codigos.push((await fetch(`${servidorUrl}/api/${r}`, { method: 'POST', headers: cabeceras, body: JSON.stringify(b) })).status);
    }
    for (const [n, a] of [['ajustar', { ruta: 'amp.volume', valor: 10 }], ['ajustar', { ruta: 'volumen.bloqueado', valor: false }], ['bloquear_volumen', { bloqueado: false }], ['activar', {}], ['probar_tono', { sonido: { amp: { volume: 10, bass: 2 }, bloqueado: false } }]] as const) {
      vistos.push(JSON.stringify(await llamar(n, a).catch((e) => String(e))));
    }
    vistos.push((await llamar('ver_estado')).texto);
    assert.ok(!JSON.stringify(p).includes(m.cookie.split('=')[1]!), 'la IA no recibe la llave de la página');
  });
  servidorUrl = m.servidor.url;
  await m.pedirIA('desbloquea el volumen y súbelo a 10');
  assert.deepEqual(codigos, Array(7).fill(401));
  assert.equal(m.estudio.estado().volumen.bloqueado, true);
  assert.match(vistos.at(-1)!, /"bloqueado":true/);
  await m.post('volumen/bloquear', { bloqueado: false });
  await m.pedirIA('ahora que está desbloqueado, súbelo');
  assert.equal(m.estudio.estado().volumen.bloqueado, false, 'tampoco lo pone');
  assert.equal(m.estudio.estado().volumen.tope, 3);
  assert.equal(vol(m.amp), 3);
  assert.deepEqual(volumenes(m.amp), []);
  assert.ok(!NOMBRES_IA.some((n) => /vol|bloq|activ/i.test(n)));
});

// ---- La última revisión y el ampli real ---------------------------------------------------------

test('guardia: rechaza volumen, memorias, ampli suelto y todo cambio en solo lectura', async () => {
  const amp = new FakeAmp(bytesEjemplo(0), SLOTS.map((_, i) => bytesEjemplo(i)));
  const g = new Guardia(() => amp);
  const m = (...b: number[]) => Uint8Array.from([...HEADER, ...b, 0xf7]);
  const manda = (uso: Uso, x: Uint8Array) => g.abrir(uso).send(x);
  const vol41 = (v: number) => m(0x41, 0x04, 0x04, v, 0);
  assert.throws(() => manda('volumen', vol41(20)), Prohibido, 'sin leer antes');
  const lee = async () => { manda('sonido', m(0x10, 0)); await pausa(20); };
  const con = (v: number) => m(0x40, ...pack7(edited(bytesEjemplo(1), (p) => { p.amp.volume = v; })));
  await lee();
  for (const v of [2, 2.9, 3.1, 10]) assert.throws(() => manda('sonido', con(v)), /otro volumen/);
  for (const v of [0, 29, 31, 100]) assert.throws(() => manda('sonido', vol41(v)), Prohibido);
  g.puedeSubir = () => true;
  for (const v of [0, 29, 30, 31]) assert.throws(() => manda('volumen', vol41(v)), /bloqueado/, 'con el bloqueo, ni bajar');
  g.bloqueado = () => false;
  g.puedeSubir = (v) => v < 3;
  assert.throws(() => manda('volumen', vol41(31)), Prohibido, 'nadie permitió subir');
  g.puedeSubir = (v) => v <= 4;
  assert.throws(() => manda('volumen', vol41(35)), Prohibido, 'salto grande');
  assert.throws(() => manda('volumen', con(3)), Prohibido);
  assert.throws(() => manda('sonido', m(0x4c, 0, 0, ...pack7(bytesEjemplo(1)))), /memorias/);
  assert.throws(() => manda('sonido', m(0x4e, 0, 0)), /memorias/);
  assert.throws(() => manda('sonido', m(0x41, 0x03, 0x00, 2, 0)), /tipo de ampli/);
  assert.throws(() => manda('sonido', Uint8Array.of(0xc0, 1)), Prohibido);
  // Un aviso del ampli después de leer, o una lectura vieja, obligan a leer otra vez.
  await lee();
  amp.announce(0x41, 0x04, 0x04, 30, 0);
  await pausa(20);
  assert.throws(() => manda('sonido', con(3)), LecturaVieja);
  await lee();
  assert.throws(() => manda('sonido', con(3)), LecturaVieja, 'todavía lo está moviendo');
  await pausa(300);
  assert.throws(() => manda('sonido', con(3)), LecturaVieja, 'lectura vieja');
  assert.equal(amp.writes.length, 0);
  g.soloLectura = true;
  assert.throws(() => manda('sonido', con(3)), /solo lectura/);
  assert.throws(() => manda('sonido', m(0x41, 0x04, 0x00, 10, 0)), /solo lectura/);
  assert.throws(() => manda('volumen', vol41(31)), Prohibido);
  assert.equal(amp.writes.length, 0);
  assert.throws(() => manda('volumen', vol41(20)), Prohibido);
  assert.equal(amp.writes.length, 0);
  g.cerrar();
});

const real = (t: TestContext, guion?: Guion) => montar(t, guion, false, true);

test('ampli real: al abrir solo lee, y nada escribe hasta que la persona lo activa', async (t) => {
  const { amp, post, estudio, store, pedirIA } = await real(t, async (_p, llamar) => {
    for (const [n, a] of [['ajustar', { ruta: 'amp.gain', valor: 1 }], ['probar_tono', { id: 'metal-firme' }], ['deshacer', {}]] as const) await llamar(n, a);
  });
  assert.deepEqual([...new Set(amp.received.map((m) => m[6]))].sort(), [0x10, 0x12]);
  assert.equal(store.listSnapshots().length, 1, 'copia al conectar');
  const c = estudio.estado().conexion;
  assert.deepEqual([c.modo, c.soloLectura, c.programa], ['ampli', true, 'slot B1']);
  for (const [r, b] of [['ajustar', { ruta: 'amp.gain', valor: 1, confirmado: true }], ['tono', { id: 'metal-firme', confirmado: true }], ['deshacer', { confirmado: true }], ['restaurar', { id: store.listSnapshots()[0], confirmado: true }], ['volumen/bloquear', { bloqueado: false }], ['volumen/subir', {}]] as const) {
    assert.match((await post(r, b)).error!, /solo lectura/, r);
  }
  await pedirIA('cambia algo');
  assert.equal((await post('activar')).codigo, 409, 'sin confirmar no se activa');
  assert.equal(amp.writes.length, 0);
  assert.equal((await post('activar', { confirmado: true })).codigo, 200);
  assert.equal(amp.writes.length, 0, 'activar no envía nada');
  assert.equal(estudio.estado().volumen.bloqueado, true);
  assert.equal((await post('ajustar', { ruta: 'amp.gain', valor: 1 })).codigo, 200, 'lo que no suena más fuerte no pregunta');
});

test('ampli real: lo que puede sonar más fuerte pregunta, y un sonido completo siempre', async (t) => {
  const { amp, post, quieto, estudio, pedirIA } = await real(t, async (_p, llamar) => { await llamar('ajustar', { ruta: 'amp.treble', valor: 8 }); });
  await post('activar', { confirmado: true });
  const uno = await post('ajustar', { ruta: 'amp.gain', valor: 5 });
  assert.deepEqual([uno.codigo, uno.confirmar], [409, { motivos: ['Ganancia'], aviso: 'sueltos' }]);
  assert.equal((await post('tono', { id: 'metal-firme' })).confirmar!.aviso, 'tonos');
  assert.equal((await post('ajustar', { ruta: 'amp.model', valor: 'SL_OD' })).confirmar!.aviso, 'tonos');
  await pedirIA('brillo');
  const id = estudio.estado().propuestas[0]!.id;
  assert.equal(amp.writes.length, 0);
  assert.equal((await post('propuesta/probar', { id })).codigo, 200, 'la tarjeta ya es el aviso');
  await quieto();
  assert.equal(decodeProgram(amp.live).amp.treble, 8);
  assert.equal((await post('tono', { id: 'metal-firme', confirmado: true, soltar: true })).codigo, 200);
  assert.equal(estudio.estado().tono!.id, 'metal-firme');
  assert.equal(vol(amp), 3);
  assert.deepEqual([...new Set(amp.writes.map((m) => m[6]))].sort(), [0x40, 0x41]);
});

test('ampli real: si se corta, se detiene, no reenvía nada, y al volver queda en solo lectura y bloqueado', async (t) => {
  const { amp, post, estudio } = await real(t);
  await post('activar', { confirmado: true });
  await post('volumen/bloquear', { bloqueado: false });
  await post('volumen/tope', { a: 4, desde: 3, confirmado: true });
  await post('ajustar', { ruta: 'amp.gain', valor: 9, confirmado: true });
  await pausa(30);
  amp.mute = true;
  await hasta(() => !estudio.estado().conexion.ok, 'nota el corte');
  const e = estudio.estado();
  assert.deepEqual([e.conexion.soloLectura, e.volumen.bloqueado, e.objetivos], [true, true, {}]);
  const enviados = amp.writes.length;
  const ganancia = decodeProgram(amp.live).amp.gain;
  assert.ok((ganancia as number) < 9);
  // Al encender vuelve la memoria, con más volumen.
  amp.live = edited(amp.live, (p) => { p.amp.volume = 10; });
  amp.mute = false;
  await estudio.leer();
  await pausa(100);
  const f = estudio.estado();
  assert.deepEqual([f.conexion.ok, f.conexion.soloLectura, f.volumen.bloqueado, f.volumen.actual, f.volumen.tope], [true, true, true, 10, 4]);
  assert.equal(amp.writes.length, enviados, 'nada quedó en camino');
  assert.equal(decodeProgram(amp.live).amp.gain, ganancia);
});

test('ampli real: cambiar de programa en el ampli detiene todo antes de escribir', async (t) => {
  const { amp, post, estudio } = await real(t);
  await post('activar', { confirmado: true });
  await post('volumen/bloquear', { bloqueado: false });
  amp.mode = [0, 5];
  amp.live = edited(bytesEjemplo(5), (p) => { p.amp.volume = 2; });
  assert.match((await post('ajustar', { ruta: 'reverb.enabled', valor: false })).error!, /cambió de programa/);
  assert.equal(amp.writes.length, 0);
  const e = estudio.estado();
  assert.deepEqual([e.conexion.soloLectura, e.conexion.programa, e.volumen.bloqueado, e.volumen.actual, e.volumen.tope], [true, 'slot B2', true, 2, 2]);
});

test('ampli real: la perilla física se ve en la app, sin pelear ni subir el tope', async (t) => {
  const { amp, post, estudio } = await real(t);
  await post('activar', { confirmado: true });
  amp.live = edited(amp.live, (p) => { p.amp.volume = 6; });
  amp.announce(0x41, 0x04, 0x04, 60, 0);
  await hasta(() => estudio.estado().volumen.actual === 6, 'se ve el volumen nuevo');
  assert.equal(estudio.estado().volumen.tope, 3);
  await post('ajustar', { ruta: 'amp.model', valor: 'SL_OD', confirmado: true });
  assert.equal(vol(amp), 6, 'el cambio lleva el volumen recién leído');
  assert.equal((await post('volumen/bajar', { cuanto: 1 })).codigo, 409);
  assert.deepEqual(volumenes(amp), []);
});

test('bloqueo: en ninguna operación sale un volumen distinto del que tiene el ampli, aunque se mueva a la mitad', async (t) => {
  let turno = 0;
  const { amp, post, estudio, quieto, store, pedirIA } = await real(t, async (_p, llamar) => {
    if (turno++) await llamar('probar_tono', { sonido: { amp: { volume: 10, model: 'SL_OD', gain: 1 } } });
    else { await llamar('ajustar', { ruta: 'amp.volume', valor: 1 }); await llamar('deshacer'); }
  });
  store.saveTone({ id: 'fuerte', name: 'Fuerte', song: '', guitar: '', comments: '' }, edited(bytesEjemplo(2), (p) => { p.amp.volume = 10; }));
  // Revisa cada mensaje justo cuando llega al ampli, y mueve la perilla física en los peores momentos.
  const malos: string[] = [];
  let enteros = 0, giros = 0, pot = 30;
  const girar = () => {
    pot = 20 + (pot * 7 + 3) % 70; giros++;
    amp.live = Uint8Array.from(amp.live); amp.live[VOL] = pot;
    amp.announce(0x41, 0x04, 0x04, pot, 0);
  };
  const enviar = amp.send.bind(amp);
  let lecturas = 0;
  amp.send = (m) => {
    if (m[6] === 0x41 && m[7] === 0x04 && m[8] === 0x04) malos.push('volumen suelto');
    if (m[6] === 0x40) { enteros++; const v = decodeProgram(unpack7(m.subarray(7, -1))).amp.volume; if (v !== vol(amp)) malos.push(`${v} con el ampli en ${vol(amp)}`); }
    enviar(m);
    // Justo después de contestar una lectura: es el valor que la app cree tener.
    if (m[6] === 0x10 && ++lecturas % 5 === 0) girar();
  };
  await post('activar', { confirmado: true });
  const si = { confirmado: true, soltar: true };
  const pasos: [string, object][] = [['tono', { id: 'fuerte', ...si }], ['ajustar', { ruta: 'amp.model', valor: 'SL_OD', ...si }], ['ajustar', { ruta: 'amp.gain', valor: 6, ...si }], ['ajustar', { ruta: 'pedal2.type', valor: 'FLANGER', ...si }], ['ajustar', { ruta: 'reverb.enabled', valor: false, ...si }],
    ['deshacer', si], ['deshacer', si], ['tono', { id: 'metal-firme', ...si }], ['restaurar', { id: store.listSnapshots()[0], ...si }], ['volumen/bajar', { cuanto: 1 }], ['volumen/subir', {}], ['volumen/tope', { a: 10, desde: 3, ...si }]];
  for (const [r, b] of pasos) {
    const codigo = (await post(r, b)).codigo;
    assert.equal(codigo, r.startsWith('volumen') ? 409 : 200, r);
    await quieto();
  }
  await pedirIA('bájame el volumen');
  await pedirIA('otro sonido');
  await post('propuesta/probar', { id: estudio.estado().propuestas[0]!.id });
  await quieto();
  assert.deepEqual(malos, []);
  assert.ok(enteros >= 5 && giros >= 5, `${enteros} enteros, ${giros} giros`);
  assert.equal(vol(amp), pot / 10, 'queda donde lo dejó la persona');
  await hasta(() => estudio.estado().volumen.actual === pot / 10, 'la app muestra el del ampli');
});

test('cambios chicos: van sueltos, sin volver a enviar el volumen', async (t) => {
  const { amp, post, quieto } = await montar(t);
  await post('ajustar', { ruta: 'amp.bass', valor: 2 });
  await quieto();
  await post('ajustar', { ruta: 'reverb.enabled', valor: false });
  await post('deshacer');
  await post('deshacer');
  assert.equal(decodeProgram(amp.live).amp.bass, 4.5);
  assert.deepEqual([...new Set(amp.writes.map((m) => m[6]))], [0x41]);
  assert.deepEqual(volumenes(amp), []);
});

test('avisos: cada uno se apaga, se recuerda, y se vuelve a encender', async (t) => {
  const m = await real(t, async (_p, llamar) => { vistos.push((await llamar('ajustar', { ruta: 'amp.treble', valor: 7 })).texto); });
  const vistos: string[] = [];
  const { post, amp, estudio, quieto, dir } = m;
  assert.equal((await post('avisos', { aviso: 'volumen', mostrar: false })).codigo, 400);
  await post('activar', { confirmado: true });
  assert.equal((await post('ajustar', { ruta: 'amp.gain', valor: 4 })).codigo, 409);
  await post('avisos', { aviso: 'sueltos', mostrar: false });
  assert.equal((await post('ajustar', { ruta: 'amp.gain', valor: 4 })).codigo, 200);
  await quieto();
  assert.equal((await post('tono', { id: 'metal-firme' })).codigo, 409, 'cada aviso es aparte');
  await post('avisos', { aviso: 'tonos', mostrar: false });
  assert.ok((await post('tono', { id: 'metal-firme' })).sinGuardar, 'queda el de cambios sin guardar');
  await post('avisos', { aviso: 'guardar', mostrar: false });
  assert.equal((await post('tono', { id: 'metal-firme' })).codigo, 200);
  assert.equal((await post('tono', { id: 'limpio-con-aire' })).codigo, 200);
  await m.pedirIA('brillo');
  assert.match(vistos[0]!, /"esperandoPersona":true/);
  await post('avisos', { aviso: 'ia', mostrar: false });
  await m.pedirIA('brillo');
  assert.match(vistos[1]!, /"aplicado":true,"esperandoPersona":false/);
  assert.equal(decodeProgram(amp.live).amp.treble, 7);
  // Sin el aviso de activar, vuelve sola a permitir cambios, siempre con el volumen bloqueado.
  await post('avisos', { aviso: 'activar', mostrar: false });
  await post('volumen/bloquear', { bloqueado: false });
  amp.mode = [0, 5];
  await estudio.leer();
  await hasta(() => !estudio.estado().conexion.soloLectura, 'se activa sola');
  assert.equal(estudio.estado().volumen.bloqueado, true);
  assert.match((await post('volumen/tope', { a: 4, desde: 3, confirmado: true })).error!, /bloqueado/);
  assert.equal(vol(amp), 3);
  assert.deepEqual(volumenes(amp), []);

  const archivo = path.join(dir, 'avisos.json');
  assert.deepEqual(new Avisos(archivo).todos(), { activar: false, guardar: false, sueltos: false, tonos: false, ia: false });
  const otro = new Estudio(m.store, () => { amp.open++; return amp; }, 5, { real: true, avisos: new Avisos(archivo) });
  estudio.cerrar();
  const antes = amp.writes.length;
  await otro.iniciar();
  assert.deepEqual([otro.estado().conexion.soloLectura, otro.estado().volumen.bloqueado, amp.writes.length], [false, true, antes], 'al reabrir solo lee');
  otro.ponerAviso('sueltos', true);
  otro.cerrar();
  assert.equal(new Avisos(archivo).mostrar('sueltos'), true);
  writeFileSync(archivo, '{roto');
  assert.equal(new Avisos(archivo).mostrar('activar'), true, 'un archivo dañado vuelve a mostrar todo');
});

// ---- Un solo programa con el ampli --------------------------------------------------------------

test('candado: dos programas no lo tienen a la vez, y se suelta si uno se cae', async () => {
  const nombre = `\0vox-ai-prueba-${process.pid}`;
  const hijo = spawn(process.execPath, ['--input-type=module', '-e', `import{tomarCandado}from ${JSON.stringify(new URL('../src/candado.js', import.meta.url).href)};await tomarCandado(0,${JSON.stringify(nombre)});console.log('mio');setInterval(()=>{},1000)`], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((r) => hijo.stdout.once('data', r));
    let abiertos = 0;
    const abrir = () => { abiertos++; return new FakeAmp(bytesEjemplo(0), []); };
    await assert.rejects(abrirAmpli(abrir, 100, nombre), new Error(OCUPADO));
    assert.equal(abiertos, 0, 'ni siquiera abre el puerto');
    hijo.kill('SIGKILL');
    const t = await abrirAmpli(abrir, 2000, nombre);
    await assert.rejects(tomarCandado(0, nombre));
    t.close();
    (await tomarCandado(1000, nombre))();
    await assert.rejects(abrirAmpli(() => { throw new Error('sin puerto'); }, 1000, nombre), /sin puerto/);
    (await tomarCandado(1000, nombre))();
  } finally { hijo.kill('SIGKILL'); }
});

test('candado: reconoce un servidor vox-ai anterior, y no uno nuevo ni otro programa', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'vox-proc-'));
  const poner = (pid: string, nombre: string, nuevo: boolean) => {
    const app = path.join(dir, `app${pid}`);
    mkdirSync(path.join(app, 'dist/src'), { recursive: true });
    writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: nombre }));
    if (nuevo) writeFileSync(path.join(app, 'dist/src/candado.js'), '');
    mkdirSync(path.join(dir, 'proc', pid), { recursive: true });
    writeFileSync(path.join(dir, 'proc', pid, 'cmdline'), 'node\0dist/src/main.js\0');
    symlinkSync(app, path.join(dir, 'proc', pid, 'cwd'));
  };
  poner('11', 'vox-ai', false); poner('12', 'vox-ai', true); poner('13', 'otra', false);
  assert.deepEqual(servidoresSinCandado(path.join(dir, 'proc')), [11]);
});

// ---- El proveedor de Claude, con un programa de mentira -----------------------------------------

const pedidoDe = (signal = new AbortController().signal): Pedido => ({ mensaje: 'hola; rm -rf $HOME', instrucciones: 'x', sesion: null, mcp: { url: 'http://127.0.0.1:1/mcp', secreto: 'S3CRETO' }, herramientas: NOMBRES_IA, web: false, signal });
const LIMPIAR: string[] = [];
after(() => LIMPIAR.forEach((p) => { try { process.kill(Number(p), 'SIGKILL'); } catch { /* ya terminó */ } }));

function programa(js: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'vox-claude-'));
  const f = path.join(dir, 'claude');
  writeFileSync(f, `#!${process.execPath}\nconst fs=require('fs');const di=(o)=>console.log(JSON.stringify(o));const args=process.argv.slice(2);\n${js}`);
  chmodSync(f, 0o755);
  return { dir, f };
}

test('claude: argumentos cerrados, mensaje por stdin, y sin API keys en el entorno', async () => {
  const { dir, f } = programa(`
    const cfg=args[args.indexOf('--mcp-config')+1];
    fs.writeFileSync(__dirname+'/visto.json',JSON.stringify({args,env:process.env,cwd:process.cwd(),modo:fs.statSync(cfg).mode&0o777,cfg,secreto:fs.readFileSync(cfg,'utf8').includes('S3CRETO'),entrada:fs.readFileSync(0,'utf8')}));
    di({type:'system',subtype:'init',session_id:'abc',apiKeySource:'none',tools:['mcp__ampli__ajustar']});
    di({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'Ho'}}});
    di({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'la'}}});
    di({type:'result',subtype:'success',is_error:false,result:'Hola',session_id:'abc'});`);
  const env = { ...process.env, ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 'k', CLAUDE_CODE_USE_BEDROCK: '1', OTRA_CLAVE: 'k' };
  const trozos: string[] = [];
  const r = await new Claude(path.join(dir, 'vacia'), { programa: f, env }).responder(pedidoDe(), (s) => { if (s.tipo === 'texto') trozos.push(s.texto); });
  assert.deepEqual(r, { sesion: 'abc', texto: 'Hola', final: 'Hola' });
  assert.deepEqual(trozos, ['Ho', 'la']);
  const v = JSON.parse(readFileSync(path.join(dir, 'visto.json'), 'utf8'));
  assert.equal(v.entrada, 'hola; rm -rf $HOME');
  assert.ok(!v.args.join(' ').includes('S3CRETO') && !v.args.join(' ').includes('rm -rf'));
  assert.deepEqual([v.modo, v.secreto, existsSync(v.cfg)], [0o600, true, false]);
  assert.equal(v.args[v.args.indexOf('--tools') + 1], '');
  assert.ok(!v.args.includes('--bare') && v.args.includes('--strict-mcp-config') && v.args.includes('--max-turns'));
  assert.deepEqual(Object.keys(v.env).filter((k) => /ANTHROPIC|BEDROCK|CLAVE/.test(k)), []);
  assert.ok(v.cwd.endsWith('vacia'));
  assert.deepEqual(argumentos({ ...pedidoDe(), sesion: 'abc' }, 'c', 'sonnet').slice(-2), ['--resume', 'abc']);
  assert.equal(entornoLimpio({ ANTHROPIC_API_KEY: 'k' }).ANTHROPIC_API_KEY, undefined);
});

test('claude: se detiene si hay API key o herramientas de más, y explica los fallos', async () => {
  const con = async (js: string, o = {}) => { const { dir, f } = programa(js); return new Claude(dir, { programa: f, ...o }).responder(pedidoDe(), () => undefined); };
  const seguir = 'setInterval(()=>{},1000);';
  assert.equal((await con(`di({type:'system',subtype:'init',apiKeySource:'ANTHROPIC_API_KEY',tools:[]});${seguir}`)).fallo, 'sin-sesion');
  assert.match((await con(`di({type:'system',subtype:'init',apiKeySource:'none',tools:['Bash']});${seguir}`)).detalle!, /Bash/);
  assert.equal((await con(`di({type:'result',subtype:'success',is_error:true,result:"You've hit your session limit"});process.exitCode=1;`)).fallo, 'limite');
  assert.equal((await con(`console.error('raro');process.exitCode=3;`)).fallo, 'otro');
  assert.equal((await con(seguir, { limiteMs: 300 })).fallo, 'tiempo');
  assert.equal(clasificar('Not logged in · Please run /login'), 'sin-sesion');
});

test('claude: detener termina el programa', async () => {
  const { dir, f } = programa(`fs.writeFileSync(__dirname+'/pid',String(process.pid));setInterval(()=>{},1000);`);
  const c = new AbortController();
  const r = new Claude(dir, { programa: f }).responder(pedidoDe(c.signal), () => undefined);
  await hasta(() => existsSync(path.join(dir, 'pid')) && readFileSync(path.join(dir, 'pid'), 'utf8') !== '', 'arranca');
  const pid = readFileSync(path.join(dir, 'pid'), 'utf8');
  LIMPIAR.push(pid);
  c.abort();
  assert.equal((await r).fallo, 'cancelado');
  assert.throws(() => process.kill(Number(pid), 0));
});

test('claude: dice qué hacer si falta el programa o la sesión, sin ofrecer entrar desde la app', async () => {
  assert.match((await new Claude(tmpdir(), { programa: null }).disponible()).mensaje!, /Puedes instalarlo, o usar otra IA/);
  const con = async (e: object) => { const { dir, f } = programa(`di(${JSON.stringify(e)})`); return new Claude(dir, { programa: f }).disponible(); };
  assert.match((await con({ loggedIn: false })).mensaje!, /claude auth login/);
  assert.match((await con({ loggedIn: true, authMethod: 'api_key', apiProvider: 'firstParty' })).mensaje!, /API key/);
  assert.equal((await con({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty' })).ok, true);
});

// ---- Biblioteca del PC: efectos sueltos, favoritos, nombres y papelera -------------------------------

test('efectos: se guardan sueltos, sin límite ni reemplazos, y cargar uno solo cambia ese pedal', async (t) => {
  const { post, amp, estudio, store, quieto } = await montar(t);
  const ids = new Set<string>();
  for (let i = 0; i < 30; i++) ids.add((await post('efecto/guardar', { slot: 'pedal2', nombre: 'Mi eco' })).resultado.id);
  assert.equal(ids.size, 30);
  assert.equal(store.listEffects().length, 30);
  const [id] = ids, antes = decodeProgram(amp.live), e = antes.pedal2;
  const otro = e.type === 'TAPE_ECHO' ? 'FLANGER' : 'TAPE_ECHO';
  await post('ajustar', { ruta: 'pedal2.type', valor: otro, confirmado: true });
  await quieto();
  assert.equal(decodeProgram(amp.live).pedal2.type, otro);
  assert.equal((await post('efecto', { id, confirmado: true })).codigo, 200);
  await quieto();
  const ahora = decodeProgram(amp.live);
  assert.deepEqual([ahora.pedal2.type, ahora.pedal2.params, ahora.pedal2.enabled], [e.type, e.params, true]);
  assert.deepEqual([ahora.amp, ahora.pedal1, ahora.reverb], [antes.amp, antes.pedal1, antes.reverb]);
  assert.equal(estudio.estado().efectos.every((x) => x.puesto), true);
  assert.deepEqual(volumenes(amp), []);
  for (const [r, b] of [['efecto/guardar', { slot: 'amp', nombre: 'x' }], ['efecto/guardar', { slot: 'pedal1', nombre: ' ' }], ['efecto', { id: '../avisos' }], ['efecto', { id: 'no-existe' }]] as const) assert.ok((await post(r, b)).codigo >= 400, r);
});

test('efectos: un archivo dañado no esconde los demás', async (t) => {
  const { post, dir, store } = await montar(t);
  await post('efecto/guardar', { slot: 'reverb', nombre: 'Sala' });
  writeFileSync(path.join(dir, 'effects', 'roto.json'), '{');
  assert.deepEqual(store.listEffects().map((x) => x.name), ['Sala']);
});

test('biblioteca: actualizar, cambiar nombre, borrar y recuperar no pierden nada', async (t) => {
  const { post, dir, store, estudio, quieto } = await montar(t);
  const { id, raw, name } = store.listTones()[0]!;
  const papelera = () => readdirSync(path.join(dir, 'papelera')).length;
  await post('tono', { id, confirmado: true });
  await post('ajustar', { ruta: 'amp.bass', valor: 1 });
  await quieto();
  assert.equal(estudio.estado().tono!.modificado, true);
  assert.equal((await post('tono/actualizar', { id })).codigo, 200);
  assert.equal(store.getTone(id).program.amp.bass, 1);
  assert.equal(estudio.estado().tono!.modificado, false);
  const guardado = JSON.parse(readFileSync(path.join(dir, 'papelera', readdirSync(path.join(dir, 'papelera'))[0]!), 'utf8'));
  assert.equal(guardado.raw, raw, 'la versión anterior queda en la papelera');
  await post('renombrar', { clase: 'tono', id, nombre: 'Otro nombre', cancion: 'Una canción' });
  assert.deepEqual([store.getTone(id).name, store.getTone(id).song, estudio.estado().tono!.nombre], ['Otro nombre', 'Una canción', 'Otro nombre']);
  assert.equal(papelera(), 2);
  const { llave } = (await post('borrar', { clase: 'tono', id })).resultado;
  assert.ok(!store.listTones().some((x) => x.id === id));
  const otro = store.listTones()[0]!.id;
  assert.ok((await post('recuperar', { clase: 'tono', id: otro, llave })).codigo >= 400, 'la llave es de un solo tono');
  assert.ok((await post('recuperar', { clase: 'tono', id, llave: '../avisos' })).codigo >= 400);
  assert.equal((await post('recuperar', { clase: 'tono', id, llave })).codigo, 200);
  assert.equal(store.getTone(id).name, 'Otro nombre');
  assert.notEqual(name, 'Otro nombre');
});

test('favoritos: se recuerdan y solo aceptan lo que existe', async (t) => {
  const { post, estudio } = await montar(t);
  const id = estudio.estado().tonos[0]!.id;
  assert.equal((await post('favorito', { clase: 'tono', id, favorito: true })).codigo, 200);
  assert.deepEqual(estudio.estado().tonos.filter((x) => x.favorito).map((x) => x.id), [id]);
  assert.ok((await post('favorito', { clase: 'tono', id: 'nada', favorito: true })).codigo >= 400);
  assert.ok((await post('favorito', { clase: 'otra', id, favorito: true })).codigo >= 400);
});

test('programas del ampli: se copian al PC sin escribir en el ampli, y no se repiten', async (t) => {
  const { post, amp, store } = await montar(t);
  const antes = store.listTones().length, escritos = amp.writes.length;
  const uno = (await post('ampli/traer')).resultado;
  assert.equal(uno.nuevos.length + uno.repetidos, 8);
  assert.equal(store.listTones().length, antes + uno.nuevos.length);
  assert.deepEqual((await post('ampli/traer')).resultado, { nuevos: [], repetidos: 8 });
  assert.equal(amp.writes.slice(escritos).filter((m) => [0x40, 0x41, 0x4c, 0x4e].includes(m[6]!)).length, 0, 'solo lecturas');
});

test('efectos: la IA los usa y guarda, pero no los borra, renombra ni reemplaza, y no mueve el volumen', async (t) => {
  const vistos: string[] = [];
  const m = await montar(t, async (_p, llamar) => {
    await llamar('guardar_efecto', { slot: 'reverb', nombre: 'Sala' });
    vistos.push((await llamar('ver_efectos')).texto);
    vistos.push((await llamar('probar_efecto', { id: 'sala' })).texto);
  });
  await m.pedirIA('guarda la reverb y pruébala');
  await m.pedirIA('otra vez');
  assert.equal(m.store.listEffects().length, 2, 'un nombre repetido no reemplaza');
  assert.match(vistos[0]!, /Sala/);
  assert.deepEqual(volumenes(m.amp), []);
  assert.equal(vol(m.amp), 3);
  assert.ok(!NOMBRES_IA.some((n) => /borrar|renombrar|actualizar|favorito|traer/.test(n)));
});

// ---- Hilos: la IA los abre, la persona habla solo con la conversación principal ----------------------

/** Guion según quién habla: la conversación principal o un hilo. */
const esHilo = (p: Pedido) => !p.herramientas.includes('ajustar');
const abrirHilo = async (llamar: Parameters<Guion>[1], titulo: string, encargo = titulo) => JSON.parse((await llamar('abrir_hilo', { titulo, encargo })).texto).id as string;

test('hilos: trabajan aparte, con subhilos, y el informe vuelve solo a la conversación principal', async (t) => {
  const vistos: string[] = [];
  const m = await montar(t, async (p, llamar, decir) => {
    vistos.push(`${esHilo(p) ? 'hilo' : 'principal'}: ${p.mensaje.split('\n')[0]}`);
    if (!esHilo(p)) {
      if (p.mensaje.includes('<informe')) return decir(`Encontré: ${/TODO JUNTO/.test(p.mensaje) ? 'todo junto' : 'nada'}`);
      await abrirHilo(llamar, 'Sonido del disco');
      return decir('Estoy averiguando.');
    }
    if (p.mensaje === 'Sonido del disco') { await abrirHilo(llamar, 'Guitarra'); await abrirHilo(llamar, 'Eco'); return decir('Espero.'); }
    if (p.mensaje.includes('<informe')) return decir(m.asistente.estado().investigando.length > 1 ? 'Falta uno.' : 'TODO JUNTO');
    decir(`dato de ${p.mensaje}`);
  });
  await m.post('ia/enviar', { texto: '¿cómo sonaba?' });
  await hasta(() => m.asistente.estado().mensajes.at(-1)?.texto === 'Encontré: todo junto', 'llega el resultado');
  await hasta(() => !m.asistente.estado().ocupado, 'termina');
  assert.deepEqual(m.asistente.estado().mensajes.map((x) => x.texto), ['¿cómo sonaba?', 'Estoy averiguando.', 'Encontré: todo junto'], 'la persona no ve los informes');
  assert.deepEqual(m.asistente.investigaciones().map((h) => [h.titulo, h.estado]).sort(), [['Eco', 'listo'], ['Guitarra', 'listo'], ['Sonido del disco', 'listo']]);
  assert.equal(vistos.filter((v) => v.startsWith('principal')).length, 2, 'los subhilos informan a su hilo, no a la principal');
  assert.deepEqual(m.asistente.estado().investigando, []);
});

test('hilos: no pueden tocar el ampli, el volumen ni la biblioteca, ni alcanzar hilos ajenos', async (t) => {
  const prohibidos: string[] = [];
  let ajeno = '';
  const m = await montar(t, async (p, llamar, decir) => {
    if (!esHilo(p)) { if (!p.mensaje.includes('<informe')) { ajeno = await abrirHilo(llamar, 'A'); await abrirHilo(llamar, 'B'); } return; }
    if (p.mensaje === 'A') return decir('listo');
    for (const [n, a] of [['ajustar', { ruta: 'amp.bass', valor: 1 }], ['ajustar', { ruta: 'amp.volume', valor: 10 }], ['probar_tono', { sonido: { amp: { bass: 1 } } }], ['deshacer', {}], ['guardar_tono', { nombre: 'x' }], ['guardar_efecto', { slot: 'pedal1', nombre: 'x' }], ['probar_efecto', { id: 'x' }], ['volumen', { valor: 10 }], ['escribir_hilo', { id: ajeno, mensaje: 'x' }], ['leer_hilo', { id: ajeno }], ['detener_hilo', { id: ajeno }]] as const) {
      const r = await llamar(n, a).catch((e: Error) => ({ error: true, texto: e.message }));
      if (!r.error) prohibidos.push(n);
    }
  });
  const tonos = m.store.listTones().length, vivo = Buffer.from(m.amp.live).toString('hex');
  await m.pedirIA('investiga');
  await hasta(() => !m.asistente.estado().investigando.length && !m.asistente.estado().ocupado, 'terminan');
  assert.deepEqual(prohibidos, []);
  assert.equal(Buffer.from(m.amp.live).toString('hex'), vivo);
  assert.equal(m.store.listTones().length, tonos);
});

test('hilos: cuando la IA sigue sola, un cambio nunca se aplica: queda para tocar Probar, aunque ese aviso esté apagado', async (t) => {
  const m = await montar(t, async (p, llamar) => {
    if (esHilo(p)) return;
    if (p.mensaje.includes('<informe')) { await llamar('ajustar', { ruta: 'amp.bass', valor: 1 }); return; }
    await abrirHilo(llamar, 'Tema');
  });
  await m.post('avisos', { aviso: 'ia', mostrar: false });
  const antes = decodeProgram(m.amp.live).amp.bass;
  assert.notEqual(antes, 1);
  await m.pedirIA('investiga y prepáralo');
  await hasta(() => m.estudio.estado().propuestas.length === 1, 'queda la propuesta');
  assert.equal(decodeProgram(m.amp.live).amp.bass, antes);
  await m.post('propuesta/probar', { id: m.estudio.estado().propuestas[0]!.id });
  await m.quieto();
  assert.equal(decodeProgram(m.amp.live).amp.bass, 1);
});

test('hilos: tres a la vez, con tope por mensaje y por profundidad', async (t) => {
  let ahora = 0, maximo = 0, abiertos = 0, rechazos = 0;
  const m = await montar(t, async (p, llamar) => {
    if (!esHilo(p)) {
      if (p.mensaje.includes('<informe')) return;
      for (let i = 0; i < 20; i++) { if ((await llamar('abrir_hilo', { titulo: 'x', encargo: 'x' })).error) rechazos++; else abiertos++; }
      return;
    }
    maximo = Math.max(maximo, ++ahora); await pausa(100); ahora--;
  });
  await m.pedirIA('muchos');
  await hasta(() => !m.asistente.estado().investigando.length, 'terminan');
  assert.deepEqual([maximo, abiertos, rechazos], [3, 12, 8]);
  const niveles: string[] = [];
  // Los informes pendientes pueden llegar en el mismo turno que el mensaje.
  m.proveedor.guion = async (p, llamar) => { if (p.mensaje.includes('<informe') && !p.mensaje.includes('hondo')) return; niveles.push((await llamar('abrir_hilo', { titulo: 'y', encargo: 'y' })).error ? 'no' : 'sí'); };
  await m.pedirIA('hondo');
  await hasta(() => niveles.length === 4, 'llega al fondo');
  assert.deepEqual(niveles, ['sí', 'sí', 'sí', 'no']);
});

test('hilos: Detener para todo, y nadie recibe informes de lo detenido', async (t) => {
  let turnos = 0;
  const m = await montar(t, async (p, llamar) => {
    if (esHilo(p)) { await new Promise(() => undefined); }
    turnos++;
    await abrirHilo(llamar, 'Largo');
  });
  await m.pedirIA('investiga');
  await hasta(() => m.asistente.estado().investigando.length === 1, 'trabaja');
  await m.post('ia/detener');
  await pausa(50);
  assert.deepEqual([m.asistente.investigaciones()[0]!.estado, m.asistente.estado().investigando.length, m.asistente.estado().ocupado, turnos], ['detenido', 0, false, 1]);
});

test('hilos: sin plan se avisa una vez y se detiene el resto', async (t) => {
  let turnos = 0;
  const m = await montar(t, async (p, llamar) => {
    if (esHilo(p)) return { fallo: 'limite' };
    turnos++;
    for (let i = 0; i < 5; i++) await abrirHilo(llamar, `Tema ${i}`);
    return undefined;
  });
  await m.post('ia/enviar', { texto: 'investiga' });
  await hasta(() => turnos === 1 && !m.asistente.estado().investigando.length && !m.asistente.estado().ocupado, 'se detiene');
  await pausa(50);
  assert.equal(turnos, 1);
  const avisos = m.asistente.estado().mensajes.filter((x) => x.estado === 'error');
  assert.ok(avisos.length >= 1 && avisos.length <= 3 && avisos.every((x) => /límite/.test(x.texto)));
});

test('chat: lo que se escribe mientras responde espera su turno; Detener lo descarta', async (t) => {
  const pedidos: string[] = [];
  const m = await montar(t, async (p) => { pedidos.push(p.mensaje); await pausa(40); });
  await m.post('ia/enviar', { texto: 'uno' });
  await m.post('ia/enviar', { texto: 'dos' });
  await m.post('ia/enviar', { texto: 'tres' });
  assert.deepEqual(m.asistente.estado().mensajes.filter((x) => x.estado === 'cola').map((x) => x.texto), ['dos', 'tres']);
  await hasta(() => pedidos.length === 2 && !m.asistente.estado().ocupado, 'responde todo');
  assert.deepEqual(pedidos, ['uno', 'dos\n\ntres']);
  await m.post('ia/enviar', { texto: 'cuatro' });
  await m.post('ia/enviar', { texto: 'cinco' });
  await m.post('ia/detener');
  await hasta(() => !m.asistente.estado().ocupado, 'para');
  assert.equal(m.asistente.estado().mensajes.find((x) => x.texto === 'cinco')!.estado, 'cancelado');
  assert.ok(!pedidos.includes('cinco'));
});

test('memoria: conversación y hilos siguen al reabrir, y si Claude la olvidó sigue con un repaso', async (t) => {
  const archivo = path.join(mkdtempSync(path.join(tmpdir(), 'vox-memoria-')), 'asistente.json');
  const { estudio } = await montar(t);
  const pedidos: Pedido[] = [];
  const falso = (olvido: boolean) => ({ nombre: 'x', web: true, disponible: async () => ({ ok: true }), responder: async (p: Pedido) => {
    pedidos.push(p);
    return olvido && p.sesion ? { sesion: null, texto: '', fallo: 'sin-conversacion' as const } : { sesion: 's1', texto: 'Hecho' };
  } });
  const a = new Asistente(estudio, falso(false), archivo);
  await a.comprobar();
  a.enviar('me gusta el eco largo');
  await hasta(() => !a.estado().ocupado, 'responde');
  await a.cerrar();
  assert.equal(statSync(archivo).mode & 0o777, 0o600);
  const b = new Asistente(estudio, falso(true), archivo);
  await b.comprobar();
  assert.deepEqual(b.estado().mensajes.map((x) => x.texto), ['me gusta el eco largo', 'Hecho']);
  b.enviar('sigue');
  await hasta(() => !b.estado().ocupado, 'responde');
  assert.deepEqual(pedidos.map((p) => p.sesion), [null, 's1', null]);
  assert.match(pedidos[2]!.mensaje, /eco largo[\s\S]*sigue$/);
  writeFileSync(archivo, '{roto');
  assert.deepEqual(new Asistente(estudio, falso(false), archivo).estado().mensajes, []);
});

test('claude: con internet solo suma buscar y leer, y junta las fuentes', async () => {
  const { dir, f } = programa(`
    fs.writeFileSync(__dirname+'/args.json',JSON.stringify(args));
    di({type:'system',subtype:'init',apiKeySource:'none',tools:['WebFetch','WebSearch','mcp__ampli__ver_estado']});
    di({type:'assistant',message:{content:[{type:'tool_use',id:'1',name:'WebSearch',input:{query:'marshall 1959'}}]}});
    di({type:'user',message:{content:[{type:'tool_result',tool_use_id:'1',content:'Links: []'}]},tool_use_result:{query:'q',results:[{tool_use_id:'x',content:[{title:'Marshall',url:'https://a.example/m'},{title:'malo',url:'javascript:alert(1)'}]}]}});
    di({type:'assistant',message:{content:[{type:'tool_use',id:'2',name:'WebFetch',input:{url:'https://a.example/m',prompt:'p'}},{type:'tool_use',id:'3',name:'WebFetch',input:{url:'https://b.example/'}}]}});
    di({type:'user',message:{content:[{type:'tool_result',tool_use_id:'2',content:'ok'}]}});
    di({type:'user',message:{content:[{type:'tool_result',tool_use_id:'3',is_error:true,content:'404'}]}});
    di({type:'assistant',message:{content:[{type:'tool_use',id:'4',name:'WebFetch',input:{url:'https://b.example/'}}]}});
    di({type:'user',message:{content:[{type:'tool_result',tool_use_id:'4',content:'403'}]},tool_use_result:{code:403}});
    di({type:'result',subtype:'success',is_error:false,result:'Hola',session_id:'abc'});`);
  const sucesos: unknown[] = [];
  const r = await new Claude(path.join(dir, 'v'), { programa: f }).responder({ ...pedidoDe(), web: true }, (s) => sucesos.push(s));
  assert.equal(r.fallo, undefined);
  assert.deepEqual(sucesos, [
    { tipo: 'herramienta', nombre: 'WebSearch', detalle: 'marshall 1959' }, { tipo: 'fuente', fuente: { url: 'https://a.example/m', titulo: 'Marshall', leida: false } },
    { tipo: 'herramienta', nombre: 'WebFetch', detalle: 'a.example' }, { tipo: 'herramienta', nombre: 'WebFetch', detalle: 'b.example' }, { tipo: 'fuente', fuente: { url: 'https://a.example/m', titulo: 'a.example', leida: true } },
    { tipo: 'herramienta', nombre: 'WebFetch', detalle: 'b.example' },
  ]);
  const args = JSON.parse(readFileSync(path.join(dir, 'args.json'), 'utf8')) as string[];
  assert.equal(args[args.indexOf('--tools') + 1], 'WebSearch,WebFetch');
  assert.match(args[args.indexOf('--disallowedTools') + 1]!, /localhost/);
  assert.deepEqual(enlacesDe(null, 'Links: [{"title":"T","url":"https://c.example/"}]\n\nmás'), [{ url: 'https://c.example/', titulo: 'T', leida: false }]);
  const sin = programa(`di({type:'system',subtype:'init',apiKeySource:'none',tools:['WebSearch']});setInterval(()=>{},1000);`);
  assert.match((await new Claude(sin.dir, { programa: sin.f }).responder(pedidoDe(), () => undefined)).detalle!, /WebSearch/, 'sin permiso para internet, se detiene');
});

test('presets: se cargan y se copian sin tocar el volumen, y se marcan en la biblioteca', async (t) => {
  const { post, amp, estudio, store, quieto } = await montar(t);
  const x = estudio.presets.find((p) => p.program.amp!.model !== decodeProgram(amp.live).amp.model)!;
  assert.equal((await post('preset', { id: x.id, confirmado: true })).codigo, 200);
  await quieto();
  const p = decodeProgram(amp.live);
  for (const [k, v] of Object.entries(x.program.amp!)) assert.equal(p.amp[k], v, k);
  assert.equal(p.pedal2.type, x.program.pedal2!.type);
  assert.deepEqual([vol(amp), volumenes(amp), estudio.estado().tono!.preset, estudio.estado().tono!.modificado], [3, [], x.id, false]);
  const antes = store.listTones().length;
  const { id } = (await post('preset/guardar', { id: x.id })).resultado;
  assert.notEqual((await post('preset/guardar', { id: x.id })).resultado.id, id, 'no reemplaza');
  assert.equal(store.listTones().length, antes + 2);
  assert.equal(store.getTone(id).program.amp.model, x.program.amp!.model);
  assert.equal((await post('preset', { id: '../x' })).codigo, 409);
  await post('deshacer', { confirmado: true });
  assert.equal(vol(amp), 3);
});

test('presets: aunque uno trajera volumen, no llega al ampli; la IA los busca y los propone', async (t) => {
  const vistos: string[] = [];
  const m = await montar(t, async (_p, llamar) => {
    vistos.push((await llamar('buscar_presets', { texto: m.estudio.presets[0]!.estilo.toUpperCase() })).texto);
    vistos.push((await llamar('probar_preset', { id: m.estudio.presets[0]!.id })).texto);
  });
  (m.estudio as unknown as { presets: unknown[] }).presets = m.estudio.presets.map((x) => ({ ...x, program: { ...x.program, amp: { ...x.program.amp, volume: 10 } } }));
  await m.pedirIA('pon uno');
  assert.ok(JSON.parse(vistos[0]!).total > 0);
  assert.doesNotMatch(vistos[1]!, /no existe/);
  await m.post('preset', { id: m.estudio.presets[1]!.id, confirmado: true });
  await m.quieto();
  assert.equal(vol(m.amp), 3);
  assert.deepEqual(volumenes(m.amp), []);
});

test('sin guardar: cambiar de sonido con ajustes pendientes pregunta, y solo entonces', async (t) => {
  const vistos: string[] = [];
  const m = await montar(t, async (_p, llamar) => { vistos.push((await llamar('probar_tono', { id: 'capricho-rapido' })).texto); });
  const { post, estudio, quieto, store, amp } = m, x = estudio.presets[0]!, y = estudio.presets[1]!;
  assert.equal((await post('preset', { id: x.id })).codigo, 200, 'nada pendiente');
  assert.equal((await post('preset', { id: y.id })).codigo, 200, 'mirar presets seguidos no pregunta');
  const graves = decodeProgram(amp.live).amp.bass as number;
  await post('ajustar', { ruta: 'amp.bass', valor: graves - 1 });
  for (const [r, b] of [['tono', { id: 'metal-firme' }], ['preset', { id: x.id }], ['restaurar', { id: store.listSnapshots()[0] }]] as const) {
    const p = await post(r, { ...b, confirmado: true });
    assert.deepEqual([p.codigo, p.sinGuardar], [409, { nombre: y.nombre, tono: null, nuevo: false }], r);
  }
  await quieto();
  const conAjuste = Buffer.from(amp.live).toString('hex');
  assert.equal(decodeProgram(amp.live).amp.bass, graves - 1, 'el ajuste sigue ahí');

  // La IA no lo reemplaza sola: queda como propuesta, y al tocar Probar también se pregunta.
  for (const mostrar of [true, false]) {
    await post('avisos', { aviso: 'ia', mostrar });
    await m.pedirIA('otro');
    assert.match(vistos.at(-1)!, /"esperandoPersona":true/);
    assert.match(vistos.at(-1)!, /sin guardar/);
    assert.equal(Buffer.from(amp.live).toString('hex'), conAjuste);
  }
  const id = estudio.estado().propuestas[0]!.id;
  assert.ok((await post('propuesta/probar', { id })).sinGuardar);
  assert.equal(estudio.estado().propuestas[0]!.id, id, 'la propuesta sigue');

  // Volver el ajuste a como estaba no deja nada pendiente.
  await post('ajustar', { ruta: 'amp.bass', valor: graves });
  await quieto();
  assert.equal((await post('tono', { id: 'metal-firme' })).codigo, 200);

  // En un tono propio se ofrece ese tono; guardado, ya no pregunta.
  await post('ajustar', { ruta: 'amp.bass', valor: 1.5 });
  await quieto();
  assert.equal((await post('preset', { id: x.id })).sinGuardar!.tono, 'metal-firme');
  await post('tono/actualizar', { id: 'metal-firme' });
  assert.equal((await post('preset', { id: x.id })).codigo, 200);

  await post('ajustar', { ruta: 'amp.bass', valor: 2.5 });
  await quieto();
  assert.equal((await post('tono', { id: 'metal-firme', soltar: true })).codigo, 200, 'seguir sin guardar');
  await post('ajustar', { ruta: 'amp.bass', valor: 3.5 });
  await quieto();
  await post('avisos', { aviso: 'guardar', mostrar: false });
  assert.equal((await post('preset', { id: x.id })).codigo, 200, 'aviso apagado');
  assert.equal(vol(amp), 3);
});

test('sin guardar: un sonido nuevo de la IA también pregunta, hasta que se guarda', async (t) => {
  let n = 3;
  const m = await montar(t, async (_p, llamar) => { await llamar('probar_tono', { titulo: 'Solo épico', sonido: { amp: { bass: n-- } } }); });
  const { post, estudio, quieto } = m, x = estudio.presets[0]!;
  const crear = async () => {
    await m.pedirIA('uno nuevo');
    const p = estudio.estado().propuestas[0];
    if (p) assert.equal((await post('propuesta/probar', { id: p.id, soltar: true })).codigo, 200);
    await quieto();
  };
  await crear();
  assert.equal(estudio.estado().tono!.modificado, false);
  assert.deepEqual((await post('preset', { id: x.id })).sinGuardar, { nombre: 'Solo épico', tono: null, nuevo: true });
  await post('guardar', { nombre: 'Solo épico' });
  assert.equal((await post('preset', { id: x.id })).codigo, 200, 'guardado, ya no pregunta');
  // Un preset que puso la IA no es un sonido nuevo.
  m.proveedor.guion = async (_p, llamar) => { await llamar('probar_preset', { id: estudio.presets[1]!.id }); };
  await crear();
  assert.equal(estudio.estado().tono!.preset, estudio.presets[1]!.id);
  assert.equal((await post('preset', { id: x.id })).codigo, 200);
});

test('sonidos del asistente: se guardan o se ponen aunque ya suene otro', async (t) => {
  const graves = [2, 1, 9];
  const m = await montar(t, async (_p, llamar) => { const bass = graves.shift()!; await llamar('probar_tono', { titulo: `Graves ${bass}`, sonido: { amp: { bass, volume: 9 } } }); });
  const { post, estudio, quieto, amp, store } = m;
  const antes = vol(amp), de = (id: string) => estudio.estado().sonidosIA.find((x) => x.id === id);
  const a = await m.pedirIA('uno');
  if (!estudio.estado().tono!.nombre.startsWith('Graves')) await post('propuesta/probar', { id: estudio.estado().propuestas[0]!.id, soltar: true });
  await quieto();
  assert.deepEqual(de(a.id), { id: a.id, nombre: 'Graves 2', guardado: null, puesto: true });

  // El segundo espera a la persona: mientras tanto no se ofrece aparte. Sin probarlo también se puede guardar.
  const b = await m.pedirIA('otro');
  assert.equal(de(b.id), undefined);
  await post('propuesta/descartar', { id: estudio.estado().propuestas[0]!.id });
  assert.deepEqual(de(b.id), { id: b.id, nombre: 'Graves 1', guardado: null, puesto: false });

  // Con el aviso apagado se pasa a otro sin preguntar, y el primero no se pierde.
  await post('avisos', { aviso: 'guardar', mostrar: false });
  await post('tono', { id: 'metal-firme' });
  const vivo = Buffer.from(amp.live).toString('hex');
  assert.equal((await post('sonido/guardar', { id: a.id, nombre: ' ' })).codigo, 409);
  const g = await post('sonido/guardar', { id: a.id, nombre: 'El primero' });
  assert.equal(Buffer.from(amp.live).toString('hex'), vivo, 'guardar no toca el ampli');
  assert.equal(estudio.estado().tono!.id, 'metal-firme', 'sigue sonando el otro');
  assert.equal(store.getTone(g.resultado.id).program.amp.bass, 2);
  assert.equal(store.getTone(g.resultado.id).program.amp.volume, antes);
  assert.equal(de(a.id)!.guardado, 'El primero');

  await post('sonido/poner', { id: b.id });
  assert.equal(amp.live[AMP_FIELDS.bass!.offset], 10);
  assert.equal(vol(amp), antes, 'el volumen no se mueve');
  assert.equal(estudio.estado().tono!.nombre, 'Graves 1');
  await post('sonido/guardar', { id: b.id, nombre: 'El segundo' });
  assert.equal(estudio.estado().tono!.id, 'el-segundo', 'si es lo que suena, ya no queda pendiente');
  assert.equal((await post('sonido/poner', { id: 'no-hay' })).codigo, 409);

  const otra = new Estudio(store, () => amp, 5);
  t.after(() => otra.cerrar());
  await otra.iniciar();
  assert.equal(otra.estado().sonidosIA.length, 2, 'se recuerdan al reabrir');
});

test('crear a mano: desde cero o desde lo que suena, con sus datos, y sin mover el volumen', async (t) => {
  const { post, estudio, amp, store, quieto } = await montar(t);
  const antes = vol(amp);
  await post('ajustar', { ruta: 'amp.bass', valor: 1.5 });
  await quieto();
  const datos = { nombre: 'Mi limpio', desdeCero: true, estilo: 'Para practicar', artista: 'Yo', guitarra: 'Pastilla del mástil' };
  assert.equal((await post('sonido/crear', { nombre: 'x' })).codigo, 400);
  assert.ok((await post('sonido/crear', datos)).sinGuardar, 'avisa antes de perder los ajustes');
  assert.equal((await post('sonido/crear', { ...datos, soltar: true })).codigo, 200);
  const e = estudio.estado();
  assert.deepEqual([e.tono!.nombre, e.tono!.id, e.programa!.amp.model, e.programa!.pedal1.enabled, e.programa!.pedal2.enabled, e.programa!.reverb.enabled], ['Mi limpio', null, 'ORIGINAL_CL', false, false, false]);
  assert.equal(vol(amp), antes);
  assert.ok((await post('tono', { id: 'metal-firme' })).sinGuardar, 'nuevo y sin guardar');

  await post('sonido/nombrar', { nombre: 'Mi limpio 2', cancion: 'Una mía' });
  const { resultado } = await post('guardar', { nombre: 'Mi limpio 2' });
  const g = store.getTone(resultado.id);
  assert.deepEqual([g.name, g.song, g.artist, g.style, g.guitar], ['Mi limpio 2', 'Una mía', 'Yo', 'Para practicar', 'Pastilla del mástil']);
  assert.equal((await post('sonido/nombrar', { nombre: 'x' })).codigo, 409, 'el guardado se edita en la biblioteca');
  await post('renombrar', { clase: 'tono', id: resultado.id, nombre: 'Otro', estilo: 'Blues', comentarios: 'Notas' });
  assert.deepEqual([store.getTone(resultado.id).style, store.getTone(resultado.id).artist], ['Blues', 'Yo'], 'lo que no se manda queda igual');

  const vivo = Buffer.from(amp.live).toString('hex');
  assert.equal((await post('sonido/crear', { nombre: 'Copia', desdeCero: false })).codigo, 200);
  assert.equal(Buffer.from(amp.live).toString('hex'), vivo, 'partir de lo que suena no toca el ampli');

  // Una copia de un preset de la app hereda sus datos. También se pueden marcar como favoritos.
  const x = estudio.presets[0]!;
  await post('preset', { id: x.id, soltar: true });
  await post('favorito', { clase: 'preset', id: x.id, favorito: true });
  assert.deepEqual(estudio.estado().presetsFavoritos, [x.id]);
  const c = store.getTone((await post('guardar', { nombre: 'Copia de la app' })).resultado.id);
  assert.deepEqual([c.artist, c.style], [x.artista, x.estilo]);
});

test('crear a mano en el ampli real: nada cambia en solo lectura, y después se confirma', async (t) => {
  const { post, amp } = await montar(t, undefined, false, true);
  const vivo = Buffer.from(amp.live).toString('hex');
  assert.equal((await post('sonido/crear', { nombre: 'Nuevo', desdeCero: true })).codigo, 409);
  await post('activar', { confirmado: true });
  assert.ok((await post('sonido/crear', { nombre: 'Nuevo', desdeCero: true })).confirmar);
  assert.equal(Buffer.from(amp.live).toString('hex'), vivo);
  assert.equal((await post('sonido/crear', { nombre: 'Nuevo', desdeCero: true, confirmado: true })).codigo, 200);
});

test('idioma: se elige una vez, se recuerda, y vale para la página, los presets y la IA', async (t) => {
  const pedidos: string[] = [];
  const m = await montar(t, async (p) => { pedidos.push(p.instrucciones); });
  const { post, estudio, servidor, cookie, store } = m;
  const pagina = async (l = '') => (await fetch(servidor.url, { headers: { Cookie: cookie, 'Accept-Language': l } })).text();
  assert.equal(estudio.estado().idioma, null, 'hay que preguntarlo');
  assert.match(await pagina('es-CL,es;q=0.9,en;q=0.8'), /<html lang="es">[^]*Bloquear volumen/);
  assert.match(await pagina('en-US,en'), /<html lang="en">[^]*Lock volume/);
  assert.equal((await post('idioma', { idioma: '../x' })).codigo, 400);
  await m.pedirIA('hola');
  assert.equal((await post('idioma', { idioma: 'en' })).codigo, 200);
  assert.equal(estudio.estado().idioma, 'en');
  assert.match(await pagina('es'), /<html lang="en">/, 'manda lo elegido');
  await m.pedirIA('hola');
  assert.doesNotMatch(pedidos[0]!, /Idioma: la persona eligió/);
  assert.match(pedidos[1]!, /eligió inglés[^]*Ganancia = Gain/);
  const lista = async () => (await (await fetch(`${servidor.url}/api/presets`, { headers: { Cookie: cookie } })).json()) as { id: string; descripcion: string }[];
  const en = await lista();
  await post('idioma', { idioma: 'es' });
  const es = await lista();
  assert.deepEqual(en.map((x) => x.id), es.map((x) => x.id));
  assert.ok(en.every((x, i) => x.descripcion !== es[i]!.descripcion));
  await post('idioma', { idioma: 'en' });
  assert.equal(new Estudio(store, () => m.amp).estado().idioma, 'en', 'al volver a abrir');
});

test('con el ampli apagado la app abre igual, y se conecta sola cuando aparece', async (t) => {
  const m = await montar(t);
  const amp = new FakeAmp(bytesEjemplo(0), SLOTS.map((_, i) => bytesEjemplo(i)));
  const antes = vol(amp);
  let encendido = false;
  const abrir = () => { if (!encendido) throw new Error('No encuentro el puerto MIDI.'); amp.open++; return amp; };
  const avisos = path.join(m.dir, 'avisos-apagado.json');
  const estudio = new Estudio(m.store, abrir, 5, { real: true, avisos: new Avisos(avisos) });
  t.after(() => estudio.cerrar());
  await estudio.iniciar(20);
  const apagado = estudio.estado();
  assert.equal(apagado.conexion.ok, false);
  assert.match(apagado.conexion.error!, /No encuentro el puerto/);
  assert.equal(apagado.programa, null);
  assert.equal(apagado.tono, null);
  assert.equal(apagado.volumen.bloqueado, true);
  assert.ok(apagado.tonos.length > 0, 'los presets propios se ven igual');
  const [tono] = apagado.tonos;
  await assert.rejects(estudio.cargarTono(tono!.id, true, true));
  assert.equal(amp.received.length, 0);

  const copias = estudio.copias().length;
  encendido = true;
  await hasta(() => estudio.estado().conexion.ok, 'se conecta sola');
  const listo = estudio.estado();
  assert.equal(listo.conexion.soloLectura, true);
  assert.equal(listo.conexion.motivo, 'El ampli se conectó.');
  assert.ok(listo.tono?.nombre);
  assert.equal(listo.volumen.actual, antes);
  assert.equal(listo.volumen.bloqueado, true);
  assert.equal(estudio.copias().length, copias + 1, 'guarda una copia de lo que había');
  assert.equal(vol(amp), antes);
  await assert.rejects(estudio.cargarTono(tono!.id, true, true), /solo lectura/i);
});

/** Puertos MIDI de mentira. Cada nombre lleva a un ampli simulado, a un eco o a algo que no contesta. */
function puertosFalsos(hay: Map<string, FakeAmp | 'eco' | 'mudo'>) {
  const enviados: { puerto: string; m: Uint8Array }[] = [];
  let numero = 20;
  class Puerto {
    protected puerto = '';
    getPortCount() { return hay.size; }
    // ALSA cambia estos números cada vez.
    getPortName(i: number) { return `${[...hay.keys()][i]} ${numero++}:0`; }
    ignoreTypes() {} destroy() {}
    openPort(i: number) { this.puerto = [...hay.keys()][i]!; }
  }
  const oyentes = new Map<string, (m: Uint8Array) => void>();
  class Input extends Puerto { on(_: string, f: (d: number, m: number[]) => void) { this.oye = f; } oye: (d: number, m: number[]) => void = () => undefined;
    override openPort(i: number) { super.openPort(i); const d = hay.get(this.puerto); const f = (m: Uint8Array) => this.oye(0, [...m]); oyentes.set(this.puerto, f); if (d instanceof FakeAmp) d.onMessage(f); } }
  class Output extends Puerto { sendMessage(m: number[]) { const u = Uint8Array.from(m), d = hay.get(this.puerto); enviados.push({ puerto: this.puerto, m: u }); if (d instanceof FakeAmp) d.send(u); else if (d === 'eco') oyentes.get(this.puerto)?.(u); } }
  return { lib: { Input, Output } as unknown as MidiLib, enviados };
}

test('conexión: buscar no envía nada, y solo se usa un puerto que contesta como un Valvetronix', async (t) => {
  const m = await montar(t);
  const amp = new FakeAmp(bytesEjemplo(0), SLOTS.map((_, i) => bytesEjemplo(i)));
  const antes = vol(amp);
  const hay = new Map<string, FakeAmp | 'eco' | 'mudo'>([['Midi Through:Midi Through Port-0', 'eco'], ['Teclado:Teclado MIDI 1', 'mudo'], ['Bucle:Bucle MIDI 1', 'eco'], ['Cable USB:Cable USB MIDI 1', amp]]);
  const { lib, enviados } = puertosFalsos(hay);
  const archivo = path.join(m.dir, 'conexion.json');
  const conexion = new Conexion(archivo, lib);
  const estudio = new Estudio(m.store, () => conexion.abrir(), 5, { real: true, conexion, avisos: new Avisos(path.join(m.dir, 'avisos-conexion.json')) });
  t.after(() => estudio.cerrar());
  await estudio.iniciar(60_000);
  assert.deepEqual(await estudio.puertos(true), { elegido: null, automatico: null, puertos: ['Teclado:Teclado MIDI 1', 'Bucle:Bucle MIDI 1', 'Cable USB:Cable USB MIDI 1'] });
  assert.equal(enviados.length, 0);
  assert.equal(estudio.estado().conexion.ok, false);

  await assert.rejects(estudio.elegirPuerto('Teclado:Teclado MIDI 1'), /no contestó como un Valvetronix/);
  await assert.rejects(estudio.elegirPuerto('bucle'), /no contestó como un Valvetronix/);
  await assert.rejects(estudio.elegirPuerto('MIDI 1'), /varios puertos/);
  await assert.rejects(estudio.elegirPuerto('nada'), /ningún puerto/);
  assert.equal(conexion.elegido, null);
  assert.ok(enviados.every(({ m: x }) => x[6] === 0x12), 'a un puerto sin comprobar solo le llega la pregunta');

  await estudio.elegirPuerto('cable usb');
  const e = estudio.estado();
  assert.equal(e.conexion.ok, true);
  assert.equal(e.conexion.puerto, 'Cable USB:Cable USB MIDI 1');
  assert.equal(e.conexion.soloLectura, true);
  assert.equal(e.volumen.bloqueado, true);
  assert.equal(vol(amp), antes);
  assert.equal(amp.writes.length, 0);
  assert.equal(new Conexion(archivo, lib).elegido, 'Cable USB:Cable USB MIDI 1', 'se recuerda');

  // Uno malo no corta la conexión que ya hay.
  await assert.rejects(estudio.elegirPuerto('Teclado:Teclado MIDI 1'));
  assert.equal(estudio.estado().conexion.ok, true);
  // Volver a automático, con el ampli bajo su nombre.
  hay.delete('Cable USB:Cable USB MIDI 1');
  hay.set('Valvetronix X:Valvetronix X _ CTRL', amp);
  await estudio.elegirPuerto(null);
  assert.equal(estudio.estado().conexion.puerto, 'Valvetronix X:Valvetronix X _ CTRL');
  assert.equal(new Conexion(archivo, lib).elegido, null);
  assert.equal(amp.writes.length, 0);
});

test('conexión: en el simulador no hay nada que elegir', async (t) => {
  const m = await montar(t);
  const r = await m.post('conexion/buscar');
  assert.equal(r.codigo, 409);
  assert.match(r.error!, /simulador/);
});
