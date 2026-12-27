import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { Asistente } from '../src/app/asistente.js';
import { Avisos } from '../src/app/avisos.js';
import { Claude, entornoLimpio } from '../src/app/claude.js';
import { bytesEjemplo, sembrar } from '../src/app/ejemplos.js';
import { Estudio } from '../src/app/estudio.js';
import { ConfigIA, revisarUrl, type Ajustes } from '../src/app/ia-config.js';
import { instrucciones, instruccionesHilo } from '../src/app/instrucciones.js';
import { Proveedores } from '../src/app/proveedores.js';
import { ServidorApp } from '../src/app/servidor.js';
import { AMP_FIELDS, SLOTS } from '../src/spec.js';
import { Store } from '../src/store.js';
import { FakeAmp } from './fake-amp.js';

const CLAVE = 'sk-SECRETA-123';
const VOL = AMP_FIELDS.volume!.offset;
const ajustes = (x: Partial<Ajustes>): Ajustes => ({ servicio: 'otro', url: '', modelo: 'm1', clave: '', conClave: false, ...x });
async function hasta(cond: () => boolean, que: string) {
  for (let i = 0; i < 500; i++) { if (cond()) return; await new Promise((r) => setTimeout(r, 10)); }
  assert.fail(`No ocurrió: ${que}`);
}

interface Visto { ruta: string; clave: string; cuerpo: any }
/** Un servicio de IA de mentira. */
async function servicio(t: TestContext, contestar: (v: Visto, n: number, res: ServerResponse) => void) {
  const vistos: Visto[] = [];
  const s = createServer(async (req: IncomingMessage, res) => {
    let b = '';
    for await (const p of req) b += p;
    const v = { ruta: req.url!.split('?')[0]!, clave: String(req.headers.authorization ?? req.headers['x-api-key'] ?? ''), cuerpo: b ? JSON.parse(b) : null };
    if (req.method === 'GET') return void res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'models/m1', type: 'model' }, { id: 'm2', type: 'model' }], has_more: false }));
    vistos.push(v);
    contestar(v, vistos.length, res);
  });
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => { s.close(); s.closeAllConnections(); });
  return { url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, vistos };
}
const sse = (res: ServerResponse, datos: unknown[], conNombre = false) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  for (const d of datos) res.write(`${conNombre ? `event: ${(d as { type: string }).type}\n` : ''}data: ${JSON.stringify(d)}\n\n`);
  res.end(conNombre ? '' : 'data: [DONE]\n\n');
};
const chat = (delta: object, fin: string | null = null) => ({ choices: [{ index: 0, delta, finish_reason: fin }] });

async function montar(t: TestContext, orden?: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'vox-ia-')), datos = path.join(dir, 'datos'), estado = path.join(dir, 'estado');
  mkdirSync(datos);
  const store = new Store(path.join(datos, 'library'), datos);
  sembrar(store);
  const amp = new FakeAmp(bytesEjemplo(0), SLOTS.map((_, i) => bytesEjemplo(i)));
  const estudio = new Estudio(store, () => { amp.open++; return amp; }, 5, { avisos: new Avisos(path.join(datos, 'avisos.json')) });
  const ia = new Proveedores(new ConfigIA(path.join(estado, 'ia.json')), path.join(estado, 'asistente'), orden);
  const asistente = new Asistente(estudio, ia, path.join(datos, 'asistente.json'));
  const servidor = new ServidorApp(estudio, asistente, ia);
  await estudio.iniciar();
  await servidor.abrir({ red: '127.0.0.2' });
  t.after(async () => { await asistente.cerrar(); estudio.cerrar(); await servidor.cerrar(); });
  const cookies = new Map<string, string>();
  const entrar = async (base: string, ruta: string) => cookies.set(base, (await fetch(base + ruta, { redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0]!);
  await entrar(servidor.url, '/');
  await entrar(servidor.urlRed!, `/entrar?codigo=${servidor.codigo}`);
  const pedir = async (ruta: string, b?: unknown, base = servidor.url) => {
    const r = await fetch(`${base}/api/${ruta}`, { headers: { Cookie: cookies.get(base)!, Origin: base, ...(b ? { 'Content-Type': 'application/json' } : {}) }, ...(b ? { method: 'POST', body: JSON.stringify(b) } : {}) });
    const texto = await r.text();
    return { codigo: r.status, texto, j: JSON.parse(texto) };
  };
  const decir = async (x: string) => { asistente.enviar(x); await hasta(() => !asistente.estado().ocupado, 'termina'); return asistente.estado().mensajes.at(-1)!; };
  return { dir, datos, estado, amp, estudio, ia, asistente, servidor, pedir, decir };
}
const archivos = (d: string): string[] => readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name));

