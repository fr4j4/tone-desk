/** Nombres y explicaciones en palabras simples. Los usan la página y la lista de cambios. */
import { AMP_FIELDS, AMP_MODELS, PEDALS, PEDAL_SLOTS, type FieldSpec, type PedalSlot, type Value } from '../spec.js';
import type { Program } from '../program.js';

export const AMP_TEXTOS: Record<string, [string, string]> = {
  model: ['Tipo de ampli', 'el carácter general del sonido'],
  gain: ['Ganancia', 'cuánto se ensucia el sonido'],
  treble: ['Agudos', 'brillo y filo'],
  middle: ['Medios', 'cuerpo y presencia de la guitarra'],
  bass: ['Graves', 'peso y profundidad'],
  presence: ['Presencia', 'claridad en lo más agudo'],
  resonance: ['Resonancia', 'fuerza en lo más grave'],
  noiseReduction: ['Filtro de ruido', 'calla el zumbido cuando no tocas'],
  volume: ['Volumen', 'qué tan fuerte suena'],
  brightCap: ['Brillo extra', 'agrega filo, sobre todo con poca ganancia'],
  lowCut: ['Menos graves', 'limpia lo más grave'],
  midBoost: ['Más medios', 'empuja la guitarra hacia delante'],
  tubeBias: ['Válvulas', 'cómo responde la etapa final'],
  ampClass: ['Clase', 'A es más suave; AB, más firme'],
};
export const EFECTO_TEXTOS: Record<PedalSlot, string> = { pedal1: 'Pedal 1', pedal2: 'Pedal 2', reverb: 'Reverb' };

export const PARAMETROS: Record<string, [string, string]> = {
  sens: ['Sensibilidad', 'cuánto empareja las notas'], level: ['Nivel', 'cuánto se oye el efecto'], attack: ['Ataque', 'qué tan rápido actúa'],
  voice: ['Voz', 'color del pedal'], speedHz: ['Velocidad', 'qué tan rápido se mueve'], depth: ['Profundidad', 'cuánto se nota el movimiento'],
  manual: ['Punto central', 'dónde actúa el efecto'], mix: ['Mezcla', 'cuánto efecto se agrega'], lowCut: ['Menos graves', 'limpia lo grave'],
  highCut: ['Menos agudos', 'suaviza lo agudo'], drive: ['Empuje', 'cuánta distorsión agrega'], tone: ['Tono', 'de oscuro a brillante'],
  treble: ['Agudos', 'brillo del pedal'], middle: ['Medios', 'cuerpo del pedal'], bass: ['Graves', 'peso del pedal'],
  resonance: ['Resonancia', 'qué tan marcado es el efecto'], duty: ['Reparto', 'cuánto dura cada pulso'], shape: ['Forma', 'pulso suave o cortado'],
  timeMs: ['Tiempo', 'separación entre repeticiones'], feedback: ['Repeticiones', 'cuántas veces se repite'],
  modSpeed: ['Velocidad del vaivén', 'qué tan rápido ondula'], modDepth: ['Vaivén', 'cuánto ondulan las repeticiones'],
  time: ['Duración', 'cuánto tarda en apagarse'], preDelayMs: ['Separación', 'pausa antes de la reverb'],
  lowDamp: ['Apagar graves', 'cuánto se apagan los graves'], highDamp: ['Apagar agudos', 'cuánto se apagan los agudos'],
};
export const TIPOS: Record<string, [string, string]> = {
  COMP: ['Compresor', 'empareja las notas'], CHORUS: ['Chorus', 'ensancha el sonido'], TUBE_OD: ['Overdrive de válvulas', 'empuje cálido'],
  GOLD_DRIVE: ['Overdrive dorado', 'empuje transparente'], TREBLE_BOOST: ['Empuje de agudos', 'corta y brilla'], RC_TURBO: ['Distorsión turbo', 'distorsión áspera'],
  ORANGE_DIST: ['Distorsión naranja', 'distorsión clásica'], FAT_DIST: ['Distorsión gruesa', 'distorsión llena'], BRIT_LEAD: ['Solo británico', 'distorsión para solos'], FUZZ: ['Fuzz', 'distorsión peluda'],
  FLANGER: ['Flanger', 'barrido metálico'], BLK_PHASER: ['Phaser negro', 'giro suave'], ORG_PHASER_1: ['Phaser naranja 1', 'giro marcado'], ORG_PHASER_2: ['Phaser naranja 2', 'giro más marcado'],
  TREMOLO: ['Trémolo', 'el volumen late'], TAPE_ECHO: ['Eco de cinta', 'repeticiones cálidas'], ANALOG_DELAY: ['Eco analógico', 'repeticiones oscuras'],
  ROOM: ['Habitación', 'espacio pequeño'], SPRING: ['Resorte', 'reverb de ampli antiguo'], HALL: ['Sala grande', 'espacio amplio'], PLATE: ['Placa', 'reverb densa y brillante'],
};

