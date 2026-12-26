import { crearPerilla, numero } from '/perilla.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos); return e; };
const PRINCIPALES = ['gain', 'treble', 'middle', 'bass', 'presence', 'resonance', 'noiseReduction'];
const ELECCIONES = { OFF: 'Normal', COLD: 'Fría', HOT: 'Caliente', A: 'A', AB: 'AB', ONE: 'Uno', TWO: 'Dos', THREE: 'Tres' };
let opciones, estado;
const controles = new Map(); // ruta -> { recibir }

function avisar(texto) {
  const p = el('p', { textContent: texto });
  $('avisos').append(p);
  while ($('avisos').children.length > 3) $('avisos').firstChild.remove();
  setTimeout(() => p.remove(), 6000);
}

async function pedir(ruta, datos) {
  try {
    const r = await fetch(`/api/${ruta}`, datos === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    return datos === undefined ? j : j.resultado ?? true;
  } catch (e) {
    avisar(e instanceof TypeError ? 'No hay conexión con la app. Revisa que siga abierta en el PC.' : e.message);
    // Si el servidor no aceptó el valor, la pantalla vuelve al real.
    controles.forEach((c) => c.soltarLocal?.());
    if (estado) pintarControles();
    return null;
  }
}
// Un envío por control a la vez, y siempre el último valor.
const enVuelo = new Map();
async function ajustar(ruta, valor) {
  if (enVuelo.has(ruta)) { enVuelo.set(ruta, { valor }); return; }
  enVuelo.set(ruta, null);
  await pedir('ajustar', { ruta, valor });
  const sigue = enVuelo.get(ruta);
  enVuelo.delete(ruta);
  if (sigue) ajustar(ruta, sigue.valor);
}

function interruptor(ruta, c) {
  const b = el('button', { type: 'button', className: 'interruptor' }, el('span', {}, el('b', { textContent: c.nombre }), el('small', { textContent: c.ayuda })), el('i'));
  b.setAttribute('role', 'switch');
  b.addEventListener('click', () => ajustar(ruta, b.getAttribute('aria-checked') !== 'true'));
  controles.set(ruta, { recibir: (v) => b.setAttribute('aria-checked', v) });
  return b;
}
function eleccion(ruta, c) {
  const s = el('select', {}, ...c.choices.map((v) => el('option', { value: v, textContent: ELECCIONES[v] ?? v })));
  s.addEventListener('change', () => ajustar(ruta, s.value));
  controles.set(ruta, { recibir: (v) => { s.value = v; } });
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
  controles.set('amp.model', { recibir: (v) => { $('modelo').value = v; } });
  $('perillas').append(...PRINCIPALES.map((k) => control(`amp.${k}`, opciones.amp[k])));
  $('interruptores').append(...Object.keys(opciones.amp).filter((k) => !PRINCIPALES.includes(k)).map((k) => control(`amp.${k}`, opciones.amp[k])));
  for (const [slot, e] of Object.entries(opciones.efectos)) {
    const tipo = el('select', {}, ...e.tipos.map((t) => el('option', { value: t.id, textContent: `${t.nombre}: ${t.ayuda}` })));
    tipo.setAttribute('aria-label', `Tipo de ${e.nombre.toLowerCase()}`);
    tipo.addEventListener('change', () => ajustar(`${slot}.type`, tipo.value));
    const encendido = interruptor(`${slot}.enabled`, { nombre: e.nombre, ayuda: '' });
    const caja = el('article', { className: 'efecto' }, encendido, tipo, el('div', { className: 'perillas' }), el('div', { className: 'extras' }));
    caja.dataset.slot = slot;
    controles.set(`${slot}.type`, { recibir: (v) => { tipo.value = v; } });
    $('efectos').append(caja);
  }
}

function pintarEfecto(slot, e) {
  const caja = document.querySelector(`[data-slot="${slot}"]`);
  caja.classList.toggle('apagado', !e.enabled);
  caja.querySelector('.interruptor small').textContent = e.enabled ? 'Encendido' : 'Apagado';
  if (caja.dataset.tipo === e.type) return;
  caja.dataset.tipo = e.type;
  for (const r of [...controles.keys()]) if (r.startsWith(`${slot}.`) && !/\.(type|enabled)$/.test(r)) controles.delete(r);
  const { params } = opciones.efectos[slot].tipos.find((t) => t.id === e.type);
  const lista = Object.entries(params);
  const esPerilla = ([, c]) => c.kind !== 'bool' && c.kind !== 'choice';
  caja.querySelector('.perillas').replaceChildren(...lista.filter(esPerilla).map(([k, c]) => control(`${slot}.${k}`, c)));
  caja.querySelector('.extras').replaceChildren(...lista.filter((x) => !esPerilla(x)).map(([k, c]) => control(`${slot}.${k}`, c)));
}

function pintarControles() {
  const p = estado.programa;
  if (!p) return;
  for (const s of Object.keys(opciones.efectos)) pintarEfecto(s, p[s]);
  for (const [ruta, c] of controles) {
    const [d, k] = ruta.split('.');
    const real = d === 'amp' ? p.amp[k] : k === 'type' ? p[d].type : k === 'enabled' ? p[d].enabled : p[d].params[k];
    c.recibir(estado.objetivos[ruta] ?? real, real);
  }
}

function pintarVolumen() {
  const v = estado.volumen;
  $('vol').textContent = v.actual === null ? '–' : numero(v.actual);
  $('tope').textContent = v.tope === null ? 'tope –' : `tope ${numero(v.tope)}`;
  document.querySelector('.barra').style.setProperty('--v', (v.actual ?? 0) / 10);
  document.querySelector('.barra').style.setProperty('--t', (v.tope ?? 0) / 10);
  $('subir').disabled = v.subiendo || v.actual === null || v.actual >= v.tope;
  $('cambiar-tope').disabled = v.tope === null;
  $('d-tope-actual').textContent = numero(v.tope ?? 0);
  const sube = Math.min(10, v.tope + v.pasoTope), baja = Math.max(0, v.tope - v.pasoTope);
  $('tope-subir').textContent = `Sí, subir el tope a ${numero(sube)}`;
  $('tope-subir').hidden = sube === v.tope;
  $('tope-bajar').textContent = `Bajar el tope a ${numero(baja)}`;
  $('tope-bajar').hidden = baja === v.tope;
}

function pintarUltimo() {
  const e = estado.historial.find((x) => !x.deshecho);
  $('deshacer').disabled = !estado.puedeDeshacer;
  const caja = $('ultimo');
  const clave = e ? `${e.id}${e.cambios.map((c) => c.texto)}` : '';
  if (caja.dataset.clave === clave) return;
  caja.dataset.clave = clave;
  if (!e) { caja.textContent = 'Aún no hay cambios.'; return; }
  const quien = { persona: 'Tú', ia: 'Asistente', ampli: 'Ampli' }[e.quien];
  const n = e.cambios.length;
  const lista = e.cambios.slice(0, 3).map((c) => c.texto).join('; ') + (n > 3 ? `; y ${n - 3} más` : '');
  caja.replaceChildren(el('strong', { textContent: `${quien}: ${e.titulo}` }), el('span', { textContent: lista || 'Sin diferencias con lo anterior.' }));
  if (e.masFuerte.length) caja.append(el('span', { className: 'ojo', textContent: 'Puede sonar más fuerte.' }));
}

function pintarTonos() {
  const q = $('buscar').value.trim().toLowerCase();
  const clave = JSON.stringify([q, estado.tonos, estado.tono?.id]);
  if ($('tonos').dataset.clave === clave) return;
  $('tonos').dataset.clave = clave;
  const hay = estado.tonos.filter((t) => `${t.name} ${t.song}`.toLowerCase().includes(q));
  $('tonos').replaceChildren(...hay.map((t) => {
    const b = el('button', { type: 'button' }, el('b', { textContent: t.name }), el('small', { textContent: t.song || t.comments.slice(0, 50) }));
    b.setAttribute('aria-pressed', estado.tono?.id === t.id);
    b.addEventListener('click', () => pedir('tono', { id: t.id }));
    return b;
  }));
  if (!hay.length) $('tonos').append(el('p', { textContent: 'Ningún tono coincide con esa búsqueda.' }));
}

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
const alFinal = () => { $('mensajes').scrollTop = $('mensajes').scrollHeight; };

function pintarAsistente() {
  const { ia, propuestas } = estado;
  const caja = $('mensajes');
  const ids = new Set(ia.mensajes.map((m) => m.id));
  for (const p of [...caja.children]) if (!ids.has(p.dataset.m)) p.remove();
  const clave = JSON.stringify(ia.mensajes);
  if (caja.dataset.clave !== clave) { caja.dataset.clave = clave; ia.mensajes.forEach(pintarMensaje); alFinal(); }
  if (!ia.mensajes.length) {
    caja.append(el('div', {}, el('p', { textContent: 'Pide un sonido con tus palabras. Lo que pueda sonar más fuerte espera tu permiso, y el volumen solo lo mueves tú.' }),
      el('div', { className: 'sugerencias' }, ...['Dame más brillo', 'Algo limpio y suave', 'Un solo neoclásico'].map((t) => {
        const b = el('button', { type: 'button', className: 'boton chico', textContent: t, disabled: !ia.disponible });
        b.addEventListener('click', () => pedir('ia/enviar', { texto: t }));
        return b;
      }))));
  }
  $('ia-problema').hidden = ia.disponible;
  $('ia-problema').firstElementChild.textContent = ia.motivo ?? '';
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
    probar.addEventListener('click', () => pedir('propuesta/probar', { id: p.id }));
    no.addEventListener('click', () => pedir('propuesta/descartar', { id: p.id }));
    return el('article', { className: 'propuesta' }, el('h3', { textContent: p.titulo }), el('ul', {}, ...p.cambios.map((c) => el('li', { textContent: c.texto }))),
      el('p', { textContent: 'Puede sonar más fuerte. El volumen no cambia; ten a mano Power Level.' }), el('div', {}, probar, no));
  }));
  if (propuestas.length && document.body.dataset.vista === 'asistente') $('propuestas').scrollIntoView({ block: 'center' });
}