test('ia: la clave queda solo en su archivo privado, y no vuelve a la página ni a la biblioteca', async (t) => {
  const { url } = await servicio(t, (_v, _n, res) => sse(res, [chat({ content: 'hola' }, 'stop')]));
  const m = await montar(t);
  const r = await m.pedir('ia/elegir', ajustes({ url: `${url}/v1`, clave: CLAVE }));
  assert.equal(r.codigo, 200);
  await m.decir('hola');
  const todo = [r.texto, (await m.pedir('ia/config')).texto, (await m.pedir('estado')).texto].join();
  assert.ok(!todo.includes('SECRETA'));
  assert.equal((await m.pedir('ia/config')).j.servicios.find((s: any) => s.id === 'otro').tieneClave, true);
  const con = archivos(m.dir).filter((f) => readFileSync(f, 'utf8').includes('SECRETA'));
  assert.deepEqual(con, [path.join(m.estado, 'ia.json')]);
  assert.equal(statSync(con[0]!).mode & 0o777, 0o600);
  assert.equal(new ConfigIA(con[0]!).actual().clave, CLAVE, 'se recuerda al reabrir');
  await m.pedir('ia/olvidar', { servicio: 'otro' });
  assert.ok(!readFileSync(con[0]!, 'utf8').includes('SECRETA'));
});

test('ia: desde el teléfono se ve cuál es, pero no se cambia, prueba ni instala nada', async (t) => {
  const m = await montar(t, 'exit 0');
  const tel = m.servidor.urlRed!;
  assert.equal((await m.pedir('ia/config', undefined, tel)).j.editable, false);
  assert.equal((await m.pedir('ia/config')).j.editable, true);
  for (const [r, b] of [['ia/elegir', ajustes({ url: 'https://x.test', clave: CLAVE })], ['ia/probar', ajustes({ url: 'https://x.test' })], ['ia/olvidar', { servicio: 'otro' }], ['ia/instalar', { confirmado: true }]] as const) assert.equal((await m.pedir(r, b, tel)).codigo, 403, r);
  assert.equal(m.ia.config.elegido.id, 'claude-code');
});

test('ia: una clave guardada no viaja a otra dirección, ni sin cifrar', () => {
  const c = new ConfigIA(path.join(mkdtempSync(path.join(tmpdir(), 'vox-ia-')), 'ia.json'));
  c.guardar(c.completar(ajustes({ servicio: 'openai', url: 'https://api.openai.com/v1', clave: CLAVE })));
  assert.equal(c.completar(ajustes({ servicio: 'openai', url: 'https://api.openai.com/v2' })).clave, CLAVE);
  assert.equal(c.completar(ajustes({ servicio: 'openai', url: 'https://malo.test/v1' })).clave, '');
  assert.equal(c.completar(ajustes({ servicio: 'gemini', url: 'https://api.openai.com/v1' })).clave, '', 'cada servicio tiene la suya');
  for (const u of ['http://malo.test/v1', 'ftp://x', 'hola', 'https://u:p@x.test', 'https://x.test/?key=1', 'file:///etc/passwd']) assert.throws(() => revisarUrl(u, false), Error, u);
  assert.throws(() => revisarUrl('http://192.168.1.5:11434/v1', true), /sin cifrar/);
  assert.equal(revisarUrl('http://192.168.1.5:11434/v1/', false), 'http://192.168.1.5:11434/v1');
  assert.equal(revisarUrl(' https://x.test/v1/chat/completions ', true), 'https://x.test/v1');
});

