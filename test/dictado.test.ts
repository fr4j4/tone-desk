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
import { Estudio } from '../src/app/estudio.js';
import { ProveedorFalso } from '../src/app/proveedor-falso.js';
import { ServidorApp } from '../src/app/servidor.js';
import { FakeAmp } from '../src/fake-amp.js';
import { SLOTS } from '../src/spec.js';
import { Store } from '../src/store.js';
import { Dictado, type Paquete, paqueteDe } from '../src/app/dictado.js';

/** Un motor de mentira: dice cuántas muestras oyó. Con 1 muestra se cae; con 2, falla. */
const MOTOR = `process.send({ listo: true }); process.on('message', ({ id, muestras, frecuencia }) => { if (muestras.length === 1) process.exit(3); process.send(muestras.length === 2 ? { id, error: 'x' } : { id, texto: [muestras.length, muestras[2], frecuencia, process.pid].join(' ') }); }); process.on('disconnect', () => process.exit());`;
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
