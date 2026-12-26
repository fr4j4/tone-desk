// En pantallas de PC, todo crece hasta llenar la ventana, y los bordes entre paneles se arrastran.
// Lo elegido se recuerda en este navegador: cada pantalla tiene su propio tamaño.
const $ = (id) => document.getElementById(id);
const CLAVE = 'vox-tamanos', ANCHO_PC = matchMedia('(min-width: 1240px)');
const entre = (v, min, max) => Math.min(Math.max(min, max), Math.max(min, v));
const CENTRO_MIN = 660, ANCHO_EQUIPO = 780;

let elegido = {};
try { elegido = JSON.parse(localStorage.getItem(CLAVE)) ?? {}; } catch { /* sin memoria, o dañada */ }
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(elegido)); } catch { /* navegación privada */ } };
const num = (v, otro) => (Number.isFinite(v) ? v : otro);

let actual = { izq: 0, der: 0, reparto: 1 };
const poner = (k, v) => document.documentElement.style.setProperty(k, v);

function ajustar() {
  if (!ANCHO_PC.matches) { poner('--zl', 1); return; }
  const w = innerWidth, h = innerHeight, chica = w < 1400;
  const zl = entre(Math.min(w / 1600, h / 950), 1, 1.7);
  // Cada costado tiene un ancho útil mínimo, y el centro nunca queda sin lugar.
  const izqMin = 180 * zl, derMin = 230 * zl;
  let izq = entre(num(elegido.izq, chica ? 212 : 272 * zl), izqMin, w * 0.4);
  let der = entre(num(elegido.der, chica ? 262 : 336 * zl), derMin, w * 0.5);
  const sobra = izq + der + CENTRO_MIN - w;
  if (sobra > 0) { der = Math.max(derMin, der - sobra); izq = Math.max(izqMin, Math.min(izq, w - CENTRO_MIN - der)); }
  const reparto = entre(num(elegido.reparto, 1), 0.65, 1.5);
  actual = { izq, der, reparto, izqMin, derMin, w };
  poner('--zl', zl); poner('--izq', `${Math.round(izq)}px`); poner('--der', `${Math.round(der)}px`);

  // El tamaño más grande con el que el ampli y los efectos caben sin desplazar.
  const centro = document.querySelector('.centro');
  const maximo = entre((w - izq - der - 32) / ANCHO_EQUIPO, 0.85, 3);
  const probar = (z) => {
    poner('--za', entre(z * reparto, 0.8, maximo)); poner('--ze', entre(z / reparto, 0.8, maximo));
    return centro.scrollHeight <= centro.clientHeight + 1;
  };
  let a = 0.8, b = maximo * Math.max(reparto, 1 / reparto);
  if (!probar(b)) {
    for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (probar(m)) a = m; else b = m; }
    probar(a);
  }
  for (const [id, v, min, max] of [['borde-izq', izq, izqMin, w * 0.4], ['borde-der', der, derMin, w * 0.5], ['borde-medio', reparto * 100, 65, 150]]) {
    for (const [k, x] of [['valuenow', v], ['valuemin', min], ['valuemax', max]]) $(id).setAttribute(`aria-${k}`, Math.round(x));
  }
}

let pendiente = 0;
export const reajustar = () => { pendiente ||= requestAnimationFrame(() => { pendiente = 0; ajustar(); }); };

function borde(id, eje, cambiar, paso, olvidar) {
  const b = $(id);
  let desde = null;
  b.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('moviendo'); desde = { p: e[eje], ...actual }; });
  b.addEventListener('pointermove', (e) => { if (!desde) return; cambiar(desde, e[eje] - desde.p); reajustar(); });
  const soltar = () => { if (desde) { desde = null; b.classList.remove('moviendo'); guardar(); } };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, soltar);
  b.addEventListener('dblclick', () => { olvidar(); guardar(); reajustar(); });
  b.addEventListener('keydown', (e) => {
    const s = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!s) return;
    e.preventDefault(); cambiar({ ...actual }, s * paso); guardar(); reajustar();
  });
}

export function iniciarTamanos() {
  const lado = (v, min, max) => Math.round(entre(v, min, max));
  borde('borde-izq', 'clientX', (d, x) => { elegido.izq = lado(d.izq + x, d.izqMin, d.w - d.der - CENTRO_MIN); }, 20, () => { delete elegido.izq; });
  borde('borde-der', 'clientX', (d, x) => { elegido.der = lado(d.der - x, d.derMin, d.w - d.izq - CENTRO_MIN); }, 20, () => { delete elegido.der; });
  borde('borde-medio', 'clientY', (d, y) => { elegido.reparto = entre(d.reparto * Math.exp(y / 400), 0.65, 1.5); }, 20, () => { delete elegido.reparto; });
  addEventListener('resize', reajustar);
  document.fonts?.ready.then(reajustar);
  ajustar();
}
