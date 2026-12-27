// Los colores propios de cada pieza del equipo. Solo aparecen en su placa, sus perillas y su gráfico.

/** placa (fondo del encabezado) y luz (línea del gráfico y arcos de las perillas). */
export const PEDALES = {
  COMP: { placa: '#3f78a8', luz: '#8cc4f0' },
  CHORUS: { placa: '#2f8c98', luz: '#7fdbe4' },
  TUBE_OD: { placa: '#3c7d50', luz: '#8fdba4' },
  GOLD_DRIVE: { placa: '#a07c2e', luz: '#eac873' },
  TREBLE_BOOST: { placa: '#747d86', luz: '#d5dde4' },
  RC_TURBO: { placa: '#9b8d6c', luz: '#eadfc0' },
  ORANGE_DIST: { placa: '#bf5f24', luz: '#ffa365' },
  FAT_DIST: { placa: '#5c5a60', luz: '#ff8d7c' },
  BRIT_LEAD: { placa: '#8a2f40', luz: '#f0a3ae' },
  FUZZ: { placa: '#b03a4c', luz: '#ff97a4' },
  FLANGER: { placa: '#6b4b94', luz: '#c9a6f5' },
  BLK_PHASER: { placa: '#4b4d53', luz: '#f0b57c' },
  ORG_PHASER_1: { placa: '#b9771f', luz: '#ffc36b' },
  ORG_PHASER_2: { placa: '#a34a22', luz: '#ffa27a' },
  TREMOLO: { placa: '#2a7b72', luz: '#80dccf' },
  TAPE_ECHO: { placa: '#5d6d50', luz: '#c9d9a8' },
  ANALOG_DELAY: { placa: '#9c3d6d', luz: '#f59cc8' },
  ROOM: { placa: '#84603f', luz: '#e6b98c' },
  SPRING: { placa: '#62747f', luz: '#b6d2e2' },
  HALL: { placa: '#44569a', luz: '#a5b6fa' },
  PLATE: { placa: '#857c67', luz: '#e3d8b8' },
};

/** Panel y tinta, según la familia del ampli. */
const PLACA = { D: ['#2b2c2f', '#f1eee6'], T: ['#d3c7a8', '#241b10'], V: ['#6f3527', '#fbeadb'], M: ['#bfa468', '#1b1509'], O: ['#e2ded2', '#23150b'], S: ['#4a3a63', '#f3ecfb'], R: ['#a9adb2', '#15171a'], E: ['#d9d4c7', '#1d1a16'], B: ['#3d5669', '#f0f4f7'] };
const FAM = { DELUXE_CL_VIBRATO: 'D', DELUXE_CL_NORMAL: 'D', TWEED_4X10_BRIGHT: 'T', TWEED_4X10_NORMAL: 'T', BOUTIQUE_CL: 'B', BOUTIQUE_OD: 'B', VOX_AC30: 'V', VOX_AC30TB: 'V', BRIT_1959_TREBLE: 'M', BRIT_1959_NORMAL: 'M', BRIT_800: 'M', BRIT_VM: 'M', SL_OD: 'S', DOUBLE_REC: 'R', CALI_ELATION: 'B', ERUPT_III_CH2: 'E', ERUPT_III_CH3: 'E', BOUTIQUE_METAL: 'R', BRIT_OR_MKII: 'O', ORIGINAL_CL: 'D' };
export const ampli = (id) => { const [placa, tinta] = PLACA[FAM[id] ?? 'D']; return { placa, tinta }; };
export const GRUPOS = [
  ['Limpios', ['DELUXE_CL_VIBRATO', 'DELUXE_CL_NORMAL', 'BOUTIQUE_CL', 'ORIGINAL_CL']],
  ['Cálidos: se ensucian al tocar fuerte', ['TWEED_4X10_BRIGHT', 'TWEED_4X10_NORMAL', 'VOX_AC30', 'VOX_AC30TB']],
  ['Rock', ['BRIT_1959_TREBLE', 'BRIT_1959_NORMAL', 'BRIT_800', 'BRIT_VM', 'BRIT_OR_MKII', 'BOUTIQUE_OD']],
  ['Mucha distorsión', ['CALI_ELATION', 'SL_OD', 'DOUBLE_REC', 'ERUPT_III_CH2', 'ERUPT_III_CH3', 'BOUTIQUE_METAL']],
];

const vestir = (e, colores) => { for (const [k, v] of Object.entries(colores)) e.style.setProperty(`--${k}`, v); };
export const vestirPedal = (e, tipo) => vestir(e, PEDALES[tipo]);
export const vestirAmpli = (e, id) => vestir(e, ampli(id));

const NS = 'http://www.w3.org/2000/svg';
const TRAZOS_UI = {
  candado: 'M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5z', abierto: 'M6 11V8a6 6 0 0 1 11.5-2.4M5 11h14v10H5z', estrella: 'M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z',
  ajustes: 'M12 9a3 3 0 1 0 .01 0zM12 5a7 7 0 1 0 .01 0zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1', lapiz: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5', sumar: 'M12 5v14M5 12h14',
  enchufe: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  campana: 'M6 17v-6a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10 21h4', globo: 'M12 3a9 9 0 1 0 .01 0zM3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18',
  mas: 'M5 12h.01M12 12h.01M19 12h.01', guardar: 'M6 3h12v18l-6-4.5L6 21z', izq: 'M15 5l-7 7 7 7', der: 'M9 5l7 7-7 7', abajo: 'M6 9l6 6 6-6', cerrar: 'M6 6l12 12M18 6L6 18',
  conversar: 'M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4', microfono: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
  equipo: 'M4 5h16v14H4zM8 9.5h.01M12 9.5h.01M16 9.5h.01M8 15h8', biblioteca: 'M4 6h16M4 12h16M4 18h10', chat: 'M4 5h16v11H11l-5 4v-4H4z', enviar: 'M12 20V5M5 12l7-7 7 7', encender: 'M12 3v8M7 6.5a8 8 0 1 0 10 0', parar: 'M7 7h10v10H7z', menu: 'M4 7h16M4 12h16M4 17h16', deshacer: 'M9 6L4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3',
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

/** El dibujo de una perilla: el arco muestra lo que ya suena (--p) y la marca, adonde va (--m). */
export function cara() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 80 80');
  svg.setAttribute('aria-hidden', 'true');
  for (const clase of ['pista', 'arco']) {
    const t = document.createElementNS(NS, 'path');
    for (const [k, v] of Object.entries({ class: clase, d: 'M18.8 65.3A33 33 0 1 1 61.2 65.3', pathLength: 100 })) t.setAttribute(k, v);
    svg.append(t);
  }
  return [svg, ...['cuerpo', 'giro'].map((c) => Object.assign(document.createElement('i'), { className: c }))];
}