test('chat: usa las herramientas del ampli, sin el volumen, y sigue la conversación', async (t) => {
  const s = await servicio(t, (_v, n, res) => {
    if (n === 1) return sse(res, [chat({ role: 'assistant', content: 'Voy.' }), chat({ reasoning_content: 'pienso', tool_calls: [{ index: 0, id: 'a', type: 'function', extra_content: { google: { thought_signature: 'FIRMA' } }, function: { name: 'ajustar', arguments: '{"ruta":"amp.bass",' } }] }),
      chat({ tool_calls: [{ index: 0, function: { arguments: '"valor":2}' } }, { index: 1, id: 'b', function: { name: 'ajustar', arguments: '{"ruta":"amp.volume","valor":9}' } }, { index: 2, id: 'c', function: { name: 'borrar_todo', arguments: '{}' } }, { index: 3, id: 'd', function: { name: 'ajustar', arguments: '{roto' } }] }), chat({}, 'tool_calls')]);
    sse(res, [chat({ content: n === 2 ? 'Bajé los graves.' : 'Sigo aquí.' }, 'stop')]);
  });
  const m = await montar(t), antes = m.amp.live[VOL];
  await m.pedir('ia/elegir', ajustes({ url: s.url, clave: CLAVE }));
  assert.equal((await m.decir('menos graves')).texto, 'Voy.\n\nBajé los graves.');
  const [uno, dos] = s.vistos;
  assert.equal(uno!.clave, `Bearer ${CLAVE}`);
  const nombres = uno!.cuerpo.tools.map((x: any) => x.function.name);
  assert.ok(nombres.includes('ajustar') && nombres.includes('abrir_hilo') && !nombres.some((x: string) => /volumen|borrar/.test(x)));
  assert.ok(!JSON.stringify(uno!.cuerpo.tools).includes('$schema'));
  assert.match(uno!.cuerpo.messages[0].content, /no puedes buscar ni abrir páginas/);
  const [, , ia, ...r] = dos!.cuerpo.messages;
  assert.deepEqual([ia.reasoning_content, ia.tool_calls[0].extra_content.google.thought_signature, ia.tool_calls[3].function.arguments], ['pienso', 'FIRMA', '{}']);
  assert.deepEqual(r.map((x: any) => [x.tool_call_id, /^Error/.test(x.content)]), [['a', false], ['b', true], ['c', true], ['d', true]]);
  assert.equal(m.amp.live[VOL], antes, 'el volumen no se movió');
  await m.decir('¿sigues?');
  assert.deepEqual(s.vistos[2]!.cuerpo.messages.map((x: any) => x.role), ['system', 'user', 'assistant', 'tool', 'tool', 'tool', 'tool', 'assistant', 'user']);
});