function pintar() {
  $('tono').textContent = estado.tono?.nombre ?? 'Sin tono';
  $('modificado').hidden = !estado.tono?.modificado;
  $('conexion').classList.toggle('ok', estado.conexion.ok);
  $('conexion-texto').textContent = estado.conexion.ok ? 'Sin ampli real' : 'Sin conexión';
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
    p.textContent = limpio(p.dataset.crudo).trim();
    alFinal();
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
$('cambiar-tope').addEventListener('click', () => $('d-tope').show());
const tope = (signo) => async () => {
  const { tope: desde, pasoTope } = estado.volumen;
  await pedir('volumen/tope', { desde, a: Math.min(10, Math.max(0, Math.round((desde + signo * pasoTope) * 10) / 10)), confirmado: signo > 0 });
  $('d-tope').close();
};
$('tope-subir').addEventListener('click', tope(1));
$('tope-bajar').addEventListener('click', tope(-1));

// Resto
$('deshacer').addEventListener('click', () => pedir('deshacer', {}));
$('buscar').addEventListener('input', () => estado && pintarTonos());
$('guardar').addEventListener('click', () => { $('f-guardar').reset(); $('d-guardar').show(); });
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
  $('d-copias').show();
});
// Los diálogos no son modales: bloquearían «Bajar volumen».
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('dialog[open]').forEach((d) => d.close()); });
document.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
document.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => {
  document.body.dataset.vista = b.dataset.ir;
  document.querySelectorAll('[data-ir]').forEach((x) => x.toggleAttribute('aria-current', x === b));
  b.setAttribute('aria-current', 'true');
  scrollTo(0, 0);
  if (b.dataset.ir === 'asistente') alFinal();
}));

// Asistente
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
