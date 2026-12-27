/**
 * Las conversaciones de la IA: una principal, con la persona, y los hilos que ella misma abre.
 * Cada conversación hace un turno a la vez. Lo que llega mientras tanto espera en su cola.
 * Los hilos no tocan el ampli: devuelven un informe a quien los abrió.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Estudio } from './estudio.js';
import { Aviso } from './estudio.js';
import { HILOS_IA, LECTURA_IA, NOMBRES_IA, type Hilos, type Turno } from './herramientas-ia.js';
import { instrucciones, instruccionesHilo } from './instrucciones.js';
import type { Disponible, Fallo, Fuente, Pedido, Proveedor, Resultado, Suceso } from './proveedor.js';

export interface Mensaje { id: string; de: 'persona' | 'ia'; texto: string; estado: 'cola' | 'escribiendo' | 'listo' | 'error' | 'cancelado'; haciendo?: string; fuentes?: Fuente[] }
type EstadoHilo = 'cola' | 'trabajando' | 'esperando' | 'listo' | 'error' | 'detenido';
interface Hilo { id: string; padre: string | null; nivel: number; titulo: string; encargo: string; estado: EstadoHilo; sesion: string | null; informe: string; fuentes: Fuente[]; cambiado: string; haciendo?: string }
interface Entrada { texto: string; persona?: Mensaje; voz?: boolean; fuentes?: Fuente[] }
interface Activo { turno: Turno; secreto: string; control: AbortController; fin: Promise<void> }

/** Protegen el plan de la persona de un bucle; no limitan el tema ni el uso normal. */
const A_LA_VEZ = 3, NIVELES = 3, POR_MENSAJE = 12, GUARDADOS = 100, MENSAJES = 200, EN_COLA = 5;
const PRINCIPAL = '';

const TEXTO_FALLO: Record<Fallo, string> = {
  'sin-programa': 'No encuentro el programa del asistente en este PC.',
  'sin-sesion': 'El asistente no tiene una sesión iniciada.',
  limite: 'Llegaste al límite de uso de tu plan. Espera a que se renueve o elige otro modelo. Los controles siguen funcionando.',
  tiempo: 'El asistente tardó demasiado y lo detuve. Prueba con un pedido más corto.',
  cancelado: 'Detenido.',
  'sin-conversacion': 'No pude retomar la conversación. Vuelve a intentarlo.',
  otro: 'El asistente tuvo un problema y no terminó. Vuelve a intentarlo.',
};
const HACIENDO: Record<string, string> = {
  ver_estado: 'Mirando el sonido actual', ver_opciones: 'Revisando las opciones', ver_tonos: 'Mirando tus presets', ver_tono: 'Leyendo un preset',
  ajustar: 'Ajustando', probar_tono: 'Preparando el sonido', guardar_tono: 'Guardando el preset', ver_efectos: 'Mirando tus efectos', probar_efecto: 'Preparando el efecto', guardar_efecto: 'Guardando el efecto', buscar_presets: 'Buscando en los presets', probar_preset: 'Preparando el preset', deshacer: 'Deshaciendo',
  ver_hilos: 'Repasando lo que ya averigüé', leer_hilo: 'Repasando lo que ya averigüé', abrir_hilo: 'Empezando a investigar', escribir_hilo: 'Siguiendo una investigación', detener_hilo: 'Deteniendo una investigación',
};
const haciendo = (s: Suceso & { tipo: 'herramienta' }) => {
  const d = s.detalle?.replace(/\s+/g, ' ').trim().slice(0, 70);
  if (s.nombre === 'WebSearch') return d ? `Buscando en internet: ${d}` : 'Buscando en internet';
  if (s.nombre === 'WebFetch') return d ? `Leyendo ${d}` : 'Leyendo una página';
  return HACIENDO[s.nombre] ?? 'Trabajando';
};
const sitioDe = (url: string) => new URL(url).hostname.replace(/^www\./, '');
/** Primero las que abrió. Sin repetir, y con el título de la página si alguna búsqueda lo trajo. */
const juntar = (...listas: (Fuente[] | undefined)[]): Fuente[] => {
  const por = new Map<string, Fuente>();
  for (const f of listas.flatMap((l) => l ?? [])) {
    const y = por.get(f.url);
    por.set(f.url, y ? { ...y, titulo: y.titulo === sitioDe(y.url) ? f.titulo : y.titulo, leida: y.leida || f.leida } : f);
  }
  return [...por.values()].sort((a, b) => Number(b.leida) - Number(a.leida)).slice(0, 80);
};
const enCurso = (h: Hilo) => h.estado === 'cola' || h.estado === 'trabajando' || h.estado === 'esperando';
const sinMarcas = (t: string) => t.replace(/[<>]/g, ' ');

