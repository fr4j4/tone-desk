import { idioma, t as _, tr } from '/idioma.js';
import { iniciarDictado } from '/dictado.js';
import { iniciarTamanos } from '/tamanos.js';
import { crearPerilla, numero } from '/perilla.js';
import { GRUPOS, PEDALES, ampli, cara, ui, vestirAmpli, vestirPedal } from '/equipo.js';
import { HACEN, claseDe, curvaAmpli, grafico, miniatura, seMueve } from '/graficos.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos); return e; };
const attr = (e, k, v) => { if (e.getAttribute(k) !== String(v)) e.setAttribute(k, v); };
/** Pone el texto o el valor solo si cambió: así no se pierde una selección ni se redibuja de más. */
const texto = (e, t) => { if (e.textContent !== t) e.textContent = t; };
const PRINCIPALES = ['gain', 'treble', 'middle', 'bass', 'presence', 'resonance', 'noiseReduction'];
const ELECCIONES = { OFF: _('Normal'), COLD: _('Fría'), HOT: _('Caliente'), A: 'A', AB: 'AB', ONE: '1', TWO: '2', THREE: '3' };
const LUGAR = { pedal1: _('Antes del ampli'), pedal2: _('Después del ampli'), reverb: _('Reverb, al final') };
const CADENA = ['pedal1', 'amp', 'pedal2', 'reverb'];
let opciones, estado, primeraVez = true;
const controles = new Map(); // ruta -> { recibir }
const nombreModelo = (id) => opciones.modelos.find((m) => m.id === id)?.nombre ?? id;
const tipoDe = (slot, id) => opciones.efectos[slot].tipos.find((t) => t.id === id);

for (const b of document.querySelectorAll('[data-ui]')) b.prepend(ui(b.dataset.ui));

/** Deja los hijos en ese orden, moviendo solo los que no están en su lugar. */
function ordenar(caja, nodos) {
  nodos.forEach((n, i) => { if (caja.children[i] !== n) caja.insertBefore(n, caja.children[i] ?? null); });
  while (caja.children.length > nodos.length) caja.lastElementChild.remove();
}

// ---- Ventanas. No son modales: el volumen, arriba, siempre queda a mano. ----
let volver = null;
function abrir(id) {
  const venia = document.activeElement;
  document.querySelectorAll('dialog[open]').forEach((d) => { if (d.id !== id) d.close(); });
  volver = venia;
  for (const p of [...$('avisos').children]) if (!p.querySelector('button')) p.remove();
  $('velo').hidden = false;
  if (!$(id).open) $(id).show();
}
const cerrar = () => document.querySelectorAll('dialog[open]').forEach((d) => d.close());
document.querySelectorAll('dialog').forEach((d) => {
  const x = el('button', { type: 'button', className: 'icono cerrar' }, ui('cerrar'));
  x.setAttribute('aria-label', _('Cerrar'));
  x.addEventListener('click', () => d.close());
  d.append(x);
  d.addEventListener('close', () => {
    if (document.querySelector('dialog[open]')) return;
    $('velo').hidden = true;
    if (volver?.isConnected) volver.focus({ preventScroll: true });
  });
});
$('velo').addEventListener('click', cerrar);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
document.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', cerrar));

function avisar(mensaje, accion) {
  // Uno a la vez, salvo los que todavía permiten recuperar algo.
  for (const p of [...$('avisos').children]) if (!p.querySelector('button')) p.remove();
  const p = el('p', {}, el('span', { textContent: mensaje }));
  if (accion) {
    const b = el('button', { type: 'button', textContent: accion.texto });
    b.addEventListener('click', () => { p.remove(); accion.hacer(); });
    p.append(b);
  }
  $('avisos').append(p);
  while ($('avisos').children.length > 3) $('avisos').firstChild.remove();
  setTimeout(() => p.remove(), accion ? 12000 : 6000);
}

// ---- Pedidos al servidor ----
const NO_MOSTRAR = { sueltos: _('No volver a mostrar para controles y efectos sueltos'), tonos: _('No volver a mostrar para presets y tipo de ampli') };
let responder = null;
function confirmar({ motivos, aviso }) {
  responder?.(false);
  texto($('d-confirmar-que'), motivos.length ? _('Cambia: {0}.', motivos.map(tr).join(', ')) : _('Es un sonido completo, y puede oírse a otro nivel.'));
  texto($('d-confirmar-no'), NO_MOSTRAR[aviso]);
  $('no-preguntar').checked = false;
  return new Promise((ok) => {
    responder = (si) => { responder = null; if (si && $('no-preguntar').checked) noMostrar(aviso); ok(si); };
    abrir('d-confirmar');
  });
}
/** Antes de cambiar a otro sonido con ajustes sin guardar. Responde si se sigue; guardar va primero. */
let decidir = null;
function preguntarGuardar({ nombre, tono, nuevo }) {
  decidir?.(false);
  const f = $('f-sin-guardar');
  f.reset();
  texto($('d-sin-guardar-que'), nuevo ? _('«{0}» todavía no está guardado. Si cambias de sonido, se pierde.', nombreTono()) : _('Si cambias de sonido, se pierden los ajustes que hiciste en «{0}».', nombreTono()));
  $('sin-guardar-nombre').hidden = !!tono;
  f.nombre.required = !tono;
  f.nombre.value = tono ? '' : nuevo ? nombre : _('{0} (mío)', nombre).slice(0, 60);
  texto($('sin-guardar-si'), tono ? _('Guardar en «{0}» y cambiar', nombre) : _('Guardar y cambiar'));
  return new Promise((ok) => {
    decidir = (si) => { decidir = null; if (si && $('sin-guardar-no').checked) void noMostrar('guardar'); ok(si); };
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!decidir || !await pedir(tono ? 'tono/actualizar' : 'guardar', tono ? { id: tono } : { nombre: f.nombre.value })) return;
      decidir?.(true);
      $('d-sin-guardar').close();
    };
    abrir('d-sin-guardar');
  });
}
$('sin-guardar-soltar').addEventListener('click', () => { decidir?.(true); $('d-sin-guardar').close(); });
$('d-sin-guardar').addEventListener('close', () => { if (!$('d-sin-guardar').open) decidir?.(false); });
const noMostrar = (aviso) => pedir('avisos', { aviso, mostrar: false });
$('confirmar-si').addEventListener('click', () => { responder?.(true); $('d-confirmar').close(); });
$('d-confirmar').addEventListener('close', () => { if (!$('d-confirmar').open) responder?.(false); });

/** `alConfirmar` permite enviar un valor más nuevo que el que hizo la pregunta. */
async function pedir(ruta, datos, alConfirmar) {
  try {
    const r = await fetch(`/api/${ruta}`, datos === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    const j = await r.json();
    if (j.sinGuardar && !datos.soltar) return await preguntarGuardar(j.sinGuardar) ? await pedir(ruta, { ...datos, soltar: true }) : null;
    if (j.confirmar && !datos.confirmado) {
      if (await confirmar(j.confirmar)) return await pedir(ruta, { ...(alConfirmar?.() ?? datos), confirmado: true });
      restaurarControles();
      return null;
    }
    if (!r.ok) throw new Error(j.error);
    return datos === undefined ? j : j.resultado ?? true;
  } catch (e) {
    avisar(e instanceof TypeError ? _('No hay conexión con la app. Revisa que siga abierta en el PC.') : tr(e.message));
    restaurarControles();
    return null;
  }
}
/** Si el servidor no aceptó el valor, la pantalla vuelve al real. */
function restaurarControles() {
  pedidos.clear();
  for (const k of enVuelo.keys()) enVuelo.set(k, null);
  controles.forEach((c) => c.soltarLocal?.());
  if (estado) pintarControles();
}
// Un envío por control a la vez, y siempre el último valor.
const enVuelo = new Map();
const pedidos = new Map(); // ruta -> valor que se ve mientras el servidor contesta
async function ajustar(ruta, valor) {
  pedidos.set(ruta, valor);
  if (estado?.programa) graficar(ruta.split('.')[0]);
  if (enVuelo.has(ruta)) { enVuelo.set(ruta, { valor }); return; }
  enVuelo.set(ruta, null);
  await pedir('ajustar', { ruta, valor }, () => {
    const v = pedidos.get(ruta) ?? valor;
    enVuelo.set(ruta, null);
    return { ruta, valor: v };
  });
  const sigue = enVuelo.get(ruta);
  enVuelo.delete(ruta);
  if (sigue) ajustar(ruta, sigue.valor); else pedidos.delete(ruta);
}

// ---- Controles ----
let ayuda = null;
/** La explicación usa la línea de cambios, que tiene alto fijo: nada se mueve. */
function ayudar(nombre, explica, valor) {
  ayuda = nombre ? { titulo: valor === undefined ? nombre : `${nombre} ${valor}`, detalle: explica } : null;
  if (estado) pintarUltimo();
}
const explicado = (e, c) => {
  for (const ev of ['pointerenter', 'focusin']) e.addEventListener(ev, () => ayudar(c.nombre, c.ayuda));
  for (const ev of ['pointerleave', 'focusout']) e.addEventListener(ev, () => ayudar());
  return e;
};
function llave(ruta, c) {
  const b = el('button', { type: 'button', className: 'llave' }, el('i'), el('span', { textContent: c.nombre }));
  b.setAttribute('role', 'switch');
  b.title = c.ayuda;
  b.addEventListener('click', () => ajustar(ruta, b.getAttribute('aria-checked') !== 'true'));
  controles.set(ruta, { recibir: (v) => attr(b, 'aria-checked', v) });
  return explicado(b, c);
}
function eleccion(ruta, c) {
  const botones = c.choices.map((v) => {
    const b = el('button', { type: 'button', textContent: ELECCIONES[v] ?? v });
    b.addEventListener('click', () => ajustar(ruta, v));
    return b;
  });
  const g = el('div', { className: 'segmentos' }, ...botones);
  g.setAttribute('role', 'group');
  g.setAttribute('aria-label', c.nombre);
  controles.set(ruta, { recibir: (v) => botones.forEach((b, i) => attr(b, 'aria-pressed', c.choices[i] === v)) });
  return explicado(el('div', { className: 'eleccion' }, el('span', { textContent: c.nombre }), g), c);
}
function perilla(ruta, c) {
  const p = crearPerilla(ruta, c, ajustar, ayudar);
  controles.set(ruta, p);
  return p.caja;
}
const control = (ruta, c) => (c.kind === 'bool' ? llave(ruta, c) : c.kind === 'choice' ? eleccion(ruta, c) : perilla(ruta, c));

const pedales = {}, eslabones = {}, SITIO = { ...LUGAR, amp: _('Ampli'), reverb: _('Reverb') };
function armar() {
  $('modelo').append(ui('abajo'));
  $('modelo').addEventListener('click', elegirAmpli);
  const volumen = $('fila-volumen');
  volumen.querySelector('.dial').append(...cara());
  volumen.before(...PRINCIPALES.map((k) => control(`amp.${k}`, opciones.amp[k])));
  $('interruptores').append(...Object.keys(opciones.amp).filter((k) => !PRINCIPALES.includes(k)).map((k) => control(`amp.${k}`, opciones.amp[k])));
  const punta = (t) => el('span', { className: 'punta', textContent: t }), cable = () => el('i', { className: 'cable' });
  $('cadena').append(punta(_('Guitarra')));
  for (const slot of CADENA) {
    const nombre = el('b');
    const b = el('button', { type: 'button', className: 'eslabon' }, el('small', { textContent: SITIO[slot] }), nombre);
    b.addEventListener('click', () => { irUnidad(slot); senalar(slot); });
    eslabones[slot] = { b, nombre };
    $('cadena').append(cable(), b);
    if (slot === 'amp') continue;
    const lienzo = el('canvas'), que = el('figcaption');
    attr(lienzo, 'aria-hidden', true);
    const elegir = el('button', { type: 'button', className: 'elegir' }, el('span'), ui('abajo'));
    elegir.addEventListener('click', () => elegirEfecto(slot));
    const guardar = el('button', { type: 'button', className: 'icono' }, ui('guardar'));
    guardar.setAttribute('aria-label', _('Guardar este efecto ({0})', LUGAR[slot].toLowerCase()));
    guardar.title = _('Guardar este efecto en el PC');
    guardar.addEventListener('click', () => guardarEfecto(slot));
    const pie = el('button', { type: 'button', className: 'encender' }, el('i', { className: 'led' }), ui('encender'));
    pie.setAttribute('role', 'switch');
    pie.addEventListener('click', () => ajustar(`${slot}.enabled`, pie.getAttribute('aria-checked') !== 'true'));
    controles.set(`${slot}.enabled`, { recibir: (v) => attr(pie, 'aria-checked', v) });
    const caja = el('article', { className: 'pedal unidad' }, el('header', {}, pie, elegir, guardar), el('figure', { className: 'visor' }, lienzo, que), el('div', { className: 'perillas' }));
    attr(caja, 'aria-label', LUGAR[slot]);
    caja.dataset.unidad = slot;
    pedales[slot] = { caja, lienzo, que, elegir, pie };
    $('efectos').append(caja);
  }
  $('cadena').append(cable(), punta(_('Parlante')));
  irUnidad('amp');
  const todos = () => { if (estado?.programa) CADENA.forEach((s) => graficar(s, true)); };
  new ResizeObserver(todos).observe(document.querySelector('.centro'));
  document.fonts?.ready.then(todos);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(animar);
}
function irUnidad(slot) {
  document.body.dataset.unidad = slot;
  for (const [s, e] of Object.entries(eslabones)) attr(e.b, 'aria-pressed', s === slot);
  if (estado?.programa) requestAnimationFrame(() => graficar(slot, true));
}
/** En el PC todo está a la vista: tocar un paso del camino solo muestra cuál es. */
function senalar(slot) {
  const u = slot === 'amp' ? $('amp') : pedales[slot].caja;
  u.classList.remove('senalado');
  void u.offsetWidth;
  u.classList.add('senalado');
}

// ---- Gráficos: siguen el valor que se ve en cada control ----
const vistos = {};
let reloj = 0;
const valorDe = (ruta, real) => pedidos.get(ruta) ?? estado.objetivos[ruta] ?? real;
function graficar(slot, siempre = false) {
  const p = estado.programa, de = slot === 'amp' ? p.amp : p[slot].params;
  const v = Object.fromEntries(Object.entries(de).map(([k, x]) => [k, valorDe(`${slot}.${k}`, x)]));
  const on = slot === 'amp' || valorDe(`${slot}.enabled`, p[slot].enabled);
  const clave = JSON.stringify([p[slot].type, on, v]);
  if (!siempre && vistos[slot] === clave) return;
  vistos[slot] = clave;
  if (slot === 'amp') curvaAmpli($('curva'), v, '#e9dcc0'); else grafico(pedales[slot].lienzo, p[slot].type, v, on, reloj);
}
/** En una pantalla de 165 cuadros por segundo, dibujar en todos carga la tarjeta gráfica sin que se note. */
const CUADRO_MS = 1000 / 30;
let dibujado = 0;
function animar(ms) {
  requestAnimationFrame(animar);
  if (ms - dibujado < CUADRO_MS - 2) return;
  dibujado = ms;
  reloj = ms / 1000;
  if (estado?.programa) for (const s of ['pedal1', 'pedal2']) if (estado.programa[s].enabled && seMueve(estado.programa[s].type)) graficar(s, true);
}

/** Si la página se queda pegada, al volver lo deja en el registro de la app: así se puede buscar la causa. */
let latido = performance.now();
setInterval(() => {
  const ahora = performance.now(), ms = Math.round(ahora - latido - 1000);
  latido = ahora;
  if (ms > 2000 && !oculta) void fetch('/api/pagina/pegada', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ms }) }).then((r) => r.json(), () => undefined);
  oculta = document.hidden;
}, 1000);
let oculta = document.hidden;
document.addEventListener('visibilitychange', () => { oculta = true; });

