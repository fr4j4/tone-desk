import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { Asistente } from '../src/app/asistente.js';
import { Avisos } from '../src/app/avisos.js';
import { bytesEjemplo } from '../src/app/ejemplos.js';
import { Estudio, saltos } from '../src/app/estudio.js';
import { ProveedorFalso, type Guion } from '../src/app/proveedor-falso.js';
import { ServidorApp } from '../src/app/servidor.js';
import { FakeAmp } from '../src/fake-amp.js';
import { AMP_FIELDS, SLOTS } from '../src/spec.js';
import { completeProgram, decodeProgram, type PartialProgram } from '../src/program.js';
import { Store } from '../src/store.js';
import { Conversacion, entender } from '../src/app/conversacion.js';
import { Dictado, type Paquete, paqueteDe } from '../src/app/dictado.js';

/** Un motor de mentira: dice cuántas muestras oyó. Con 1 muestra se cae; con 2, falla. */
const MOTOR = `process.send({ listo: true }); process.on('message', ({ id, muestras, frecuencia, escuchar, trozo, callar }) => { if (escuchar || callar) return; if (trozo) { const oye = (o) => process.send({ oye: o }); if (trozo.length === 1) process.exit(3); oye({ tipo: 'hablando', si: true }); oye({ tipo: 'hablando', si: false }); return oye({ tipo: 'frase', texto: String.fromCharCode(...trozo) }); } if (muestras.length === 1) process.exit(3); process.send(muestras.length === 2 ? { id, error: 'x' } : { id, texto: [muestras.length, muestras[2], frecuencia, process.pid].join(' ') }); }); process.on('disconnect', () => process.exit());`;
const suma = (d: Buffer) => `sha512-${createHash('sha512').update(d).digest('base64')}`;

async function montar(t: TestContext, cambiar: (p: Paquete) => void = () => undefined, ocioso?: number) {
  const dir = mkdtempSync(path.join(tmpdir(), 'dictado-prueba-'));
  mkdirSync(path.join(dir, 'package'));
  writeFileSync(path.join(dir, 'package', 'dentro.js'), 'hola');
  execFileSync('tar', ['-czf', path.join(dir, 'm.tgz'), '-C', dir, 'package']);
  writeFileSync(path.join(dir, 'motor.mjs'), MOTOR);
  const tgz = readFileSync(path.join(dir, 'm.tgz')), modelo = Buffer.alloc(300_000, 7);
  let pedidos = 0;
  const s = createServer((q, r) => { pedidos++; if (q.url === '/lento') { r.write('x'); return; } r.end(q.url === '/m.tgz' ? tgz : modelo); });
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  const paquete: Paquete = { version: 'v1', archivos: [{ url: `${base}/m.tgz`, bytes: tgz.length, suma: suma(tgz), destino: 'motor/x' }, { url: `${base}/modelo`, bytes: modelo.length, suma: suma(modelo), destino: 'modelo/a.bin' }] };
  cambiar(paquete);
  const carpeta = path.join(dir, 'dictado'), nuevo = () => new Dictado(carpeta, paquete, path.join(dir, 'motor.mjs'), ocioso);
  const d = nuevo(), fallos: string[] = [], avances: number[] = [];
  d.on('fallo', (m: string) => fallos.push(m));
  d.on('cambio', () => { const e = d.estado(); if (e.estado === 'bajando') avances.push(e.avance); });
  t.after(() => { d.cerrar(); s.close(); s.closeAllConnections(); });
  const fin = () => new Promise<void>((r) => { const ver = () => { if (d.estado().estado !== 'bajando') { d.off('cambio', ver); r(); } }; d.on('cambio', ver); });
  return { d, carpeta, fallos, avances, fin, nuevo, pedidos: () => pedidos, base };
}

