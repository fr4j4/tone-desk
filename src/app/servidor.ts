/** Página, API y avisos en vivo. La puerta de la IA va en otro puerto, solo para este PC. */
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { PROJECT_DIR } from '../store.js';
import { esAviso } from './avisos.js';
import type { Asistente } from './asistente.js';
import { esClase } from './favoritos.js';
import { catalogo } from './etiquetas.js';
import { IDIOMAS, traducirPagina } from './idioma.js';
import { Aviso, type Detalles, PideConfirmar, PideGuardar, type Estudio } from './estudio.js';
import { servidorIA } from './herramientas-ia.js';
import { Conversacion } from './conversacion.js';
import { type Dictado, SEGUNDOS_MAX } from './dictado.js';
import type { Proveedores } from './proveedores.js';
import { ErrorVolumen } from './volumen.js';

const COOKIE = 'vox_app';
const MAX_CUERPO = 16 * 1024;
const FRECUENCIA_MAX = 48_000, MAX_AUDIO = (SEGUNDOS_MAX + 2) * FRECUENCIA_MAX * 2;
const MAX_INTENTOS = 5;
const TIPOS: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const CABECERAS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store',
};

/** Compara sin revelar por el tiempo cuánto acertó. */
export function iguales(a: string, b: string): boolean {
  const h = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(h(a), h(b));
}

class Rechazo extends Error { constructor(readonly codigo: number, mensaje: string) { super(mensaje); } }

function archivos(): Map<string, { tipo: string; datos: Buffer }> {
  const out = new Map<string, { tipo: string; datos: Buffer }>();
  const raiz = path.join(PROJECT_DIR, 'web');
  for (const f of readdirSync(raiz, { recursive: true, withFileTypes: true })) {
    if (!f.isFile()) continue;
    const completo = path.join(f.parentPath, f.name);
    out.set(`/${path.relative(raiz, completo).split(path.sep).join('/')}`, { tipo: TIPOS[path.extname(f.name)] ?? 'application/octet-stream', datos: readFileSync(completo) });
  }
  return out;
}

async function cuerpo(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Rechazo(415, 'Se esperaba JSON.');
  let largo = 0;
  const partes: Buffer[] = [];
  for await (const p of req as AsyncIterable<Buffer>) {
    largo += p.length;
    if (largo > MAX_CUERPO) throw new Rechazo(413, 'El mensaje es demasiado grande.');
    partes.push(p);
  }
  try {
    const v = JSON.parse(Buffer.concat(partes).toString('utf8') || '{}');
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch { /* cae abajo */ }
  throw new Rechazo(400, 'JSON no válido.');
}
/** Audio de un solo canal, en enteros de 16 bits. */
async function audio(req: IncomingMessage): Promise<{ muestras: Int16Array; frecuencia: number }> {
  if (req.headers['content-type'] !== 'audio/pcm') throw new Rechazo(415, 'Se esperaba audio.');
  const frecuencia = Number(req.headers['x-frecuencia']);
  if (!Number.isInteger(frecuencia) || frecuencia < 8000 || frecuencia > FRECUENCIA_MAX) throw new Rechazo(400, 'Falta la frecuencia del audio.');
  let largo = 0;
  const partes: Buffer[] = [];
  for await (const p of req as AsyncIterable<Buffer>) {
    largo += p.length;
    if (largo > MAX_AUDIO) throw new Rechazo(413, 'La grabación es demasiado larga.');
    partes.push(p);
  }
  if (!largo || largo % 2) throw new Rechazo(400, 'El audio llegó incompleto.');
  // Copia: un Int16Array necesita empezar en una posición par.
  const datos = new Uint8Array(largo);
  datos.set(Buffer.concat(partes));
  return { muestras: new Int16Array(datos.buffer), frecuencia };
}
const texto = (v: unknown, nombre: string): string => { if (typeof v !== 'string') throw new Rechazo(400, `Falta ${nombre}.`); return v; };
const numero = (v: unknown, nombre: string): number => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Rechazo(400, `Falta ${nombre}.`); return v; };

const escuchar = (s: Server, puerto: number, dir: string) => new Promise<number>((ok, mal) => {
  s.once('error', mal);
  s.listen(puerto, dir, () => { s.off('error', mal); ok((s.address() as AddressInfo).port); });
});

export interface Opciones { puerto?: number; /** Dirección de la red local. Sin ella, solo se entra desde este PC. */ red?: string }

