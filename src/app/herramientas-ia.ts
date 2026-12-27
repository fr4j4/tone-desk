/** Lo único que la IA puede hacer. No hay volumen, ni memorias del ampli (A1 a B4), ni borrar o reemplazar. */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { PartialProgram } from '../program.js';
import { catalogo } from './etiquetas.js';
import type { Estudio } from './estudio.js';

export const NOMBRES_IA = ['ver_estado', 'ver_opciones', 'ver_tonos', 'ver_tono', 'ajustar', 'probar_tono', 'guardar_tono', 'ver_efectos', 'probar_efecto', 'guardar_efecto', 'buscar_presets', 'probar_preset', 'deshacer'] as const;
/** Lo que tiene un hilo: mirar y pensar. El ampli lo toca solo la conversación principal, así nunca hay dos cambiándolo a la vez. */
export const LECTURA_IA = ['ver_estado', 'ver_opciones', 'ver_tonos', 'ver_tono', 'ver_efectos', 'buscar_presets'] as const;
export const HILOS_IA = ['ver_hilos', 'leer_hilo', 'abrir_hilo', 'escribir_hilo', 'detener_hilo'] as const;
/** Tonos que puede guardar en un mismo turno. */
const MAX_GUARDADOS = 3;

const valor = z.union([z.number(), z.boolean(), z.string().max(40)]);
const efecto = z.strictObject({ type: z.string().max(40).optional(), enabled: z.boolean().optional(), params: z.record(z.string().max(40), valor).optional() });
const sonido = z.strictObject({
  name: z.string().max(16).optional().describe('Nombre corto, sin tildes'), amp: z.record(z.string().max(40), valor).optional(),
  pedal1: efecto.optional(), pedal2: efecto.optional(), reverb: efecto.optional(),
});

/** `hilo`: null en la conversación principal. */
export interface Turno { id: string; sinPersona: boolean; voz?: boolean; hilo: string | null; guardados: number }
/** Lo que un turno puede hacer con los hilos. Cada hilo solo alcanza a los que él abrió. */
export interface Hilos {
  ver(de: string | null): unknown;
  leer(de: string | null, id: string): unknown;
  abrir(de: string | null, titulo: string, encargo: string): unknown;
  escribir(de: string | null, id: string, mensaje: string): unknown;
  detener(de: string | null, id: string): unknown;
}

