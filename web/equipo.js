// El aspecto de cada pieza del equipo: color, forma y un dibujo que sigue a sus controles.
const NS = 'http://www.w3.org/2000/svg';
const H = 40;

/** cuerpo, tinta (texto sobre el cuerpo), luz (dibujo), forma y corto (nombre para espacios chicos). */
export const PEDALES = {
  COMP: { cuerpo: '#2f6da8', tinta: '#ffffff', luz: '#a9d6ff', forma: 'caja', corto: 'Compresor' },
  CHORUS: { cuerpo: '#7fd0d8', tinta: '#10282b', luz: '#a8f3fa', forma: 'suave', corto: 'Chorus' },
  TUBE_OD: { cuerpo: '#2f7d47', tinta: '#ffffff', luz: '#9df0b4', forma: 'caja', corto: 'Válvulas' },
  GOLD_DRIVE: { cuerpo: '#d0a03a', tinta: '#231900', luz: '#ffdb7d', forma: 'metal', corto: 'Dorado' },
  TREBLE_BOOST: { cuerpo: '#b9bec4', tinta: '#16181b', luz: '#ffffff', forma: 'metal', corto: 'Agudos' },
  RC_TURBO: { cuerpo: '#ece6d6', tinta: '#25211a', luz: '#ffe9b0', forma: 'suave', corto: 'Turbo' },
  ORANGE_DIST: { cuerpo: '#f0792a', tinta: '#231000', luz: '#ffb988', forma: 'recta', corto: 'Naranja' },
  FAT_DIST: { cuerpo: '#33343a', tinta: '#ffffff', luz: '#ff7a6b', forma: 'recta', corto: 'Gruesa' },
  BRIT_LEAD: { cuerpo: '#7d1f2d', tinta: '#ffe9bf', luz: '#ffcf7a', forma: 'caja', corto: 'Solo' },
  FUZZ: { cuerpo: '#c93a53', tinta: '#ffffff', luz: '#ffb0bd', forma: 'redonda', corto: 'Fuzz' },
  FLANGER: { cuerpo: '#7b4aa8', tinta: '#ffffff', luz: '#dcb8ff', forma: 'recta', corto: 'Flanger' },
  BLK_PHASER: { cuerpo: '#24262b', tinta: '#ffffff', luz: '#ffa75a', forma: 'caja', corto: 'Phaser negro' },
  ORG_PHASER_1: { cuerpo: '#f39a2d', tinta: '#251400', luz: '#ffcb85', forma: 'caja', corto: 'Phaser 1' },
  ORG_PHASER_2: { cuerpo: '#c04a18', tinta: '#ffffff', luz: '#ffb491', forma: 'caja', corto: 'Phaser 2' },
  TREMOLO: { cuerpo: '#1f7f77', tinta: '#ffffff', luz: '#8df0e3', forma: 'suave', corto: 'Trémolo' },
  TAPE_ECHO: { cuerpo: '#48614c', tinta: '#ffffff', luz: '#e6e2a8', forma: 'rack', corto: 'Eco cinta' },
  ANALOG_DELAY: { cuerpo: '#c43f80', tinta: '#ffffff', luz: '#ffb3d6', forma: 'caja', corto: 'Eco analóg.' },
  ROOM: { cuerpo: '#8a5f3c', tinta: '#ffffff', luz: '#ffd3a3', forma: 'madera', corto: 'Habitación' },
  SPRING: { cuerpo: '#87939b', tinta: '#0f1417', luz: '#dff3ff', forma: 'metal', corto: 'Resorte' },
  HALL: { cuerpo: '#38488c', tinta: '#ffffff', luz: '#b9c6ff', forma: 'suave', corto: 'Sala' },
  PLATE: { cuerpo: '#cfc7b2', tinta: '#221f17', luz: '#fff0c4', forma: 'metal', corto: 'Placa' },
};

