import { PEDALES } from '/equipo.js';
import { idioma, t as _ } from '/idioma.js';
// Gráficos de cada efecto: una línea sobre una grilla, calculada desde los ajustes. Son una ayuda visual: no miden el sonido.
const lim = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), TAU = Math.PI * 2;
const forma = {
  TUBE_OD: (s, g) => Math.tanh(s * g), GOLD_DRIVE: (s, g) => 0.45 * s + 0.55 * Math.tanh(s * g * 1.2), TREBLE_BOOST: (s, g, a) => lim(s * 0.75 + Math.sin(a * 7) * 0.045 * g, -1, 1), RC_TURBO: (s, g) => lim(Math.tanh(s * g * 0.8) * 1.1, -0.92, 0.92),
  ORANGE_DIST: (s, g) => lim(s * g, -0.9, 0.9), FAT_DIST: (s, g, a) => Math.tanh(s * g + Math.sin(a / 2) * g * 0.4) * 0.92, BRIT_LEAD: (s, g) => (s > 0 ? Math.tanh(s * g * 1.4) : Math.tanh(s * g) * 0.6), FUZZ: (s, g) => Math.tanh(s * g * 5) * (0.88 - 0.1 * Math.abs(s)),
};
export const HACEN = { drive: 'Entrada y salida', sens: 'Cuánto empareja', timeMs: 'Repeticiones en el tiempo', time: 'Cómo se apaga', freq: 'Qué frecuencias mueve', trem: 'Volumen en el tiempo', chorus: 'Vaivén de la afinación' };
export const claseDe = (t, p) => ('drive' in p ? 'drive' : 'sens' in p ? 'sens' : 'timeMs' in p ? 'timeMs' : 'time' in p ? 'time' : t === 'TREMOLO' ? 'trem' : t === 'CHORUS' ? 'chorus' : 'freq');
export const seMueve = (t) => ['FLANGER', 'BLK_PHASER', 'ORG_PHASER_1', 'ORG_PHASER_2', 'TREMOLO', 'CHORUS'].includes(t);

function lienzo(c) { const d = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight; if (!w || !h) return null; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); return [x, w, h]; }
const LETRA = '500 12px "Barlow Semi Condensed", sans-serif', SUAVE = 'rgba(255,255,255,.62)', GRIS = 'rgba(255,255,255,.075)';
function rejilla(x, w, h, cx, cy) { if (chico) return; x.strokeStyle = GRIS; x.lineWidth = 1; x.beginPath(); for (let i = 1; i < cx; i++) { const X = Math.round((i * w) / cx) + 0.5; x.moveTo(X, 0); x.lineTo(X, h); } for (let i = 1; i < cy; i++) { const Y = Math.round((i * h) / cy) + 0.5; x.moveTo(0, Y); x.lineTo(w, Y); } x.stroke(); }
function linea(x, w, f, col, g = 2, base = null) {
  if (chico) { g *= 3; base = null; }
  x.beginPath(); for (let i = 0; i <= w; i += 1.5) i ? x.lineTo(i, f(i / w)) : x.moveTo(i, f(0)); x.strokeStyle = col; x.lineWidth = g; x.lineJoin = 'round'; x.stroke();
  if (base !== null) { x.lineTo(w, base); x.lineTo(0, base); x.closePath(); x.globalAlpha = 0.13; x.fillStyle = col; x.fill(); x.globalAlpha = 1; }
}
let chico = false; // en una miniatura no hay grilla ni textos
const rotulo = (x, t, X, Y, al = 'left') => { if (chico) return; x.font = LETRA; x.textAlign = al; x.fillStyle = SUAVE; x.fillText(t, X, Y); };

