import { crearPerilla, numero } from '/perilla.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos); return e; };
const PRINCIPALES = ['gain', 'treble', 'middle', 'bass', 'presence', 'resonance', 'noiseReduction'];
const ELECCIONES = { OFF: 'Normal', COLD: 'Fría', HOT: 'Caliente', A: 'A', AB: 'AB', ONE: 'Uno', TWO: 'Dos', THREE: 'Tres' };
let opciones, estado;
const controles = new Map(); // ruta -> { recibir }

/** Pone el texto o el valor solo si cambió: así no se pierde una selección ni se redibuja de más. */
const texto = (e, t) => { if (e.textContent !== t) e.textContent = t; };
const elegir = (s, v) => { if (s.value !== v) s.value = v; };
/** Deja los hijos en ese orden, moviendo solo los que no están en su lugar. */
function ordenar(caja, nodos) {
  nodos.forEach((n, i) => { if (caja.children[i] !== n) caja.insertBefore(n, caja.children[i] ?? null); });
  while (caja.children.length > nodos.length) caja.lastElementChild.remove();
}
// Los diálogos no son modales: bloquearían «Bajar volumen».
const abrir = (id) => { document.querySelectorAll('dialog[open]').forEach((d) => { if (d.id !== id) d.close(); }); $(id).show(); };

function avisar(texto) {
  for (const p of $('avisos').children) if (p.textContent === texto) return;
  const p = el('p', { textContent: texto });
  $('avisos').append(p);
  while ($('avisos').children.length > 3) $('avisos').firstChild.remove();
  setTimeout(() => p.remove(), 6000);
}

// Antes de algo que puede sonar más fuerte en el ampli real. Una pregunta a la vez.
const NO_MOSTRAR = { sueltos: 'No volver a mostrar para controles sueltos', tonos: 'No volver a mostrar para tonos completos y tipo de ampli' };
let responder = null;
function confirmar({ motivos, aviso }) {
  responder?.(false);
  texto($('d-confirmar-que'), motivos.length ? `Cambia: ${motivos.join(', ')}.` : 'Es un sonido completo, y puede oírse a otro nivel.');
  texto($('d-confirmar-no'), NO_MOSTRAR[aviso]);
  $('no-preguntar').checked = false;
  return new Promise((ok) => {
    responder = (si) => { responder = null; if (si && $('no-preguntar').checked) noMostrar(aviso); ok(si); };
    abrir('d-confirmar');
  });
}
const noMostrar = (aviso) => pedir('avisos', { aviso, mostrar: false });
$('confirmar-si').addEventListener('click', () => { responder?.(true); $('d-confirmar').close(); });
$('d-confirmar').addEventListener('close', () => { if (!$('d-confirmar').open) responder?.(false); });

