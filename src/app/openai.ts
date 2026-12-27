/**
 * Las dos formas de OpenAI. `ApiResponses` es la de su propia API, con búsqueda en internet.
 * `ApiChat` es la que copian casi todos los demás: Gemini, OpenRouter, Ollama, LM Studio…
 */
import { fuenteDe } from './claude.js';
import { ErrorIA, errorDe, leerArgs, ProveedorApi, type Encargo, type Llamada, type Mensaje, type Respuesta, type Vuelta } from './proveedor-api.js';
import type { Suceso } from './proveedor.js';

const REINTENTOS = 2;
const esperar = (ms: number, signal: AbortSignal) => new Promise<void>((ok, mal) => {
  const parar = () => { clearTimeout(t); mal(signal.reason); };
  const t = setTimeout(() => { signal.removeEventListener('abort', parar); ok(); }, ms);
  signal.addEventListener('abort', parar, { once: true });
});

abstract class Compatible extends ProveedorApi {
  /** Reintenta lo pasajero. No sigue redirecciones: la clave iría a otro sitio. */
  private async llamar(ruta: string, signal: AbortSignal, cuerpo?: unknown): Promise<Response> {
    for (let n = 0; ; n++) {
      let r: Response | null = null;
      try {
        r = await fetch(`${this.a.url}/${ruta}`, {
          method: cuerpo === undefined ? 'GET' : 'POST', signal, redirect: 'error', ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
          headers: { Accept: cuerpo === undefined ? 'application/json' : 'text/event-stream', ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }), ...(this.a.clave ? { Authorization: `Bearer ${this.a.clave}` } : {}) },
        });
      } catch (e) {
        signal.throwIfAborted();
        // Sin cuerpo solo se pide la lista de modelos: si no hay nadie, se dice enseguida.
        if (cuerpo === undefined || n >= REINTENTOS) throw new ErrorIA('otro', 'conexion');
      }
      if (r?.ok) return r;
      if (r) {
        const espera = Number(r.headers.get('retry-after'));
        const pasajero = r.status === 429 || r.status >= 500;
        if (!pasajero || n >= REINTENTOS || espera > 10) {
          const t = await r.text().catch(() => '');
          let detalle = '';
          try { const v = JSON.parse(t); const e = (Array.isArray(v) ? v[0] : v)?.error; detalle = typeof e === 'string' ? e : String(e?.message ?? ''); } catch { /* no era JSON */ }
          throw errorDe(r.status, detalle);
        }
        await r.body?.cancel();
        await esperar(Math.max(espera || 0, n + 1) * 1000, signal);
      } else await esperar((n + 1) * 500, signal);
    }
  }

  protected async modelos(signal: AbortSignal): Promise<string[]> {
    const v = await (await this.llamar('models', signal)).json() as { data?: { id?: unknown }[] };
    return (Array.isArray(v?.data) ? v.data : []).map((m) => m.id).filter((x): x is string => typeof x === 'string').map((x) => x.replace(/^models\//, '')).sort();
  }

  /** Los datos que van llegando. Si el servicio contesta todo junto, uno solo. */
  protected async *datos(ruta: string, cuerpo: unknown, signal: AbortSignal): AsyncGenerator<any> {
    const r = await this.llamar(ruta, signal, cuerpo);
    if (/^application\/json/.test(r.headers.get('content-type') ?? '')) { yield await r.json(); return; }
    let resto = '';
    const leer = function* (bloque: string) {
      const d = bloque.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
      if (!d || d === '[DONE]') return;
      let v: any;
      try { v = JSON.parse(d); } catch { return; }
      yield v;
    };
    const texto = new TextDecoder();
    for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) {
      resto += texto.decode(p, { stream: true });
      const partes = resto.split(/\r?\n\r?\n/);
      resto = partes.pop()!;
      for (const x of partes) yield* leer(x);
    }
    yield* leer(resto);
  }
}

export class ApiChat extends Compatible {
  readonly web = false;

