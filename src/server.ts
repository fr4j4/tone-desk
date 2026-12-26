import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { Service, type Source } from './service.js';
import { AMP_FIELDS, AMP_MODELS, PEDALS, PEDAL_SLOTS, SLOTS } from './spec.js';
import { Store } from './store.js';
import { openMidi, type Transport } from './transport.js';
import type { PartialProgram } from './program.js';

const value = z.union([z.number(), z.boolean(), z.string()]);
const pedal = z.strictObject({ type: z.string().optional(), enabled: z.boolean().optional(), params: z.record(z.string(), value).optional() });
const program = z.strictObject({
  name: z.string().max(16).optional(),
  amp: z.record(z.string(), value).optional(),
  pedal1: pedal.optional(), pedal2: pedal.optional(), reverb: pedal.optional(),
}).describe('Tono descrito a mano. Consulta list_options para nombres y rangos. Lo que falte toma un valor por defecto.');
const slot = z.enum(SLOTS);
const allowLouder = z.boolean().default(false).describe('Permite subir el volumen más de 1 punto. Solo si la persona lo aceptó.');

export function createServer(service: Service): McpServer {
  const server = new McpServer({ name: 'vox-ai', version: '0.1.0' });
  const reply = async (work: () => unknown) => {
    try {
      return { content: [{ type: 'text' as const, text: JSON.stringify(await work(), null, 2) }] };
    } catch (e) {
      return { isError: true, content: [{ type: 'text' as const, text: e instanceof Error ? e.message : String(e) }] };
    }
  };
  const read = { readOnlyHint: true, openWorldHint: false };
  const live = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

  server.registerTool('list_options', {
    description: 'Lista los modelos de ampli, pedales y reverbs disponibles, con sus parámetros y rangos.', annotations: read,
  }, () => reply(() => ({
    amp: { model: AMP_MODELS, fields: Object.fromEntries(Object.entries(AMP_FIELDS).map(([k, { offset: _o, live: _l, ...f }]) => [k, f])) },
    ...Object.fromEntries(PEDAL_SLOTS.map((s) => [s, PEDALS[s].types])),
  })));

  server.registerTool('read_current_tone', {
    description: 'Lee cómo suena el ampli ahora, incluidos los cambios sin guardar. No cambia nada.', annotations: read,
  }, () => reply(async () => { const { mode, program: p } = await service.readLive(); return { mode, program: p }; }));

  server.registerTool('read_slot', {
    description: 'Lee el tono guardado en un espacio del ampli (A1 a B4). No cambia nada.', annotations: read, inputSchema: { slot },
  }, (a) => reply(() => service.readSlot(a.slot)));

  server.registerTool('list_tones', {
    description: 'Lista los tonos de la biblioteca local.', annotations: read,
  }, () => reply(() => service.store.listTones().map(({ id, name, song, guitar, comments, program: p }) => ({
    id, name, song, guitar, comments, amp: p.amp.model, pedals: PEDAL_SLOTS.filter((s) => p[s].enabled).map((s) => p[s].type),
  }))));

  server.registerTool('get_tone', {
    description: 'Carga un tono de la biblioteca con todos sus valores. No lo envía al ampli.', annotations: read, inputSchema: { id: z.string() },
  }, (a) => reply(() => service.store.getTone(a.id)));

  server.registerTool('save_tone', {
    description: 'Guarda un tono en la biblioteca local (no en el ampli). Indica live: true para guardar el sonido actual, o program para uno descrito a mano.',
    annotations: { ...live, destructiveHint: true },
    inputSchema: {
      id: z.string().describe('Letras, números y guiones'), name: z.string(), song: z.string().default(''), guitar: z.string().default(''), comments: z.string().default(''),
      live: z.boolean().optional(), program: program.optional(), overwrite: z.boolean().default(false),
    },
  }, ({ live: fromLive, program: p, overwrite, ...meta }) => reply(async () => ({
    file: await service.saveTone(meta, { ...(fromLive ? { live: true } : {}), ...(p ? { program: p as PartialProgram } : {}) }, overwrite),
  })));

  server.registerTool('try_tone', {
    description: 'Hace sonar un tono en el ampli AHORA, sin guardarlo en ningún espacio. Indica toneId o program. Antes guarda una copia del sonido actual; '
      + 'deshaz con restore_live y el snapshotId devuelto. Conserva el volumen actual salvo que se pida otra cosa. Si mismatches no está vacío, dilo.',
    annotations: live,
    inputSchema: {
      toneId: z.string().optional(), program: program.optional(),
      volume: z.union([z.literal('keep'), z.literal('tone'), z.number().min(0).max(10)]).default('keep').describe("'keep' conserva el actual, 'tone' usa el del tono"),
      allowLouder,
    },
  }, (a) => reply(() => service.tryTone(sourceOf(a), a.volume, a.allowLouder)));

  server.registerTool('adjust_parameter', {
    description: 'Cambia un solo parámetro del sonido actual, sin guardarlo. Ejemplos de path: amp.gain, amp.model, pedal1.enabled, pedal1.type, pedal2.timeMs, reverb.mix. Al cambiar un modelo o tipo, el ampli pone sus propios valores en ese equipo. Antes guarda una copia del sonido actual.',
    annotations: live, inputSchema: { path: z.string(), value, allowLouder },
  }, (a) => reply(() => service.adjust(a.path, a.value, a.allowLouder)));

  server.registerTool('list_snapshots', {
    description: 'Lista las copias de seguridad hechas antes de cada cambio, de la más antigua a la más nueva.', annotations: read,
  }, () => reply(() => service.store.listSnapshots()));

  server.registerTool('restore_live', {
    description: 'Devuelve al ampli el sonido de una copia de seguridad, sin escribir en ningún espacio. Incluye el volumen de esa copia.',
    annotations: live, inputSchema: { snapshotId: z.string(), allowLouder },
  }, (a) => reply(() => service.tryTone({ snapshotId: a.snapshotId }, 'tone', a.allowLouder)));

  server.registerTool('save_to_slot', {
    description: 'SOBRESCRIBE un espacio del ampli (A1 a B4) de forma permanente. Úsala solo si la persona confirmó, en esta conversación, qué tono guardar y en qué espacio. '
      + 'Llámala primero sin confirm: no escribe nada y muestra qué se reemplazaría. Muéstraselo a la persona, espera su sí y repite con la frase de confirm indicada. '
      + 'Respalda antes el espacio y el sonido actual, y verifica después. No cambia de programa. Avisa a la persona qué volumen queda guardado: sonará así al elegir ese espacio.',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    inputSchema: {
      slot, toneId: z.string().optional(), program: program.optional(), snapshotId: z.string().optional(), live: z.boolean().optional(),
      name: z.string().max(16).optional().describe('Nombre en el ampli, ASCII'), volume: z.number().min(0).max(10).optional(),
      confirm: z.string().optional().describe('Frase exacta que devuelve la primera llamada. Solo tras el sí de la persona.'),
    },
  }, (a) => reply(() => service.saveToSlot(a.slot, sourceOf(a), {
    ...(a.confirm !== undefined ? { confirm: a.confirm } : {}),
    ...(a.name !== undefined ? { name: a.name } : {}),
    ...(a.volume !== undefined ? { volume: a.volume } : {}),
  })));

  return server;
}

function sourceOf(a: { toneId?: string | undefined; program?: unknown; snapshotId?: string | undefined; live?: boolean | undefined }): Source {
  return {
    ...(a.toneId !== undefined ? { toneId: a.toneId } : {}),
    ...(a.program !== undefined ? { program: a.program as PartialProgram } : {}),
    ...(a.snapshotId !== undefined ? { snapshotId: a.snapshotId } : {}),
    ...(a.live ? { live: true } : {}),
  };
}

export async function main(open: () => Transport = () => openMidi()): Promise<void> {
  const service = new Service(new Store(), open, process.env.VOX_READ_ONLY === '1');
  await createServer(service).connect(new StdioServerTransport());
}
