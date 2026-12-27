// En el PC, el ancho de la biblioteca y del asistente se cambia arrastrando su borde.
// Lo elegido se recuerda en este navegador: cada pantalla tiene su propio tamaño.
const $ = (id) => document.getElementById(id);
const CLAVE = 'vox-anchos', PC = matchMedia('(min-width: 1240px)'), CENTRO_MIN = 660;
const LADOS = { izq: { signo: 1, min: 200, max: 560 }, der: { signo: -1, min: 240, max: 760 } };
const entre = (v, min, max) => Math.min(Math.max(min, max), Math.max(min, v));

let elegido = {};
try { elegido = JSON.parse(localStorage.getItem(CLAVE)) ?? {}; } catch { /* sin memoria, o dañada */ }
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(elegido)); } catch { /* navegación privada */ } };
const normal = (lado) => { const w = innerWidth; return lado === 'izq' ? (w < 1500 ? 224 : w < 2200 ? 280 : 340) : w < 1500 ? 262 : w < 2200 ? 330 : 400; };

const actual = {};
function ajustar() {
  if (!PC.matches) return;
  for (const [lado, { min, max }] of Object.entries(LADOS)) actual[lado] = entre(Number.isFinite(elegido[lado]) ? elegido[lado] : normal(lado), min, max);
  // Si la ventana se achica, los costados ceden antes que el centro.
  for (const lado of ['der', 'izq']) { const sobra = actual.izq + actual.der + CENTRO_MIN - innerWidth; if (sobra > 0) actual[lado] = Math.max(LADOS[lado].min, actual[lado] - sobra); }
  for (const [lado, { min, max }] of Object.entries(LADOS)) {
    document.documentElement.style.setProperty(`--${lado}`, `${Math.round(actual[lado])}px`);
    for (const [k, v] of [['valuenow', actual[lado]], ['valuemin', min], ['valuemax', max]]) $(`borde-${lado}`).setAttribute(`aria-${k}`, Math.round(v));
  }
}

export function iniciarTamanos() {
  for (const [lado, { signo, min, max }] of Object.entries(LADOS)) {
    const b = $(`borde-${lado}`), otro = lado === 'izq' ? 'der' : 'izq';
    const mover = (ancho) => { elegido[lado] = Math.round(entre(ancho, min, Math.min(max, innerWidth - CENTRO_MIN - actual[otro]))); ajustar(); };
    let desde = null;
    b.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('moviendo'); desde = { x: e.clientX, ancho: actual[lado] }; });
    b.addEventListener('pointermove', (e) => { if (desde && e.clientX !== desde.x) mover(desde.ancho + signo * (e.clientX - desde.x)); });
    const soltar = () => { if (desde) { desde = null; b.classList.remove('moviendo'); guardar(); } };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, soltar);
    b.addEventListener('dblclick', () => { delete elegido[lado]; guardar(); ajustar(); });
    b.addEventListener('keydown', (e) => {
      const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!s) return;
      e.preventDefault(); mover(actual[lado] + signo * s * 20); guardar();
    });
  }
  addEventListener('resize', ajustar);
  ajustar();
}