test('dictado: no descarga nada hasta que se pide; después queda listo y se puede quitar', async (t) => {
  const { d, carpeta, avances, fallos, fin, nuevo, pedidos } = await montar(t);
  assert.equal(d.estado().estado, 'falta');
  await assert.rejects(d.preparar(), /Descarga primero/);
  assert.equal(pedidos(), 0);
  d.descargar();
  d.descargar();
  assert.throws(() => d.quitar(), /descargando/);
  await fin();
  assert.deepEqual([d.estado().estado, fallos, pedidos()], ['listo', [], 2]);
  assert.ok(avances.length > 1 && avances.every((x, i) => i === 0 || x >= avances[i - 1]!));
  assert.equal(readFileSync(path.join(carpeta, 'motor/x/dentro.js'), 'utf8'), 'hola');
  assert.equal(nuevo().estado().estado, 'listo', 'al abrir la app otra vez sigue listo');
  d.quitar();
  assert.ok(!existsSync(carpeta));
  assert.equal(d.estado().estado, 'falta');
});

test('dictado: un archivo distinto del esperado, o más grande, no se instala', async (t) => {
  for (const cambiar of [(p: Paquete) => { p.archivos[1]!.suma = suma(Buffer.from('otro')); }, (p: Paquete) => { p.archivos[1]!.bytes = 10; }]) {
    const { d, carpeta, fallos, fin } = await montar(t, cambiar);
    d.descargar();
    await fin();
    assert.equal(d.estado().estado, 'falta');
    assert.match(fallos.join(), /No se pudo descargar/);
    assert.ok(!existsSync(carpeta) && !existsSync(`${carpeta}.parcial`));
  }
});

test('dictado: cancelar la descarga no avisa de un fallo y no deja restos', async (t) => {
  const { d, carpeta, fallos, fin } = await montar(t, (p) => { p.archivos[0]!.url = p.archivos[0]!.url.replace('m.tgz', 'lento'); });
  d.descargar();
  setTimeout(() => d.cancelar(), 50);
  await fin();
  assert.deepEqual([d.estado().estado, fallos, existsSync(`${carpeta}.parcial`)], ['falta', [], false]);
});

test('dictado: escribe lo que oye, de a uno, y se recupera si el motor se cae', async (t) => {
  const { d, fin } = await montar(t);
  d.descargar();
  await fin();
  const una = d.transcribir(Int16Array.from([0, 1, -5, 9]), 16000);
  await assert.rejects(d.transcribir(new Int16Array(4), 16000), /Espera un momento/);
  const primero = (await una).split(' ');
  assert.deepEqual(primero.slice(0, 3), ['4', '-5', '16000']);
  await assert.rejects(d.transcribir(new Int16Array(2), 16000), /dejó de responder/);
  await assert.rejects(d.transcribir(new Int16Array(1), 16000), /dejó de responder/);
  assert.notEqual((await d.transcribir(new Int16Array(5), 48000)).split(' ')[3], primero[3], 'arranca un motor nuevo');
});

test('dictado: suelta la memoria cuando no se usa', async (t) => {
  const { d, fin } = await montar(t, undefined, 60);
  d.descargar();
  await fin();
  const pid = Number((await d.transcribir(new Int16Array(3), 16000)).split(' ')[3]);
  for (let i = 0; i < 100; i++) { try { process.kill(pid, 0); } catch { return; } await new Promise((r) => setTimeout(r, 20)); }
  assert.fail('el motor sigue abierto');
});