function pintarEfecto(slot, e) {
  const { caja, que, elegir, pie } = pedales[slot], k = eslabones[slot], t = tipoDe(slot, e.type);
  caja.classList.toggle('apagado', !e.enabled);
  k.b.classList.toggle('apagado', !e.enabled);
  if (caja.dataset.tipo === e.type) return;
  caja.dataset.tipo = e.type;
  for (const x of [caja, k.b]) vestirPedal(x, e.type);
  texto(k.nombre, t.nombre);
  texto(que, _(HACEN[claseDe(e.type, e.params)]));
  texto(elegir.firstChild, t.nombre);
  attr(elegir, 'aria-label', _('{0}. Cambiar el efecto', t.nombre));
  attr(pie, 'aria-label', _('{0}: encendido', t.nombre));
  for (const r of [...controles.keys()]) if (r.startsWith(`${slot}.`) && !r.endsWith('.enabled')) controles.delete(r);
  // Primero las perillas; los interruptores van juntos en el último lugar.
  const grupo = (si) => Object.entries(t.params).filter(([, f]) => (f.kind === 'bool' || f.kind === 'choice') === si).map(([c, f]) => control(`${slot}.${c}`, f));
  const giran = grupo(false), otros = grupo(true), caben = caja.querySelector('.perillas');
  caben.dataset.n = giran.length + (otros.length ? 1 : 0);
  caben.replaceChildren(...giran, ...(otros.length ? [el('div', { className: 'ajustes' }, ...otros)] : []));
}

function pintarControles() {
  const p = estado.programa;
  if (!p) return;
  for (const s of Object.keys(opciones.efectos)) pintarEfecto(s, p[s]);
  if ($('amp').dataset.modelo !== p.amp.model) {
    $('amp').dataset.modelo = p.amp.model;
    vestirAmpli($('amp'), p.amp.model);
    vestirAmpli(eslabones.amp.b, p.amp.model);
    texto($('modelo').firstChild, nombreModelo(p.amp.model));
    texto(eslabones.amp.nombre, nombreModelo(p.amp.model).split(', ')[0]);
  }
  for (const [ruta, c] of controles) {
    const [d, k] = ruta.split('.');
    const real = d === 'amp' ? p.amp[k] : k === 'enabled' ? p[d].enabled : p[d].params[k];
    c.recibir(valorDe(ruta, real), real);
  }
  CADENA.forEach((s) => graficar(s));
}

// ---- Elegir ampli o efecto ----
const ficha = (nombre, detalle, actual, hacer, ...antes) => {
  const b = el('button', { type: 'button', className: 'ficha' }, ...antes, el('span', {}, el('b', { textContent: nombre }), ...(detalle ? [el('small', { textContent: detalle })] : [])));
  b.setAttribute('aria-pressed', actual);
  b.addEventListener('click', () => { cerrar(); hacer(); });
  return b;
};
function mostrarElegir(titulo, partes) {
  texto($('d-elegir-t'), titulo);
  $('elegir').replaceChildren(...partes.filter(([, f]) => f.length).flatMap(([t, f]) => [el('h3', { textContent: t }), el('div', { className: 'fichas' }, ...f)]));
  abrir('d-elegir');
  $('d-elegir').scrollTop = 0;
  ($('elegir').querySelector('[aria-pressed="true"]') ?? $('d-elegir-t')).focus({ preventScroll: true });
}
function elegirAmpli() {
  const vistos = new Set(GRUPOS.flatMap(([, ids]) => ids));
  const grupos = [...GRUPOS.map(([n, ids]) => [_(n), ids]), [_('Otros'), opciones.modelos.map((m) => m.id).filter((id) => !vistos.has(id))]];
  mostrarElegir(_('Elige el tipo de ampli'), grupos.map(([t, ids]) => [t, ids.map((id) => {
    const muestra = el('i', { className: 'muestra' });
    vestirAmpli(muestra, id);
    const [nombre, ...canal] = nombreModelo(id).split(', ');
    return ficha(nombre, canal.join(', '), estado.programa?.amp.model === id, () => ajustar('amp.model', id), muestra);
  })]));
}
const pastilla = (tipo) => { const i = el('i', { className: 'pastilla' }, miniatura(tipo)); vestirPedal(i, tipo); return i; };
function elegirEfecto(slot) {
  const actual = estado.programa?.[slot].type;
  mostrarElegir(_('Elige el efecto · {0}', LUGAR[slot].toLowerCase()), [
    [_('Tus efectos guardados'), estado.efectos.filter((x) => x.slot === slot).map((x) => ficha(x.name, tipoDe(slot, x.type).nombre, x.puesto, () => pedir('efecto', { id: x.id }), pastilla(x.type)))],
    [_('Todos'), opciones.efectos[slot].tipos.map((t) => ficha(t.nombre, t.ayuda, t.id === actual, () => ajustar(`${slot}.type`, t.id), pastilla(t.id)))],
  ]);
}

// ---- Volumen ----
function pintarVolumen() {
  const v = estado.volumen, lee = estado.conexion.soloLectura, actual = v.actual === null ? '–' : numero(v.actual);
  texto($('vol'), actual); texto($('chip-vol'), actual);
  texto($('tope'), v.tope === null || v.bloqueado ? '' : _('tope {0}', numero(v.tope)));
  for (const k of ['--p', '--m']) $('fila-volumen').style.setProperty(k, (v.actual ?? 0) / 10);
  $('amp').classList.toggle('bloqueado', v.bloqueado);
  attr($('bloqueo'), 'aria-checked', v.bloqueado);
  if ($('chip-candado').dataset.b !== String(v.bloqueado)) { $('chip-candado').dataset.b = v.bloqueado; $('chip-candado').replaceChildren(ui(v.bloqueado ? 'candado' : 'abierto')); }
  $('chip-volumen').classList.toggle('abierto', !v.bloqueado);
  texto($('chip-estado'), v.bloqueado ? _(', bloqueado') : _(', sin bloqueo'));
  $('bajar').disabled = $('cero').disabled = v.bloqueado || lee || !v.actual;
  $('subir').disabled = v.bloqueado || lee || v.subiendo || v.actual === null || v.actual >= v.tope;
  $('cambiar-tope').disabled = v.bloqueado || v.tope === null;
  texto($('volumen-nota'), v.bloqueado ? _('La app no lo cambia. Muévelo en el ampli.') : _('Para silenciar rápido usa Power Level, en el ampli.'));
  texto($('d-tope-actual'), numero(v.tope ?? 0));
  const sube = Math.min(10, v.tope + v.pasoTope), baja = Math.max(0, v.tope - v.pasoTope);
  texto($('tope-subir'), _('Sí, subir el tope a {0}', numero(sube)));
  $('tope-subir').hidden = sube === v.tope;
  $('tope-subir').disabled = v.bloqueado;
  $('d-tope-bloqueado').hidden = !v.bloqueado;
  texto($('tope-bajar'), _('Bajar el tope a {0}', numero(baja)));
  $('tope-bajar').hidden = baja === v.tope;
  texto($('d-activar-vol'), actual);
}
$('bajar').addEventListener('click', () => pedir('volumen/bajar', { cuanto: 1 }));
$('cero').addEventListener('click', () => pedir('volumen/bajar', { cuanto: 10 }));
$('subir').addEventListener('click', () => pedir('volumen/subir', {}));
$('bloqueo').addEventListener('click', () => pedir('volumen/bloquear', { bloqueado: !estado.volumen.bloqueado }));
$('cambiar-tope').addEventListener('click', () => abrir('d-tope'));
$('chip-volumen').addEventListener('click', () => { cerrar(); ir('equipo'); irUnidad('amp'); $('bloqueo').scrollIntoView({ block: 'nearest' }); $('bloqueo').focus({ preventScroll: true }); });
const tope = (signo) => async () => {
  const { tope: desde, pasoTope } = estado.volumen;
  await pedir('volumen/tope', { desde, a: Math.min(10, Math.max(0, Math.round((desde + signo * pasoTope) * 10) / 10)), confirmado: signo > 0 });
  $('d-tope').close();
};
$('tope-subir').addEventListener('click', tope(1));
$('tope-bajar').addEventListener('click', tope(-1));

