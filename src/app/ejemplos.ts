/** Tonos inventados para el simulador, con canciones tradicionales o de dominio público. */
import { completeProgram, encodeProgram, type PartialProgram } from '../program.js';
import type { Store } from '../store.js';

const V = 3;
const EJEMPLOS: { id: string; name: string; song: string; comments: string; program: PartialProgram }[] = [
  { id: 'limpio-con-aire', name: 'Limpio con aire', song: 'Greensleeves', comments: 'Limpio y abierto, para arpegios.', program: {
    name: 'LIMPIO CON AIRE', amp: { model: 'DELUXE_CL_VIBRATO', gain: 3, treble: 6, middle: 5, bass: 4.5, presence: 4, resonance: 4 },
    pedal1: { type: 'COMP' }, pedal2: { type: 'ANALOG_DELAY', params: { timeMs: 380, level: 3, feedback: 3 } }, reverb: { type: 'HALL', enabled: true, params: { mix: 4, time: 5 } } } },
  { id: 'blues-calido', name: 'Blues cálido', song: 'St. James Infirmary', comments: 'Se ensucia al tocar fuerte.', program: {
    name: 'BLUES CALIDO', amp: { model: 'TWEED_4X10_BRIGHT', gain: 5.5, treble: 5.5, middle: 6.5, bass: 5, presence: 4 },
    pedal1: { type: 'TUBE_OD', enabled: true, params: { drive: 3, tone: 5, level: 5 } }, pedal2: { type: 'TREMOLO' }, reverb: { type: 'SPRING', enabled: true, params: { mix: 3 } } } },
  { id: 'rock-clasico', name: 'Rock clásico', song: 'La casa del sol naciente', comments: 'Riffs y acordes grandes.', program: {
    name: 'ROCK CLASICO', amp: { model: 'BRIT_800', gain: 6.5, treble: 6, middle: 6.5, bass: 5, presence: 5 },
    pedal1: { type: 'GOLD_DRIVE' }, pedal2: { type: 'TAPE_ECHO' }, reverb: { type: 'ROOM', enabled: true, params: { mix: 2.5 } } } },
  { id: 'capricho-rapido', name: 'Capricho rápido', song: 'Capricho 24, Paganini', comments: 'Solo neoclásico, notas claras.', program: {
    name: 'CAPRICHO RAPIDO', amp: { model: 'BRIT_1959_TREBLE', gain: 7, treble: 6, middle: 6.5, bass: 5, presence: 5.5 },
    pedal1: { type: 'TUBE_OD', enabled: true, params: { drive: 4, tone: 6, level: 6 } }, pedal2: { type: 'TAPE_ECHO', enabled: true, params: { timeMs: 420, level: 4, feedback: 3 } }, reverb: { type: 'PLATE', enabled: true, params: { mix: 3.5 } } } },
  { id: 'metal-firme', name: 'Metal firme', song: 'En la gruta del rey, Grieg', comments: 'Graves controlados.', program: {
    name: 'METAL FIRME', amp: { model: 'DOUBLE_REC', noiseReduction: 6, gain: 7.5, treble: 6, middle: 4.5, bass: 6, presence: 5 },
    pedal1: { type: 'ORANGE_DIST' }, pedal2: { type: 'FLANGER' }, reverb: { type: 'ROOM' } } },
  { id: 'nube-lenta', name: 'Nube lenta', song: 'Gymnopédie 1, Satie', comments: 'Ambiente con mucho eco.', program: {
    name: 'NUBE LENTA', amp: { model: 'BOUTIQUE_CL', gain: 3, treble: 5, middle: 5, bass: 5 },
    pedal1: { type: 'CHORUS', enabled: true, params: { speedHz: 0.6, depth: 5, mix: 4 } }, pedal2: { type: 'TAPE_ECHO', enabled: true, params: { timeMs: 620, level: 5, feedback: 5 } }, reverb: { type: 'HALL', enabled: true, params: { mix: 6.5, time: 8 } } } },
  { id: 'surf-de-verano', name: 'Surf de verano', song: 'Misirlou', comments: 'Mucho resorte y trémolo.', program: {
    name: 'SURF DE VERANO', amp: { model: 'DELUXE_CL_NORMAL', gain: 4, treble: 7, middle: 4.5, bass: 4 },
    pedal1: { type: 'TREBLE_BOOST' }, pedal2: { type: 'TREMOLO', enabled: true, params: { speedHz: 5, depth: 4, level: 5 } }, reverb: { type: 'SPRING', enabled: true, params: { mix: 7 } } } },
  { id: 'cuerdas-brillantes', name: 'Cuerdas brillantes', song: 'Himno a la alegría', comments: 'Rítmica limpia que corta la mezcla.', program: {
    name: 'CUERDAS BRILLO', amp: { model: 'VOX_AC30TB', gain: 4.5, treble: 6.5, middle: 5, bass: 4 },
    pedal1: { type: 'COMP', enabled: true, params: { sens: 4 } }, pedal2: { type: 'BLK_PHASER' }, reverb: { type: 'PLATE', enabled: true, params: { mix: 2.5 } } } },
];

export const bytesEjemplo = (i: number): Uint8Array => {
  const { program } = EJEMPLOS[i % EJEMPLOS.length]!;
  return encodeProgram(completeProgram({ ...program, amp: { ...program.amp, volume: V } }));
};

/** Agrega los ejemplos que falten. No toca los tonos que ya están. */
export function sembrar(store: Store): void {
  const hay = new Set(store.listTones().map((t) => t.id));
  EJEMPLOS.forEach(({ program: _p, ...meta }, i) => { if (!hay.has(meta.id)) store.saveTone({ ...meta, guitar: '' }, bytesEjemplo(i)); });
}