export class Asistente implements Hilos {
  private mensajes: Mensaje[] = [];
  private sesion: string | null = null;
  private hilos = new Map<string, Hilo>();
  private readonly colas = new Map<string, Entrada[]>();
  private readonly activos = new Map<string, Activo>();
  /** Hilos abiertos o seguidos desde el último mensaje de la persona. */
  private gastados = 0;
  private cerrado = false;
  private disponible: Disponible = { ok: false, mensaje: 'Comprobando el asistente…' };
  /** Dirección de la puerta privada. La fija el servidor al arrancar. */
  urlMcp = '';

  /** Sin `archivo`, no recuerda nada al cerrar. */
  constructor(private readonly estudio: Estudio, private readonly proveedor: Proveedor, private readonly archivo: string | null = null) { this.recordar(); }

  /** Cambia de IA. La conversación sigue: la nueva recibe un repaso. */
  async cambiarIA(cambio: () => void): Promise<{ nombre: string; disponible: boolean; motivo: string | null }> {
    if (this.activos.size) throw new Aviso('Detén primero la respuesta en curso.');
    cambio();
    await this.comprobar();
    return { nombre: this.proveedor.nombre, disponible: this.disponible.ok, motivo: this.disponible.mensaje ?? null };
  }
  /** Otro modelo desde el próximo mensaje. Lo que está en curso termina con el anterior. */
  async cambiarModelo(cambio: () => void): Promise<{ nombre: string; disponible: boolean; motivo: string | null }> {
    cambio();
    await this.comprobar();
    return { nombre: this.proveedor.nombre, disponible: this.disponible.ok, motivo: this.disponible.mensaje ?? null };
  }
  async comprobar(): Promise<void> { this.disponible = await this.proveedor.disponible(); this.estudio.avisar(); }

  estado() {
    return {
      nombre: this.proveedor.nombre, servicio: this.proveedor.servicio ?? null, modelo: this.proveedor.modelo ?? null, web: this.proveedor.web, disponible: this.disponible.ok, motivo: this.disponible.mensaje ?? null,
      ocupado: this.activos.has(PRINCIPAL), mensajes: this.mensajes.slice(-60),
      investigando: [...this.hilos.values()].filter(enCurso).map(({ id, titulo, nivel, estado, haciendo: h }) => ({ id, titulo, nivel, haciendo: h ?? (estado === 'cola' ? 'En espera' : 'Juntando lo que encontró') })),
      hilos: this.hilos.size,
    };
  }
  /** Para que la persona pueda mirar, si quiere, de dónde salió algo. */
  investigaciones() {
    return [...this.hilos.values()].reverse().map(({ id, padre, titulo, estado, informe, fuentes, cambiado }) => ({ id, padre, titulo, estado, informe, fuentes, cambiado }));
  }

  /** El turno al que pertenece un secreto, solo mientras está en curso. */
  turnoDe(coincide: (secreto: string) => boolean): Turno | null {
    for (const a of this.activos.values()) if (!a.control.signal.aborted && coincide(a.secreto)) return a.turno;
    return null;
  }

  // ---- La persona -------------------------------------------------------------------------

  /** `voz`: lo dijo en una conversación por voz. */
  enviar(texto: string, voz = false): void {
    texto = texto.trim();
    if (!texto) throw new Aviso('Escribe qué quieres cambiar.');
    if (texto.length > 2000) throw new Aviso('El mensaje es muy largo. Usa menos de 2000 letras.');
    if (!this.disponible.ok) throw new Aviso(this.disponible.mensaje ?? TEXTO_FALLO.otro);
    if (this.cola(PRINCIPAL).filter((e) => e.persona).length >= EN_COLA) throw new Aviso('Ya hay varios mensajes esperando. Deja que responda o detenlo.');
    const m: Mensaje = { id: randomUUID(), de: 'persona', texto, estado: 'cola' };
    this.mensajes = [...this.mensajes.slice(-MENSAJES), m];
    this.gastados = 0;
    this.cola(PRINCIPAL).push({ texto: voz ? `<voz>${sinMarcas(texto)}</voz>` : texto, persona: m, voz });
    this.avanzar();
  }