const plato = (cuerpo, tinta, perilla, punta) => ({ cuerpo, tinta, perilla, punta });
const NEGRO = plato('#26282d', '#ffffff', '#d9d7d0', '#1a1b1e'), TWEED = plato('#c69c5a', '#241804', '#3a2a18', '#ffe9c0');
const DORADO = plato('#c9a448', '#1f1702', '#26211a', '#f7dd96'), COBRE = plato('#7a3527', '#ffeedd', '#efe3cc', '#4c1d14');
const AMPLIS = {
  DELUXE_CL_VIBRATO: NEGRO, DELUXE_CL_NORMAL: NEGRO, TWEED_4X10_BRIGHT: TWEED, TWEED_4X10_NORMAL: TWEED,
  BOUTIQUE_CL: plato('#d9d2bf', '#201d15', '#2c2a26', '#ffffff'), BOUTIQUE_OD: plato('#3b5470', '#ffffff', '#e9e4d6', '#243447'),
  VOX_AC30: COBRE, VOX_AC30TB: COBRE, BRIT_1959_TREBLE: DORADO, BRIT_1959_NORMAL: DORADO, BRIT_800: DORADO,
  BRIT_VM: plato('#a98a44', '#161001', '#201f1d', '#ffffff'), SL_OD: plato('#5a3f7d', '#ffffff', '#1d1b22', '#ffffff'),
  DOUBLE_REC: plato('#a3a8ae', '#14161a', '#1d1f23', '#ffffff'), CALI_ELATION: plato('#1f6470', '#ffffff', '#ece6d6', '#153f47'),
  ERUPT_III_CH2: plato('#e6e1d3', '#1f1d18', '#242321', '#ffffff'), ERUPT_III_CH3: plato('#b3372f', '#ffffff', '#1f1e1d', '#ffffff'),
  BOUTIQUE_METAL: plato('#474c55', '#ffffff', '#c7ccd3', '#23262b'), BRIT_OR_MKII: plato('#e57a2c', '#221000', '#2a2521', '#ffffff'),
  ORIGINAL_CL: plato('#6d8791', '#0d1518', '#22292c', '#ffffff'),
};
export const ampli = (id) => AMPLIS[id] ?? NEGRO;
export const GRUPOS = [
  ['Limpios', ['DELUXE_CL_VIBRATO', 'DELUXE_CL_NORMAL', 'BOUTIQUE_CL', 'ORIGINAL_CL']],
  ['Cálidos: se ensucian al tocar fuerte', ['TWEED_4X10_BRIGHT', 'TWEED_4X10_NORMAL', 'VOX_AC30', 'VOX_AC30TB']],
  ['Rock', ['BRIT_1959_TREBLE', 'BRIT_1959_NORMAL', 'BRIT_800', 'BRIT_VM', 'BRIT_OR_MKII', 'BOUTIQUE_OD']],
  ['Mucha distorsión', ['CALI_ELATION', 'SL_OD', 'DOUBLE_REC', 'ERUPT_III_CH2', 'ERUPT_III_CH3', 'BOUTIQUE_METAL']],
];

const n = (v) => Math.round(v * 10) / 10;
const curva = (W, f, pasos = 80) => { let d = ''; for (let i = 0; i <= pasos; i++) { const x = i / pasos; d += `${i ? 'L' : 'M'}${n(x * W)} ${n(H / 2 - f(x) * 16)}`; } return d; };
const barra = (x, alto) => `M${n(x)} ${n(H / 2 - alto)}V${n(H / 2 + alto)}`;
const tope = (v, m = 1) => Math.max(-m, Math.min(m, v));

const RECORTES = {
  TUBE_OD: (s, g) => Math.tanh(s * g), GOLD_DRIVE: (s, g) => (s + Math.tanh(s * g)) / 2, TREBLE_BOOST: (s, g, x) => tope(s * 0.6 + Math.sin(x * 9) * 0.12 * g),
  RC_TURBO: (s, g) => tope(s * g, 0.75), ORANGE_DIST: (s, g) => tope(s * g), FAT_DIST: (s, g, x) => Math.tanh(s * g + Math.sin(x * 0.5) * g * 0.5),
  BRIT_LEAD: (s, g) => (s > 0 ? Math.tanh(s * g) : Math.tanh(s * g) * 0.6), FUZZ: (s, g, x) => Math.sign(s) * (0.85 + Math.sin(x * 11) * 0.03 * g),
};