export function grafico(cv, tipo, p, on, t) { const L = lienzo(cv); if (L) dibujar(...L, tipo, p, on, t); }
function dibujar(x, w, h, tipo, p, on, t, mini = false) {
  chico = mini;
  const col = on ? PEDALES[tipo].luz : '#85888c', m = h / 2, k = claseDe(tipo, p);
  if (k === 'drive') {
    rejilla(x, w, h, 8, 4); const g = 1 + p.drive * 0.8, n = 2.5, A = 0.5 + p.level * 0.045, s = (u) => Math.sin(u * TAU * n), al = h * 0.4;
    x.setLineDash([3, 4]); linea(x, w, (u) => m - s(u) * al * 0.62, 'rgba(255,255,255,.45)', 1.3); x.setLineDash([]);
    linea(x, w, (u) => m - forma[tipo](s(u), g, u * TAU * n) * al * A, col, 2.2, m);
  } else if (k === 'sens') { // curva de entrada y salida
    rejilla(x, w, h, 8, 4); const um = 1 - p.sens * 0.075, r = 1 - p.sens * 0.085, su = p.level * 0.012; x.setLineDash([3, 4]); linea(x, w, (u) => h - u * h, 'rgba(255,255,255,.4)', 1.3); x.setLineDash([]);
    linea(x, w, (u) => h - 6 - (u < um ? u : um + (u - um) * r) * (h - 16) * (0.86 + su), col, 2.2, h); x.beginPath(); x.arc(um * w, h - 6 - um * (h - 16) * (0.86 + su), 4, 0, TAU); x.fillStyle = col; x.fill(); rotulo(x, _('suave'), 8, h - 8); rotulo(x, _('fuerte'), w - 8, h - 8, 'right');
  } else if (k === 'timeMs') {
    const tot = Math.max(1500, Math.min(4000, p.timeMs * 5)), pie = 22, H = h - pie, X = (ms) => 10 + (ms / tot) * (w - 20), paso = tot > 2600 ? 1000 : 500; x.lineWidth = 1; x.strokeStyle = GRIS; x.beginPath(); for (let q = 0; q <= tot; q += paso / 2) { x.moveTo(Math.round(X(q)) + 0.5, 0); x.lineTo(Math.round(X(q)) + 0.5, H); } x.moveTo(0, H + 0.5); x.lineTo(w, H + 0.5); x.stroke();
    for (let q = 0; q < tot; q += paso) rotulo(x, q ? `${(q / 1000).toLocaleString(idioma)} s` : '0', X(q), h - 7, q ? 'center' : 'left');
    let a = 0.4 + p.level * 0.055; x.fillStyle = 'rgba(255,255,255,.85)'; x.fillRect(X(0) - 1.5, H * 0.12, 3, H * 0.88);
    for (let i = 1; i < 60; i++) { const q = X(i * p.timeMs); if (q > w - 4 || a < 0.015) break; const an = tipo === 'ANALOG_DELAY' ? Math.min(4 + i * 1.1, 12) : 4; x.globalAlpha = tipo === 'ANALOG_DELAY' ? Math.max(0.35, 1 - i * 0.09) : 1; x.fillStyle = col; const z = H * 0.86 * a, dx = tipo === 'TAPE_ECHO' ? Math.sin(i * 1.7) * p.modDepth * 0.35 : 0; x.fillRect(q - an / 2 + dx, H - z, an, z); x.globalAlpha = 1; a *= 0.25 + p.feedback * 0.068; }
  } else if (k === 'time') {
    const pie = 0, H = h - pie; rejilla(x, w, h, 8, 4); const x0 = 14, ini = x0 + (p.preDelayMs / 70) * w * 0.13 + 6, den = { ROOM: 11, SPRING: 15, HALL: 7, PLATE: 4.5 }[tipo], largo = w * (0.12 + p.time * 0.082), alto = H * (0.3 + p.mix * 0.055);
    x.fillStyle = 'rgba(255,255,255,.85)'; x.fillRect(x0 - 1.5, H * 0.1, 3, H * 0.9); const env = (X) => Math.exp((-3.4 * (X - ini)) / largo);
    x.fillStyle = col; for (let X = ini, i = 0; X < w; X += den, i++) { const r = Math.abs(Math.sin(i * 12.9898) * 43758.5) % 1, e = env(X); if (e < 0.012) break; const z = alto * e * (tipo === 'SPRING' ? 0.45 + 0.55 * Math.abs(Math.sin(i * 0.75)) : 0.72 + 0.28 * r); x.globalAlpha = 0.75; x.fillRect(X, H - z, 1.6, z); } x.globalAlpha = 1;
    x.beginPath(); for (let X = ini; X <= w; X += 3) x.lineTo(X, H - alto * env(X)); x.strokeStyle = col; x.lineWidth = 2; x.stroke();
  } else if (k === 'trem') {
    rejilla(x, w, h, 8, 4); const hz = p.speedHz, seg = 2, env = (q) => { const f = (((q * hz) % 1) + 1) % 1, du = 0.25 + p.duty * 0.05, s = f < du ? Math.sin((f / du) * Math.PI) : 0; return 1 - (p.depth / 10) * (1 - (s + (Math.sign(s) - s) * (p.shape / 10) * 0.9)); }; linea(x, w, (u) => h - 10 - env(u * seg) * (h - 26), col, 2.2, h); if (on) { const u = (t % seg) / seg; x.beginPath(); x.arc(u * w, h - 10 - env(u * seg) * (h - 26), 4.5, 0, TAU); x.fillStyle = '#fff'; x.fill(); } rotulo(x, '2 s', w - 8, h - 8, 'right');
  } else if (k === 'chorus') {
    rejilla(x, w, h, 8, 4); const seg = 2, f = (d) => (u) => m - Math.sin(u * seg * p.speedHz * TAU + d) * h * 0.036 * p.depth; linea(x, w, f(Math.PI), 'rgba(255,255,255,.4)', 1.3); linea(x, w, f(0), col, 2.2, m); if (on) { const u = (t % seg) / seg; x.beginPath(); x.arc(u * w, f(0)(u), 4.5, 0, TAU); x.fillStyle = '#fff'; x.fill(); } rotulo(x, '2 s', w - 8, h - 8, 'right');
  } else { // flanger y phaser: valles que se desplazan
    rejilla(x, w, h, 8, 4); const s = on ? Math.sin(t * p.speedHz * TAU) : 0, c = 0.18 + p.manual * 0.05 + s * p.depth * 0.022, q = 0.05 + (10 - p.resonance) * 0.007; let f;
    if (tipo === 'FLANGER') f = (u) => Math.abs(Math.cos(Math.PI * u * (5 + c * 9))) ** (0.5 + p.resonance * 0.12); else { const v = { BLK_PHASER: [0, 0.34], ORG_PHASER_1: [0, 0.26], ORG_PHASER_2: [0, 0.2, 0.4] }[tipo]; f = (u) => v.reduce((a, d) => a * (1 - 0.94 * Math.exp(-1 * ((u - c - d + 0.08) / q) ** 2)), 1) * (0.78 + 0.02 * p.resonance); }
    linea(x, w, (u) => h - 10 - f(u) * (h - 26), col, 2.2, h); rotulo(x, _('graves'), 8, h - 8); rotulo(x, _('agudos'), w - 8, h - 8, 'right');
  }
}
/** Ecualización del ampli: orientativa, para ver hacia dónde empuja cada control. */
export function curvaAmpli(cv, a, col) {
  chico = false;
  const L = lienzo(cv); if (!L) return; const [x, w, h] = L; rejilla(x, w, h, 6, 4);
  const c = (u, m, an) => Math.exp(-1 * ((u - m) / an) ** 2), y = (u) => 0.47 + ((a.resonance - 5) * 0.04 * c(u, 0.04, 0.1) + (a.bass - 5) * 0.066 * c(u, 0.2, 0.16) + (a.middle - 5) * 0.066 * c(u, 0.48, 0.17) + (a.treble - 5) * 0.066 * c(u, 0.76, 0.15) + (a.presence - 5) * 0.045 * c(u, 0.95, 0.1) + (a.lowCut ? -0.12 * c(u, 0, 0.14) : 0) + (a.midBoost ? 0.12 * c(u, 0.5, 0.18) : 0) + (a.brightCap ? 0.07 * c(u, 0.98, 0.18) : 0));
  linea(x, w, (u) => h - y(u) * h - 6, col, 2.2, h); rotulo(x, _('graves'), 8, h - 8); rotulo(x, _('medios'), w * 0.48, h - 8, 'center'); rotulo(x, _('agudos'), w - 8, h - 8, 'right');
}