test('dictado: por la página, solo desde este PC, y el ampli no se entera', async (t) => {
  const { d, fin } = await montar(t);
  const dir = mkdtempSync(path.join(tmpdir(), 'dictado-app-'));
  const amp = new FakeAmp(bytesEjemplo(0), SLOTS.map((_, i) => bytesEjemplo(i)));
  const estudio = new Estudio(new Store(path.join(dir, 'library'), dir), () => { amp.open++; return amp; }, 5, { avisos: new Avisos(path.join(dir, 'avisos.json')) });
  const asistente = new Asistente(estudio, new ProveedorFalso(async () => undefined)), app = new ServidorApp(estudio, asistente, null, d);
  await estudio.iniciar();
  await app.abrir({ red: '127.0.0.2' });
  t.after(async () => { await asistente.cerrar(); estudio.cerrar(); await app.cerrar(); });
  const escrito = amp.writes.length;
  const cookieDe = (r: Response) => r.headers.get('set-cookie')!.split(';')[0]!;
  const aqui = cookieDe(await fetch(app.url)), fuera = cookieDe(await fetch(`${app.urlRed}/entrar?codigo=${app.codigo}`, { redirect: 'manual' }));
  const post = async (base: string, Cookie: string, ruta: string, body: string | Uint8Array<ArrayBuffer> = '{}', h: Record<string, string> = { 'Content-Type': 'application/json' }) => {
    const r = await fetch(`${base}/api/dictado/${ruta}`, { method: 'POST', headers: { Origin: base, ...(Cookie ? { Cookie } : {}), ...h }, body });
    return { codigo: r.status, ...(await r.json() as { resultado?: { texto: string }; error?: string }) };
  };
  const pcm = (frecuencia: string) => ({ 'Content-Type': 'audio/pcm', 'X-Frecuencia': frecuencia });
  for (const ruta of ['descargar', 'cancelar', 'quitar', 'preparar']) assert.equal((await post(app.urlRed!, fuera, ruta)).codigo, 403);
  assert.equal((await post(app.urlRed!, fuera, 'transcribir', new Uint8Array(8), pcm('16000'))).codigo, 403);
  assert.equal((await post(app.url, '', 'transcribir', new Uint8Array(8), pcm('16000'))).codigo, 401);
  assert.equal(app.estado().dictado.estado, 'falta');
  const final = fin();
  await post(app.url, aqui, 'descargar');
  await final;
  assert.equal(app.estado().dictado.estado, 'listo');
  assert.match((await post(app.url, aqui, 'transcribir', new Uint8Array(Int16Array.from([1, 2, -300]).buffer), pcm('16000'))).resultado!.texto, /^3 -300 16000 /);
  assert.equal((await post(app.url, aqui, 'transcribir', new Uint8Array(7), pcm('16000'))).codigo, 400);
  assert.equal((await post(app.url, aqui, 'transcribir', new Uint8Array(8), pcm('999999'))).codigo, 400);
  assert.equal((await post(app.url, aqui, 'transcribir')).codigo, 415);
  assert.equal(amp.writes.length, escrito);
});