export class ServidorApp {
  private readonly servidores: Server[] = [];
  private readonly sesiones = new Set<string>();
  private readonly pantallas = new Set<ServerResponse>();
  private readonly estaticos = archivos();
  private readonly conversacion: Conversacion | null;
  private intentos: number[] = [];
  private latido: NodeJS.Timeout | undefined;
  /** Sin letras ni números que se confundan. */
  readonly codigo = Array.from({ length: 10 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(31)]).join('');
  url = '';
  urlRed: string | null = null;

  constructor(private readonly estudio: Estudio, private readonly asistente: Asistente, private readonly ia: Proveedores | null = null, private readonly dictado: Dictado | null = null) {
    estudio.on('estado', () => this.difundir('estado', this.estado()));
    estudio.on('texto', (t) => this.difundir('texto', t));
    estudio.on('aviso', (mensaje: string) => this.difundir('aviso', { mensaje }));
    this.conversacion = dictado && new Conversacion(estudio, asistente, dictado);
    dictado?.on('cambio', () => this.difundir('estado', this.estado()));
    dictado?.on('fallo', (mensaje: string) => this.difundir('aviso', { mensaje }));
  }

  estado() { return { ...this.estudio.estado(), ia: this.asistente.estado(), dictado: this.dictado?.estado() ?? { estado: 'no-disponible', bytes: 0 }, conversacion: this.conversacion?.estado() ?? null }; }

  async abrir(o: Opciones = {}): Promise<void> {
    const mcp = createServer((req, res) => void this.puertaIA(req, res));
    this.servidores.push(mcp);
    this.asistente.urlMcp = `http://127.0.0.1:${await escuchar(mcp, 0, '127.0.0.1')}/mcp`;
    const puerto = await this.pagina('127.0.0.1', o.puerto ?? 0, true);
    this.url = `http://127.0.0.1:${puerto}`;
    if (o.red) this.urlRed = `http://${o.red}:${await this.pagina(o.red, puerto, false)}`;
    this.latido = setInterval(() => { for (const p of this.pantallas) p.write(': sigo aquí\n\n'); }, 20000);
    this.latido.unref();
  }

  async cerrar(): Promise<void> {
    clearInterval(this.latido);
    this.conversacion?.terminar();
    for (const p of this.pantallas) p.end();
    await Promise.all(this.servidores.map((s) => new Promise<void>((r) => { s.close(() => r()); s.closeAllConnections(); })));
  }

  private async pagina(dir: string, puerto: number, local: boolean): Promise<number> {
    const s = createServer((req, res) => void this.atender(req, res, local, new Set(local ? [`127.0.0.1:${real}`, `localhost:${real}`] : [`${dir}:${real}`])));
    let real = 0;
    this.servidores.push(s);
    real = await escuchar(s, puerto, dir);
    return real;
  }

  private difundir(evento: string, datos: unknown): void {
    if (!this.pantallas.size) return;
    const m = `event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`;
    for (const p of this.pantallas) p.write(m);
  }