// ---- Línea de cambios ----
const QUIEN = { persona: _('Tú'), ia: _('Asistente'), ampli: _('Ampli') };
const FUERTE = _('Puede sonar más fuerte');
let vozPrevia = '';
function pintarUltimo() {
  const c = estado.conexion;
  const e = estado.historial.find((x) => !x.deshecho);
  const fuerte = !!e?.masFuerte.length;
  let titulo = _('Aún no hay cambios'), detalle = _('Aquí verás qué cambió y para qué sirve cada control.');
  if (!c.ok) { titulo = _('Sin conexión con el ampli'); detalle = (!c.error && tr(c.motivo)) || _('Enciéndelo y revisa el cable USB. La app se conecta sola.'); }
  else if (c.soloLectura) { titulo = _('Solo lectura'); detalle = [tr(c.motivo), _('Pon Power Level al mínimo y activa.')].filter(Boolean).join(' '); }
  else if (e) { titulo = `${QUIEN[e.quien]}: ${tr(e.titulo)}`; detalle = [...(fuerte ? [FUERTE] : []), e.cambios.map((x) => tr(x.texto)).join('; ') || _('Sin diferencias con lo anterior')].join(' · '); }
  const voz = `${titulo}. ${detalle}`;
  if (voz !== vozPrevia) { vozPrevia = voz; texto($('ultimo-voz'), voz); }
  const conAyuda = ayuda && c.ok && !c.soloLectura;
  texto($('ultimo-titulo'), conAyuda ? ayuda.titulo : titulo);
  texto($('ultimo-detalle'), conAyuda ? ayuda.detalle : detalle);
  $('ultimo').classList.toggle('ojo', !conAyuda && (!c.ok || c.soloLectura || fuerte));
  $('deshacer').hidden = !c.ok || c.soloLectura;
  $('activar').hidden = !c.ok || !c.soloLectura;
  $('conectar').hidden = c.ok;
  $('deshacer').disabled = !estado.puedeDeshacer;
  if ($('d-historial').open) pintarHistorial();
}
function pintarHistorial() {
  const clave = JSON.stringify(estado.historial);
  if ($('lista-historial').dataset.clave === clave) return;
  $('lista-historial').dataset.clave = clave;
  $('lista-historial').replaceChildren(...estado.historial.map((e) => el('li', { className: e.deshecho ? 'deshecho' : '' },
    el('strong', { textContent: `${QUIEN[e.quien]}: ${tr(e.titulo)}${e.deshecho ? ` (${_('deshecho')})` : ''}` }),
    ...(e.masFuerte.length ? [el('em', { textContent: `${FUERTE}.` })] : []),
    el('span', { textContent: e.cambios.map((c) => tr(c.texto)).join('; ') || _('Sin diferencias con lo anterior.') }))));
  if (!estado.historial.length) $('lista-historial').append(el('li', { textContent: _('Aún no hay cambios.') }));
}
$('ultimo').addEventListener('click', () => { if (!estado) return; if (!estado.conexion.ok) return void abrirConfig('conexion'); if (estado.conexion.soloLectura && estado.conexion.ok) return $('activar').click(); pintarHistorial(); abrir('d-historial'); });
$('deshacer').addEventListener('click', () => pedir('deshacer', {}));
$('activar').addEventListener('click', () => { $('activar-no').checked = false; abrir('d-activar'); });
$('activar-si').addEventListener('click', async () => { if (!await pedir('activar', { confirmado: true })) return; if ($('activar-no').checked) await noMostrar('activar'); $('d-activar').close(); });

// ---- Biblioteca ----
let clase = 'preset', soloFavoritos = false, soloMios = false;
const filas = new Map();
const porNombre = (a, b) => b.favorito - a.favorito || a.name.localeCompare(b.name, idioma);
function visibles(c = clase, filtrar = true) {
  const q = filtrar ? plano($('buscar').value.trim()).split(/\s+/) : [];
  const de = c === 'tono' ? estado.tonos : estado.efectos;
  return de.filter((t) => {
    if (!filtrar) return true;
    if (soloFavoritos && !t.favorito || c === 'tono' && estilo && t.style !== estilo) return false;
    const busca = plano(`${t.name} ${t.slot ? tipoDe(t.slot, t.type).nombre : `${t.artist} ${t.song} ${t.style} ${tr(t.style)} ${nombreModelo(t.modelo)}`}`);
    return q.every((w) => busca.includes(w));
  }).sort(porNombre);
}
const cargar = (c, id) => pedir(c, { id });

// Presets: vienen con la app y no cambian, así que se piden una sola vez.
let presets = null, estilo = '';
const plano = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const filasPreset = new Map(), titulosEstilo = new Map();
const estilos = $('estilos');
estilos.addEventListener('change', () => { estilo = estilos.value; pintarBiblioteca(); $('lista').scrollTop = 0; });
const deQuien = (x) => [x.artista, x.cancion === x.nombre ? '' : x.cancion].filter(Boolean).join(' · ') || tr(x.estilo);
async function traerPresets() {
  presets = [];
  presets = (await pedir('presets')) ?? null;
  if (!presets) return;
  const porEstilo = (a, b) => (b === 'Neoclásico') - (a === 'Neoclásico') || tr(a).localeCompare(tr(b), idioma);
  presets.sort((a, b) => porEstilo(a.estilo, b.estilo) || deQuien(a).localeCompare(deQuien(b), idioma));
  for (const x of presets) x.busca = plano(`${x.nombre} ${x.artista} ${x.cancion} ${x.estilo} ${tr(x.estilo)} ${nombreModelo(x.modelo)}`);
  pintarBiblioteca();
}
/** Las categorías de la app y las que la persona inventó. */
function pintarEstilos() {
  const todas = [...new Set([...(presets ?? []).map((x) => x.estilo), ...estado.tonos.map((t) => t.style).filter(Boolean)])].sort((a, b) => tr(a).localeCompare(tr(b), idioma));
  const clave = todas.join('|');
  if (estilos.dataset.clave === clave) return;
  estilos.dataset.clave = clave;
  if (!todas.includes(estilo)) estilo = '';
  estilos.replaceChildren(el('option', { value: '', textContent: _('Categoría') }), ...todas.map((e) => el('option', { value: e, textContent: tr(e) })));
  estilos.value = estilo;
  $('categorias').replaceChildren(...todas.map((e) => el('option', { value: tr(e) })));
}
/** Si escribe una categoría de la app en su idioma, se guarda la misma, no una nueva. */
const claveEstilo = (t) => [...estilos.options].find((o) => o.value && plano(o.textContent) === plano(t.trim()))?.value ?? t.trim();
function filaPreset(x) {
  let f = filasPreset.get(x.id);
  if (!f) {
    const muestra = el('i', { className: 'muestra' }, el('u'), el('u'), el('u'));
    vestirAmpli(muestra, x.modelo);
    ['pedal1', 'pedal2', 'reverb'].forEach((s, i) => muestra.children[i].style.setProperty('--luz', x.efectos[s] ? PEDALES[x.efectos[s]].luz : '#34363a'));
    const abrirla = el('button', { type: 'button', className: 'fila-abrir' }, muestra, el('span', {}, el('b', { textContent: x.nombre }), el('small', { textContent: deQuien(x) })));
    abrirla.addEventListener('click', () => cargar('preset', x.id));
    const info = el('button', { type: 'button', className: 'icono' }, ui('mas'));
    info.setAttribute('aria-label', _('De dónde sale: {0}', x.nombre));
    info.addEventListener('click', () => verPreset(x));
    const estrella = el('button', { type: 'button', className: 'icono estrella' }, ui('estrella'));
    estrella.setAttribute('aria-label', _('Favorito: {0}', x.nombre));
    estrella.addEventListener('click', () => pedir('favorito', { clase: 'preset', id: x.id, favorito: estrella.getAttribute('aria-pressed') !== 'true' }));
    f = { li: el('div', { className: 'fila' }, abrirla, estrella, info), abrirla, estrella };
    filasPreset.set(x.id, f);
  }
  attr(f.abrirla, 'aria-pressed', estado.tono?.preset === x.id);
  attr(f.estrella, 'aria-pressed', estado.presetsFavoritos.includes(x.id));
  return f.li;
}
const CERTEZA = { 'ajustes publicados': _('Los ajustes salen de una publicación, adaptados a este ampli.'), 'equipo conocido': _('El equipo está documentado; los ajustes son una adaptación a este ampli.'), aproximado: _('Es una aproximación: hay poca información del equipo original.') };
let presetVisto = null;
function verPreset(x) {
  presetVisto = x;
  texto($('d-preset-t'), x.nombre);
  const parte = (t, v) => (v ? [el('h3', { textContent: t }), el('p', { textContent: v })] : []);
  $('preset-cuerpo').replaceChildren(el('p', { className: 'de-quien', textContent: deQuien(x) }), el('p', { textContent: x.descripcion }), ...parte(_('Con tu guitarra'), x.guitarra), ...parte(_('El equipo original'), x.equipo), ...parte(_('Qué tan cerca está'), CERTEZA[x.certeza] ?? x.certeza),
    ...(x.fuentes.length ? [el('h3', { textContent: _('Fuentes') }), el('ul', {}, ...x.fuentes.map((f) => el('li', {}, el('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer', textContent: f.titulo }))))] : []));
  abrir('d-preset');
}
$('preset-probar').addEventListener('click', () => { cerrar(); cargar('preset', presetVisto.id); });
$('preset-guardar').addEventListener('click', async () => { const r = await pedir('preset/guardar', { id: presetVisto.id }); if (r) { cerrar(); avisar(_('Guardado en tus presets: {0}', r.nombre)); } });
function nodosPreset() {
  if (!presets) { void traerPresets(); return []; }
  if (soloMios) return [];
  const q = plano($('buscar').value.trim()).split(/\s+/);
  const hay = presets.filter((x) => (!estilo || x.estilo === estilo) && (!soloFavoritos || estado.presetsFavoritos.includes(x.id)) && q.every((w) => x.busca.includes(w)));
  let antes = null;
  return hay.flatMap((x) => {
    if (x.estilo === antes) return [filaPreset(x)];
    antes = x.estilo;
    if (!titulosEstilo.has(antes)) titulosEstilo.set(antes, el('h3', { textContent: tr(antes) }));
    return [titulosEstilo.get(antes), filaPreset(x)];
  });
}
function fila(c, t) {
  let f = filas.get(`${c}-${t.id}`);
  if (!f) {
    const muestra = c === 'tono' ? el('i', { className: 'muestra' }, el('u'), el('u'), el('u')) : el('i', { className: 'pastilla' });
    const abrirla = el('button', { type: 'button', className: 'fila-abrir' }, muestra, el('span', {}, el('b'), el('small')));
    if (c === 'tono') { const u = el('em', { className: 'insignia-u', textContent: _('U'), title: _('Creado por ti') }); u.append(el('span', { className: 'oculto', textContent: ` (${_('Creado por ti')})` })); muestra.after(u); }
    abrirla.addEventListener('click', () => cargar(c, t.id));
    const estrella = el('button', { type: 'button', className: 'icono estrella' }, ui('estrella'));
    estrella.addEventListener('click', () => pedir('favorito', { clase: c, id: t.id, favorito: estrella.getAttribute('aria-pressed') !== 'true' }));
    const mas = el('button', { type: 'button', className: 'icono' }, ui('mas'));
    mas.addEventListener('click', () => editar(c, t.id));
    f = { li: el('div', { className: 'fila' }, abrirla, estrella, mas), abrirla, muestra, estrella, mas };
    filas.set(`${c}-${t.id}`, f);
  }
  const [nombre, detalle] = f.abrirla.lastChild.children;
  texto(nombre, t.name);
  if (c === 'tono') {
    texto(detalle, t.song || nombreModelo(t.modelo));
    vestirAmpli(f.muestra, t.modelo);
    ['pedal1', 'pedal2', 'reverb'].forEach((s, i) => { f.muestra.children[i].style.setProperty('--luz', t.efectos[s] ? PEDALES[t.efectos[s]].luz : '#34363a'); });
  } else {
    texto(detalle, tipoDe(t.slot, t.type).nombre);
    if (f.muestra.dataset.tipo !== t.type) { f.muestra.dataset.tipo = t.type; f.muestra.replaceChildren(miniatura(t.type)); vestirPedal(f.muestra, t.type); }
  }
  attr(f.abrirla, 'aria-pressed', c === 'tono' ? estado.tono?.id === t.id : t.puesto);
  attr(f.estrella, 'aria-pressed', t.favorito);
  attr(f.estrella, 'aria-label', _('Favorito: {0}', t.name));
  attr(f.mas, 'aria-label', c === 'tono' ? _('Cambiar los datos o borrar: {0}', t.name) : _('Cambiar nombre o borrar: {0}', t.name));
  return f.li;
}
const titulos = Object.fromEntries(Object.entries(LUGAR).map(([s, t]) => [s, el('h3', { textContent: t })]));
const tituloMios = el('h3', { textContent: _('Míos') });
const vacio = el('p', { className: 'vacio' });
function pintarBiblioteca() {
  const hay = visibles(clase === 'preset' ? 'tono' : 'efecto');
  pintarEstilos();
  let nodos;
  $('nuevo').hidden = $('filtros').hidden = clase === 'efecto';
  if (clase === 'preset') nodos = [...(hay.length && !soloMios ? [tituloMios] : []), ...hay.map((t) => fila('tono', t)), ...nodosPreset()];
  else nodos = Object.keys(LUGAR).flatMap((s) => { const de = hay.filter((x) => x.slot === s); return de.length ? [titulos[s], ...de.map((t) => fila('efecto', t))] : []; });
  if (!nodos.length) {
    const total = clase === 'efecto' ? estado.efectos.length : soloMios ? estado.tonos.length : 1;
    texto(vacio, total ? _('Nada coincide con esa búsqueda.') : clase === 'preset' ? _('Todavía no tienes presets propios. Crea uno, o toca Guardar junto al nombre de lo que suena.') : _('Todavía no hay efectos guardados. Ajusta un efecto y toca el marcador junto a su nombre: queda aquí para usarlo con cualquier preset.'));
    nodos = [vacio];
  }
  ordenar($('lista'), nodos);
  const t = estado.tonos.length, e = estado.efectos.length;
  texto($('lista-pie'), clase === 'preset' ? _('{0} presets, {1} tuyos', (presets?.length ?? 0) + t, t) : e === 1 ? _('1 efecto guardado') : _('{0} efectos guardados', e));
}
document.querySelectorAll('[data-clase]').forEach((b) => b.addEventListener('click', () => {
  clase = b.dataset.clase;
  document.querySelectorAll('[data-clase]').forEach((x) => attr(x, 'aria-pressed', x === b));
  if (estado) pintarBiblioteca();
}));
document.querySelectorAll('[data-de]').forEach((b) => b.addEventListener('click', () => {
  soloMios = b.dataset.de === 'mios';
  document.querySelectorAll('[data-de]').forEach((x) => attr(x, 'aria-pressed', x === b));
  if (estado) pintarBiblioteca();
  $('lista').scrollTop = 0;
}));
$('buscar').addEventListener('input', () => estado && pintarBiblioteca());
$('solo-favoritos').addEventListener('click', () => { soloFavoritos = !soloFavoritos; attr($('solo-favoritos'), 'aria-pressed', soloFavoritos); if (estado) pintarBiblioteca(); });