  /** Detiene todo: la respuesta, lo que esperaba y las investigaciones. */
  cancelar(): void {
    for (const cola of this.colas.values()) for (const e of cola.splice(0)) if (e.persona) e.persona.estado = 'cancelado';
    for (const h of this.hilos.values()) if (enCurso(h)) this.marcar(h, 'detenido');
    for (const a of this.activos.values()) a.control.abort();
    this.anotar();
  }
  async cerrar(): Promise<void> {
    this.cerrado = true;
    this.cancelar();
    await Promise.all([...this.activos.values()].map((a) => a.fin));
  }
  /** Conversación en blanco. Lo investigado se conserva. */
  nueva(): void {
    if (this.activos.has(PRINCIPAL) || [...this.hilos.values()].some(enCurso)) throw new Aviso('Detén primero la respuesta en curso.');
    this.mensajes = []; this.sesion = null; this.anotar();
  }

  // ---- Herramientas de hilos: quien llama solo alcanza a los suyos ---------------------------

  private hijos(de: string | null): Hilo[] { return [...this.hilos.values()].filter((h) => h.padre === de); }
  private mio(de: string | null, id: string): Hilo {
    const h = this.hilos.get(id);
    if (!h || h.padre !== de) throw new Aviso('Ese hilo no existe. Mira ver_hilos.');
    return h;
  }
  private gastar(): void {
    if (this.gastados >= POR_MENSAJE) throw new Aviso('Ya abriste o seguiste muchos hilos para este pedido. Responde con lo que tienes.');
    this.gastados++;
  }
  ver(de: string | null) { return this.hijos(de).map((h) => ({ id: h.id, titulo: h.titulo, estado: h.estado, cambiado: h.cambiado, resumen: h.informe.slice(0, 240) })); }
  leer(de: string | null, id: string) { const { titulo, estado, encargo, informe, fuentes } = this.mio(de, id); return { titulo, estado, encargo, informe, fuentes }; }
  abrir(de: string | null, titulo: string, encargo: string) {
    const nivel = de === null ? 1 : this.hilos.get(de)!.nivel + 1;
    if (nivel > NIVELES) throw new Aviso('Aquí ya no puedes abrir otro subhilo. Hazlo tú.');
    this.gastar();
    this.podar();
    const h: Hilo = { id: randomUUID().slice(0, 8), padre: de, nivel, titulo: titulo.trim(), encargo, estado: 'cola', sesion: null, informe: '', fuentes: [], cambiado: new Date().toISOString() };
    this.hilos.set(h.id, h);
    this.cola(h.id).push({ texto: encargo });
    this.avanzar();
    return { id: h.id, nota: 'Trabajando aparte. Su informe te llegará solo: termina tu turno sin esperarlo.' };
  }
  escribir(de: string | null, id: string, mensaje: string) {
    const h = this.mio(de, id);
    this.gastar();
    this.cola(id).push({ texto: mensaje });
    if (!enCurso(h)) this.marcar(h, 'cola');
    this.avanzar();
    return { id, nota: 'Recibido. Su informe te llegará solo: termina tu turno sin esperarlo.' };
  }
  detener(de: string | null, id: string) {
    const h = this.mio(de, id);
    for (const x of this.hijos(id)) if (enCurso(x)) this.detener(id, x.id);
    this.cola(id).length = 0;
    if (enCurso(h)) this.marcar(h, 'detenido');
    this.activos.get(id)?.control.abort();
    this.anotar();
    return { id, estado: h.estado };
  }

  // ---- Interno ----------------------------------------------------------------------------

  private cola(id: string): Entrada[] { let c = this.colas.get(id); if (!c) this.colas.set(id, c = []); return c; }
  private marcar(h: Hilo, estado: EstadoHilo): void { h.estado = estado; h.cambiado = new Date().toISOString(); delete h.haciendo; }
  /** Olvida las investigaciones más antiguas que ya terminaron, con sus subhilos. */
  private podar(): void {
    const quitar = (id: string) => { for (const x of this.hijos(id)) quitar(x.id); this.hilos.delete(id); this.colas.delete(id); };
    for (const h of this.hijos(null)) { if (this.hilos.size < GUARDADOS) return; if (!enCurso(h)) quitar(h.id); }
  }