export function servidorIA(estudio: Estudio, turno: Turno, hilos: Hilos): McpServer {
  const server = new McpServer({ name: 'ampli', version: '0.1.0' });
  const responder = async (trabajo: () => unknown) => {
    try { return { content: [{ type: 'text' as const, text: JSON.stringify(await trabajo()) }] }; } catch (e) {
      return { isError: true, content: [{ type: 'text' as const, text: e instanceof Error ? e.message : String(e) }] };
    }
  };
  const lee = { readOnlyHint: true, openWorldHint: false };
  const cambia = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
  const PROPUESTA = ' Si el resultado dice esperandoPersona, NO se aplicó: la persona verá un botón Probar.';

  server.registerTool('ver_estado', { description: 'Cómo está el sonido ahora, qué controles movió la persona y si hay una propuesta esperando.', annotations: lee }, () => responder(() => estudio.paraIA()));
  server.registerTool('ver_opciones', { description: 'Tipos de ampli, efectos, controles y rangos.', annotations: lee }, () => responder(catalogo));
  server.registerTool('ver_tonos', { description: 'Lista los presets propios de la persona: los que guardó ella o le guardaste tú.', annotations: lee }, () => responder(() => estudio.estado().tonos));
  server.registerTool('ver_tono', { description: 'Muestra todos los valores de un preset propio.', annotations: lee, inputSchema: { id: z.string().max(80) } }, (a) => responder(() => {
    const { raw: _r, ...tono } = estudio.store.getTone(a.id);
    return tono;
  }));
  server.registerTool('ver_efectos', { description: 'Lista los efectos sueltos que la persona guardó, con su lugar (pedal1, pedal2 o reverb).', annotations: lee }, () => responder(() => estudio.estado().efectos));
  server.registerTool('buscar_presets', {
    description: 'Busca en los presets que vienen con la app: sonidos de canciones, guitarristas y estilos, con sus fuentes. Devuelve hasta 8, con todos sus ajustes.', annotations: lee,
    inputSchema: { texto: z.string().max(80).describe('Una o dos palabras: artista, canción o estilo') },
  }, (a) => responder(() => { const hay = estudio.buscarPresets(a.texto); return { total: hay.length, presets: hay.slice(0, 8) }; }));

  const id = z.string().max(80);
  server.registerTool('ver_hilos', { description: 'Lista tus hilos de trabajo, con su estado y un resumen de lo que encontraron.', annotations: lee }, () => responder(() => hilos.ver(turno.hilo)));
  server.registerTool('leer_hilo', { description: 'El informe completo de un hilo, con sus fuentes.', annotations: lee, inputSchema: { id } }, (a) => responder(() => hilos.leer(turno.hilo, a.id)));
  server.registerTool('abrir_hilo', {
    description: 'Abre un hilo que trabaja aparte y devuelve su id de inmediato. Su informe te llega solo, en un mensaje nuevo, cuando termine: no lo esperes ni lo consultes.',
    annotations: cambia, inputSchema: { titulo: z.string().min(1).max(80).describe('De qué trata, en palabras de la persona'), encargo: z.string().min(1).max(4000).describe('Todo lo que el hilo necesita saber: no ve esta conversación') },
  }, (a) => responder(() => hilos.abrir(turno.hilo, a.titulo, a.encargo)));
  server.registerTool('escribir_hilo', { description: 'Sigue un hilo que ya existe: recuerda todo lo que hizo. Responde con un informe nuevo cuando termine.', annotations: cambia, inputSchema: { id, mensaje: z.string().min(1).max(4000) } }, (a) => responder(() => hilos.escribir(turno.hilo, a.id, a.mensaje)));
  server.registerTool('detener_hilo', { description: 'Detiene un hilo y los que abrió.', annotations: cambia, inputSchema: { id } }, (a) => responder(() => hilos.detener(turno.hilo, a.id)));
  if (turno.hilo !== null) return server;

  server.registerTool('ajustar', {
    description: `Cambia un control del sonido actual. Rutas de ejemplo: amp.treble, amp.model, pedal1.enabled, pedal2.type, pedal2.timeMs, reverb.mix.${PROPUESTA}`,
    annotations: cambia, inputSchema: { ruta: z.string().max(60), valor },
  }, (a) => responder(() => estudio.iaAjustar(turno, a.ruta, a.valor)));
  server.registerTool('probar_tono', {
    description: `Pone un preset propio (id de ver_tonos) o un sonido descrito por ti. Con sonido, indica destino: «actual» retoca el preset que está puesto y conserva su nombre; «nuevo» crea otro aparte, con el título que le des, y no toca el anterior. Lo que no indiques en sonido queda como está.${PROPUESTA}`,
    annotations: cambia, inputSchema: { id: z.string().max(80).optional(), titulo: z.string().max(60).optional(), sonido: sonido.optional(), destino: z.enum(['actual', 'nuevo']).optional().describe('Obligatorio con sonido') },
  }, (a) => responder(() => {
    if ((a.id === undefined) === (a.sonido === undefined)) throw new Error('Indica id o sonido, uno de los dos.');
    if (a.id !== undefined) return estudio.iaCargarTono(turno, a.id);
    const titulo = a.titulo ?? a.sonido!.name ?? 'Sonido nuevo';
    return estudio.iaCambiar(turno, a.sonido as PartialProgram, titulo, a.destino === 'actual' ? null : { id: '', name: titulo });
  }));
  server.registerTool('guardar_tono', {
    description: 'Guarda el sonido actual como un preset propio de la persona, con un nombre nuevo. Úsala solo si lo pide. Nunca reemplaza otro. Llena los datos que ya sepas.',
    annotations: cambia, inputSchema: { nombre: z.string().min(1).max(60), cancion: z.string().max(80).optional(), artista: z.string().max(80).optional(), estilo: z.string().max(40).optional().describe('Categoría, como las de buscar_presets'), guitarra: z.string().max(120).optional().describe('Qué guitarra o pastilla le va'), comentarios: z.string().max(300).optional() },
  }, (a) => responder(() => {
    if (turno.guardados >= MAX_GUARDADOS) throw new Error('Ya guardaste varios presets en este turno. Pregunta antes de guardar más.');
    turno.guardados++;
    return estudio.guardarTono(a);
  }));
  server.registerTool('probar_efecto', { description: `Pone un efecto suelto guardado, sin cambiar el resto del sonido.${PROPUESTA}`, annotations: cambia, inputSchema: { id: z.string().max(80) } }, (a) => responder(() => estudio.iaCargarEfecto(turno, a.id)));
  server.registerTool('guardar_efecto', {
    description: 'Guarda en el PC un efecto del sonido actual, con sus ajustes y un nombre nuevo. Úsala solo si la persona lo pide.',
    annotations: cambia, inputSchema: { slot: z.enum(['pedal1', 'pedal2', 'reverb']), nombre: z.string().min(1).max(60) },
  }, (a) => responder(() => {
    if (turno.guardados >= MAX_GUARDADOS) throw new Error('Ya guardaste varias cosas en este turno. Pregunta antes de guardar más.');
    turno.guardados++;
    return estudio.guardarEfecto(a.slot, a.nombre);
  }));
  server.registerTool('probar_preset', { description: `Pone un preset de la app (id de buscar_presets).${PROPUESTA}`, annotations: cambia, inputSchema: { id } }, (a) => responder(() => estudio.iaCargarPreset(turno, a.id)));
  server.registerTool('deshacer', { description: `Deshace el último cambio de sonido.${PROPUESTA}`, annotations: cambia }, () => responder(() => estudio.iaDeshacer(turno)));
  return server;
}