const rapidos = new Map();
function pintarRapidos() {
  const todos = [...visibles('tono', false).map((t) => ['tono', t]), ...visibles('efecto', false).map((t) => ['efecto', t])];
  const fav = todos.filter(([, t]) => t.favorito);
  ordenar($('rapidos'), (fav.length ? fav : todos.slice(0, 8)).map(([c, t]) => {
    let b = rapidos.get(`${c}-${t.id}`);
    if (!b) { b = el('button', { type: 'button' }, el('i'), el('span')); b.addEventListener('click', () => cargar(c, t.id)); rapidos.set(`${c}-${t.id}`, b); }
    b.firstChild.style.setProperty('--placa', c === 'tono' ? ampli(t.modelo).placa : PEDALES[t.type].placa);
    texto(b.lastChild, t.name);
    attr(b, 'aria-pressed', c === 'tono' ? estado.tono?.id === t.id : t.puesto);
    return b;
  }));
}
const saltar = (paso) => () => {
  const l = visibles('tono', false);
  if (!l.length) return;
  const i = l.findIndex((t) => t.id === estado.tono?.id);
  cargar('tono', l[i < 0 ? 0 : (i + paso + l.length) % l.length].id);
};
$('anterior').addEventListener('click', saltar(-1));
$('siguiente').addEventListener('click', saltar(1));

// Los mismos datos opcionales al crear, guardar y editar un preset propio.
const DATOS = [['estilo', 'style'], ['artista', 'artist'], ['cancion', 'song'], ['guitarra', 'guitar'], ['comentarios', 'comments']];
for (const id of ['f-nuevo', 'f-guardar', 'f-item']) {
  const campo = (nombre, texto, extra) => el('label', {}, `${texto} `, el('input', { name: nombre, autocomplete: 'off', ...extra }));
  const categoria = campo('estilo', _('Categoría'), { maxLength: 40, placeholder: _('Por ejemplo, Blues o Para practicar') });
  categoria.lastChild.setAttribute('list', 'categorias');
  $(id).querySelector('.dialogo-botones').before(el('details', { className: 'mas-datos' }, el('summary', { textContent: _('Más datos (opcional)') }), categoria,
    el('div', { className: 'dos' }, campo('artista', _('Artista'), { maxLength: 80 }), campo('cancion', _('Canción'), { maxLength: 80 })), campo('guitarra', _('Guitarra o pastilla'), { maxLength: 120 }),
    el('label', {}, `${_('Notas')} `, el('textarea', { name: 'comentarios', maxLength: 300, rows: 2 }))));
}
function ponerDatos(f, notas = {}, abierto = false) {
  for (const [campo, de] of DATOS) f.elements[campo].value = campo === 'estilo' ? tr(notas[de] ?? '') : notas[de] ?? '';
  f.querySelector('.mas-datos').open = abierto;
}
const leerDatos = (f) => Object.fromEntries(DATOS.map(([campo]) => [campo, campo === 'estilo' ? claveEstilo(f.elements[campo].value) : f.elements[campo].value]));

let editando = null;
function editar(c, id) {
  const t = (c === 'tono' ? estado.tonos : estado.efectos).find((x) => x.id === id);
  if (!t) return;
  editando = { clase: c, id, name: t.name };
  texto($('d-item-t'), t.name);
  $('f-item').nombre.value = t.name;
  ponerDatos($('f-item'), t, true);
  $('f-item').querySelector('.mas-datos').hidden = c !== 'tono';
  $('item-borrar').hidden = false;
  abrir('d-item');
}
/** El nombre de lo que suena. Si todavía no está guardado, cambia solo el nombre. */
function nombrarActual() {
  if (!estado?.tono) return;
  if (estado.tono.id) return editar('tono', estado.tono.id);
  editando = null;
  texto($('d-item-t'), _('Nombre y datos'));
  $('f-item').nombre.value = nombreTono();
  ponerDatos($('f-item'), estado.tono.notas, true);
  $('f-item').querySelector('.mas-datos').hidden = false;
  $('item-borrar').hidden = true;
  abrir('d-item');
}
$('ir-tonos').addEventListener('click', nombrarActual);
$('sonido-nombre').addEventListener('click', nombrarActual);
$('f-item').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!editando) { if (await pedir('sonido/nombrar', { nombre: e.target.nombre.value, ...leerDatos(e.target) })) $('d-item').close(); return; }
  const { clase: c, id } = editando;
  if (await pedir('renombrar', { clase: c, id, nombre: e.target.nombre.value, ...(c === 'tono' ? leerDatos(e.target) : {}) })) $('d-item').close();
});
async function borrar({ clase: c, id, name }) {
  const r = await pedir('borrar', { clase: c, id });
  if (!r) return;
  cerrar();
  avisar(_('Borrado: {0}', name), { texto: _('Recuperar'), hacer: () => pedir('recuperar', { clase: c, id, llave: r.llave }) });
}
$('item-borrar').addEventListener('click', () => borrar(editando));