/** `alConfirmar` permite enviar un valor más nuevo que el que hizo la pregunta. */
async function pedir(ruta, datos, alConfirmar) {
  try {
    const r = await fetch(`/api/${ruta}`, datos === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    const j = await r.json();
    if (j.confirmar && !datos.confirmado) {
      if (await confirmar(j.confirmar)) return await pedir(ruta, { ...(alConfirmar?.() ?? datos), confirmado: true });
      restaurarControles();
      return null;
    }
    if (!r.ok) throw new Error(j.error);
    return datos === undefined ? j : j.resultado ?? true;
  } catch (e) {
    avisar(e instanceof TypeError ? 'No hay conexión con la app. Revisa que siga abierta en el PC.' : e.message);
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

function interruptor(ruta, c) {
  const b = el('button', { type: 'button', className: 'interruptor' }, el('span', {}, el('b', { textContent: c.nombre }), el('small', { textContent: c.ayuda })), el('i'));
  b.setAttribute('role', 'switch');
  b.addEventListener('click', () => ajustar(ruta, b.getAttribute('aria-checked') !== 'true'));
  controles.set(ruta, { recibir: (v) => { if (b.getAttribute('aria-checked') !== String(v)) b.setAttribute('aria-checked', v); } });
  return b;
}
function eleccion(ruta, c) {
  const s = el('select', {}, ...c.choices.map((v) => el('option', { value: v, textContent: ELECCIONES[v] ?? v })));
  s.addEventListener('change', () => ajustar(ruta, s.value));
  controles.set(ruta, { recibir: (v) => elegir(s, v) });
  return el('label', { className: 'eleccion' }, el('span', {}, el('b', { textContent: c.nombre }), el('small', { textContent: c.ayuda })), s);
}
function perilla(ruta, c) {
  const p = crearPerilla(ruta, c, ajustar);
  controles.set(ruta, p);
  return p.caja;
}
const control = (ruta, c) => (c.kind === 'bool' ? interruptor(ruta, c) : c.kind === 'choice' ? eleccion(ruta, c) : perilla(ruta, c));

function armar() {
  $('modelo').append(...opciones.modelos.map((m) => el('option', { value: m.id, textContent: m.nombre })));
  $('modelo').addEventListener('change', (e) => ajustar('amp.model', e.target.value));
  controles.set('amp.model', { recibir: (v) => elegir($('modelo'), v) });
  $('perillas').append(...PRINCIPALES.map((k) => control(`amp.${k}`, opciones.amp[k])));
  $('interruptores').append(...Object.keys(opciones.amp).filter((k) => !PRINCIPALES.includes(k)).map((k) => control(`amp.${k}`, opciones.amp[k])));
  for (const [slot, e] of Object.entries(opciones.efectos)) {
    const tipo = el('select', {}, ...e.tipos.map((t) => el('option', { value: t.id, textContent: `${t.nombre}: ${t.ayuda}` })));
    tipo.setAttribute('aria-label', `Tipo de ${e.nombre.toLowerCase()}`);
    tipo.addEventListener('change', () => ajustar(`${slot}.type`, tipo.value));
    const encendido = interruptor(`${slot}.enabled`, { nombre: e.nombre, ayuda: '' });
    const caja = el('article', { className: 'efecto' }, encendido, tipo, el('div', { className: 'perillas' }));
    caja.dataset.slot = slot;
    controles.set(`${slot}.type`, { recibir: (v) => elegir(tipo, v) });
    $('efectos').append(caja);
  }
}

function pintarEfecto(slot, e) {
  const caja = document.querySelector(`[data-slot="${slot}"]`);
  caja.classList.toggle('apagado', !e.enabled);
  texto(caja.querySelector('.interruptor small'), e.enabled ? 'Encendido' : 'Apagado');
  if (caja.dataset.tipo === e.type) return;
  caja.dataset.tipo = e.type;
  for (const r of [...controles.keys()]) if (r.startsWith(`${slot}.`) && !/\.(type|enabled)$/.test(r)) controles.delete(r);
  const { params } = opciones.efectos[slot].tipos.find((t) => t.id === e.type);
  // Siempre seis lugares: cambiar de tipo no cambia el alto de la tarjeta.
  const celdas = Object.entries(params).map(([k, c]) => {
    const e = control(`${slot}.${k}`, c);
    if (c.kind === 'bool' || c.kind === 'choice') e.classList.add('en-celda');
    return e;
  });
  while (celdas.length < 6) celdas.push(el('div'));
  caja.querySelector('.perillas').replaceChildren(...celdas);
}

function pintarControles() {
  const p = estado.programa;
  if (!p) return;
  for (const s of Object.keys(opciones.efectos)) pintarEfecto(s, p[s]);
  for (const [ruta, c] of controles) {
    const [d, k] = ruta.split('.');
    const real = d === 'amp' ? p.amp[k] : k === 'type' ? p[d].type : k === 'enabled' ? p[d].enabled : p[d].params[k];
    c.recibir(pedidos.get(ruta) ?? estado.objetivos[ruta] ?? real, real);
  }
}

function pintarVolumen() {
  const v = estado.volumen;
  texto($('vol'), v.actual === null ? '–' : numero(v.actual));
  texto($('tope'), v.tope === null ? 'tope –' : `tope ${numero(v.tope)}`);
  document.querySelector('.barra').style.setProperty('--v', (v.actual ?? 0) / 10);
  document.querySelector('.barra').style.setProperty('--t', (v.tope ?? 0) / 10);
  if ($('bloqueo').getAttribute('aria-checked') !== String(v.bloqueado)) $('bloqueo').setAttribute('aria-checked', v.bloqueado);
  texto($('subir'), v.bloqueado ? 'Bloqueado' : 'Subir 0,5');
  $('bajar').disabled = $('cero').disabled = v.bloqueado || estado.conexion.soloLectura;
  texto($('bajar').children[0], v.bloqueado ? 'Volumen bloqueado' : 'Bajar volumen');
  texto($('bajar').children[1], v.bloqueado ? 'Muévelo en el ampli' : 'un punto menos');
  $('subir').disabled = v.bloqueado || estado.conexion.soloLectura || v.subiendo || v.actual === null || v.actual >= v.tope;
  $('cambiar-tope').disabled = v.tope === null;
  texto($('d-tope-actual'), numero(v.tope ?? 0));
  const sube = Math.min(10, v.tope + v.pasoTope), baja = Math.max(0, v.tope - v.pasoTope);
  texto($('tope-subir'), `Sí, subir el tope a ${numero(sube)}`);
  $('tope-subir').hidden = sube === v.tope;
  $('tope-subir').disabled = v.bloqueado;
  $('d-tope-bloqueado').hidden = !v.bloqueado;
  texto($('tope-bajar'), `Bajar el tope a ${numero(baja)}`);
  $('tope-bajar').hidden = baja === v.tope;
  texto($('d-activar-vol'), numero(v.actual ?? 0));
}

const QUIEN = { persona: 'Tú', ia: 'Asistente', ampli: 'Ampli' };
const FUERTE = 'Puede sonar más fuerte';
/** Una franja de alto fijo: el detalle completo está en «Qué cambió». */
function pintarUltimo() {
  const c = estado.conexion;
  const e = estado.historial.find((x) => !x.deshecho);
  const fuerte = !!e?.masFuerte.length;
  let titulo = 'Aún no hay cambios', detalle = 'Aquí verás qué cambió.';
  if (!c.ok) { titulo = 'Sin conexión con el ampli'; detalle = c.error ?? 'Revisa el cable USB y que esté encendido.'; }
  else if (c.soloLectura) { titulo = `Solo lectura${c.motivo ? ` · ${c.motivo}` : ''}`; detalle = 'Pon Power Level al mínimo y activa.'; }
  else if (e) { titulo = `${QUIEN[e.quien]}: ${e.titulo}`; detalle = [...(fuerte ? [FUERTE] : []), e.cambios.map((x) => x.texto).join('; ') || 'Sin diferencias con lo anterior'].join(' · '); }
  texto($('ultimo-titulo'), titulo);
  texto($('ultimo-detalle'), detalle);
  $('ultimo').classList.toggle('ojo', !c.ok || c.soloLectura || fuerte);
  texto($('ultimo-voz'), `${titulo}. ${detalle}`);
  $('deshacer').hidden = c.soloLectura;
  $('activar').hidden = !c.soloLectura;
  $('activar').disabled = !c.ok;
  $('deshacer').disabled = !estado.puedeDeshacer;
  if ($('d-historial').open) pintarHistorial();
}
function pintarHistorial() {
  const clave = JSON.stringify(estado.historial);
  if ($('lista-historial').dataset.clave === clave) return;
  $('lista-historial').dataset.clave = clave;
  $('lista-historial').replaceChildren(...estado.historial.map((e) => el('li', { className: e.deshecho ? 'deshecho' : '' },
    el('strong', { textContent: `${QUIEN[e.quien]}: ${e.titulo}${e.deshecho ? ' (deshecho)' : ''}` }),
    ...(e.masFuerte.length ? [el('em', { textContent: `${FUERTE}.` })] : []),
    el('span', { textContent: e.cambios.map((c) => c.texto).join('; ') || 'Sin diferencias con lo anterior.' }))));
  if (!estado.historial.length) $('lista-historial').append(el('li', { textContent: 'Aún no hay cambios.' }));
}

const botonesTono = new Map();
function pintarTonos() {
  const q = $('buscar').value.trim().toLowerCase();
  const hay = estado.tonos.filter((t) => `${t.name} ${t.song}`.toLowerCase().includes(q));
  ordenar($('tonos'), hay.length ? hay.map((t) => {
    let b = botonesTono.get(t.id);
    if (!b) {
      b = el('button', { type: 'button' }, el('b'), el('small'));
      b.addEventListener('click', () => pedir('tono', { id: t.id }));
      botonesTono.set(t.id, b);
    }
    texto(b.children[0], t.name);
    texto(b.children[1], t.song || t.comments.slice(0, 50));
    b.setAttribute('aria-pressed', estado.tono?.id === t.id);
    return b;
  }) : [ningunTono]);
}
const ningunTono = el('p', { textContent: 'Ningún tono coincide con esa búsqueda.' });

const limpio = (t) => t.replace(/\*\*/g, '');
function pintarMensaje(m) {
  let p = document.querySelector(`[data-m="${m.id}"]`);
  if (!p) { p = el('p', { className: m.de }); p.dataset.m = m.id; $('mensajes').append(p); }
  p.dataset.crudo = m.texto;
  const haciendo = m.haciendo ? `${m.haciendo}…` : '';
  p.textContent = [limpio(m.texto).trim(), haciendo].filter(Boolean).join('\n\n');
  p.classList.toggle('error', m.estado === 'error');
  p.classList.toggle('haciendo', !m.texto && !!haciendo);
}
const alFinal = () => { $('charla').scrollTop = $('charla').scrollHeight; };
/** Sigue lo nuevo, salvo que la persona haya subido a leer. */
const siguiendo = () => $('charla').scrollHeight - $('charla').scrollTop - $('charla').clientHeight < 60;

function pintarAsistente() {
  const { ia, propuestas } = estado;
  const sigue = siguiendo();
  const caja = $('mensajes');
  const ids = new Set(ia.mensajes.map((m) => m.id));
  for (const p of [...caja.children]) if (!ids.has(p.dataset.m)) p.remove();
  const clave = JSON.stringify(ia.mensajes);
  if (caja.dataset.clave !== clave) { caja.dataset.clave = clave; ia.mensajes.forEach(pintarMensaje); if (sigue) alFinal(); }
  $('ia-inicio').hidden = ia.mensajes.length > 0;
  for (const x of $('sugerencias').children) x.disabled = !ia.disponible;
  $('ia-problema').hidden = ia.disponible;
  texto($('ia-problema').firstElementChild, ia.motivo ?? '');
  $('ia-enviar').hidden = ia.ocupado;
  $('ia-enviar').disabled = !ia.disponible;
  $('ia-detener').hidden = !ia.ocupado;
  $('ia-nueva').disabled = ia.ocupado || !ia.mensajes.length;
  $('aviso-propuesta').hidden = !propuestas.length;
  const cp = JSON.stringify(propuestas);
  if ($('propuestas').dataset.clave === cp) return;
  $('propuestas').dataset.clave = cp;
  $('propuestas').replaceChildren(...propuestas.map((p) => {
    const probar = el('button', { type: 'button', className: 'boton fuerte', textContent: 'Probar' });
    const no = el('button', { type: 'button', className: 'boton', textContent: 'Ahora no' });
    const directo = el('input', { type: 'checkbox' });
    probar.addEventListener('click', async () => { if (await pedir('propuesta/probar', { id: p.id }) && directo.checked) noMostrar('ia'); });
    no.addEventListener('click', () => pedir('propuesta/descartar', { id: p.id }));
    return el('article', { className: 'propuesta' }, el('h3', { textContent: p.titulo }), el('ul', {}, ...p.cambios.map((c) => el('li', { textContent: c.texto }))),
      el('p', { textContent: 'Puede sonar más fuerte. El volumen no cambia; ten a mano Power Level.' }), el('label', { className: 'casilla' }, directo, 'No volver a mostrar: aplicar directamente'), el('div', {}, probar, no));
  }));
  if (propuestas.length) alFinal();
}

function pintar() {
  const c = estado.conexion, real = c.modo === 'ampli';
  texto($('tono'), estado.tono?.nombre ?? 'Sin tono');
  $('modificado').style.visibility = estado.tono?.modificado ? 'visible' : 'hidden';
  $('conexion').classList.toggle('real', real);
  texto($('insignia'), real ? 'AMPLI REAL' : 'SIMULADOR');
  $('conexion').classList.toggle('ok', estado.conexion.ok);
  texto($('conexion-texto'), !c.ok ? 'Sin conexión' : !real ? 'Sin ampli real' : c.programa?.startsWith('slot ') ? `Programa ${c.programa.slice(5)}` : 'Conectado');
  for (const [k, c] of interruptoresAviso) c(estado.avisos[k]);
  pintarControles(); pintarVolumen(); pintarUltimo(); pintarTonos(); pintarAsistente();
}

function conectar() {
  const s = new EventSource('/api/eventos');
  s.addEventListener('estado', (e) => { estado = JSON.parse(e.data); pintar(); });
  s.addEventListener('texto', (e) => {
    const { id, texto } = JSON.parse(e.data);
    const p = document.querySelector(`[data-m="${id}"]`);
    if (!p) return;
    p.dataset.crudo = (p.dataset.crudo ?? '') + texto;
    p.classList.remove('haciendo');
    const sigue = siguiendo();
    p.textContent = limpio(p.dataset.crudo).trim();
    if (sigue) alFinal();
  });
  s.addEventListener('aviso', (e) => avisar(JSON.parse(e.data).mensaje));
  s.onerror = () => {
    $('conexion').classList.remove('ok');
    $('conexion-texto').textContent = 'Reconectando…';
    if (s.readyState === EventSource.CLOSED) setTimeout(conectar, 3000);
  };
}

// Volumen
$('bajar').addEventListener('click', () => pedir('volumen/bajar', { cuanto: 1 }));
$('cero').addEventListener('click', () => pedir('volumen/bajar', { cuanto: 10 }));
$('subir').addEventListener('click', () => pedir('volumen/subir', {}));
$('bloqueo').addEventListener('click', () => pedir('volumen/bloquear', { bloqueado: !estado.volumen.bloqueado }));
$('cambiar-tope').addEventListener('click', () => abrir('d-tope'));
const tope = (signo) => async () => {
  const { tope: desde, pasoTope } = estado.volumen;
  await pedir('volumen/tope', { desde, a: Math.min(10, Math.max(0, Math.round((desde + signo * pasoTope) * 10) / 10)), confirmado: signo > 0 });
  $('d-tope').close();
};
$('tope-subir').addEventListener('click', tope(1));
$('tope-bajar').addEventListener('click', tope(-1));

// Resto
$('activar').addEventListener('click', () => { $('activar-no').checked = false; abrir('d-activar'); });
$('activar-si').addEventListener('click', async () => { if (!await pedir('activar', { confirmado: true })) return; if ($('activar-no').checked) await noMostrar('activar'); $('d-activar').close(); });
$('ultimo').addEventListener('click', () => { if (!estado) return; if (estado.conexion.soloLectura && estado.conexion.ok) return abrir('d-activar'); pintarHistorial(); abrir('d-historial'); });
$('deshacer').addEventListener('click', () => pedir('deshacer', {}));
$('buscar').addEventListener('input', () => estado && pintarTonos());
$('guardar').addEventListener('click', () => { $('f-guardar').reset(); abrir('d-guardar'); });
$('f-guardar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await pedir('guardar', Object.fromEntries(new FormData(e.target)));
  if (r) { $('d-guardar').close(); avisar(`Tono guardado: ${r.nombre}`); }
});
$('copias').addEventListener('click', async () => {
  const lista = await pedir('copias');
  if (!lista) return;
  $('lista-copias').replaceChildren(...lista.map((c) => {
    const b = el('button', { type: 'button', className: 'boton' }, el('span', { textContent: c.nombre }), el('span', { textContent: new Date(c.cuando).toLocaleString('es', { dateStyle: 'short', timeStyle: 'medium' }) }));
    b.addEventListener('click', async () => { if (await pedir('restaurar', { id: c.id })) $('d-copias').close(); });
    return el('li', {}, b);
  }));
  if (!lista.length) $('lista-copias').append(el('li', { textContent: 'Todavía no hay copias.' }));
  abrir('d-copias');
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('dialog[open]').forEach((d) => d.close()); });
document.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
document.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => {
  document.body.dataset.vista = b.dataset.ir;
  document.querySelectorAll('[data-ir]').forEach((x) => x.toggleAttribute('aria-current', x === b));
  b.setAttribute('aria-current', 'true');
  scrollTo(0, 0);
  if (b.dataset.ir === 'asistente') alFinal();
}));

