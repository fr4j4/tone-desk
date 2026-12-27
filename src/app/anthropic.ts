/** Claude con una API key, por la API de Anthropic. Puede buscar y leer páginas. */
import Anthropic from '@anthropic-ai/sdk';
import { fuenteDe } from './claude.js';
import { ErrorIA, errorDe, ProveedorApi, type Encargo, type Mensaje, type Respuesta, type Vuelta } from './proveedor-api.js';
import type { Suceso } from './proveedor.js';

type Beta = Anthropic.Beta.Messages.BetaMessageParam;
/** Los modelos anteriores a la serie 4.6 solo conocen las primeras versiones de estas herramientas. */
const ANTIGUO = /^claude-(3|opus-4-[015]|sonnet-4-[05]|haiku-4|opus-4-2|sonnet-4-2)/;
/** Si un filtro de seguridad rechaza el pedido, estos modelos pueden pasarlo a otro Claude. */
const CON_RELEVO = /^claude-(fable-5-[12]|opus-5(-[56])?|sonnet-5-[56])$/;
const internet = (modelo: string): Anthropic.Beta.Messages.BetaToolUnion[] => (ANTIGUO.test(modelo)
  ? [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6 }, { type: 'web_fetch_20250910', name: 'web_fetch', max_uses: 6, max_content_tokens: 20_000 }]
  : [{ type: 'web_search_20260318', name: 'web_search', max_uses: 6, allowed_callers: ['direct'] }, { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 6, max_content_tokens: 20_000, allowed_callers: ['direct'] }]);

export class ApiAnthropic extends ProveedorApi {
  readonly web = true;
  private cliente(): Anthropic {
    // Todo explícito: nada se toma de las variables de entorno.
    return new Anthropic({ apiKey: this.a.clave, baseURL: this.a.url, logLevel: 'off', fetchOptions: { redirect: 'error' } });
  }
  private traducir(e: unknown): unknown {
    if (e instanceof Anthropic.APIConnectionError) return new ErrorIA('otro', 'conexion');
    if (e instanceof Anthropic.APIError && typeof e.status === 'number') return errorDe(e.status, (e.error as { error?: { message?: string } } | undefined)?.error?.message ?? '');
    return e;
  }

  protected async modelos(signal: AbortSignal): Promise<string[]> {
    try { return (await this.cliente().models.list({ limit: 100 }, { signal })).data.map((m) => m.id); } catch (e) { throw this.traducir(e); }
  }

  protected async vuelta(e: Encargo, alSuceder: (s: Suceso) => void): Promise<Vuelta> {
    let texto = '', m: Anthropic.Beta.Messages.BetaMessage;
    try {
      const flujo = this.cliente().beta.messages.stream({
        model: this.a.modelo, max_tokens: 32_000, system: e.instrucciones, messages: e.mensajes as unknown as Beta[],
        cache_control: { type: 'ephemeral' },
        tools: [...e.herramientas.map((h) => ({ name: h.nombre, description: h.descripcion, input_schema: h.esquema as Anthropic.Beta.Messages.BetaTool.InputSchema })), ...(e.web ? internet(this.a.modelo) : [])],
        ...(CON_RELEVO.test(this.a.modelo) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      }, { signal: e.signal });
      flujo.on('text', (t) => { texto += t; alSuceder({ tipo: 'texto', texto: t }); });
      flujo.on('contentBlock', (b) => {
        if (b.type === 'server_tool_use') {
          const i = b.input as { query?: unknown; url?: unknown };
          if (b.name === 'web_search') alSuceder({ tipo: 'herramienta', nombre: 'WebSearch', detalle: String(i.query ?? '') });
          if (b.name === 'web_fetch') alSuceder({ tipo: 'herramienta', nombre: 'WebFetch', detalle: fuenteDe(i.url, '', true)?.titulo ?? '' });
        }
        // Un error de internet llega como un objeto suelto, no como lista.
        const halladas = b.type === 'web_search_tool_result' && Array.isArray(b.content) ? b.content.map((x) => fuenteDe(x.url, x.title, false))
          : b.type === 'web_fetch_tool_result' && b.content.type === 'web_fetch_result' ? [fuenteDe(b.content.url, b.content.content.title, true)] : [];
        for (const f of halladas) if (f) alSuceder({ tipo: 'fuente', fuente: f });
      });
      m = await flujo.finalMessage();
    } catch (x) { throw this.traducir(x); }
    const usos = m.content.filter((b) => b.type === 'tool_use');
    if (m.stop_reason === 'refusal') throw new ErrorIA('otro', 'negado');
    // Si se cortó por otro motivo, una orden puede venir a medias: no se ejecuta.
    if (usos.length && m.stop_reason !== 'tool_use') throw new ErrorIA('otro', 'cortada');
    return {
      mensajes: [{ role: 'assistant', content: m.content }], texto, sigue: m.stop_reason === 'pause_turn',
      llamadas: usos.map((b) => ({ id: b.id, nombre: b.name, args: b.input && typeof b.input === 'object' && !Array.isArray(b.input) ? b.input as Record<string, unknown> : null })),
    };
  }

  protected respuestas(r: Respuesta[]): Mensaje[] {
    return [{ role: 'user', content: r.map((x) => ({ type: 'tool_result', tool_use_id: x.llamada.id, content: x.texto, ...(x.error ? { is_error: true } : {}) })) }];
  }
}