  /** Pone a trabajar a todos los que tienen algo pendiente y lugar para hacerlo. */
  private avanzar(): void {
    if (this.cerrado) return;
    if (!this.activos.has(PRINCIPAL) && this.cola(PRINCIPAL).length) this.empezar(PRINCIPAL, (a, e) => this.turnoPrincipal(a, e));
    for (const h of this.hilos.values()) {
      if ([...this.activos.keys()].filter((k) => k !== PRINCIPAL).length >= A_LA_VEZ) break;
      if (!this.activos.has(h.id) && this.cola(h.id).length) this.empezar(h.id, (a, e) => this.turnoHilo(a, h, e));
    }
    this.anotar();
  }
  private empezar(id: string, correr: (a: Activo, entradas: Entrada[]) => Promise<void>): void {
    const entradas = this.cola(id).splice(0), deElla = entradas.filter((e) => e.persona), sinPersona = !deElla.length;
    const activo: Activo = { turno: { id: randomUUID(), sinPersona, voz: !sinPersona && deElla.every((e) => e.voz === true), hilo: id || null, guardados: 0 }, secreto: randomBytes(32).toString('hex'), control: new AbortController(), fin: Promise.resolve() };
    this.activos.set(id, activo);
    activo.fin = correr(activo, entradas).catch((e: Error) => console.error(`Asistente: ${e.message}`)).finally(() => { this.activos.delete(id); this.avanzar(); });
  }

  /** Un turno, retomando la conversación. Si la IA ya la olvidó, sigue en una nueva con un repaso. */
  private async pedir(a: Activo, mensaje: string, sesion: string | null, repaso: () => string, o: Pick<Pedido, 'instrucciones' | 'herramientas' | 'pasos' | 'limiteMs'>, alSuceder: (s: Suceso) => void): Promise<Resultado> {
    const una = (texto: string, s: string | null) => this.proveedor.responder({ ...o, mensaje: texto, sesion: s, web: this.proveedor.web, mcp: { url: this.urlMcp, secreto: a.secreto }, signal: a.control.signal }, alSuceder);
    const conRepaso = () => { const r = repaso(); return una(r ? `<repaso>\n${sinMarcas(r)}\n</repaso>\n\n${mensaje}` : mensaje, null); };
    if (!sesion) return conRepaso();
    const r = await una(mensaje, sesion);
    return r.fallo === 'sin-conversacion' ? conRepaso() : r;
  }

  private async turnoPrincipal(a: Activo, entradas: Entrada[]): Promise<void> {
    const nuevos = new Set(entradas.map((e) => e.persona));
    for (const e of entradas) if (e.persona) e.persona.estado = 'listo';
    const antes = this.mensajes.filter((x) => !nuevos.has(x) && x.estado === 'listo').slice(-12);
    // Lleva el id del turno: así cada respuesta encuentra el sonido que preparó.
    const m: Mensaje = { id: a.turno.id, de: 'ia', texto: '', estado: 'escribiendo', haciendo: a.turno.sinPersona ? 'Juntando lo que encontré' : 'Pensando' };
    this.mensajes = [...this.mensajes, m];
    this.estudio.avisar();
    let fuentes = juntar(...entradas.map((e) => e.fuentes));
    const r = await this.pedir(a, entradas.map((e) => e.texto).join('\n\n'), this.sesion, () => antes.map((x) => `${x.de === 'persona' ? 'Persona' : 'Tú'}: ${x.texto.slice(0, 600)}`).join('\n'),
      { instrucciones: instrucciones(this.estudio.idioma.actual, this.proveedor.web), herramientas: [...NOMBRES_IA, ...HILOS_IA], pasos: 30, limiteMs: 240_000 }, (s) => {
        if (s.tipo === 'texto') { m.texto += s.texto; delete m.haciendo; this.estudio.emit('texto', { id: m.id, texto: s.texto }); }
        else if (s.tipo === 'fuente') fuentes = juntar(fuentes, [s.fuente]);
        else { m.haciendo = haciendo(s); this.estudio.avisar(); }
      });
    if (r.sesion) this.sesion = r.sesion;
    delete m.haciendo;
    if (fuentes.length) m.fuentes = fuentes;
    if (r.fallo) {
      m.estado = r.fallo === 'cancelado' ? 'cancelado' : 'error';
      const motivo = r.fallo === 'cancelado' || !r.detalle ? TEXTO_FALLO[r.fallo] : r.detalle;
      m.texto = [m.texto.trim(), motivo].filter(Boolean).join('\n\n');
      if (r.fallo === 'sin-sesion' || r.fallo === 'sin-programa') this.disponible = { ok: false, fallo: r.fallo, mensaje: motivo };
      // Una conversación que falló puede no poder retomarse: la próxima parte con un repaso.
      if (r.fallo === 'otro' || r.fallo === 'sin-conversacion') this.sesion = null;
    } else {
      m.texto = r.texto.trim() || 'Listo.';
      m.estado = 'listo';
      this.estudio.olvidarMovidos();
    }
  }