test('dictado: cada archivo real se baja cifrado y con su suma', () => {
  assert.equal(paqueteDe('win32', 'x64'), null);
  for (const arq of ['x64', 'arm64']) {
    const p = paqueteDe('linux', arq)!;
    for (const a of p.archivos) {
      assert.match(a.url, /^https:\/\//);
      assert.match(a.suma, /^sha(256|512)-[\w+/]+=*$/);
      assert.ok(a.bytes > 0, a.url);
    }
  }
});

const oido = (t: string) => Int16Array.from([...t].map((c) => c.charCodeAt(0)));
async function hasta(cond: () => boolean, que: string) { for (let i = 0; i < 400; i++) { if (cond()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail(`No ocurrió: ${que}`); }

/** El guion hace `cambios[n]` en el pedido n; así se prueba qué se aplica y qué espera. */
async function charlar(t: TestContext, guion: Guion, sinAudio = 5000) {
  const { d, fin } = await montar(t);
  d.descargar();
  await fin();
  const dir = mkdtempSync(path.join(tmpdir(), 'conversar-'));
  const amp = new FakeAmp(bytesEjemplo(0), SLOTS.map((_, i) => bytesEjemplo(i)));
  const avisos = new Avisos(path.join(dir, 'avisos.json'));
  const estudio = new Estudio(new Store(path.join(dir, 'library'), dir), () => { amp.open++; return amp; }, 1, { avisos });
  const asistente = new Asistente(estudio, new ProveedorFalso(guion)), app = new ServidorApp(estudio, asistente), c = new Conversacion(estudio, asistente, d, sinAudio);
  await estudio.iniciar();
  await app.abrir();
  await asistente.comprobar();
  const volumen = amp.live[AMP_FIELDS.volume!.offset], dichos: string[] = [];
  estudio.on('aviso', (m: string) => dichos.push(m));
  t.after(async () => {
    c.terminar(); await asistente.cerrar(); estudio.cerrar(); await app.cerrar();
    assert.equal(amp.live[AMP_FIELDS.volume!.offset], volumen, 'el volumen no se mueve');
    assert.equal(estudio.volumen.bloqueado, true, 'ni el bloqueo');
  });
  const turnos = () => asistente.estado().mensajes.filter((m) => m.de === 'ia' && m.estado !== 'escribiendo').length;
  let id = '';
  const empezar = async (auto: boolean) => { id = (await c.empezar(auto, 16000)).id; };
  /** Dice algo y espera la respuesta. */
  const decir = async (texto: string) => { const n = turnos(); c.audio(id, oido(texto)); await hasta(() => turnos() > n && !asistente.estado().ocupado, texto); };
  const oir = (texto: string) => c.audio(id, oido(texto));
  const vivo = () => decodeProgram(amp.live), esperando = () => estudio.estado().propuestas.length;
  return { d, c, amp, avisos, estudio, asistente, empezar, decir, oir, vivo, esperando, dichos };
}
type Ajuste = [ruta: string, valor: number | string | boolean];
const seguido = (lista: (Ajuste[] | 'deshacer')[]): Guion => { let n = 0; return async (p, h) => { const x = lista[n++] ?? []; if (x === 'deshacer') await h('deshacer'); else for (const [ruta, valor] of x) await h('ajustar', { ruta, valor }); }; };

test('conversación: con permiso, lo pequeño se aplica solo; un salto espera, aunque llegue en varios pasos', async (t) => {
  const m = await charlar(t, seguido([[['amp.gain', 4]], [['amp.gain', 6]], [], [['amp.gain', 7.5]], [['amp.model', 'BRIT_1959_TREBLE']]]));
  await m.estudio.ajustar('amp.gain', 3, true);
  await hasta(() => m.vivo().amp.gain === 3, 'gain 3');
  m.avisos.poner('ia', true);
  await m.empezar(true);
  await m.decir('más ganancia');
  assert.deepEqual([m.vivo().amp.gain, m.esperando()], [4, 0]);
  await m.decir('más ganancia');
  assert.deepEqual([m.vivo().amp.gain, m.esperando()], [4, 1], 'de 3 a 6 ya es un salto');
  m.oir('Sí, pruébalo.');
  await hasta(() => m.vivo().amp.gain === 6, 'lo confirmó hablando');
  assert.equal(m.esperando(), 0);
  await m.decir('hola qué tal');
  await m.decir('más ganancia');
  assert.equal(m.vivo().amp.gain, 7.5, 'se mide desde lo que confirmó');
  await m.decir('otro ampli');
  assert.equal(m.esperando(), 1);
  m.oir('ahora no');
  await hasta(() => m.esperando() === 0, 'lo descartó hablando');
});

test('conversación: si pidió que le pregunten, espera aunque ese aviso esté apagado; y al terminar se acaba el permiso', async (t) => {
  const m = await charlar(t, seguido([[['amp.gain', 4]], [['amp.gain', 4]], [['amp.gain', 5]]]));
  await m.estudio.ajustar('amp.gain', 3, true);
  await hasta(() => m.vivo().amp.gain === 3, 'gain 3');
  m.avisos.poner('ia', false);
  await m.empezar(false);
  await m.decir('más ganancia');
  assert.deepEqual([m.vivo().amp.gain, m.esperando()], [3, 1]);
  m.c.aplicarSolo(true);
  await m.decir('más ganancia');
  assert.equal(m.vivo().amp.gain, 4);
  m.avisos.poner('ia', true);
  m.oir('terminar conversación');
  await hasta(() => m.c.estado() === null, 'terminó');
  assert.throws(() => m.oir('hola'), /terminó/);
  m.asistente.enviar('más ganancia');
  await hasta(() => m.esperando() === 1, 'escrito, vuelve a preguntar');
  assert.equal(m.vivo().amp.gain, 4);
});

test('conversación: lo escrito no usa el permiso, y deshacer algo que suena más fuerte tampoco salta', async (t) => {
  const m = await charlar(t, seguido([[['amp.gain', 4]], [['amp.gain', 1]], 'deshacer']));
  await m.estudio.ajustar('amp.gain', 3, true);
  await hasta(() => m.vivo().amp.gain === 3, 'gain 3');
  await m.empezar(true);
  m.asistente.enviar('más ganancia');
  await hasta(() => m.esperando() === 1, 'lo escrito espera');
  await m.decir('menos ganancia');
  await hasta(() => m.vivo().amp.gain === 1 || m.esperando() === 1, 'bajó');
  assert.equal(m.vivo().amp.gain, 1);
  await m.decir('deshacer');
  assert.equal(m.vivo().amp.gain, 3, 'volver a 3 no es un salto desde donde empezó');
});

test('conversación: si la página se va o el motor se cae, termina sola', async (t) => {
  const m = await charlar(t, seguido([]), 80);
  await m.empezar(true);
  await assert.rejects(m.c.empezar(true, 16000), /Ya hay una/);
  assert.throws(() => m.d.quitar(), /Termina primero/);
  await hasta(() => m.c.estado() === null, 'sin audio');
  await m.empezar(true);
  m.oir('x');
  await hasta(() => m.c.estado() === null, 'motor caído');
  assert.match(m.dichos.join(), /El dictado se detuvo/);
});

test('conversación: qué entiende de cada frase', () => {
  for (const x of ['Sí, pruébalo.', 'Si', 'Dale', 'Yes, try it.', 'Aplícalo']) assert.equal(entender(x), 'si', x);
  for (const x of ['No.', 'Ahora no', 'Not now.']) assert.equal(entender(x), 'no', x);
  for (const x of ['Terminar conversación', 'End the conversation.']) assert.equal(entender(x), 'fin', x);
  for (const x of ['', '.', 'Mm.', 'Eh, ah', 'Yeah.', 'Киталоверве.', 'それでない。']) assert.equal(entender(x), 'nada', x);
  for (const x of ['Sube el delay', 'Sí, pero con más eco', 'No me gusta ese delay', 'Deshacer']) assert.equal(entender(x), 'pedido', x);
});

test('conversación: qué cuenta como un salto', () => {
  const p = decodeProgram(bytesEjemplo(0)), con = (x: PartialProgram) => completeProgram(x, p);
  const de = con({ amp: { gain: 3, tubeBias: 'OFF' }, pedal1: { enabled: false }, pedal2: { type: 'FLANGER', enabled: false }, reverb: { enabled: false, params: { mix: 3 } } });
  const a = (x: PartialProgram) => saltos(de, completeProgram(x, de));
  assert.deepEqual(a({ amp: { gain: 5 } }), []);
  assert.deepEqual(a({ amp: { gain: 5.1 } }), ['amp.gain']);
  assert.deepEqual(a({ amp: { tubeBias: 'HOT' } }), ['amp.tubeBias']);
  assert.deepEqual(a({ pedal1: { enabled: true } }), ['pedal1.type']);
  assert.deepEqual(a({ reverb: { enabled: true } }), []);
  assert.deepEqual(a({ reverb: { enabled: true, params: { mix: 8 } } }), ['reverb.type']);
});