// ---- El sonido actual: su menú, y crear uno a mano ----
$('mas-sonido').addEventListener('click', () => {
  if (!estado?.tono) return;
  const { id, preset, modificado } = estado.tono, t = estado.tonos.find((x) => x.id === id);
  texto($('d-sonido-t'), nombreTono());
  $('sonido-favorito').hidden = $('sonido-borrar').hidden = !t;
  $('sonido-volver').hidden = !(t && modificado);
  $('sonido-origen').hidden = !preset;
  texto($('sonido-favorito').lastElementChild, t?.favorito ? _('Quitar de favoritos') : _('Marcar como favorito'));
  abrir('d-sonido');
});
$('sonido-copia').addEventListener('click', () => abrirGuardar(null, true));
$('sonido-favorito').addEventListener('click', () => { const t = estado.tonos.find((x) => x.id === estado.tono.id); cerrar(); if (t) void pedir('favorito', { clase: 'tono', id: t.id, favorito: !t.favorito }); });
$('sonido-volver').addEventListener('click', () => { cerrar(); void pedir('tono', { id: estado.tono.id, soltar: true }); });
$('sonido-origen').addEventListener('click', async () => { if (!presets) await traerPresets(); const x = presets?.find((p) => p.id === estado.tono.preset); if (x) verPreset(x); });
$('sonido-borrar').addEventListener('click', () => { const t = estado.tonos.find((x) => x.id === estado.tono.id); if (t) void borrar({ clase: 'tono', id: t.id, name: t.name }); });
const crearNuevo = () => { $('f-nuevo').reset(); ponerDatos($('f-nuevo')); abrir('d-nuevo'); $('f-nuevo').nombre.focus(); };
for (const id of ['nuevo', 'sonido-nuevo']) $(id).addEventListener('click', crearNuevo);
$('f-nuevo').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!await pedir('sonido/crear', { nombre: e.target.nombre.value, desdeCero: e.target.desde.value === 'cero', ...leerDatos(e.target) })) return;
  cerrar();
  ir('equipo');
  avisar(_('Elige el ampli y los efectos, mueve las perillas y toca Guardar.'));
});

// ---- Guardar ----
/** `sonido`: uno que preparó el asistente en una respuesta. Sin él, se guarda lo que suena ahora. */
let sonidoGuardar = null;
function abrirGuardar(sonido = null, copia = false) {
  if (!estado) return;
  sonidoGuardar = sonido;
  const t = estado.tono, puede = !sonido && !copia && !!t?.id && t.modificado;
  $('f-guardar').reset();
  // Un sonido que todavía no es de la persona ya trae su nombre: guardarlo es un toque más.
  $('f-guardar').nombre.value = sonido ? tr(sonido.nombre) : !t?.id && t?.nombre !== 'Sin nombre' ? nombreTono() ?? '' : '';
  $('actualizar-caja').hidden = !puede;
  ponerDatos($('f-guardar'), sonido ? {} : t?.notas);
  if (puede) texto($('actualizar'), _('Guardar los cambios en «{0}»', t.nombre));
  abrir('d-guardar');
}
$('guardar').addEventListener('click', () => abrirGuardar());
$('actualizar').addEventListener('click', async () => { const r = await pedir('tono/actualizar', { id: estado.tono.id }); if (r) { $('d-guardar').close(); avisar(_('Preset actualizado: {0}', r.nombre)); } });
$('f-guardar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const datos = { nombre: e.target.nombre.value, ...leerDatos(e.target) };
  const r = await (sonidoGuardar ? pedir('sonido/guardar', { id: sonidoGuardar.id, ...datos }) : pedir('guardar', datos));
  if (r) { $('d-guardar').close(); avisar(_('Preset guardado: {0}', r.nombre)); }
});
let slotGuardar = null;
function guardarEfecto(slot) {
  if (!estado?.programa) return;
  slotGuardar = slot;
  $('f-guardar-efecto').reset();
  texto($('d-guardar-efecto-que'), _('Guarda {0} con sus ajustes, para usarlo con cualquier preset.', tipoDe(slot, estado.programa[slot].type).nombre));
  abrir('d-guardar-efecto');
}
$('f-guardar-efecto').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await pedir('efecto/guardar', { slot: slotGuardar, nombre: e.target.nombre.value });
  if (r) { $('d-guardar-efecto').close(); avisar(_('Efecto guardado: {0}', r.nombre)); }
});