test('responses: guarda nada en el servicio, busca en internet y muestra las fuentes', async (t) => {
  const s = await servicio(t, (_v, n, res) => {
    const fin = { type: 'response.completed', response: { status: 'completed', output: [] } };
    if (n === 1) return sse(res, [{ type: 'response.output_item.done', item: { type: 'reasoning', id: 'r', encrypted_content: 'X' } }, { type: 'response.output_item.done', item: { type: 'web_search_call', id: 'w', status: 'completed', action: { type: 'open_page', url: 'https://www.guitarra.test/a' } } },
      { type: 'response.output_item.done', item: { type: 'function_call', id: 'f', call_id: 'c1', name: 'ver_estado', arguments: '{}' } }, fin], true);
    sse(res, [{ type: 'response.output_text.delta', delta: 'Encontré' }, { type: 'response.output_item.done', item: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Encontré', annotations: [{ type: 'url_citation', url: 'https://otra.test/', title: 'Otra' }] }] } }, fin], true);
  });
  const m = await montar(t);
  await m.pedir('ia/elegir', ajustes({ servicio: 'openai', url: s.url, clave: CLAVE }));
  const r = await m.decir('¿cómo sonaba?');
  assert.equal(r.texto, 'Encontré');
  assert.deepEqual(r.fuentes!.map((f) => [f.url, f.leida]), [['https://www.guitarra.test/a', true], ['https://otra.test/', false]]);
  const [uno, dos] = s.vistos;
  assert.deepEqual([uno!.ruta, uno!.cuerpo.store, uno!.cuerpo.tools.at(-1)], ['/responses', false, { type: 'web_search' }]);
  assert.deepEqual(dos!.cuerpo.input.map((x: any) => x.type ?? x.role), ['user', 'reasoning', 'web_search_call', 'function_call', 'function_call_output']);
});

const mensajeClaude = (contenido: any[], motivo: string) => [
  { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
  ...contenido.flatMap((b, index) => [
    { type: 'content_block_start', index, content_block: b.type === 'text' ? { type: 'text', text: '' } : b.type === 'thinking' ? { type: 'thinking', thinking: '', signature: '' } : b.input ? { ...b, input: {} } : b },
    ...(b.type === 'text' ? [{ type: 'content_block_delta', index, delta: { type: 'text_delta', text: b.text } }] : b.type === 'thinking' ? [{ type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: b.signature } }] : b.input ? [{ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }] : []),
    { type: 'content_block_stop', index }]),
  { type: 'message_delta', delta: { stop_reason: motivo, stop_sequence: null }, usage: { output_tokens: 1 } }, { type: 'message_stop' }];

test('anthropic: con API key usa las mismas herramientas, internet, y devuelve lo que pensó sin tocarlo', async (t) => {
  const s = await servicio(t, (_v, n, res) => sse(res, n === 1
    ? mensajeClaude([{ type: 'thinking', thinking: '', signature: 'FIRMA' }, { type: 'server_tool_use', id: 's', name: 'web_search', input: { query: 'marshall' } }, { type: 'web_search_tool_result', tool_use_id: 's', content: [{ type: 'web_search_result', url: 'https://a.test/', title: 'A', encrypted_content: 'e', page_age: null }] }, { type: 'tool_use', id: 'u', name: 'ajustar', input: { ruta: 'amp.volume', valor: 9 } }], 'tool_use')
    : mensajeClaude([{ type: 'text', text: 'Listo, sin tocar el volumen.' }], n === 3 ? 'refusal' : 'end_turn'), true));
  const m = await montar(t), antes = m.amp.live[VOL];
  await m.pedir('ia/elegir', ajustes({ servicio: 'anthropic', url: s.url, modelo: 'claude-opus-5-6', clave: CLAVE }));
  const r = await m.decir('sube');
  assert.equal(r.texto, 'Listo, sin tocar el volumen.');
  assert.deepEqual(r.fuentes!.map((f) => f.url), ['https://a.test/']);
  assert.equal(m.amp.live[VOL], antes);
  const [uno, dos] = s.vistos;
  assert.ok(uno!.clave.includes(CLAVE));
  assert.deepEqual(uno!.cuerpo.tools.slice(-2).map((x: any) => x.type), ['web_search_20260318', 'web_fetch_20260318']);
  assert.equal(uno!.cuerpo.fallbacks, 'default');
  assert.equal(dos!.cuerpo.messages[1].content[0].signature, 'FIRMA');
  assert.deepEqual([dos!.cuerpo.messages[2].content[0].tool_use_id, dos!.cuerpo.messages[2].content[0].is_error], ['u', true]);
  assert.match((await m.decir('otra')).texto, /no quiso responder/);
});

test('ia: los errores se explican, sin mostrar la clave, y una respuesta detenida se recuerda', async (t) => {
  let codigo = 401;
  const s = await servicio(t, (_v, _n, res) => {
    if (codigo === 0) { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify(chat({ content: 'Empiezo' }))}\n\n`); return; }
    if (codigo === 200) return sse(res, [chat({ content: 'ya' }, 'stop')]);
    res.writeHead(codigo, { 'Content-Type': 'application/json', 'retry-after': '60' }).end(JSON.stringify({ error: { message: `mal ${CLAVE}` } }));
  });
  const m = await montar(t);
  await m.pedir('ia/elegir', ajustes({ url: s.url, clave: CLAVE }));
  codigo = 422;
  const r = (await m.decir('a')).texto;
  assert.match(r, /respondió con un error: mal •••/);
  codigo = 429; assert.match((await m.decir('a')).texto, /límite o que no queda saldo/);
  codigo = 404; assert.match((await m.decir('a')).texto, /no conoce ese modelo/);
  codigo = 0;
  m.asistente.enviar('larga');
  await hasta(() => m.asistente.estado().mensajes.at(-1)!.texto === 'Empiezo', 'empieza');
  m.asistente.cancelar();
  await hasta(() => !m.asistente.estado().ocupado, 'para');
  codigo = 200;
  await m.decir('sigue');
  assert.deepEqual(s.vistos.at(-1)!.cuerpo.messages.slice(-3).map((x: any) => x.content.replace(/<repaso>[\s\S]*<\/repaso>\s*/, '')), ['larga', '(Me detuvieron antes de terminar.) Empiezo', 'sigue']);
  codigo = 401;
  assert.match((await m.decir('a')).texto, /no aceptó la API key/);
  assert.equal(m.asistente.estado().disponible, false);
  assert.ok(!(await m.pedir('estado')).texto.includes('SECRETA'));
});

test('ia: cambiar de IA o de idioma sigue la conversación con un repaso', async (t) => {
  const s = await servicio(t, (_v, _n, res) => sse(res, [chat({ content: 'ok' }, 'stop')]));
  const m = await montar(t);
  await m.pedir('ia/elegir', ajustes({ url: s.url }));
  await m.decir('me gusta el eco');
  await m.pedir('ia/elegir', ajustes({ url: s.url, modelo: 'm2' }));
  await m.decir('sigue');
  await m.pedir('idioma', { idioma: 'en' });
  await m.decir('más');
  for (const v of s.vistos.slice(1)) { assert.equal(v.cuerpo.messages.length, 2); assert.match(v.cuerpo.messages[1].content, /<repaso>[\s\S]*eco/); }
  assert.deepEqual(await new Claude(m.dir, { programa: process.execPath }).responder({ sesion: 'api-x' } as never, () => undefined), { sesion: null, texto: '', fallo: 'sin-conversacion' });
});

test('ia: probar dice si responde, si sabe usar herramientas y qué modelos hay, sin guardar ni tocar el ampli', async (t) => {
  let usa = true;
  const s = await servicio(t, (_v, _n, res) => sse(res, [usa ? chat({ tool_calls: [{ id: 'x', function: { name: 'listo', arguments: '{"numero":7}' } }] }, 'tool_calls') : chat({ content: 'hola' }, 'stop')]));
  const m = await montar(t), escritos = m.amp.writes.length;
  const probar = async (x: Partial<Ajustes>) => (await m.pedir('ia/probar', ajustes({ url: s.url, ...x }))).j.resultado;
  assert.deepEqual(await probar({}), { ok: true, mensaje: 'Funciona: el modelo responde y sabe usar los controles del ampli.', modelos: ['m1', 'm2'] });
  usa = false;
  assert.match((await probar({})).mensaje, /no usó los controles/);
  assert.match((await probar({ modelo: '' })).mensaje, /elige un modelo/);
  assert.match((await probar({ servicio: 'openai' })).mensaje, /Falta la API key/);
  assert.match((await probar({ url: 'http://127.0.0.1:1' })).mensaje, /No pude conectar/);
  assert.equal(m.ia.config.elegido.id, 'claude-code');
  assert.equal(m.amp.writes.slice(escritos).filter((x) => [0x40, 0x41, 0x4c, 0x4e].includes(x[6]!)).length, 0);
});

test('claude code: su API key solo se usa si la persona lo permite, y el instalador solo corre si lo pide', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'vox-ia-')), f = path.join(dir, 'claude');
  writeFileSync(f, `#!${process.execPath}\nconsole.log(JSON.stringify({loggedIn:true,authMethod:process.env.ANTHROPIC_API_KEY?'api_key':'claude.ai',apiProvider:'firstParty'}))`);
  chmodSync(f, 0o755);
  assert.equal((await new Claude(dir, { programa: f, env: { PATH: '' } }).disponible()).ok, true);
  assert.deepEqual([entornoLimpio({ ANTHROPIC_API_KEY: 'k', DISABLE_TELEMETRY: '1' }).ANTHROPIC_API_KEY, entornoLimpio({ DISABLE_TELEMETRY: '1' }).DISABLE_TELEMETRY, entornoLimpio({ ANTHROPIC_API_KEY: 'k' }, true).ANTHROPIC_API_KEY], [undefined, '1', 'k']);
  assert.equal((await new Claude(dir, { programa: f, env: { ANTHROPIC_API_KEY: 'k' }, conClave: true }).disponible()).ok, true);
  const marca = path.join(dir, 'instalado');
  const m = await montar(t, `touch '${marca}'`);
  assert.equal((await m.pedir('ia/instalar', {})).codigo, 400);
  assert.equal(existsSync(marca), false);
  assert.equal((await m.pedir('ia/instalar', { confirmado: true })).codigo, 200);
  assert.equal(existsSync(marca), true);
  const mal = await montar(t, 'false | true');
  assert.match((await mal.pedir('ia/instalar', { confirmado: true })).j.error, /No se pudo instalar/);
});

test('instrucciones: sin internet no prometen buscar', () => {
  for (const f of [instrucciones, instruccionesHilo]) {
    assert.match(f('es'), /Prefiere entrevistas/);
    assert.doesNotMatch(f('es', false), /Prefiere entrevistas|una o dos búsquedas|La página muestra las fuentes|leer varias páginas|con su página/);
  }
});