// Avisos
const interruptoresAviso = new Map([
  ['activar', 'Activar cambios', 'pregunta al abrir la app y al reconectar'],
  ['sueltos', 'Controles sueltos', 'cuando uno puede sonar más fuerte'],
  ['tonos', 'Tonos completos y tipo de ampli', 'cada vez que cargas uno'],
  ['ia', 'Propuestas del asistente', 'espera tu permiso si puede sonar más fuerte'],
].map(([k, nombre, ayuda]) => {
  const b = el('button', { type: 'button', className: 'interruptor' }, el('span', {}, el('b', { textContent: nombre }), el('small', { textContent: ayuda })), el('i'));
  b.setAttribute('role', 'switch');
  b.addEventListener('click', () => pedir('avisos', { aviso: k, mostrar: !estado.avisos[k] }));
  $('lista-avisos').append(b);
  return [k, (si) => b.setAttribute('aria-checked', si)];
}));
$('ver-avisos').addEventListener('click', () => abrir('d-avisos'));

// Asistente
$('sugerencias').append(...['Dame más brillo', 'Algo limpio y suave', 'Un solo neoclásico'].map((t) => {
  const b = el('button', { type: 'button', className: 'boton chico', textContent: t });
  b.addEventListener('click', () => pedir('ia/enviar', { texto: t }));
  return b;
}));
$('ia-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const texto = $('ia-texto').value.trim();
  if (texto && !estado.ia.ocupado && await pedir('ia/enviar', { texto })) $('ia-texto').value = '';
});
$('ia-texto').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('ia-form').requestSubmit(); } });
$('ia-detener').addEventListener('click', () => pedir('ia/detener', {}));
$('ia-nueva').addEventListener('click', () => pedir('ia/nueva', {}));
$('ia-problema').querySelector('button').addEventListener('click', () => pedir('ia/comprobar', {}));

opciones = await pedir('opciones');
if (opciones) { armar(); conectar(); }