// ---- Configuración ----
function verSeccion(cual) {
  document.querySelectorAll('[data-config]').forEach((b) => (b.dataset.config === cual ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
  for (const s of $('config-cuerpo').children) s.hidden = s.id !== `config-${cual}`;
  $('config-cuerpo').scrollTop = 0;
  if (cual === 'conexion') { resultadoPuerto(''); pintarConexion(); void cargarPuertos(); }
}
document.querySelectorAll('[data-config]').forEach((b) => b.addEventListener('click', () => verSeccion(b.dataset.config)));
async function abrirConfig(cual) {
  const ia = await cargarIA();
  verSeccion(cual ?? (ia ? 'ia' : 'conexion'));
  abrir('d-config');
}
$('conectar').addEventListener('click', () => abrirConfig('conexion'));

// Conexión: buscar solo lista puertos. El servidor comprueba el elegido antes de usarlo.
let puertos = null, puertosCon = null;
function pintarConexion() {
  const c = estado.conexion, real = c.modo === 'ampli';
  $('con-ahora').classList.toggle('ok', c.ok);
  $('con-real').hidden = $('con-buscar').hidden = !real;
  texto($('con-estado'), !real ? _('Estás usando el simulador') : c.ok ? _('Ampli conectado') : _('Sin conexión con el ampli'));
  texto($('con-detalle'), !real ? _('No hay ningún ampli real en uso.') : c.ok ? c.puerto ?? '' : (!c.error && tr(c.motivo)) || _('Enciéndelo y revisa el cable USB. La app se conecta sola.'));
  // El ampli apareció o se fue: la lista cambió.
  if (puertosCon !== null && puertosCon !== c.ok && !$('config-conexion').hidden) { puertosCon = c.ok; void cargarPuertos(); }
  if (!puertos) return;
  const clave = JSON.stringify([puertos, c.ok, c.puerto]);
  if ($('con-puertos').dataset.clave === clave) return;
  $('con-puertos').dataset.clave = clave;
  const uno = (puerto, nombre, detalle) => {
    const b = el('button', { type: 'button', className: 'servicio' }, el('i'), el('span', {}, el('b', { textContent: nombre }), el('small', { textContent: detalle })));
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', puertos.elegido === puerto);
    b.addEventListener('click', () => usarPuerto(puerto));
    return b;
  };
  const guardado = puertos.elegido && !puertos.puertos.includes(puertos.elegido) ? [puertos.elegido] : [];
  $('con-puertos').replaceChildren(
    uno(null, _('Automático'), puertos.automatico ? _('Encontrado: {0}', puertos.automatico) : _('Busca el puerto del ampli por su nombre. Ahora no aparece.')),
    ...[...puertos.puertos, ...guardado].map((p) => uno(p, p, c.ok && c.puerto === p ? _('En uso') : guardado.includes(p) ? _('Ahora no aparece') : p === puertos.automatico ? _('Parece tu ampli') : _('Otro aparato MIDI'))));
}
function resultadoPuerto(mensaje, bien) {
  $('con-resultado').hidden = !mensaje;
  texto($('con-resultado'), mensaje);
  $('con-resultado').classList.toggle('mal', bien === false);
}
async function cargarPuertos(buscar) {
  if (estado.conexion.modo !== 'ampli') return;
  puertosCon = estado.conexion.ok;
  puertos = await pedir(...(buscar ? ['conexion/buscar', {}] : ['conexion'])) ?? puertos;
  pintarConexion();
}
$('con-buscar').addEventListener('click', async () => {
  $('con-buscar').disabled = true;
  resultadoPuerto(_('Buscando…'));
  await cargarPuertos(true);
  $('con-buscar').disabled = false;
  if (!puertos) return resultadoPuerto('');
  const n = puertos.puertos.length;
  resultadoPuerto(puertos.automatico ? _('Encontré el ampli.') : n ? _('No encontré el ampli, pero hay otros puertos en la lista.') : _('No encontré ningún puerto MIDI. Enciende el ampli, revisa el cable USB y vuelve a buscar.'), !!puertos.automatico);
});
async function usarPuerto(puerto) {
  resultadoPuerto(_('Comprobando…'));
  const r = await pedir('conexion/elegir', { puerto });
  resultadoPuerto(r ? _('Listo, el ampli está conectado.') : '', true);
  await cargarPuertos();
  return r;
}
$('f-puerto').addEventListener('submit', async (e) => { e.preventDefault(); if (await usarPuerto(e.target.puerto.value)) e.target.reset(); });
$('traer').addEventListener('click', async () => {
  $('traer').disabled = true;
  const r = await pedir('ampli/traer', {});
  $('traer').disabled = false;
  if (!r) return;
  cerrar();
  avisar(r.nuevos.length ? [r.nuevos.length === 1 ? _('Copié 1 programa del ampli a este PC.') : _('Copié {0} programas del ampli a este PC.', r.nuevos.length), r.repetidos ? _('Ya estaban: {0}.', r.repetidos) : ''].filter(Boolean).join(' ') : _('Los 8 programas del ampli ya estaban en este PC.'));
});
const ESTADO_HILO = { cola: _('En espera'), trabajando: _('Trabajando'), esperando: _('Juntando lo que encontró'), listo: '', error: _('No terminó'), detenido: _('Detenido') };
$('ver-hilos').addEventListener('click', async () => {
  const todos = await pedir('hilos');
  if (!todos) return;
  const uno = (h) => {
    const dentro = todos.filter((x) => x.padre === h.id);
    return el('details', {}, el('summary', {}, el('b', { textContent: h.titulo }), el('small', { textContent: [ESTADO_HILO[h.estado], new Date(h.cambiado).toLocaleString(idioma, { dateStyle: 'short', timeStyle: 'short' })].filter(Boolean).join(' · ') })),
      el('p', { textContent: limpio(deLaApp(h.informe, h.estado === 'error')) || _('Todavía no hay respuesta.') }), ...(h.fuentes.length ? [fuentesDe(h.fuentes)] : []), ...dentro.map(uno));
  };
  $('lista-hilos').replaceChildren(...todos.filter((h) => !h.padre).map(uno));
  if (!todos.length) $('lista-hilos').append(el('p', { textContent: _('Todavía no investigó nada. Pregúntale, por ejemplo, cómo sonaba un disco que te guste.') }));
  abrir('d-hilos');
});
$('copias').addEventListener('click', async () => {
  const lista = await pedir('copias');
  if (!lista) return;
  $('lista-copias').replaceChildren(...lista.map((c) => {
    const b = el('button', { type: 'button', className: 'boton' }, el('span', { textContent: c.nombre === 'Sin nombre' ? tr(c.nombre) : c.nombre }), el('span', { textContent: new Date(c.cuando).toLocaleString(idioma, { dateStyle: 'short', timeStyle: 'medium' }) }));
    b.addEventListener('click', async () => { if (await pedir('restaurar', { id: c.id })) cerrar(); });
    return el('li', {}, b);
  }));
  if (!lista.length) $('lista-copias').append(el('li', { textContent: _('Todavía no hay copias.') }));
  abrir('d-copias');
});
const interruptoresAviso = new Map([
  ['activar', _('Activar cambios'), _('pregunta al abrir la app y al reconectar')],
  ['guardar', _('Cambios sin guardar'), _('pregunta antes de cambiar a otro sonido')],
  ['sueltos', _('Controles y efectos sueltos'), _('cuando uno puede sonar más fuerte')],
  ['tonos', _('Presets y tipo de ampli'), _('cada vez que cargas uno')],
  ['ia', _('Propuestas del asistente'), _('espera tu permiso si puede sonar más fuerte')],
].map(([k, nombre, explica]) => {
  const b = el('button', { type: 'button', className: 'llave' }, el('i'), el('span', {}, el('b', { textContent: nombre }), el('small', { textContent: explica })));
  b.setAttribute('role', 'switch');
  b.addEventListener('click', () => pedir('avisos', { aviso: k, mostrar: !estado.avisos[k] }));
  $('lista-avisos').append(b);
  return [k, (si) => attr(b, 'aria-checked', si)];
}));

// ---- Asistente ----
const limpio = (t) => t.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1');
const sitio = (url) => new URL(url).hostname.replace(/^www\./, '');
function fuentesDe(fuentes) {
  const enlace = (f) => el('li', {}, el('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer', textContent: f.titulo }), ` ${f.titulo === sitio(f.url) ? '' : sitio(f.url)}`);
  const leidas = fuentes.filter((f) => f.leida), otras = fuentes.filter((f) => !f.leida);
  return el('details', { className: 'fuentes' }, el('summary', { textContent: leidas.length ? _(fuentes.length > 2 ? 'Fuentes: {0} y más' : 'Fuentes: {0}', [...new Set(leidas.map((f) => sitio(f.url)))].slice(0, 2).join(', ')) : fuentes.length === 1 ? _('1 página encontrada') : _('{0} páginas encontradas', fuentes.length) }),
    ...(leidas.length ? [el('h4', { textContent: _('Páginas que leyó') }), el('ul', {}, ...leidas.map(enlace))] : []),
    ...(otras.length ? [el('h4', { textContent: _('También aparecieron en la búsqueda') }), el('ul', {}, ...otras.map(enlace))] : []));
}
/** Cuando algo falla, la app agrega al final un párrafo suyo; el resto es del asistente y no se toca. */
const deLaApp = (texto, si) => { if (!si) return texto; const p = texto.split('\n\n'); return [...p.slice(0, -1), tr(p.at(-1))].join('\n\n'); };
const dice = (m) => limpio(deLaApp(m.texto, m.de === 'ia' && (m.estado === 'error' || m.estado === 'cancelado' || m.texto === 'Listo.'))).trim();
function pintarMensaje(m) {
  let p = document.querySelector(`[data-m="${m.id}"]`);
  if (!p) { p = el('p', { className: m.de }); p.dataset.m = m.id; $('mensajes').append(p); }
  p.dataset.crudo = m.texto;
  const haciendo = m.haciendo ? `${tr(m.haciendo)}…` : '';
  p.textContent = [dice(m), haciendo].filter(Boolean).join('\n\n');
  if (m.de === 'persona' && m.estado !== 'listo') p.append(el('small', { textContent: m.estado === 'cola' ? _('En espera') : _('No se envió') }));
  p.classList.toggle('error', m.estado === 'error');
  p.classList.toggle('haciendo', !m.texto && !!haciendo);
  const f = JSON.stringify(m.fuentes ?? []);
  if (p.dataset.fuentes === f) return;
  p.dataset.fuentes = f;
  document.querySelector(`[data-f="${m.id}"]`)?.remove();
  if (m.fuentes?.length) { const d = fuentesDe(m.fuentes); d.dataset.f = m.id; p.after(d); }
}
/** Debajo de cada respuesta que preparó un sonido: guardarlo o ponerlo, aunque ya suene otro. */
function filaSonido(s) {
  const poner = el('button', { type: 'button', className: 'boton', textContent: _('Ponerlo') });
  poner.addEventListener('click', () => pedir('sonido/poner', { id: s.id }));
  const guardar = el('button', { type: 'button', className: 'boton', textContent: _('Guardar') });
  guardar.addEventListener('click', () => abrirGuardar(s));
  const d = el('div', { className: 'sonido-ia' }, el('span', {}, el('b', { textContent: tr(s.nombre) }), el('small', { textContent: s.guardado ? _('Guardado en tus presets') : _('Sin guardar en el PC') })), ...(s.puesto ? [] : [poner]), ...(s.guardado ? [] : [guardar]));
  d.dataset.s = s.id;
  return d;
}
function pintarSonidos() {
  const caja = $('mensajes'), clave = JSON.stringify([estado.sonidosIA, estado.ia.mensajes.map((m) => [m.id, m.estado])]);
  if (caja.dataset.sonidos === clave) return;
  caja.dataset.sonidos = clave;
  caja.querySelectorAll('[data-s]').forEach((x) => x.remove());
  for (const s of estado.sonidosIA) {
    const m = estado.ia.mensajes.find((x) => x.id === s.id);
    if (m && m.estado !== 'escribiendo') (caja.querySelector(`[data-f="${s.id}"]`) ?? caja.querySelector(`[data-m="${s.id}"]`))?.after(filaSonido(s));
  }
}
/** El chat sigue lo último, salvo que la persona haya subido a leer. Solo ella lo suelta: que cambie el tamaño del chat no cuenta. */
const charla = $('charla'), porVer = () => charla.scrollHeight - charla.scrollTop - charla.clientHeight;
let siguiendo = true, estaba = 0;
function seguir(si) { siguiendo = si; $('charla-bajar').hidden = si; if (si) $('charla-bajar').classList.remove('nuevo'); }
const alFinal = () => { if (siguiendo) charla.scrollTop = charla.scrollHeight; };
// Al redibujar, el chat se achica un instante y el navegador lo mueve solo. Por eso solo cuenta lo que viene de un gesto.
let gesto = 0, barra = false;
const conGesto = () => { gesto = Date.now(); };
charla.addEventListener('wheel', (e) => { if (e.deltaY < 0) conGesto(); }, { passive: true });
charla.addEventListener('touchmove', conGesto, { passive: true });
charla.addEventListener('keydown', (e) => { if (['ArrowUp', 'PageUp', 'Home', 'Tab', ' '].includes(e.key)) conGesto(); });
charla.addEventListener('pointerdown', (e) => { barra = e.target === charla; });
for (const x of ['pointerup', 'pointermove']) window.addEventListener(x, (e) => { if (!e.buttons) barra = false; });
charla.addEventListener('scroll', () => {
  if (!charla.clientHeight) return;
  const subio = charla.scrollTop < estaba && (barra || Date.now() - gesto < 1000);
  if (porVer() < 40) seguir(true); else if (subio) seguir(false); else alFinal();
  estaba = charla.scrollTop;
});
$('charla-bajar').addEventListener('click', () => { seguir(true); alFinal(); charla.focus({ preventScroll: true }); });
{
  const mira = new ResizeObserver(alFinal);
  for (const x of [charla, ...charla.children]) mira.observe(x);
}
/** Lo que pidió la persona, si la última respuesta falló: así no tiene que escribirlo otra vez. */
function porReenviar() {
  const { mensajes, ocupado } = estado.ia, m = mensajes.at(-1);
  if (ocupado || m?.de !== 'ia' || m.estado !== 'error') return '';
  const pedido = [];
  for (let i = mensajes.length - 2; i >= 0 && mensajes[i].de === 'persona'; i--) pedido.unshift(mensajes[i].texto);
  return pedido.join('\n\n').slice(0, 2000);
}
const pedirIA = async (t) => { miniCerrado = null; seguir(true); alFinal(); return pedir('ia/enviar', { texto: t }); };

// En el teléfono, la última respuesta aparece sobre el cuadro de texto sin salir de donde estás.
let miniCerrado, miniTexto = '';
function pintarMini() {
  const m = estado.ia.mensajes.findLast((x) => x.de === 'ia'), prop = estado.propuestas[0];
  const clave = prop ? `p-${prop.id}` : m?.id ?? null;
  // Lo que ya estaba antes de abrir la página no salta a la vista.
  if (miniCerrado === undefined) miniCerrado = prop ? null : clave;
  $('ia-mini').hidden = !clave || clave === miniCerrado;
  $('ia-mini').dataset.clave = clave ?? '';
  miniTexto = prop ? [_('¿Pruebas «{0}»?', tr(prop.titulo)), prop.motivos.length ? `${FUERTE}.` : ''].filter(Boolean).join(' ') : m ? dice(m) || `${tr(m.haciendo ?? 'Pensando')}…` : '';
  texto($('ia-mini-ver').firstChild, miniTexto);
  if ($('ia-mini-botones').dataset.id !== (prop?.id ?? '')) {
    $('ia-mini-botones').dataset.id = prop?.id ?? '';
    $('ia-mini-botones').replaceChildren(...(prop ? [botonProbar(prop.id)] : []));
  }
}
function botonProbar(id, despues) {
  const b = el('button', { type: 'button', className: 'boton fuerte', textContent: _('Probar') });
  b.addEventListener('click', async () => { if (await pedir('propuesta/probar', { id })) despues?.(); });
  return b;
}
$('ia-mini-cerrar').addEventListener('click', () => { miniCerrado = $('ia-mini').dataset.clave; $('ia-mini').hidden = true; });
$('ia-mini-ver').addEventListener('click', () => ir('chat'));

function pintarAsistente() {
  const { ia, propuestas } = estado;
  const caja = $('mensajes');
  const ids = new Set(ia.mensajes.map((m) => m.id));
  for (const p of [...caja.children]) if (!ids.has(p.dataset.m ?? p.dataset.f ?? p.dataset.s)) p.remove();
  const clave = JSON.stringify(ia.mensajes);
  if (caja.dataset.clave !== clave) { caja.dataset.clave = clave; ia.mensajes.forEach(pintarMensaje); if (!siguiendo) $('charla-bajar').classList.add('nuevo'); }
  pintarSonidos();
  const falta = porReenviar();
  if ($('ia-fallo').hidden !== !falta) { $('ia-fallo').hidden = !falta; }
  $('ia-inicio').hidden = ia.mensajes.length > 0;
  for (const x of $('sugerencias').children) x.disabled = !ia.disponible;
  $('ia-problema').hidden = ia.disponible;
  $('ia-sin-web').hidden = ia.web;
  pintarModelo();
  texto($('ia-ahora'), _('Ahora usa {0}', ia.nombre));
  texto($('ia-ahora-detalle'), ia.disponible ? _('Listo para responder') : tr(ia.motivo ?? ''));
  $('ia-ahora').closest('.config-ahora').classList.toggle('ok', ia.disponible);
  texto($('ia-problema').firstElementChild, tr(ia.motivo ?? ''));
  const trabaja = ia.ocupado || ia.investigando.length > 0;
  $('ia-enviar').disabled = !ia.disponible;
  $('ia-detener').hidden = !trabaja;
  $('ia-nueva').disabled = trabaja || !ia.mensajes.length;
  const ci = JSON.stringify(ia.investigando);
  if ($('investigando').dataset.clave !== ci) {
    $('investigando').dataset.clave = ci;
    $('investigando').replaceChildren(...ia.investigando.map((h) => { const li = el('li', {}, el('b', { textContent: h.titulo }), el('span', { textContent: tr(h.haciendo) })); if (h.nivel > 1) li.className = 'sub'; return li; }));
  }
  $('aviso-propuesta').hidden = !propuestas.length;
  alFinal();
  pintarMini();
  const cp = JSON.stringify(propuestas);
  if ($('propuestas').dataset.clave === cp) return;
  $('propuestas').dataset.clave = cp;
  $('propuestas').replaceChildren(...propuestas.map((p) => {
    const directo = el('input', { type: 'checkbox' });
    const no = el('button', { type: 'button', className: 'boton', textContent: _('Ahora no') });
    no.addEventListener('click', () => pedir('propuesta/descartar', { id: p.id }));
    return el('article', { className: 'propuesta' }, el('h3', { textContent: tr(p.titulo) }), el('ul', {}, ...p.cambios.map((c) => el('li', { textContent: tr(c.texto) }))),
      el('p', { textContent: p.motivos.length ? _('Puede sonar más fuerte. El volumen no cambia; ten a mano Power Level.') : _('El volumen no cambia.') }), ...(p.motivos.length ? [el('label', { className: 'casilla' }, directo, _('No volver a mostrar: aplicar directamente'))] : []),
      el('div', { className: 'dialogo-botones' }, botonProbar(p.id, () => { if (directo.checked) noMostrar('ia'); }), no));
  }));
  if (propuestas.length && !siguiendo) $('charla-bajar').classList.add('nuevo');
}
$('sugerencias').append(...[_('Dame más brillo'), _('Algo limpio y suave'), _('¿Cómo sonaba Malmsteen?')].map((t) => {
  const b = el('button', { type: 'button', className: 'boton chico', textContent: t });
  b.addEventListener('click', () => pedirIA(t));
  return b;
}));
const crecer = () => { const t = $('ia-texto'); t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight + 2, 120)}px`; };
$('ia-texto').addEventListener('input', crecer);
$('ia-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const t = $('ia-texto').value.trim();
  if (t && await pedirIA(t)) { $('ia-texto').value = ''; crecer(); }
});
$('ia-texto').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('ia-form').requestSubmit(); } });
const pintarDictado = iniciarDictado({ abrir, pedir, avisar, abrirConfig, crecer, enviar: () => { if (!$('ia-enviar').disabled) $('ia-form').requestSubmit(); } });
$('ia-reenviar').addEventListener('click', () => { const t = porReenviar(); if (t) void pedirIA(t); });
$('ia-otro-modelo').addEventListener('click', () => { if (estado.ia.servicio) { mostrarModelos(true); $('ia-cual').focus(); } else void abrirConfig('ia'); });
$('ia-detener').addEventListener('click', () => pedir('ia/detener', {}));
$('ia-nueva').addEventListener('click', () => pedir('ia/nueva', {}));
$('ia-comprobar').addEventListener('click', () => pedir('ia/comprobar', {}));

// ---- Qué IA usa el asistente. La clave escrita sale de aquí hacia el servidor y nunca vuelve. ----
const fIA = $('f-ia').elements;
const MODELOS = { haiku: ['Haiku', _('El más rápido y liviano')], sonnet: ['Sonnet', _('Equilibrado')], opus: ['Opus', _('Piensa mejor y gasta más')], fable: ['Fable', _('El más capaz. Puede cobrarse aparte de tu plan')] };
let ia = null;
const servicioIA = () => ia.servicios.find((s) => s.id === fIA.servicio.value);
const nombreIA = (s) => (s.id === 'otro' ? _('Otro servicio') : s.nombre);
const datosIA = () => ({ servicio: fIA.servicio.value, url: fIA.url.value, clave: fIA.clave.value, conClave: fIA.conClave.checked, modelo: (fIA.servicio.value === 'claude-code' ? fIA.modeloClaude : fIA.servicio.value === 'antigravity' ? fIA.modeloAgy : fIA.modelo).value });
function resultadoIA(mensaje, bien) {
  $('ia-prueba').hidden = !mensaje;
  texto($('ia-prueba'), mensaje);
  $('ia-prueba').classList.toggle('mal', bien === false);
}
function pintarServicio() {
  const s = servicioIA(), programa = s.formato === 'programa';
  $('ia-programa').hidden = !programa;
  $('ia-api').hidden = programa;
  texto($('ia-detalle-t'), nombreIA(s));
  texto($('ia-usar'), s.id === ia.servicio ? _('Guardar estos ajustes') : _('Usar {0}', nombreIA(s)));
  const oficial = ia.programas[s.id], claude = s.id === 'claude-code';
  if (oficial) {
    texto($('ia-que'), claude ? _('Usa el programa oficial de Anthropic instalado en este PC, con tu cuenta de Claude. Gasta de los límites de tu plan. Tiene búsqueda en internet.')
      : _('Usa el programa oficial de Google instalado en este PC, con tu cuenta de Google. Gasta de los límites de tu plan, y puede gastar más rápido que en el propio programa. Tiene búsqueda en internet, pero no abre las páginas.'));
    $('ia-instalar').hidden = oficial.instalado;
    texto($('ia-instalado'), oficial.instalado ? _('Ya está instalado en este PC') : _('Instala el programa'));
    $('ia-instalado').classList.toggle('hecho', oficial.instalado);
    $('ia-instalar-si').hidden = !ia.puedeInstalar;
    texto($('ia-orden'), oficial.orden);
    texto($('ia-entrar'), oficial.entrar);
    $('ia-guia').href = oficial.guia;
  }
  $('ia-modelo-claude').hidden = $('ia-con-clave').hidden = !claude;
  $('ia-modelo-agy').hidden = s.id !== 'antigravity';
  fIA.modeloAgy.placeholder = _('El normal del programa');
  fIA.modeloAgy.value = s.modelo;
  fIA.url.value = s.url;
  fIA.modelo.value = s.modelo;
  fIA.clave.value = '';
  fIA.clave.placeholder = s.tieneClave ? _('Guardada. Escribe otra para cambiarla') : s.local ? _('No hace falta') : s.id === 'otro' ? _('Si el servicio la pide') : '';
  $('ia-olvidar').hidden = !s.tieneClave;
  $('ia-claves').hidden = !s.claves;
  if (s.claves) $('ia-claves').href = s.claves;
  $('ia-modelos').replaceChildren();
  texto($('ia-costo'), [
    s.local ? _('Es un programa que corre en este PC, sin costo por uso. Ábrelo antes, y usa un modelo que sepa usar herramientas.')
      : s.id === 'otro' ? _('Sirve para cualquier servicio compatible con OpenAI (chat completions). Copia la dirección de su documentación.')
        : _('El uso va a tu cuenta de {0}, con sus precios y límites. No es lo mismo que una suscripción a su chat.', s.nombre),
    s.formato === 'chat' ? _('No tiene búsqueda en internet en esta app.') : _('Tiene búsqueda en internet, que el servicio cobra aparte.')].join(' '));
  resultadoIA('');
}
/** Una tarjeta por servicio, agrupadas por cómo se paga. */
function tarjetasIA() {
  const grupos = [[_('Con tu cuenta'), _('gasta de tu plan, sin API key'), (s) => s.formato === 'programa'], [_('Con API key'), _('se paga por uso en cada servicio'), (s) => s.formato !== 'programa' && !s.local && s.id !== 'otro'], [_('En este PC o en otro servicio'), _('para quien ya tiene uno funcionando'), (s) => s.local || s.id === 'otro']];
  const marca = (s) => (s.id === ia.servicio ? _('En uso') : ia.programas[s.id] ? (ia.programas[s.id].instalado ? _('Instalado') : _('Sin instalar')) : s.tieneClave ? _('Clave guardada') : '');
  $('ia-servicios').replaceChildren(...grupos.map(([nombre, explica, es]) => el('div', {}, el('h4', {}, nombre, el('small', { textContent: explica })), el('div', { className: 'ia-tarjetas' }, ...ia.servicios.filter(es).map((s) => {
    const m = marca(s), l = el('label', { className: s.id === ia.servicio ? 'en-uso' : '' }, el('input', { type: 'radio', name: 'servicio', value: s.id }), el('span', {}, el('b', { textContent: nombreIA(s) }), ...(m ? [el('small', { textContent: m })] : [])));
    return l;
  })))));
}
async function cargarIA() {
  ia = await pedir('ia/config');
  if (!ia) return false;
  tarjetasIA();
  fIA.servicio.value = ia.servicio;
  const claude = ia.servicios.find((s) => s.id === 'claude-code');
  fIA.modeloClaude.replaceChildren(...[...new Set([...ia.modelosClaude, claude.modelo])].map((m) => el('option', { value: m, textContent: MODELOS[m]?.join(': ') ?? m })));
  fIA.modeloClaude.value = claude.modelo;
  fIA.conClave.checked = claude.conClave;
  $('ia-solo-pc').hidden = ia.editable;
  $('f-ia').hidden = !ia.editable;
  pintarServicio();
  return true;
}
/** Mientras espera, los botones no se pueden repetir. */
async function esperandoIA(mensaje, hacer) {
  const botones = [...$('f-ia').querySelectorAll('button, select, input[type="radio"]')];
  botones.forEach((b) => { b.disabled = true; });
  resultadoIA(mensaje);
  try { return await hacer(); } finally { botones.forEach((b) => { b.disabled = false; }); if ($('ia-prueba').textContent === mensaje) resultadoIA(''); }
}

// ---- El modelo, desde el chat: una lista con todas las IA que ya están listas ----
let gruposIA = null, cargandoModelos = false;
const CORTOS = 5, abiertos = new Set();
const nombreModeloIA = (servicio, m) => (servicio === 'claude-code' && MODELOS[m] ? MODELOS[m][0] : m || _('El normal del programa'));
const tituloIA = (g) => (['claude-code', 'antigravity'].includes(g.id) ? _('{0}, con tu cuenta', g.nombre) : ['ollama', 'lmstudio'].includes(g.id) ? _('{0}, en este PC', g.nombre) : g.id === 'otro' ? _('Otro servicio') : _('{0}, con API key', g.nombre));
function pintarModelo() {
  const { servicio, modelo, nombre } = estado.ia;
  texto($('ia-cual-modelo'), servicio ? nombreModeloIA(servicio, modelo) : nombre);
  texto($('ia-cual-de'), servicio ? (servicio === 'otro' ? _('Otro servicio') : nombre) : '');
  if (!$('ia-lista').hidden) pintarModelos();
}
function pintarModelos() {
  const busca = $('ia-buscar').value.trim(), min = busca.toLowerCase(), { servicio, modelo } = estado.ia;
  const clave = JSON.stringify([gruposIA, cargandoModelos, min, servicio, modelo, [...abiertos]]);
  if ($('ia-opciones').dataset.clave === clave) return;
  $('ia-opciones').dataset.clave = clave;
  const opcion = (g, m, detalle) => {
    const b = el('button', { type: 'button', className: 'servicio' }, el('i'), el('span', {}, el('b', { textContent: nombreModeloIA(g.id, m) }), ...(detalle ? [el('small', { textContent: detalle })] : [])));
    b.setAttribute('aria-pressed', g.id === servicio && m === modelo);
    b.addEventListener('click', () => elegirModeloIA(g, m));
    return b;
  };
  const partes = (gruposIA ?? []).flatMap((g) => {
    const usado = g.id === servicio ? modelo : g.elegido;
    const todos = [...new Set([...(g.modelos.includes(usado) || !usado || !g.ok ? [] : [usado]), ...g.modelos])];
    const van = todos.filter((m) => `${m} ${nombreModeloIA(g.id, m)} ${g.nombre}`.toLowerCase().includes(min));
    // En una lista larga, primero el que usa y pocos más.
    const corta = !min && !abiertos.has(g.id) && van.length > CORTOS + 1;
    const ver = corta ? [...new Set([...(van.includes(usado) ? [usado] : []), ...van])].slice(0, CORTOS) : van;
    const mas = corta ? [el('button', { type: 'button', className: 'ver-mas', textContent: _('Ver los {0} modelos', van.length) })] : [];
    mas[0]?.addEventListener('click', () => { abiertos.add(g.id); pintarModelos(); });
    // Un nombre que el servicio no lista se puede usar igual.
    const escrito = min && g.ok && !/\s/.test(busca) && (g.id !== 'claude-code' || min.startsWith('claude-')) && !todos.some((m) => m.toLowerCase() === min) ? [opcion(g, busca, _('Usar este nombre tal cual'))] : [];
    if (min && !ver.length && !escrito.length) return [];
    return [el('h4', { textContent: tituloIA(g) }), ...(g.ok ? [] : [el('p', { textContent: tr(g.motivo) })]), ...ver.map((m) => opcion(g, m, (g.id === 'claude-code' && MODELOS[m]?.[1]) || (g.id !== servicio && m === usado && _('El último que usaste')))), ...mas, ...escrito];
  });
  if (cargandoModelos) partes.push(el('p', { textContent: _('Buscando modelos…') }));
  else if (!partes.length) partes.push(el('p', { textContent: min ? _('Ningún modelo se llama así.') : _('Todavía no hay ninguna IA lista.') }));
  $('ia-opciones').replaceChildren(...partes);
}
async function cargarModelos(otraVez) {
  if (cargandoModelos) return;
  cargandoModelos = true;
  pintarModelos();
  gruposIA = await pedir(...(otraVez ? ['ia/modelos', {}] : ['ia/modelos'])) ?? gruposIA;
  cargandoModelos = false;
  pintarModelos();
}
function mostrarModelos(si) {
  $('ia-lista').hidden = !si;
  $('ia-cual').setAttribute('aria-expanded', si);
  if (!si) return;
  $('ia-buscar').value = '';
  abiertos.clear();
  void cargarModelos();
}
async function elegirModeloIA(g, m) {
  if (g.id === estado.ia.servicio && m === estado.ia.modelo) return mostrarModelos(false);
  const trabaja = estado.ia.ocupado || estado.ia.investigando.length > 0;
  const r = await pedir('ia/modelo', { servicio: g.id, modelo: m });
  if (!r) return;
  mostrarModelos(false);
  $('ia-cual').focus({ preventScroll: true });
  avisar(!r.disponible ? tr(r.motivo) : trabaja ? _('{0} responde desde tu próximo mensaje.', nombreModeloIA(g.id, m)) : _('Ahora responde {0}.', nombreModeloIA(g.id, m)));
}
$('ia-cual').addEventListener('click', () => (estado?.ia.servicio ? mostrarModelos($('ia-lista').hidden) : abrirConfig('ia')));
$('ia-buscar').addEventListener('input', pintarModelos);
$('ia-relistar').addEventListener('click', () => cargarModelos(true));
$('ia-otra').addEventListener('click', () => { mostrarModelos(false); void abrirConfig('ia'); });
$('ia-elegir').addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('ia-lista').hidden) { e.stopPropagation(); mostrarModelos(false); $('ia-cual').focus(); } });
document.addEventListener('pointerdown', (e) => { if (!$('ia-lista').hidden && !$('ia-lista').contains(e.target) && !$('ia-cual').contains(e.target)) mostrarModelos(false); });

for (const id of ['mas', 'ia-configurar']) $(id).addEventListener('click', () => abrirConfig());
$('ia-servicios').addEventListener('change', () => { pintarServicio(); $('ia-detalle').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
$('ia-probar').addEventListener('click', () => esperandoIA(_('Probando…'), async () => {
  const r = await pedir('ia/probar', datosIA());
  if (!r) return;
  $('ia-modelos').replaceChildren(...r.modelos.map((value) => el('option', { value })));
  resultadoIA([tr(r.mensaje), r.modelos.length ? _('Modelos disponibles: {0}. Escribe en el campo para ver la lista.', r.modelos.length) : ''].filter(Boolean).join(' '), r.ok);
}));
$('f-ia').addEventListener('submit', (e) => {
  e.preventDefault();
  void esperandoIA(_('Guardando…'), async () => {
    const nueva = await pedir('ia/elegir', datosIA());
    if (!nueva) return;
    fIA.clave.value = '';
    cerrar();
    avisar(nueva.disponible ? _('El asistente usa ahora {0}.', nueva.nombre) : tr(nueva.motivo));
  });
});
$('ia-olvidar').addEventListener('click', async () => {
  if (!await pedir('ia/olvidar', { servicio: fIA.servicio.value })) return;
  servicioIA().tieneClave = false;
  pintarServicio();
  resultadoIA(_('Clave borrada de este PC.'));
});
$('ia-instalar-si').addEventListener('click', () => esperandoIA(_('Instalando {0}. Puede tardar unos minutos…', servicioIA().nombre), async () => {
  if (!await pedir('ia/instalar', { confirmado: true, servicio: fIA.servicio.value })) return;
  ia.programas[fIA.servicio.value].instalado = true;
  const cual = fIA.servicio.value;
  tarjetasIA();
  fIA.servicio.value = cual;
  pintarServicio();
  resultadoIA(_('{0} quedó instalado. Falta entrar con tu cuenta, si no lo has hecho.', servicioIA().nombre));
}));
$('d-config').addEventListener('close', () => { fIA.clave.value = ''; });

// ---- Página ----
function ir(vista) {
  document.body.dataset.vista = vista;
  document.querySelectorAll('[data-ir]').forEach((x) => (x.dataset.ir === vista ? x.setAttribute('aria-current', 'true') : x.removeAttribute('aria-current')));
  if (vista === 'chat') alFinal();
}
document.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => { cerrar(); ir(b.dataset.ir); }));
// Con el teclado del teléfono abierto, la página usa solo el alto que queda.
const alto = () => document.documentElement.style.setProperty('--alto', `${Math.round(visualViewport.height)}px`);
visualViewport?.addEventListener('resize', alto);

// Deshacer va en la cabecera del PC, y en el teléfono junto a lo último que cambió.
const enPC = matchMedia('(min-width: 1240px)');
const ubicar = () => (enPC.matches ? $('mas').before($('deshacer')) : $('ultimo').after($('deshacer')));
enPC.addEventListener('change', ubicar);
ubicar();

/** Nombres que pone la app cuando el sonido no tiene uno. */
const nombreTono = () => (['Sin nombre', 'Copia anterior'].includes(estado.tono?.nombre) ? tr(estado.tono.nombre) : estado.tono?.nombre);
function pintar() {
  const c = estado.conexion, real = c.modo === 'ampli';
  texto($('tono'), nombreTono() ?? _('Sin preset'));
  texto($('modificado'), estado.tono?.modificado ? _('Con cambios sin guardar') : _('Guardado en este PC'));
  if (estado.tono && !estado.tono.id && !estado.tono.modificado) texto($('modificado'), estado.tono.preset ? _('Preset de la app') : _('Sin guardar en el PC'));
  if (!estado.tono) texto($('modificado'), _('Esperando al ampli'));
  $('ir-tonos').classList.toggle('modificado', !!estado.tono && (estado.tono.modificado || !(estado.tono.id || estado.tono.preset)));
  $('guardar').classList.toggle('pendiente', $('ir-tonos').classList.contains('modificado'));
  $('conexion').classList.toggle('real', real);
  $('conexion').classList.toggle('ok', c.ok);
  texto($('insignia'), !c.ok ? _('SIN CONEXIÓN') : real ? _('AMPLI REAL') : _('SIMULADOR'));
  texto($('conexion-texto'), !c.ok ? '' : !real ? _('Sin ampli real') : _('Conectado'));
  for (const [k, pon] of interruptoresAviso) pon(estado.avisos[k]);
  for (const id of ['cadena', 'perillas', 'interruptores', 'efectos', 'modelo', 'guardar', 'mas-sonido']) $(id).inert = !estado.programa;
  if ($('d-config').open) pintarConexion();
  pintarDictado(estado.dictado, estado.conversacion);
  pintarControles(); pintarVolumen(); pintarUltimo(); pintarBiblioteca(); pintarRapidos(); pintarAsistente();
}

// ---- Idioma: uno para toda la app. Las demás pantallas siguen a la que lo cambia. ----
function armarIdiomas() {
  $('cambiar-idioma').firstChild.src = `/idiomas/${idioma}.svg`;
  // Se pregunta en todos los idiomas a la vez: todavía no se sabe cuál entiende.
  texto($('d-idioma-t'), opciones.idiomas.map((x) => x.pregunta).join(' · '));
  const fichas = () => opciones.idiomas.map(({ id, nombre }) => {
    const b = el('button', { type: 'button', className: 'ficha', lang: id }, el('img', { src: `/idiomas/${id}.svg`, alt: '', width: 48, height: 32 }), el('b', { textContent: nombre }));
    b.setAttribute('aria-pressed', id === idioma);
    b.addEventListener('click', async () => { if (await pedir('idioma', { idioma: id })) { cerrar(); seguirIdioma(id); } });
    return b;
  });
  $('lista-idiomas').replaceChildren(...fichas());
  $('config-idiomas').replaceChildren(...fichas());
}
function seguirIdioma(elegido) {
  if (!elegido || elegido === idioma) return;
  try { sessionStorage.setItem('vox-borrador', $('ia-texto').value); } catch { /* navegación privada */ }
  location.reload();
}
$('cambiar-idioma').addEventListener('click', () => abrir('d-idioma'));
try { $('ia-texto').value = sessionStorage.getItem('vox-borrador') ?? ''; sessionStorage.removeItem('vox-borrador'); } catch { /* navegación privada */ }

function conectar() {
  const s = new EventSource('/api/eventos');
  s.addEventListener('estado', (e) => { const primera = !estado?.programa; estado = JSON.parse(e.data); seguirIdioma(estado.idioma); pintar(); if (primeraVez && !estado.idioma) abrir('d-idioma'); primeraVez = false; if (primera && estado.programa) CADENA.forEach((s) => graficar(s, true)); });
  s.addEventListener('texto', (e) => {
    const { id, texto: t } = JSON.parse(e.data);
    const p = document.querySelector(`[data-m="${id}"]`);
    if (!p) return;
    p.dataset.crudo = (p.dataset.crudo ?? '') + t;
    p.classList.remove('haciendo');
    p.textContent = limpio(p.dataset.crudo).trim();
    alFinal();
    if ($('ia-mini').dataset.clave === id) texto($('ia-mini-ver').firstChild, p.textContent);
  });
  s.addEventListener('aviso', (e) => avisar(tr(JSON.parse(e.data).mensaje)));
  s.onerror = () => {
    $('conexion').classList.remove('ok');
    texto($('insignia'), _('RECONECTANDO'));
    if (s.readyState === EventSource.CLOSED) setTimeout(conectar, 3000);
  };
}

/** Los controles se traducen una vez, al llegar. `corto`: para los nombres que no caben sobre una perilla chica. */
const CORTO = { 'Velocidad del vaivén': 'Velocidad', 'Filtro de ruido': 'Anti ruido', Repeticiones: 'Repetir', 'Apagar graves': 'Sin graves', 'Apagar agudos': 'Sin agudos', 'Punto central': 'Centro' };
function traducirOpciones(o) {
  const uno = (c) => { c.corto = _(CORTO[c.nombre] ?? c.nombre); c.nombre = _(c.nombre); c.ayuda = _(c.ayuda); };
  for (const m of o.modelos) m.nombre = m.nombre.includes(' canal ') || m.nombre.includes('limpio') ? tr(m.nombre) : m.nombre;
  Object.values(o.amp).forEach(uno);
  for (const { tipos } of Object.values(o.efectos)) for (const x of tipos) { uno(x); Object.values(x.params).forEach(uno); }
  return o;
}
opciones = await pedir('opciones');
if (opciones) {
  traducirOpciones(opciones);
  armarIdiomas(); armar();
  iniciarTamanos();
  conectar();
}