  private json(res: ServerResponse, codigo: number, datos: unknown): void {
    res.writeHead(codigo, { ...CABECERAS, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(datos));
  }

  private autorizada(req: IncomingMessage): boolean {
    const v = (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    return v !== undefined && [...this.sesiones].some((s) => iguales(s, v));
  }
  private nuevaSesion(): string {
    const s = randomBytes(32).toString('hex');
    this.sesiones.add(s);
    if (this.sesiones.size > 200) this.sesiones.delete(this.sesiones.values().next().value!);
    return `${COOKIE}=${s}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`;
  }

  private async atender(req: IncomingMessage, res: ServerResponse, local: boolean, hosts: Set<string>): Promise<void> {
    try {
      // Host evita que un sitio ajeno llegue con otro nombre; Origin, que envíe órdenes.
      const host = req.headers.host ?? '';
      if (!hosts.has(host)) throw new Rechazo(403, 'Dirección no permitida.');
      const origen = req.headers.origin;
      const cambia = req.method !== 'GET';
      if (origen !== undefined ? origen !== `http://${host}` : cambia) throw new Rechazo(403, 'Origen no permitido.');
      const sitio = req.headers['sec-fetch-site'];
      const u = new URL(req.url ?? '/', `http://${host}`);
      if (sitio !== undefined && sitio !== 'same-origin' && !(sitio === 'none' || (!cambia && ['/', '/entrar'].includes(u.pathname)))) throw new Rechazo(403, 'Origen no permitido.');
      if (cambia && req.method !== 'POST') throw new Rechazo(405, 'Método no permitido.');

      const dentro = this.autorizada(req), idioma = this.estudio.idioma.para(req.headers['accept-language']);
      if (u.pathname === '/entrar') return this.entrar(res, u, local);
      if (u.pathname === '/' && !cambia) {
        if (!dentro && !local) return this.archivo(res, '/entrar.html', {}, idioma);
        return this.archivo(res, '/index.html', dentro ? {} : { 'Set-Cookie': this.nuevaSesion() }, idioma);
      }
      if (u.pathname.startsWith('/api/')) {
        if (!dentro) throw new Rechazo(401, 'Esta pantalla no está conectada. Vuelve a abrir la página.');
        return await this.api(req, res, u.pathname.slice(5), local);
      }
      if (cambia) throw new Rechazo(404, 'No existe.');
      return this.archivo(res, u.pathname);
    } catch (e) {
      const conocido = e instanceof Rechazo ? e.codigo : e instanceof Aviso || e instanceof PideConfirmar || e instanceof PideGuardar || e instanceof ErrorVolumen ? 409 : 400;
      if (!res.headersSent) this.json(res, conocido, { error: (e as Error).message, ...(e instanceof PideConfirmar ? { confirmar: { motivos: e.motivos, aviso: e.aviso } } : {}), ...(e instanceof PideGuardar ? { sinGuardar: { nombre: e.nombre, tono: e.tono, nuevo: e.nuevo } } : {}) });
      else res.end();
    }
  }

  /** Con `idioma`, la página sale ya traducida. */
  private archivo(res: ServerResponse, ruta: string, extra: Record<string, string> = {}, idioma?: string): void {
    const f = this.estaticos.get(ruta);
    if (!f) throw new Rechazo(404, 'No existe.');
    res.writeHead(200, { ...CABECERAS, 'Content-Type': f.tipo, ...extra }).end(idioma ? traducirPagina(f.datos.toString('utf8'), idioma) : f.datos);
  }

  /** Conecta un teléfono con el código que muestra la terminal. Pocos intentos por minuto. */
  private entrar(res: ServerResponse, u: URL, local: boolean): void {
    const ahora = Date.now();
    this.intentos = this.intentos.filter((t) => ahora - t < 60_000);
    if (this.intentos.length >= MAX_INTENTOS) throw new Rechazo(429, 'Demasiados intentos. Espera un minuto.');
    if (!local && !iguales((u.searchParams.get('codigo') ?? '').trim().toUpperCase(), this.codigo)) {
      this.intentos.push(ahora);
      return void res.writeHead(303, { ...CABECERAS, Location: '/' }).end();
    }
    res.writeHead(303, { ...CABECERAS, Location: '/', 'Set-Cookie': this.nuevaSesion() }).end();
  }

  private async api(req: IncomingMessage, res: ServerResponse, ruta: string, local: boolean): Promise<void> {
    const e = this.estudio;
    if (req.method === 'GET') {
      if (ruta === 'estado') return this.json(res, 200, this.estado());
      if (ruta === 'opciones') return this.json(res, 200, { ...catalogo(), idiomas: [...IDIOMAS].map(([id, { nombre, pregunta }]) => ({ id, nombre, pregunta })) });
      if (ruta === 'copias') return this.json(res, 200, e.copias());
      if (ruta === 'presets') return this.json(res, 200, e.presets.map(({ program: p, ...x }) => ({ ...x, modelo: p.amp?.model, efectos: { pedal1: p.pedal1?.enabled ? p.pedal1.type : null, pedal2: p.pedal2?.enabled ? p.pedal2.type : null, reverb: p.reverb?.enabled ? p.reverb.type : null } })));
      if (ruta === 'conexion') return this.json(res, 200, await e.puertos());
      if (ruta === 'hilos') return this.json(res, 200, this.asistente.investigaciones());
      if (ruta === 'ia/config' && this.ia) return this.json(res, 200, { ...this.ia.vista(), editable: local });
      if (ruta === 'ia/modelos' && this.ia) return this.json(res, 200, await this.ia.modelos());
      if (ruta === 'eventos') {
        res.writeHead(200, { ...CABECERAS, 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' });
        res.write(`event: estado\ndata: ${JSON.stringify(this.estado())}\n\n`);
        this.pantallas.add(res);
        res.on('close', () => this.pantallas.delete(res));
        return;
      }
      throw new Rechazo(404, 'No existe.');
    }
    /** El micrófono solo funciona en el PC: el navegador del teléfono lo niega sin conexión cifrada. */
    const dictado = () => {
      if (!local) throw new Rechazo(403, 'El dictado se usa y se cambia solo en el PC.');
      if (!this.dictado) throw new Rechazo(404, 'No existe.');
      return this.dictado;
    };
    if (ruta === 'dictado/transcribir') {
      const d = dictado(), { muestras, frecuencia } = await audio(req);
      return this.json(res, 200, { ok: true, resultado: { texto: await d.transcribir(muestras, frecuencia) } });
    }
    const conversacion = () => { dictado(); return this.conversacion!; };
    if (ruta === 'conversacion/audio') {
      const c = conversacion(), { muestras } = await audio(req);
      c.audio(String(req.headers['x-conversacion'] ?? ''), muestras);
      return this.json(res, 200, { ok: true, resultado: null });
    }
    const b = await cuerpo(req);
    const siNo = (v: unknown): boolean => { if (typeof v !== 'boolean') throw new Rechazo(400, 'Falta decir si los cambios se aplican solos.'); return v; };
    const si = b.confirmado === true, soltar = b.soltar === true;
    const clase = () => { if (!esClase(b.clase)) throw new Rechazo(400, 'Falta decir si es preset o efecto.'); return b.clase; };
    /** El teléfono llega sin cifrar: por ahí no viaja una API key, ni se cambia adónde se envía. */
    const ia = () => {
      if (!local) throw new Rechazo(403, 'La IA se elige solo en el PC, porque la conexión del teléfono no va cifrada.');
      if (!this.ia) throw new Rechazo(404, 'No existe.');
      return this.ia;
    };
    const ajustesIA = () => ({ servicio: texto(b.servicio, 'el servicio'), url: String(b.url ?? ''), modelo: String(b.modelo ?? ''), clave: String(b.clave ?? ''), conClave: b.conClave === true });
    const detalles = (): Detalles => Object.fromEntries((['cancion', 'artista', 'estilo', 'guitarra', 'comentarios'] as const).flatMap((k) => (typeof b[k] === 'string' ? [[k, b[k]]] : [])));
    const acciones: Record<string, () => unknown> = {
      ajustar: () => {
        const v = b.valor;
        if (typeof v !== 'number' && typeof v !== 'boolean' && typeof v !== 'string') throw new Rechazo(400, 'Falta el valor.');
        return e.ajustar(texto(b.ruta, 'el control'), v, si);
      },
      tono: () => e.cargarTono(texto(b.id, 'el tono'), si, soltar),
      guardar: () => e.guardarTono({ nombre: texto(b.nombre, 'el nombre'), ...detalles() }),
      'tono/actualizar': () => e.actualizarTono(texto(b.id, 'el tono')),
      'efecto/guardar': () => e.guardarEfecto(texto(b.slot, 'el efecto'), texto(b.nombre, 'el nombre')),
      efecto: () => e.cargarEfecto(texto(b.id, 'el efecto'), si),
      preset: () => e.cargarPreset(texto(b.id, 'el preset'), si, soltar),
      'preset/guardar': () => e.guardarPreset(texto(b.id, 'el preset')),
      'sonido/crear': () => { if (typeof b.desdeCero !== 'boolean') throw new Rechazo(400, 'Falta el punto de partida.'); return e.crearSonido(texto(b.nombre, 'el nombre'), b.desdeCero, detalles(), si, soltar); },
      'sonido/nombrar': () => e.nombrarActual(texto(b.nombre, 'el nombre'), detalles()),
      'sonido/poner': () => e.ponerSonidoIA(texto(b.id, 'el sonido'), si, soltar),
      'sonido/guardar': () => e.guardarSonidoIA(texto(b.id, 'el sonido'), texto(b.nombre, 'el nombre'), detalles()),
      favorito: () => { if (typeof b.favorito !== 'boolean') throw new Rechazo(400, 'Falta la marca.'); return e.marcarFavorito(b.clase === 'preset' ? 'preset' : clase(), texto(b.id, 'cuál'), b.favorito); },
      renombrar: () => e.renombrar(clase(), texto(b.id, 'cuál'), texto(b.nombre, 'el nombre'), detalles()),
      borrar: () => e.borrar(clase(), texto(b.id, 'cuál')),
      recuperar: () => e.recuperar(clase(), texto(b.id, 'cuál'), texto(b.llave, 'la llave')),
      'ampli/traer': () => e.traerDelAmpli(),
      deshacer: () => e.deshacer(si),
      restaurar: () => e.restaurar(texto(b.id, 'la copia'), si, soltar),
      'propuesta/probar': () => e.aceptarPropuesta(texto(b.id, 'la propuesta'), soltar),
      'propuesta/descartar': () => e.descartarPropuesta(texto(b.id, 'la propuesta')),
      activar: () => { if (!si) throw new Aviso('Confirma primero que Power Level está al mínimo.'); return e.activarCambios(); },
      avisos: () => { if (!esAviso(b.aviso) || typeof b.mostrar !== 'boolean') throw new Rechazo(400, 'Falta el aviso.'); return e.ponerAviso(b.aviso, b.mostrar); },
      'conexion/buscar': () => e.puertos(true),
      'conexion/elegir': () => e.elegirPuerto(b.puerto === null ? null : texto(b.puerto, 'el puerto')),
      idioma: () => { const x = texto(b.idioma, 'el idioma'); if (!IDIOMAS.has(x)) throw new Rechazo(400, 'Ese idioma no está.'); return e.ponerIdioma(x); },
      'volumen/bloquear': () => { if (typeof b.bloqueado !== 'boolean') throw new Rechazo(400, 'Falta el bloqueo.'); return e.bloquearVolumen(b.bloqueado); },
      // Subir no acepta un valor: siempre es un paso.
      'volumen/bajar': () => e.bajarVolumen(numero(b.cuanto, 'cuánto bajar')),
      'volumen/subir': () => e.subirVolumen(),
      'volumen/tope': () => e.fijarTope(numero(b.a, 'el tope'), numero(b.desde, 'el tope anterior'), si),
      'dictado/descargar': () => dictado().descargar(),
      'dictado/cancelar': () => dictado().cancelar(),
      'dictado/quitar': () => dictado().quitar(),
      'dictado/preparar': () => dictado().preparar(),
      'conversacion/empezar': () => { const f = numero(b.frecuencia, 'la frecuencia'); if (!Number.isInteger(f) || f < 8000 || f > FRECUENCIA_MAX) throw new Rechazo(400, 'Falta la frecuencia del audio.'); return conversacion().empezar(siNo(b.auto), f); },
      'conversacion/aplicar': () => conversacion().aplicarSolo(siNo(b.auto)),
      'conversacion/terminar': () => conversacion().terminar(),
      'ia/enviar': () => this.asistente.enviar(texto(b.texto, 'el mensaje')),
      'pagina/pegada': () => { const s = numero(b.ms, 'el tiempo') / 1000; if (s > 0 && s < 3600) console.log(`La página estuvo pegada ${s.toFixed(1)} s${this.conversacion?.estado() ? ', con la conversación por voz abierta' : ''}.`); },
      'ia/detener': () => this.asistente.cancelar(),
      'ia/nueva': () => this.asistente.nueva(),
      'ia/comprobar': () => this.asistente.comprobar(),
      // También desde el teléfono: elige entre lo que ya está listo, y no viaja ninguna clave ni dirección.
      'ia/modelo': () => { const p = this.ia; if (!p) throw new Rechazo(404, 'No existe.'); const s = texto(b.servicio, 'el servicio'), x = String(b.modelo ?? ''); return this.asistente.cambiarModelo(() => p.elegirModelo(s, x)); },
      'ia/modelos': () => { if (!this.ia) throw new Rechazo(404, 'No existe.'); return this.ia.modelos(true); },
      'ia/probar': () => ia().probar(ajustesIA()),
      'ia/elegir': () => { const p = ia(); return this.asistente.cambiarIA(() => p.elegir(ajustesIA())); },
      'ia/olvidar': () => { const p = ia(); return this.asistente.cambiarIA(() => p.olvidarClave(texto(b.servicio, 'el servicio'))); },
      'ia/instalar': async () => { if (!si) throw new Rechazo(400, 'Falta confirmar.'); await ia().instalar(texto(b.servicio, 'el servicio')); await this.asistente.comprobar(); },
    };
    if (!Object.hasOwn(acciones, ruta)) throw new Rechazo(404, 'No existe.');
    this.json(res, 200, { ok: true, resultado: (await acciones[ruta]!()) ?? null });
  }

  /** Solo entra el programa de IA que la app lanzó, con el secreto de su turno. */
  private async puertaIA(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      if (req.headers.origin !== undefined || `http://${req.headers.host}/mcp` !== this.asistente.urlMcp || req.url !== '/mcp') return void res.writeHead(403).end();
      const dado = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
      const turno = this.asistente.turnoDe((s) => iguales(s, dado));
      if (!turno) return void res.writeHead(401).end();
      if (req.method !== 'POST') return void res.writeHead(405).end();
      const server = servidorIA(this.estudio, turno, this.asistente);
      const transporte = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on('close', () => { void transporte.close(); void server.close(); });
      await server.connect(transporte as never);
      await transporte.handleRequest(req, res);
    } catch (e) {
      console.error(`Puerta de la IA: ${(e as Error).message}`);
      if (!res.headersSent) res.writeHead(500).end();
    }
  }
}
