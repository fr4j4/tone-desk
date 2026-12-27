import { cara } from '/equipo.js';
// Una perilla: arrastrar, rueda (con la perilla seleccionada), teclado y tacto.
const ENVIO_MS = 70;
export const numero = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

/** Paso por tipo de valor: niveles de a 0,1; velocidades de a 0,1; tiempos de a 5 ms. */
const pasoDe = (c) => (c.kind === 'ms' ? (c.max > 100 ? 5 : 1) : 0.1);
const unidad = (c, v) => (c.kind === 'ms' ? `${numero(v)} ms` : c.kind === 'hz' ? `${numero(v)}/s` : numero(v));

/** Nombres que no caben sobre una perilla chica; el completo sale en la línea de ayuda. */
const CORTO = { 'Velocidad del vaivén': 'Velocidad', 'Filtro de ruido': 'Anti ruido', Repeticiones: 'Repetir', 'Apagar graves': 'Sin graves', 'Apagar agudos': 'Sin agudos', 'Punto central': 'Centro' };

/** `ayudar(nombre, ayuda, valor)` muestra la explicación en la línea fija de la página; sin datos, la quita. */
export function crearPerilla(ruta, c, enviar, ayudar) {
  const id = `p-${ruta.replace('.', '-')}`;
  const caja = document.createElement('div');
  caja.className = 'perilla';
  const dial = document.createElement('div');
  dial.className = 'dial';
  dial.append(...cara());
  const salida = document.createElement('output');
  const nombre = document.createElement('b');
  nombre.textContent = CORTO[c.nombre] ?? c.nombre;
  const ayuda = document.createElement('small');
  ayuda.className = 'oculto';
  ayuda.textContent = c.ayuda;
  ayuda.id = `${id}-a`;
  caja.append(nombre, dial, salida, ayuda);
  const { min, max } = c;
  for (const [k, v] of Object.entries({ role: 'slider', tabindex: 0, 'aria-label': c.nombre, 'aria-describedby': ayuda.id, 'aria-valuemin': min, 'aria-valuemax': max })) dial.setAttribute(k, v);

  const paso = pasoDe(c);
  const frac = (v) => (v - min) / (max - min);
  let activa = false;
  const explicar = () => { if (activa) ayudar(c.nombre, c.ayuda, unidad(c, valor)); };
  const dejar = () => { if (activa && !agarrada && document.activeElement !== dial) { activa = false; ayudar(); } };
  for (const ev of ['pointerenter', 'focus']) dial.addEventListener(ev, () => { activa = true; explicar(); });
  let valor = min, agarrada = false, propiaHasta = 0, reloj = 0, ultimo = 0, enviado = null;

  const pintar = () => {
    dial.style.setProperty('--m', frac(valor));
    dial.setAttribute('aria-valuenow', valor);
    dial.setAttribute('aria-valuetext', unidad(c, valor));
    salida.textContent = unidad(c, valor);
    explicar();
  };
  const mandar = () => {
    clearTimeout(reloj); reloj = 0; ultimo = Date.now();
    if (enviado !== valor) { enviado = valor; enviar(ruta, valor); }
  };
  const poner = (v) => {
    v = Math.min(max, Math.max(min, Math.round(v / paso) * paso));
    v = Math.round(v * 100) / 100;
    if (v === valor) return;
    valor = v;
    propiaHasta = Date.now() + 900;
    pintar();
    // Se envía cada tanto mientras se mueve, y siempre el valor final.
    const falta = ENVIO_MS - (Date.now() - ultimo);
    if (falta <= 0) mandar(); else if (!reloj) reloj = setTimeout(mandar, falta);
  };

  let y0 = 0, x0 = 0, v0 = 0;
  dial.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    dial.setPointerCapture(e.pointerId);
    agarrada = true; y0 = e.clientY; x0 = e.clientX; v0 = valor; enviado = null;
    dial.focus({ preventScroll: true });
    e.preventDefault();
  });
  dial.addEventListener('pointermove', (e) => { if (agarrada) poner(v0 + ((y0 - e.clientY) + (e.clientX - x0)) / 200 * (max - min) * (e.shiftKey ? 0.2 : 1)); });
  const soltar = () => { if (!agarrada) return; agarrada = false; if (valor !== v0) mandar(); };
  dial.addEventListener('pointerleave', dejar);
  dial.addEventListener('blur', () => { activa = false; ayudar(); });
  dial.addEventListener('pointerup', soltar);
  dial.addEventListener('pointercancel', soltar);
  dial.addEventListener('wheel', (e) => {
    if (document.activeElement !== dial) return; // así la página se puede desplazar sin mover perillas
    e.preventDefault(); enviado = null;
    poner(valor + (e.deltaY < 0 ? 1 : -1) * paso * 2);
  }, { passive: false });
  dial.addEventListener('keydown', (e) => {
    const s = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    const v = e.key === 'Home' ? min : e.key === 'End' ? max : s ? valor + s * paso : null;
    if (v === null) return;
    e.preventDefault(); enviado = null;
    poner(v);
  });

  return {
    caja,
    /** `meta` es adonde va la perilla; `real`, lo que ya suena. El anillo muestra lo real. */
    recibir(meta, real) {
      dial.style.setProperty('--p', frac(real));
      if (agarrada || reloj || (Date.now() < propiaHasta && meta !== valor)) return;
      valor = meta;
      pintar();
    },
    soltarLocal() { propiaHasta = 0; },
  };
}