  protected async vuelta(e: Encargo, alSuceder: (s: Suceso) => void): Promise<Vuelta> {
    let texto = '', fin = '';
    const pedidas: any[] = [], extra: Record<string, any> = {};
    for await (const v of this.datos('chat/completions', {
      model: this.a.modelo, stream: true, messages: [{ role: 'system', content: e.instrucciones }, ...e.mensajes],
      ...(e.herramientas.length ? { tools: e.herramientas.map((h) => ({ type: 'function', function: { name: h.nombre, description: h.descripcion, parameters: h.esquema } })) } : {}),
    }, e.signal)) {
      if (v?.error) throw errorDe(Number(v.error.code) || 500, String(v.error.message ?? ''));
      const c = v?.choices?.[0];
      if (!c) continue;
      const d = c.delta ?? c.message ?? {};
      if (typeof d.content === 'string' && d.content) { texto += d.content; alSuceder({ tipo: 'texto', texto: d.content }); }
      // Hay servicios que exigen de vuelta lo que el modelo pensó antes de usar una herramienta.
      if (typeof d.reasoning_content === 'string') extra.reasoning_content = (extra.reasoning_content ?? '') + d.reasoning_content;
      if (Array.isArray(d.reasoning_details)) extra.reasoning_details = [...(extra.reasoning_details ?? []), ...d.reasoning_details];
      for (const t of Array.isArray(d.tool_calls) ? d.tool_calls : []) {
        // Algunos no numeran sus llamadas: una con id nuevo es otra.
        const igual = t.id ? pedidas.findIndex((x) => x?.id === t.id) : pedidas.length - 1;
        const i = typeof t.index === 'number' ? t.index : igual >= 0 ? igual : pedidas.length;
        const { index: _i, function: f, ...otros } = t;
        const x = pedidas[i] ??= { id: '', type: 'function', function: { name: '', arguments: '' } };
        for (const [k, y] of Object.entries(otros)) if (y !== null && y !== '') x[k] = y;
        if (f?.name && !x.function.name) x.function.name = f.name;
        if (f?.arguments) x.function.arguments += typeof f.arguments === 'string' ? f.arguments : JSON.stringify(f.arguments);
      }
      if (c.finish_reason) fin = c.finish_reason;
    }
    const usos = pedidas.filter(Boolean);
    if (!fin && !texto && !usos.length) throw new ErrorIA('otro', 'conexion');
    if (fin === 'content_filter') throw new ErrorIA('otro', 'negado');
    if (usos.length && (fin === 'length' || !fin)) throw new ErrorIA('otro', 'cortada');
    usos.forEach((x, i) => { x.id ||= `llamada-${e.mensajes.length}-${i}`; x.function.arguments ||= '{}'; });
    const llamadas: Llamada[] = usos.map((x) => ({ id: x.id, nombre: x.function.name, args: leerArgs(x.function.arguments) }));
    // Unos argumentos mal escritos no se pueden devolver: varios servicios los rechazan.
    usos.forEach((x, i) => { if (!llamadas[i]!.args) x.function.arguments = '{}'; });
    return { mensajes: [{ role: 'assistant', content: texto || (usos.length ? null : ''), ...(usos.length ? { tool_calls: usos, ...extra } : {}) }], llamadas, texto };
  }

  protected respuestas(r: Respuesta[]): Mensaje[] { return r.map((x) => ({ role: 'tool', tool_call_id: x.llamada.id, content: x.error ? `Error: ${x.texto}` : x.texto })); }
}

export class ApiResponses extends Compatible {
  readonly web = true;

  protected async vuelta(e: Encargo, alSuceder: (s: Suceso) => void): Promise<Vuelta> {
    let texto = '', final: any = null;
    const listos: any[] = [];
    for await (const v of this.datos('responses', {
      // Nada queda guardado en OpenAI: la conversación vive en este PC y viaja entera.
      model: this.a.modelo, stream: true, store: false, include: ['reasoning.encrypted_content'], instructions: e.instrucciones, input: e.mensajes,
      tools: [...e.herramientas.map((h) => ({ type: 'function', name: h.nombre, description: h.descripcion, parameters: h.esquema, strict: false })), ...(e.web ? [{ type: 'web_search' }] : [])],
    }, e.signal)) {
      if (v?.type === 'response.output_text.delta' && typeof v.delta === 'string') { texto += v.delta; alSuceder({ tipo: 'texto', texto: v.delta }); }
      else if (v?.type === 'response.output_item.done') { listos.push(v.item); this.mirar(v.item, alSuceder); }
      else if (v?.type === 'response.completed' || v?.type === 'response.incomplete' || v?.type === 'response.failed') final = v.response;
      else if (v?.type === 'error') throw errorDe(v.code === 'rate_limit_exceeded' || v.code === 'insufficient_quota' ? 429 : 500, String(v.message ?? ''));
    }
    if (!final) throw new ErrorIA('otro', 'conexion');
    if (final.status === 'failed') throw errorDe(/rate_limit|quota/.test(String(final.error?.code)) ? 429 : 500, String(final.error?.message ?? ''));
    const salida: any[] = listos.length ? listos : final.output ?? [];
    const usos = salida.filter((x) => x.type === 'function_call');
    if (final.status === 'incomplete') {
      if (final.incomplete_details?.reason === 'content_filter') throw new ErrorIA('otro', 'negado');
      if (usos.length || !texto) throw new ErrorIA('otro', 'cortada');
    }
    return { mensajes: salida, texto, llamadas: usos.map((x) => ({ id: x.call_id, nombre: x.name, args: leerArgs(x.arguments ?? '') })) };
  }

  private mirar(x: any, alSuceder: (s: Suceso) => void): void {
    if (x?.type === 'web_search_call') {
      const a = x.action ?? {}, abierta = a.type === 'open_page' ? fuenteDe(a.url, '', true) : null;
      if (a.type === 'search') alSuceder({ tipo: 'herramienta', nombre: 'WebSearch', detalle: String(a.query ?? a.queries?.[0] ?? '') });
      if (abierta) { alSuceder({ tipo: 'herramienta', nombre: 'WebFetch', detalle: abierta.titulo }); if (x.status === 'completed') alSuceder({ tipo: 'fuente', fuente: abierta }); }
    }
    if (x?.type === 'message') for (const c of x.content ?? []) for (const n of c.annotations ?? []) {
      const f = n.type === 'url_citation' ? fuenteDe(n.url, n.title, false) : null;
      if (f) alSuceder({ tipo: 'fuente', fuente: f });
    }
  }

  protected respuestas(r: Respuesta[]): Mensaje[] { return r.map((x) => ({ type: 'function_call_output', call_id: x.llamada.id, output: x.error ? `Error: ${x.texto}` : x.texto })); }
}