/** Miniatura de un efecto, para listas: solo la línea, sin textos. */
const TIPICO = { drive: 4, level: 5, sens: 6, timeMs: 330, feedback: 5, modDepth: 0, time: 5, mix: 7, preDelayMs: 0, speedHz: 2, depth: 7, manual: 3, resonance: 6, duty: 5, shape: 4 };
const DE = { COMP: ['sens', 'level'], TAPE_ECHO: ['timeMs', 'level', 'feedback', 'modDepth'], ANALOG_DELAY: ['timeMs', 'level', 'feedback', 'modDepth'], ROOM: ['time', 'mix', 'preDelayMs'], SPRING: ['time', 'mix', 'preDelayMs'], HALL: ['time', 'mix', 'preDelayMs'], PLATE: ['time', 'mix', 'preDelayMs'] };
export function miniatura(tipo) {
  const c = document.createElement('canvas');
  c.className = 'miniatura';
  c.setAttribute('aria-hidden', 'true');
  const p = Object.fromEntries((DE[tipo] ?? (forma[tipo] ? ['drive', 'level'] : ['speedHz', 'depth', 'manual', 'resonance', 'duty', 'shape'])).map((k) => [k, TIPICO[k]]));
  const x = c.getContext('2d');
  c.width = 104; c.height = 72;
  x.scale(0.5, 0.5);
  dibujar(x, 208, 144, tipo, p, true, 0, true);
  return c;
}
