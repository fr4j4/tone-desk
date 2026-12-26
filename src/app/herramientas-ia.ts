/** Lo único que la IA puede hacer. No hay volumen, ni memorias del ampli (A1 a B4), ni borrar o reemplazar. */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { PartialProgram } from '../program.js';
import { catalogo } from './etiquetas.js';
import type { Estudio } from './estudio.js';

export const NOMBRES_IA = ['ver_estado', 'ver_opciones', 'ver_tonos', 'ver_tono', 'ajustar', 'probar_tono', 'guardar_tono', 'ver_efectos', 'probar_efecto', 'guardar_efecto', 'deshacer'] as const;
/** Tonos que puede guardar en un mismo turno. */
const MAX_GUARDADOS = 3;

const valor = z.union([z.number(), z.boolean(), z.string().max(40)]);
const efecto = z.strictObject({ type: z.string().max(40).optional(), enabled: z.boolean().optional(), params: z.record(z.string().max(40), valor).optional() });
const sonido = z.strictObject({
  name: z.string().max(16).optional().describe('Nombre corto, sin tildes'), amp: z.record(z.string().max(40), valor).optional(),
  pedal1: efecto.optional(), pedal2: efecto.optional(), reverb: efecto.optional(),
});

export interface Turno { id: string; guardados: number }

export function servidorIA(estudio: Estudio, turno: Turno): McpServer {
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
  server.registerTool('ver_tonos', { description: 'Lista los tonos guardados.', annotations: lee }, () => responder(() => estudio.estado().tonos));
  server.registerTool('ver_tono', { description: 'Muestra todos los valores de un tono guardado.', annotations: lee, inputSchema: { id: z.string().max(80) } }, (a) => responder(() => {
    const { raw: _r, ...tono } = estudio.store.getTone(a.id);
    return tono;
  }));
  server.registerTool('ajustar', {
    description: `Cambia un control del sonido actual. Rutas de ejemplo: amp.treble, amp.model, pedal1.enabled, pedal2.type, pedal2.timeMs, reverb.mix.${PROPUESTA}`,
    annotations: cambia, inputSchema: { ruta: z.string().max(60), valor },
  }, (a) => responder(() => estudio.iaAjustar(turno.id, a.ruta, a.valor)));
  server.registerTool('probar_tono', {
    description: `Prueba un tono guardado (id) o uno descrito por ti (sonido). Lo que no indiques en sonido queda como está.${PROPUESTA}`,
    annotations: cambia, inputSchema: { id: z.string().max(80).optional(), titulo: z.string().max(60).optional(), sonido: sonido.optional() },
  }, (a) => responder(() => {
    if ((a.id === undefined) === (a.sonido === undefined)) throw new Error('Indica id o sonido, uno de los dos.');
    if (a.id !== undefined) return estudio.iaCargarTono(turno.id, a.id);
    const titulo = a.titulo ?? a.sonido!.name ?? 'Sonido nuevo';
    return estudio.iaCambiar(turno.id, a.sonido as PartialProgram, titulo, { id: '', name: titulo });
  }));
  server.registerTool('guardar_tono', {
    description: 'Guarda el sonido actual en la biblioteca del PC con un nombre nuevo. Úsala solo si la persona lo pide. Nunca reemplaza otro tono.',
    annotations: cambia, inputSchema: { nombre: z.string().min(1).max(60), cancion: z.string().max(80).default(''), comentarios: z.string().max(300).default('') },
  }, (a) => responder(() => {
    if (turno.guardados >= MAX_GUARDADOS) throw new Error('Ya guardaste varios tonos en este turno. Pregunta antes de guardar más.');
    turno.guardados++;
    return estudio.guardarTono(a);
  }));
  server.registerTool('ver_efectos', { description: 'Lista los efectos sueltos que la persona guardó, con su lugar (pedal1, pedal2 o reverb).', annotations: lee }, () => responder(() => estudio.estado().efectos));
  server.registerTool('probar_efecto', { description: `Pone un efecto suelto guardado, sin cambiar el resto del sonido.${PROPUESTA}`, annotations: cambia, inputSchema: { id: z.string().max(80) } }, (a) => responder(() => estudio.iaCargarEfecto(turno.id, a.id)));
  server.registerTool('guardar_efecto', {
    description: 'Guarda en el PC un efecto del sonido actual, con sus ajustes y un nombre nuevo. Úsala solo si la persona lo pide.',
    annotations: cambia, inputSchema: { slot: z.enum(['pedal1', 'pedal2', 'reverb']), nombre: z.string().min(1).max(60) },
  }, (a) => responder(() => {
    if (turno.guardados >= MAX_GUARDADOS) throw new Error('Ya guardaste varias cosas en este turno. Pregunta antes de guardar más.');
    turno.guardados++;
    return estudio.guardarEfecto(a.slot, a.nombre);
  }));
  server.registerTool('deshacer', { description: `Deshace el último cambio de sonido.${PROPUESTA}`, annotations: cambia }, () => responder(() => estudio.iaDeshacer(turno.id)));
  return server;
}