export interface Etiqueta { nombre: string; ayuda: string }
const et = ([nombre, ayuda]: [string, string]): Etiqueta => ({ nombre, ayuda });
const limpia = ({ kind, default: _d, ...f }: FieldSpec) => ({ kind, ...(f.min !== undefined ? { min: f.min, max: f.max } : {}), ...(f.choices ? { choices: f.choices } : {}) });

/** Todo lo que la página necesita para dibujar los controles. */
export function catalogo() {
  return {
    modelos: AMP_MODELS.map(({ id, about }) => ({ id, nombre: about })),
    amp: Object.fromEntries(Object.entries(AMP_FIELDS).filter(([k]) => k !== 'volume').map(([k, f]) => {
      const { offset: _o, live: _l, ...campo } = f;
      return [k, { ...et(AMP_TEXTOS[k]!), ...limpia(campo) }];
    })),
    efectos: Object.fromEntries(PEDAL_SLOTS.map((s) => [s, {
      nombre: EFECTO_TEXTOS[s],
      tipos: PEDALS[s].types.map((t) => ({
        id: t.id, ...et(TIPOS[t.id]!), params: Object.fromEntries(Object.entries(t.params).map(([k, f]) => [k, { ...et(PARAMETROS[k]!), ...limpia(f) }])),
      })),
    }])),
  };
}

export function nombreDe(ruta: string): string {
  const [disp, clave] = ruta.split('.') as [string, string];
  if (disp === 'amp') return AMP_TEXTOS[clave]?.[0] ?? clave;
  const efecto = EFECTO_TEXTOS[disp as PedalSlot];
  if (clave === 'enabled') return efecto;
  if (clave === 'type') return `${efecto}: tipo`;
  return `${efecto}: ${(PARAMETROS[clave]?.[0] ?? clave).toLowerCase()}`;
}

export function textoValor(ruta: string, v: Value): string {
  if (typeof v === 'boolean') return ruta.endsWith('.enabled') ? (v ? 'encendido' : 'apagado') : v ? 'sí' : 'no';
  if (ruta === 'amp.model') return AMP_MODELS.find((m) => m.id === v)?.about ?? String(v);
  if (ruta.endsWith('.type')) return TIPOS[v as string]?.[0] ?? String(v);
  if (typeof v !== 'number') return String(v);
  const n = String(Math.round(v * 100) / 100).replace('.', ',');
  return ruta.endsWith('Ms') ? `${n} ms` : ruta.endsWith('Hz') ? `${n} por segundo` : n;
}

export interface Cambio { ruta: string; nombre: string; de: Value; a: Value; texto: string }

const cambio = (ruta: string, de: Value, a: Value): Cambio =>
  ({ ruta, nombre: nombreDe(ruta), de, a, texto: `${nombreDe(ruta)}: ${textoValor(ruta, de)} → ${textoValor(ruta, a)}` });

/** Diferencias entre dos sonidos, sin el volumen ni el nombre. */
export function diferencias(de: Program, a: Program): Cambio[] {
  const out: Cambio[] = [];
  for (const k of ['model', ...Object.keys(AMP_FIELDS)]) {
    if (k !== 'volume' && de.amp[k] !== a.amp[k]) out.push(cambio(`amp.${k}`, de.amp[k]!, a.amp[k]!));
  }
  for (const s of PEDAL_SLOTS) {
    if (de[s].enabled !== a[s].enabled) out.push(cambio(`${s}.enabled`, de[s].enabled, a[s].enabled));
    if (de[s].type !== a[s].type) { out.push(cambio(`${s}.type`, de[s].type, a[s].type)); continue; }
    for (const k of Object.keys(a[s].params)) {
      if (de[s].params[k] !== a[s].params[k]) out.push(cambio(`${s}.${k}`, de[s].params[k]!, a[s].params[k]!));
    }
  }
  return out;
}