  private async turnoHilo(a: Activo, h: Hilo, entradas: Entrada[]): Promise<void> {
    const { informe } = h;
    this.marcar(h, 'trabajando');
    h.haciendo = 'Empezando';
    this.estudio.avisar();
    h.fuentes = juntar(h.fuentes, ...entradas.map((e) => e.fuentes));
    const r = await this.pedir(a, entradas.map((e) => e.texto).join('\n\n'), h.sesion, () => (informe ? `Encargo: ${h.encargo}\nTu informe anterior: ${informe}` : ''),
      { instrucciones: instruccionesHilo(this.estudio.idioma.actual, this.proveedor.web), herramientas: [...LECTURA_IA, ...HILOS_IA], pasos: 50, limiteMs: 600_000 }, (s) => {
        if (s.tipo === 'fuente') h.fuentes = juntar(h.fuentes, [s.fuente]);
        else if (s.tipo === 'herramienta' && enCurso(h)) { h.haciendo = haciendo(s); this.estudio.avisar(); }
      });
    if (r.sesion) h.sesion = r.sesion;
    // Lo detuvieron: ya quedó marcado y nadie espera su informe.
    if (a.control.signal.aborted) return;
    if (r.fallo) {
      if (r.fallo === 'otro' || r.fallo === 'sin-conversacion') h.sesion = null;
      this.marcar(h, 'error');
      const motivo = !r.detalle ? TEXTO_FALLO[r.fallo] : r.detalle;
      h.informe = [r.texto.trim(), `No terminó: ${motivo}`].filter(Boolean).join('\n\n');
      // Sin plan no sirve despertar a nadie: se avisa a la persona y se detiene el resto.
      if (r.fallo === 'limite' || r.fallo === 'sin-sesion' || r.fallo === 'sin-programa') {
        if (r.fallo !== 'limite') this.disponible = { ok: false, fallo: r.fallo, mensaje: motivo };
        this.cancelar();
        this.mensajes = [...this.mensajes, { id: randomUUID(), de: 'ia', texto: `Dejé a medias «${h.titulo}». ${motivo}`, estado: 'error' }];
        return;
      }
    } else {
      h.informe = (r.final ?? r.texto).trim() || h.informe;
      if (this.cola(h.id).length) { this.marcar(h, 'cola'); return; }
      // Sus subhilos siguen: cuando terminen, este hilo sigue y entonces informa.
      if (this.hijos(h.id).some(enCurso)) { this.marcar(h, 'esperando'); return; }
      this.marcar(h, 'listo');
    }
    this.cola(h.padre ?? PRINCIPAL).push({ texto: `<informe hilo="${h.id}" titulo="${sinMarcas(h.titulo).replace(/"/g, "'")}" estado="${h.estado}">\n${sinMarcas(h.informe)}\n</informe>\nEsto lo envía la app, no la persona.`, fuentes: h.fuentes });
  }

  // ---- Memoria en el PC ---------------------------------------------------------------------

  private anotar(): void {
    this.estudio.avisar();
    if (!this.archivo) return;
    try {
      mkdirSync(path.dirname(this.archivo), { recursive: true });
      writeFileSync(`${this.archivo}.nuevo`, JSON.stringify({ sesion: this.sesion, mensajes: this.mensajes.slice(-MENSAJES), hilos: [...this.hilos.values()] }), { mode: 0o600 });
      renameSync(`${this.archivo}.nuevo`, this.archivo);
    } catch (e) { console.error(`No pude guardar la conversación: ${(e as Error).message}`); }
  }
  /** Lo que estaba a medias al cerrar queda detenido. */
  private recordar(): void {
    if (!this.archivo) return;
    try {
      const v = JSON.parse(readFileSync(this.archivo, 'utf8')) as { sesion: string | null; mensajes: Mensaje[]; hilos: Hilo[] };
      this.mensajes = v.mensajes.map(({ haciendo: _h, ...m }) => (m.estado === 'cola' ? { ...m, estado: 'cancelado' } : m.estado === 'escribiendo' ? { ...m, estado: 'cancelado', texto: [m.texto.trim(), 'Se cortó al cerrar la app.'].filter(Boolean).join('\n\n') } : m));
      this.sesion = v.sesion;
      this.hilos = new Map(v.hilos.map((h) => { if (enCurso(h)) h.estado = 'detenido'; delete h.haciendo; return [h.id, h]; }));
    } catch { this.mensajes = []; this.sesion = null; this.hilos = new Map(); }
  }
}