/** Líneas del dibujo. `p` son los ajustes del efecto; el dibujo es una idea de lo que hace, no una medición. */
function trazos(tipo, p, W) {
  const k = W / 100; // en espacios anchos entran más ciclos
  if (RECORTES[tipo]) {
    const g = 1 + (p.drive ?? 5) * 0.7;
    return [curva(W, (x) => { const a = x * Math.PI * 2 * (1 + k * 1.5); return RECORTES[tipo](Math.sin(a), g, a); }, 160)];
  }
  const veces = (v) => 1 + k * (0.6 + Math.sqrt(v) * 0.8);
  switch (tipo) {
    case 'COMP': {
      const cant = Math.round(7 * Math.max(1, k)), quita = 1 - (p.sens ?? 5) * 0.085;
      return [Array.from({ length: cant }, (_, i) => barra(((i + 0.5) * W) / cant, 16 * Math.abs(Math.sin(i * 2.3 + 0.7)) ** quita)).join('')];
    }
    case 'CHORUS': return [0, 1, 2].map((i) => curva(W, (x) => 0.7 * Math.sin(x * Math.PI * 2 * veces(p.speedHz ?? 1) + i * (0.15 + (p.depth ?? 5) * 0.1))));
    case 'FLANGER': return [curva(W, (x) => Math.abs(Math.cos((x * 1.2 + (p.manual ?? 5) * 0.03) ** 2 * Math.PI * (2 + k * 2))) * (0.7 + (p.resonance ?? 3) * 0.1) - 0.8, 160)];
    case 'BLK_PHASER': case 'ORG_PHASER_1': case 'ORG_PHASER_2': {
      const giros = tipo === 'ORG_PHASER_2' ? 3 : 2, desvio = 0.25 + (p.resonance ?? 5) * 0.08;
      return Array.from({ length: giros }, (_, i) => curva(W, (x) => Math.sin(x * Math.PI * 2 * veces(p.speedHz ?? 1) + (i * Math.PI * 2) / giros) * desvio));
    }
    case 'TREMOLO': {
      const cant = Math.round(12 * Math.max(1, k)), v = 1 + (p.speedHz ?? 4) * 0.45 * Math.max(1, k * 0.8), hondo = (p.depth ?? 5) / 10;
      return [Array.from({ length: cant }, (_, i) => barra(((i + 0.5) * W) / cant, 16 * (1 - hondo * (0.5 - 0.5 * Math.cos((i / cant) * Math.PI * 2 * v)) * 0.92))).join('')];
    }
    case 'TAPE_ECHO': case 'ANALOG_DELAY': {
      const sep = Math.max(5, ((p.timeMs ?? 400) / 1200) * 62), queda = 0.35 + (p.feedback ?? 5) * 0.06, alto = 5 + (p.level ?? 5) * 0.9;
      let d = barra(4, 16);
      for (let i = 0, x = 4 + sep; x < W - 2 && i < 40; i++, x += sep) {
        const a = alto * queda ** i;
        if (a < 0.8) break;
        const r = n(a * 0.55);
        d += tipo === 'TAPE_ECHO' ? `M${n(x - r)} 20a${r} ${r} 0 1 0 ${n(2 * r)} 0a${r} ${r} 0 1 0 ${n(-2 * r)} 0` : barra(x, a);
      }
      return [d];
    }
    case 'ROOM': {
      const cuantos = 2 + Math.round((p.time ?? 5) / 2.5);
      let d = '';
      for (let i = 0; i < cuantos; i++) { const m = 3 + (i * 15) / cuantos, w = W / 2 - m * (W / H) * 0.95; d += `M${n(W / 2 - w)} ${n(m)}H${n(W / 2 + w)}V${n(H - m)}H${n(W / 2 - w)}Z`; }
      return [d];
    }
    case 'SPRING': {
      const vueltas = Math.round((6 + (p.time ?? 5)) * Math.max(0.8, k)), paso = (W - 8) / vueltas, alto = 6 + (p.mix ?? 5) * 0.9;
      let d = `M4 20`;
      for (let i = 0; i < vueltas; i++) { const x = 4 + i * paso; d += `C${n(x + paso * 0.1)} ${n(20 - alto * 1.4)} ${n(x + paso * 1.5)} ${n(20 - alto * 1.4)} ${n(x + paso * 0.9)} 20S${n(x + paso * 0.2)} ${n(20 + alto)} ${n(x + paso)} 20`; }
      return [d];
    }
    case 'HALL': {
      const cuantos = 3 + Math.round((p.time ?? 5) / 2);
      let d = '';
      for (let i = 0; i < cuantos; i++) { const a = ((i + 1) / cuantos) * (W / 2 - 3), h = ((i + 1) / cuantos) * 30; d += `M${n(W / 2 - a)} 37A${n(a)} ${n(h)} 0 0 1 ${n(W / 2 + a)} 37`; }
      return [d];
    }
    default: { // PLATE
      const cant = Math.round(18 * Math.max(1, k * 0.9)), caida = 0.5 + (10 - (p.time ?? 5)) * 0.35;
      return [Array.from({ length: cant }, (_, i) => barra(((i + 0.5) * W) / cant, 1 + 15 * Math.exp((-caida * i) / cant))).join('')];
    }
  }
}

