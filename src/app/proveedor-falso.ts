/** Proveedor con guion, para probar sin gastar el plan. Usa las herramientas por la misma puerta que Claude. */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Disponible, Pedido, Proveedor, Resultado, Suceso } from './proveedor.js';

export type Llamar = (nombre: string, args?: Record<string, unknown>) => Promise<{ error: boolean; texto: string }>;
export type Guion = (p: Pedido, llamar: Llamar, decir: (t: string) => void) => Promise<Partial<Resultado> | void>;

export class ProveedorFalso implements Proveedor {
  readonly nombre = 'Asistente de prueba';
  web = true;
  constructor(public guion: Guion, private readonly estado: Disponible = { ok: true }) {}
  async disponible(): Promise<Disponible> { return this.estado; }

  async responder(p: Pedido, alSuceder: (s: Suceso) => void): Promise<Resultado> {
    const cliente = new Client({ name: 'falso', version: '0' });
    let texto = '';
    const cancelado = new Promise<Resultado>((r) => p.signal.addEventListener('abort', () => r({ sesion: 'falsa', texto, fallo: 'cancelado' }), { once: true }));
    const trabajo = async (): Promise<Resultado> => {
      await cliente.connect(new StreamableHTTPClientTransport(new URL(p.mcp.url), { requestInit: { headers: { Authorization: `Bearer ${p.mcp.secreto}` } } }) as never);
      const extra = await this.guion(p, async (nombre, args = {}) => {
        alSuceder({ tipo: 'herramienta', nombre });
        const r = await cliente.callTool({ name: nombre, arguments: args });
        return { error: r.isError === true, texto: (r.content as { text: string }[])[0]!.text };
      }, (t) => { texto += t; alSuceder({ tipo: 'texto', texto: t }); });
      return { sesion: 'falsa', texto, ...extra };
    };
    try { return await Promise.race([trabajo(), cancelado]); } finally { await cliente.close().catch(() => undefined); }
  }
}