/** Un dibujo que se puede volver a pintar sin rehacerlo. */
export function crearDibujo(W) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'dibujo');
  let previo = '';
  return {
    svg,
    pintar(tipo, params) {
      const clave = tipo + JSON.stringify(params);
      if (clave === previo) return;
      previo = clave;
      const ds = trazos(tipo, params, W);
      while (svg.children.length < ds.length) svg.append(document.createElementNS(NS, 'path'));
      while (svg.children.length > ds.length) svg.lastChild.remove();
      ds.forEach((d, i) => { svg.children[i].setAttribute('d', d); });
    },
  };
}
export const icono = (tipo) => { const d = crearDibujo(52); d.pintar(tipo, {}); return d.svg; };

export function vestirPedal(e, tipo) {
  const p = PEDALES[tipo];
  e.style.setProperty('--cuerpo', p.cuerpo);
  e.style.setProperty('--tinta', p.tinta);
  e.style.setProperty('--luz', p.luz);
  e.dataset.forma = p.forma;
}
export function vestirAmpli(e, id) {
  for (const [k, v] of Object.entries(ampli(id))) e.style.setProperty(`--${k}`, v);
}

const TRAZOS_UI = {
  candado: 'M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5z', abierto: 'M6 11V8a6 6 0 0 1 11.5-2.4M5 11h14v10H5z', estrella: 'M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z',
  mas: 'M5 12h.01M12 12h.01M19 12h.01', guardar: 'M6 3h12v18l-6-4.5L6 21z', izq: 'M15 5l-7 7 7 7', der: 'M9 5l7 7-7 7', abajo: 'M6 9l6 6 6-6', cerrar: 'M6 6l12 12M18 6L6 18',
  equipo: 'M4 5h16v14H4zM8 9.5h.01M12 9.5h.01M16 9.5h.01M8 15h8', biblioteca: 'M4 6h16M4 12h16M4 18h10', chat: 'M4 5h16v11H11l-5 4v-4H4z', enviar: 'M12 20V5M5 12l7-7 7 7', parar: 'M7 7h10v10H7z', menu: 'M4 7h16M4 12h16M4 17h16', deshacer: 'M9 6L4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3',
};
export function ui(nombre) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `ui ui-${nombre}`);
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', TRAZOS_UI[nombre]);
  svg.append(p);
  return svg;
}
