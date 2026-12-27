/** El centro de la app: un solo dueño del ampli, el estado que ven todas las pantallas y las reglas de la IA. */
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { Amp, type LiveState } from '../amp.js';
import { completeProgram, decodeProgram, encodeProgram, type PartialProgram, type Program } from '../program.js';
import { changeFor, louderSettings, Service } from '../service.js';
import { AMP_FIELDS, PEDALS, PEDAL_SLOTS, SLOTS, type FieldSpec, type PedalSlot, type Value } from '../spec.js';
import { toHex, toneBytes, type Effect, type Store, type Tone, type ToneNotes } from '../store.js';
import type { Transport } from '../transport.js';
import { Avisos, type NombreAviso } from './avisos.js';
import { Cola } from './cola.js';
import type { Conexion } from './conexion.js';
import { cargarPresets, traducirPresets, type Preset } from '../presets.js';
import { Idioma } from './idioma.js';
import { Favoritos, type Clase } from './favoritos.js';
import { diferencias, nombreDe, textoValor, type Cambio } from './etiquetas.js';
import { Guardia, LecturaVieja, type Registro } from './guardia.js';
import { SonidosIA, type SonidoIA } from './sonidos-ia.js';
import { PASO, PASO_TOPE, Volumen } from './volumen.js';

/** Error con un mensaje pensado para la persona. */
export class Aviso extends Error {}
/** En el ampli real, la persona confirma antes de algo que puede sonar más fuerte. */
export class PideConfirmar extends Error {
  constructor(readonly motivos: string[], /** El aviso que se puede apagar. */ readonly aviso: NombreAviso) { super('Puede sonar más fuerte. Confirma antes de seguir.'); }
}
/** Hay algo sin guardar y el cambio pedido lo reemplaza. `tono`: el tono propio que se puede actualizar. `nuevo`: un sonido creado por la IA o a mano que nunca se guardó. */
export class PideGuardar extends Error {
  constructor(readonly nombre: string, readonly tono: string | null, readonly nuevo: boolean) { super('Hay cambios sin guardar. Guárdalos o confirma que quieres seguir sin ellos.'); }
}
const SOLO_LECTURA = 'La app está en solo lectura: no cambia nada en el ampli. La persona puede tocar «Activar cambios» en la página.';
export interface OpcionesEstudio { real?: boolean; avisos?: Avisos; registro?: Registro; /** Motivo para no usar el ampli, como otro programa abierto. */ impedimento?: () => string | null; presets?: Preset[]; conexion?: Conexion }

export type Quien = 'persona' | 'ia' | 'ampli';
export interface Entrada {
  id: string; quien: Quien; titulo: string; cambios: Cambio[]; cuando: string; deshecho: boolean; masFuerte: string[];
}
interface EntradaInterna extends Entrada { copia: string; antes: Program; tonoAntes: TonoActual | null; clave: string; tocado: number }
export interface Propuesta { id: string; titulo: string; cambios: Cambio[]; motivos: string[]; estado: 'pendiente' | 'probada' | 'descartada' }
/** `sinPersona`: la IA siguió sola, al volver una investigación. Entonces nada se aplica: solo propone. */
export interface TurnoIA { id: string; sinPersona: boolean; /** Lo pidió hablando, en una conversación por voz. */ voz?: boolean }
interface PropuestaInterna extends Propuesta { turno: string; parche: PartialProgram; tono: TonoIA | null }
/** El sonido que propone la IA. `id` vacío: no es un tono guardado. */
interface TonoIA { id: string; name: string; preset?: string }
/** `nuevo`: lo creó la IA o la persona, y no está guardado en ninguna parte. */
interface TonoActual { id: string | null; name: string; program: Program; preset?: string; nuevo?: boolean; notas?: ToneNotes }
/** Datos opcionales de un preset propio, como llegan de la página o de la IA. */
export interface Detalles { cancion?: string; artista?: string; estilo?: string; guitarra?: string; comentarios?: string }
const notasDe = (d: Detalles): ToneNotes => Object.fromEntries(([['cancion', 'song', 80], ['artista', 'artist', 80], ['estilo', 'style', 40], ['guitarra', 'guitar', 120], ['comentarios', 'comments', 300]] as const)
  .flatMap(([de, a, largo]) => (d[de] === undefined ? [] : [[a, d[de].trim().slice(0, largo)]])));
const SIN_NOTAS = { song: '', guitar: '', comments: '' };
const deIA = (t: TonoIA, program: Program): TonoActual => ({ id: t.id || null, name: t.name, program, ...(t.preset ? { preset: t.preset } : {}), ...(t.id || t.preset ? {} : { nuevo: true }) });
interface Objetivo { valor: number; quien: Quien; clave: string; titulo: string }
export interface ResultadoIA { aplicado: boolean; esperandoPersona: boolean; cambios: string[]; nota?: string; /** El preset en el que quedó el sonido, si ya se aplicó. */ preset?: { nombre: string; nuevo: boolean } }

/** Escalón de las perillas que pueden sonar más fuerte. */
const ESCALON = 0.3;
const GESTO_MS = 1500;
/** Hasta aquí, los cambios van de a uno y el volumen ni siquiera viaja. */
const POCOS = 8;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

function valorEn(p: Program, ruta: string): Value | undefined {
  const [disp, clave] = ruta.split('.') as [string, string];
  if (disp === 'amp') return p.amp[clave];
  const e = p[disp as PedalSlot];
  return clave === 'type' ? e?.type : clave === 'enabled' ? e?.enabled : e?.params[clave];
}

function campo(p: Program, ruta: string): FieldSpec | undefined {
  const [disp, clave, sobra] = ruta.split('.');
  if (!clave || sobra !== undefined) return undefined;
  if (disp === 'amp') return Object.hasOwn(AMP_FIELDS, clave) ? AMP_FIELDS[clave] : undefined;
  if (!PEDAL_SLOTS.includes(disp as PedalSlot)) return undefined;
  const s = disp as PedalSlot;
  const params = PEDALS[s].types.find((t) => t.id === p[s].type)!.params;
  return Object.hasOwn(params, clave) ? params[clave] : undefined;
}

/** Como louderSettings, más otros cambios que también pueden sonar más fuerte. Ante la duda, avisa. */
export function puedeSonarMasFuerte(de: Program, a: Program): string[] {
  const out = new Set(louderSettings(de, a));
  const sube = (k: string) => Number(a.amp[k]) > Number(de.amp[k]);
  if (sube('brightCap')) out.add('amp.brightCap');
  if (de.amp.lowCut && !a.amp.lowCut) out.add('amp.lowCut');
  for (const k of ['tubeBias', 'ampClass']) if (de.amp[k] !== a.amp[k]) out.add(`amp.${k}`);
  if (a.pedal1.enabled && a.pedal1.type === de.pedal1.type) {
    for (const k of ['sens', 'tone', 'treble', 'middle', 'bass', 'mix']) if (Number(a.pedal1.params[k]) > Number(de.pedal1.params[k])) out.add(`pedal1.${k}`);
  }
  // Un pedal con poco nivel puede estar bajando el sonido: apagarlo lo sube.
  for (const s of ['pedal1', 'pedal2'] as const) {
    const nivel = de[s].params.level;
    if (de[s].enabled && !a[s].enabled && (s === 'pedal1' || de[s].type === 'TREMOLO') && typeof nivel === 'number' && nivel < 5) out.add(`${s}.enabled`);
  }
  return [...out];
}

const motivosDe = (de: Program, a: Program) => puedeSonarMasFuerte(de, a).map(nombreDe);

/** Une dos descripciones parciales. Si cambia el tipo de un pedal, los ajustes anteriores ya no sirven. */
function unir(a: PartialProgram, b: PartialProgram): PartialProgram {
  const out: PartialProgram = { ...a, ...b, amp: { ...a.amp, ...b.amp } };
  for (const s of PEDAL_SLOTS) {
    const x = a[s], y = b[s];
    if (x && y) out[s] = y.type && y.type !== x.type ? y : { ...x, ...y, params: { ...x.params, ...y.params } };
  }
  return out;
}

const sinVolumen = (p: PartialProgram): PartialProgram => {
  const { volume: _v, ...amp } = p.amp ?? {};
  return { ...p, amp };
};
const resumen = ({ id, name, song, artist = '', style = '', guitar, comments, program }: Tone) => ({
  id, name, song, artist, style, guitar, comments, modelo: program.amp.model as string,
  efectos: Object.fromEntries(PEDAL_SLOTS.map((s) => [s, program[s].enabled ? program[s].type : null])) as Record<PedalSlot, string | null>,
});
/** Nombre de archivo a partir de un nombre escrito por la persona. */
const idDe = (nombre: string, hay: Set<string>, base = 'tono'): string => {
  const limpio = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '') || base;
  let id = limpio;
  for (let n = 2; hay.has(id); n++) id = `${limpio}-${n}`;
  return id;
};
const conNombre = (v: string, que: string): string => { const n = v.trim().slice(0, 60); if (!n) throw new Aviso(`Ponle un nombre al ${que}.`); return n; };
/** Punto de partida para crear a mano: ampli limpio, ajustes al medio y nada encendido. No trae volumen. */
const DESDE_CERO: PartialProgram = {
  amp: { model: 'ORIGINAL_CL', noiseReduction: 3, gain: 3, treble: 5, middle: 5, bass: 5, presence: 2, resonance: 5, brightCap: false, lowCut: false, midBoost: false, tubeBias: 'OFF', ampClass: 'A' },
  ...Object.fromEntries(PEDAL_SLOTS.map((s) => { const t = PEDALS[s].types[0]!; return [s, { type: t.id, enabled: false, params: Object.fromEntries(Object.entries(t.params).map(([k, f]) => [k, k === 'mix' && s === 'reverb' ? 3 : f.default])) }]; })),
};
const publica = ({ id, quien, titulo, cambios, cuando, deshecho, masFuerte }: EntradaInterna): Entrada => ({ id, quien, titulo, cambios, cuando, deshecho, masFuerte });

export class Estudio extends EventEmitter {
  readonly cola = new Cola();
  readonly volumen: Volumen;
  readonly guardia: Guardia;
  readonly avisos: Avisos;
  readonly idioma: Idioma;
  private soloLectura: boolean;
  private motivo: string | null = null;
  private relectura: NodeJS.Timeout | undefined;
  private readonly service: Service;
  private vivo: { mode: string; program: Program; volumen: number } | null = null;
  private error: string | null = null;
  private tono: TonoActual | null = null;
  private historial: EntradaInterna[] = [];
  private propuestas: PropuestaInterna[] = [];
  private objetivos = new Map<string, Objetivo>();
  private movidos = new Map<string, { de: Value; a: Value }>();
  /** La conversación por voz abierta, y si la persona pidió aplicar los cambios sin preguntar. */
  private voz: { auto: boolean } | null = null;
  private bombeando = false;
  private avisado = false;
  private tonos: ReturnType<typeof resumen>[] = [];
  private efectos: Effect[] = [];
  private readonly favoritos: Favoritos;
  private readonly sonidosIA: SonidosIA;
  /** Sonido del asistente -> tono de la biblioteca que es igual. */
  private guardados = new Map<string, { id: string; name: string }>();
  private vigia: NodeJS.Timeout | undefined;

  constructor(readonly store: Store, abrir: () => Transport, private readonly ritmoMs = 60, private readonly opciones: OpcionesEstudio = {}) {
    super();
    this.originales = opciones.presets ?? cargarPresets();
    this.idioma = new Idioma(path.join(store.dataDir, 'idioma.json'));
    this.presets = traducirPresets(this.originales, this.idioma.actual);
    this.guardia = new Guardia(abrir, opciones.registro);
    this.guardia.soloLectura = this.soloLectura = opciones.real === true;
    this.avisos = opciones.avisos ?? new Avisos();
    this.favoritos = new Favoritos(path.join(store.dataDir, 'favoritos.json'));
    this.sonidosIA = new SonidosIA(path.join(store.dataDir, 'sonidos-ia.json'));
    this.guardia.bloqueado = () => this.volumen.bloqueado;
    this.guardia.alVolumen = (v) => { if (this.vivo) { this.vivo.volumen = v; this.vivo.program.amp.volume = v; this.avisar(); } };
    this.guardia.puedeSubir = (v) => !this.volumen.bloqueado && this.volumen.tope !== null && v <= this.volumen.tope;
    this.guardia.alAviso = () => { clearTimeout(this.relectura); this.relectura = setTimeout(() => void this.leer().catch(() => undefined), 200); };
    this.service = new Service(store, () => this.guardia.abrir('sonido'));
    this.volumen = new Volumen(() => this.guardia.abrir('volumen'), this.cola, (v) => { if (this.vivo) { this.vivo.volumen = v; this.vivo.program.amp.volume = v; } this.avisar(); }, ritmoMs, (live) => this.mismoPrograma(live));
  }

  async iniciar(vigilarMs = 0): Promise<void> {
    this.recargarTonos();
    // Con el ampli real apagado la app abre igual: el vigía sigue probando, y se conecta cuando aparece.
    try { await this.leer(); } catch (e) { if (!this.opciones.real || !vigilarMs || e instanceof Aviso) throw e; }
    if (vigilarMs) {
      this.vigia = setInterval(() => { if (this.cola.libre && !this.objetivos.size) void this.leer().catch(() => undefined); }, vigilarMs);
      this.vigia.unref();
    }
  }
  cerrar(): void { clearInterval(this.vigia); clearTimeout(this.relectura); this.objetivos.clear(); this.guardia.cerrar(); }

  /** La primera lectura: guarda una copia y busca si ese sonido ya está en la biblioteca. */
  private presentar(live: LiveState): void {
    if (this.opciones.real) this.store.saveSnapshot('al-conectar', live.mode, live.data);
    const p = live.program;
    const t = this.store.listTones().find((x) => diferencias(x.program, p).length === 0);
    this.tono = { id: t?.id ?? null, name: t?.name ?? (p.name || 'Sin nombre'), program: p };
  }

  /** Lee el ampli. Si alguien movió una perilla física, queda anotado. */
  leer(): Promise<LiveState> {
    return this.cola.hacer(async () => {
      try {
        const traba = this.opciones.impedimento?.();
        if (traba) { this.pausar(traba); if (!this.vivo) throw new Aviso(traba); }
        const antes = this.vivo?.program;
        const live = await this.conAmp((amp) => amp.readLive());
        if (antes) for (const c of diferencias(antes, live.program)) this.anotarMovido(c.ruta, c.de, c.a);
        const igual = !this.error && antes && this.vivo!.volumen === live.program.amp.volume && !diferencias(antes, live.program).length;
        const volvio = this.error !== null;
        const otro = this.vivo !== null && this.vivo.mode !== live.mode;
        this.fijar(live);
        this.error = null;
        if (!antes) this.presentar(live);
        if (volvio || otro) this.pausar(volvio ? (antes ? 'El ampli se volvió a conectar.' : 'El ampli se conectó.') : 'El ampli cambió de programa.', this.vivo!.volumen);
        // Sin ese aviso, los cambios se activan solos tras cada lectura nueva.
        if (this.soloLectura && !traba && !this.avisos.mostrar('activar')) this.habilitar();
        if (!igual) this.avisar();
        return live;
      } catch (e) {
        if (!(e instanceof Aviso)) this.desconectar((e as Error).message);
        throw e;
      }
    });
  }

  estado() {
    const v = this.vivo;
    const pendientes = Object.fromEntries([...this.objetivos].map(([r, o]) => [r, o.valor]));
    return {
      conexion: { modo: this.opciones.real ? 'ampli' as const : 'simulador' as const, ok: !!v && !this.error, error: this.error, soloLectura: this.soloLectura, motivo: this.motivo, programa: v?.mode ?? null, puerto: this.opciones.conexion?.enUso ?? null },
      programa: v?.program ?? null, objetivos: pendientes,
      tono: this.tono && v ? { id: this.tono.id, preset: this.tono.preset ?? null, nombre: this.tono.name, notas: this.notasActuales(), modificado: diferencias(this.tono.program, v.program).length > 0 } : null,
      volumen: { actual: v?.volumen ?? null, tope: this.volumen.tope, paso: PASO, pasoTope: PASO_TOPE, subiendo: this.volumen.subiendo, bloqueado: this.volumen.bloqueado },
      historial: this.historial.slice(-12).reverse().map(publica),
      puedeDeshacer: this.historial.some((e) => !e.deshecho),
      propuestas: this.propuestas.filter((p) => p.estado === 'pendiente').map(({ id, titulo, cambios, motivos, estado }): Propuesta => ({ id, titulo, cambios, motivos, estado })),
      sonidosIA: this.sonidosIA.todos().filter((x) => !this.propuestas.some((p) => p.turno === x.id && p.estado === 'pendiente'))
        .map((x) => ({ id: x.id, nombre: x.nombre, guardado: this.guardados.get(x.id)?.name ?? null, puesto: !!v && !diferencias(x.program, v.program).length })),
      tonos: this.tonos.map((t) => ({ ...t, favorito: this.favoritos.tiene('tono', t.id) })),
      presetsFavoritos: this.favoritos.lista('preset'),
      efectos: this.efectos.map((x) => ({ id: x.id, name: x.name, slot: x.slot, type: x.type, favorito: this.favoritos.tiene('efecto', x.id), puesto: !!v && this.esElMismo(x, v.program) })),
      avisos: this.avisos.todos(),
      idioma: this.idioma.elegido,
    };
  }

  copias() {
    return this.store.listSnapshots().slice(-30).reverse().map((id) => {
      const s = this.store.getSnapshot(id);
      return { id, cuando: s.takenAt, nombre: s.program.name || 'Sin nombre' };
    });
  }

  // ---- Lo que hace la persona -------------------------------------------------------------

  /** Solo la persona, desde la página, y en cada arranque. */
  async activarCambios(): Promise<void> {
    await this.leer();
    const traba = this.opciones.impedimento?.();
    if (traba) throw new Aviso(traba);
    this.habilitar();
  }
  /** Qué puertos hay. Con `probar`, además intenta conectar si hace falta. */
  async puertos(probar = false) {
    const c = this.conexion();
    if (probar && !this.estado().conexion.ok) await this.leer().catch(() => undefined);
    return { elegido: c.elegido, automatico: c.automatico(), puertos: c.puertos() };
  }
  /** Solo la persona. Sin nombre, vuelve a buscarlo solo. Un puerto que no contesta como un Valvetronix no se usa. */
  async elegirPuerto(texto: string | null): Promise<void> {
    const c = this.conexion();
    await this.cola.hacer(async () => {
      const traba = this.opciones.impedimento?.();
      if (traba) throw new Aviso(traba);
      const conectado = this.estado().conexion.ok;
      let puerto: string | null = null;
      if (texto !== null) {
        const hay = c.buscar(texto);
        if (!hay.length) throw new Aviso('No hay ningún puerto con ese nombre. Enciende el ampli y vuelve a buscar.');
        if (hay.length > 1) throw new Aviso('Hay varios puertos con ese nombre. Escríbelo completo o elígelo de la lista.');
        puerto = hay[0]!;
        if (!(conectado && c.enUso === puerto) && !await c.comprobar(puerto).catch(() => false)) throw new Aviso(`«${puerto}» no contestó como un Valvetronix. No cambié nada.`);
      }
      c.guardar(puerto);
      if (!conectado || c.enUso !== (puerto ?? c.automatico())) this.desconectar('Cambiando de puerto.');
      else this.avisar();
    });
    if (!this.estado().conexion.ok) await this.leer();
  }
  private conexion(): Conexion {
    if (!this.opciones.conexion) throw new Aviso('Estás usando el simulador: no hay ningún ampli que buscar.');
    return this.opciones.conexion;
  }
  ponerAviso(aviso: NombreAviso, mostrar: boolean): void {
    this.avisos.poner(aviso, mostrar);
    this.avisar();
    if (aviso === 'activar' && this.soloLectura) void this.leer().catch(() => undefined);
  }
  ponerIdioma(idioma: string): void {
    this.idioma.poner(idioma);
    this.presets = traducirPresets(this.originales, idioma);
    const x = this.presets.find((p) => p.id === this.tono?.preset);
    if (x) this.tono = { ...this.tono!, name: x.nombre };
    this.avisar();
  }
  bloquearVolumen(si: boolean): void {
    if (!si) this.escribible();
    this.volumen.bloquear(si);
    this.avisar();
  }

  async ajustar(ruta: string, valor: Value, confirmado = false): Promise<void> {
    if (ruta === 'amp.volume') throw new Aviso('El volumen no se mueve por aquí. Usa los botones de volumen.');
    this.escribible();
    const p = this.listo().program;
    const f = campo(p, ruta);
    if (f && typeof valor === 'number' && f.kind !== 'bool' && f.kind !== 'choice') {
      const meta = this.normal(ruta, valor);
      this.confirmar(confirmado, motivosDe(p, completeProgram(changeFor(ruta, meta), p)), 'sueltos');
      this.objetivos.set(ruta, { valor: meta, quien: 'persona', clave: ruta, titulo: nombreDe(ruta) });
      this.avisar();
      void this.bombear();
      return;
    }
    if (!f && !['type', 'enabled'].includes(ruta.split('.')[1] ?? '') && ruta !== 'amp.model') throw new Aviso(`No existe el control "${ruta.slice(0, 40)}".`);
    this.confirmar(confirmado, motivosDe(p, completeProgram(changeFor(ruta, valor), p)), ruta === 'amp.model' ? 'tonos' : 'sueltos');
    this.objetivos.clear();
    await this.enviar(() => this.aplicar(changeFor(ruta, valor), 'persona', nombreDe(ruta)));
  }

  async cargarTono(id: string, confirmado = false, soltar = false): Promise<void> {
    this.escribible();
    this.store.getTone(id);
    this.cuidar(soltar);
    this.confirmar(confirmado, motivosDe(this.listo().program, this.store.getTone(id).program), 'tonos', true);
    this.objetivos.clear();
    await this.enviar(async () => {
      const tono = this.store.getTone(id);
      const r = await this.poner(toneBytes(tono), 'antes-de-probar');
      this.anotar('persona', `preset «${tono.name}»`, r.snapshotId, r.program, `tono-${randomUUID()}`);
      this.fijarPrograma(r.program);
      this.tono = { id, name: tono.name, program: r.program };
      this.movidos.clear();
      this.fallos(r);
    });
    this.avisar();
  }

  async deshacer(confirmado = false): Promise<void> {
    this.escribible();
    this.confirmar(confirmado, motivosDe(this.listo().program, this.ultima().antes), 'sueltos');
    this.objetivos.clear();
    await this.enviar(async () => {
      const e = this.ultima();
      const r = await this.poner(toneBytes(this.store.getSnapshot(e.copia)), 'antes-de-probar');
      for (const c of diferencias(r.antes, r.program)) this.anotarMovido(c.ruta, c.de, c.a);
      this.fijarPrograma(r.program);
      e.deshecho = true;
      this.tono = e.tonoAntes;
      this.fallos(r);
    });
    this.avisar();
  }

  async restaurar(copia: string, confirmado = false, soltar = false): Promise<void> {
    this.escribible();
    this.store.getSnapshot(copia);
    this.cuidar(soltar);
    this.confirmar(confirmado, motivosDe(this.listo().program, this.store.getSnapshot(copia).program), 'tonos', true);
    this.objetivos.clear();
    await this.enviar(async () => {
      const r = await this.poner(toneBytes(this.store.getSnapshot(copia)), 'antes-de-probar');
      this.anotar('persona', 'Volver a una copia', r.snapshotId, r.program, `copia-${randomUUID()}`);
      this.fijarPrograma(r.program);
      this.tono = { id: null, name: r.program.name || 'Copia anterior', program: r.program };
      this.fallos(r);
    });
    this.avisar();
  }

  /** Un sonido propio, hecho a mano. Queda sin guardar hasta que la persona lo guarde. Sin `desdeCero`, parte de lo que suena y no toca el ampli. */
  async crearSonido(nombre: string, desdeCero: boolean, detalles: Detalles = {}, confirmado = false, soltar = false): Promise<void> {
    const name = conNombre(nombre, 'sonido');
    if (desdeCero) {
      this.escribible();
      const p = this.listo().program;
      this.cuidar(soltar);
      this.confirmar(confirmado, motivosDe(p, completeProgram(DESDE_CERO, p)), 'tonos', true);
      this.objetivos.clear();
    }
    await this.cola.hacer(async () => {
      if (desdeCero) await this.vigilado(this.aplicar(DESDE_CERO, 'persona', `sonido «${name}»`));
      this.tono = { id: null, name, program: this.listo().program, nuevo: true, notas: notasDe(detalles) };
      this.movidos.clear();
    });
    this.avisar();
  }
  /** Cambia el nombre de lo que suena cuando todavía no es un tono guardado. */
  nombrarActual(nombre: string, detalles: Detalles = {}): void {
    if (!this.tono || this.tono.id) throw new Aviso('Ese sonido ya está guardado. Cambia su nombre en la biblioteca.');
    this.tono = { id: null, name: conNombre(nombre, 'sonido'), program: this.tono.program, nuevo: true, notas: { ...this.notasActuales(), ...notasDe(detalles) } };
    this.avisar();
  }

  /** Guarda el sonido actual con un nombre nuevo. Nunca reemplaza otro tono. */
  async guardarTono(meta: { nombre: string } & Detalles): Promise<{ id: string; nombre: string }> {
    const nombre = conNombre(meta.nombre, 'preset');
    let id = '';
    await this.cola.hacer(async () => {
      id = idDe(nombre, new Set(this.store.listTones().map((t) => t.id)));
      await this.service.saveTone({ ...SIN_NOTAS, ...this.notasActuales(), ...notasDe(meta), id, name: nombre }, { live: true });
      this.tono = { id, name: nombre, program: this.listo().program };
      this.recargarTonos();
    });
    this.avisar();
    return { id, nombre };
  }

  /** Lo que ya se sabe del sonido actual. Una copia lo hereda, salvo lo que la persona cambie. */
  private notasActuales(): ToneNotes {
    const t = this.tono, x = t?.preset ? this.presets.find((p) => p.id === t.preset) : undefined, propio = t?.id ? this.tonos.find((p) => p.id === t.id) : undefined;
    if (x) return { artist: x.artista, song: x.cancion, style: x.estilo, guitar: x.guitarra, comments: x.descripcion };
    if (propio) return { artist: propio.artist, song: propio.song, style: propio.style, guitar: propio.guitar, comments: propio.comments };
    return t?.notas ?? {};
  }

  /** Pone el sonido actual en un tono que ya existe. La versión anterior queda en la papelera. */
  async actualizarTono(id: string): Promise<{ nombre: string }> {
    const { name } = this.store.getTone(id);
    await this.cola.hacer(async () => {
      const live = await this.conAmp((amp) => amp.readLive());
      this.fijar(live);
      this.store.updateTone(id, live.data);
      this.tono = { id, name, program: live.program };
    });
    this.recargarTonos();
    this.avisar();
    return { nombre: name };
  }

  // Efectos sueltos: un pedal con sus ajustes, sin el resto del sonido.
  private esElMismo(x: Effect, p: Program): boolean {
    const e = p[x.slot];
    return e.enabled && e.type === x.type && Object.keys(e.params).every((k) => e.params[k] === this.parcheDe(x)[x.slot]!.params![k]);
  }
  /** Solo los ajustes que ese tipo tiene. Los que falten quedan en su valor inicial. */
  private parcheDe(x: Effect): PartialProgram {
    const campos = PEDALS[x.slot].types.find((t) => t.id === x.type)!.params;
    return { [x.slot]: { type: x.type, enabled: true, params: Object.fromEntries(Object.entries(campos).map(([k, f]) => [k, x.params?.[k] ?? f.default])) } };
  }
  guardarEfecto(slot: string, nombre: string): { id: string; nombre: string } {
    if (!PEDAL_SLOTS.includes(slot as PedalSlot)) throw new Aviso('Ese efecto no existe.');
    const s = slot as PedalSlot, n = conNombre(nombre, 'efecto'), e = this.listo().program[s];
    const id = idDe(n, new Set(this.store.listEffects().map((x) => x.id)), 'efecto');
    this.store.saveEffect({ id, name: n, slot: s, type: e.type, params: { ...e.params } });
    this.recargarTonos();
    this.avisar();
    return { id, nombre: n };
  }
  async cargarEfecto(id: string, confirmado = false): Promise<void> {
    this.escribible();
    const x = this.store.getEffect(id), parche = this.parcheDe(x), p = this.listo().program;
    this.confirmar(confirmado, motivosDe(p, completeProgram(parche, p)), 'sueltos');
    this.objetivos.clear();
    await this.enviar(() => this.aplicar(parche, 'persona', `efecto «${x.name}»`));
  }
  iaCargarEfecto(turno: TurnoIA, id: string): Promise<ResultadoIA> {
    const x = this.store.getEffect(id);
    return this.iaCambiar(turno, this.parcheDe(x), `Efecto «${x.name}»`);
  }

  // Presets: sonidos que vienen con la app. No traen volumen, y nadie los cambia ni los borra.
  private readonly originales: readonly Preset[];
  presets: readonly Preset[];
  private preset(id: string): Preset {
    const x = this.presets.find((p) => p.id === id);
    if (!x) throw new Aviso('Ese preset no existe.');
    return x;
  }
  async cargarPreset(id: string, confirmado = false, soltar = false): Promise<void> {
    this.escribible();
    const x = this.preset(id), parche = sinVolumen(x.program), p = this.listo().program;
    this.cuidar(soltar);
    this.confirmar(confirmado, motivosDe(p, completeProgram(parche, p)), 'tonos', true);
    this.objetivos.clear();
    await this.enviar(async () => {
      await this.aplicar(parche, 'persona', `preset «${x.nombre}»`);
      this.tono = { id: null, preset: id, name: x.nombre, program: this.listo().program };
      this.movidos.clear();
    });
    this.avisar();
  }
  /** Una copia propia, que sí se puede cambiar. El volumen que guarda es el de ahora; cargarla no lo usa. */
  guardarPreset(id: string): { id: string; nombre: string } {
    const x = this.preset(id), p = this.listo().program;
    const nuevo = idDe(x.nombre, new Set(this.store.listTones().map((t) => t.id)));
    this.store.saveTone({ id: nuevo, name: x.nombre, song: x.cancion, artist: x.artista, style: x.estilo, guitar: x.guitarra, comments: x.descripcion }, encodeProgram(completeProgram(sinVolumen(x.program), p)));
    this.recargarTonos();
    this.avisar();
    return { id: nuevo, nombre: x.nombre };
  }
  // Lo que preparó el asistente en cada respuesta, aunque ya suene otra cosa.
  private sonidoIA(id: string): SonidoIA {
    const x = this.sonidosIA.buscar(id);
    if (!x) throw new Aviso('Ese sonido ya no está disponible.');
    return x;
  }
  private recordarSonidoIA(turno: string, nombre: string, program: Program): void {
    this.sonidosIA.poner({ id: turno, nombre: nombre.slice(0, 60), program });
    this.compararSonidosIA();
  }
  private compararSonidosIA(): void {
    const hay = this.sonidosIA.todos().length ? this.store.listTones() : [];
    this.guardados = new Map(this.sonidosIA.todos().flatMap((x) => { const t = hay.find((y) => !diferencias(y.program, x.program).length); return t ? [[x.id, { id: t.id, name: t.name }] as const] : []; }));
  }
  /** Lo guarda sin ponerlo en el ampli. El volumen que guarda es el de ahora; cargarlo no lo usa. */
  guardarSonidoIA(id: string, nombre: string, detalles: Detalles = {}): { id: string; nombre: string } {
    const x = this.sonidoIA(id), n = conNombre(nombre, 'preset'), p = this.listo().program;
    const nuevo = idDe(n, new Set(this.store.listTones().map((t) => t.id)));
    this.store.saveTone({ ...SIN_NOTAS, ...notasDe(detalles), id: nuevo, name: n }, encodeProgram(completeProgram(sinVolumen(x.program), p)));
    if (!this.objetivos.size && !diferencias(x.program, p).length) this.tono = { id: nuevo, name: n, program: p };
    this.recargarTonos();
    this.avisar();
    return { id: nuevo, nombre: n };
  }
  async ponerSonidoIA(id: string, confirmado = false, soltar = false): Promise<void> {
    this.escribible();
    const x = this.sonidoIA(id), parche = sinVolumen(x.program), p = this.listo().program;
    this.cuidar(soltar);
    this.confirmar(confirmado, motivosDe(p, completeProgram(parche, p)), 'tonos', true);
    this.objetivos.clear();
    await this.enviar(async () => {
      await this.aplicar(parche, 'persona', `sonido «${x.nombre}»`);
      const t = this.guardados.get(id);
      this.tono = deIA({ id: t?.id ?? '', name: t?.name ?? x.nombre }, this.listo().program);
      this.movidos.clear();
    });
    this.avisar();
  }
  buscarPresets(q: string) {
    const limpio = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const palabras = limpio(q).split(/\s+/).filter(Boolean);
    return this.presets.filter((x, i) => { const es = this.originales[i]!, en = limpio(`${x.nombre} ${x.artista} ${x.cancion} ${x.estilo} ${x.descripcion} ${es.nombre} ${es.descripcion}`); return palabras.every((w) => en.includes(w)); });
  }
  iaCargarPreset(turno: TurnoIA, id: string): Promise<ResultadoIA> {
    const x = this.preset(id);
    return this.iaCambiar(turno, x.program, `Preset «${x.nombre}»`, { id: '', name: x.nombre, preset: id });
  }

  // Orden de la biblioteca: solo la persona.
  marcarFavorito(clase: Clase | 'preset', id: string, si: boolean): void {
    if (clase === 'preset') this.preset(id); else if (clase === 'tono') this.store.getTone(id); else this.store.getEffect(id);
    this.favoritos.poner(clase, id, si);
    this.avisar();
  }
  renombrar(clase: Clase, id: string, nombre: string, detalles: Detalles = {}): void {
    const n = conNombre(nombre, clase === 'tono' ? 'preset' : clase);
    this.store.rename(clase === 'tono' ? 'tone' : 'effect', id, n, notasDe(detalles));
    if (clase === 'tono' && this.tono?.id === id) this.tono = { ...this.tono, name: n };
    this.recargarTonos();
    this.avisar();
  }
  /** Lo mueve a la papelera del PC. Devuelve la llave para recuperarlo. */
  borrar(clase: Clase, id: string): { llave: string } {
    const llave = this.store.trash(clase === 'tono' ? 'tone' : 'effect', id);
    if (clase === 'tono' && this.tono?.id === id) this.tono = { ...this.tono, id: null };
    this.recargarTonos();
    this.avisar();
    return { llave };
  }
  recuperar(clase: Clase, id: string, llave: string): void {
    this.store.untrash(clase === 'tono' ? 'tone' : 'effect', id, llave);
    this.recargarTonos();
    this.avisar();
  }
  /** Copia al PC los 8 programas del ampli. Solo los lee. Los que ya están iguales en la biblioteca no se repiten. */
  async traerDelAmpli(): Promise<{ nuevos: string[]; repetidos: number }> {
    const nuevos: string[] = [];
    let repetidos = 0;
    await this.vigilado(this.cola.hacer(async () => {
      const hay = this.store.listTones();
      const ids = new Set(hay.map((t) => t.id)), datos = new Set(hay.map((t) => toHex(toneBytes(t))));
      const leidos = await this.conAmp(async (amp) => { const out: Uint8Array[] = []; for (const s of SLOTS) out.push(await amp.readSlot(s)); return out; });
      leidos.forEach((d, i) => {
        if (datos.has(toHex(d))) { repetidos++; return; }
        const slot = SLOTS[i]!, name = decodeProgram(d).name.trim() || `Programa ${slot}`, id = idDe(`${name} ${slot}`, ids);
        this.store.saveTone({ id, name, song: '', guitar: '', comments: `Copiado del programa ${slot} del ampli.` }, d);
        ids.add(id); datos.add(toHex(d)); nuevos.push(name);
      });
    }));
    this.recargarTonos();
    this.avisar();
    return { nuevos, repetidos };
  }

  /** Detiene también las perillas que venían subiendo. */
  bajarVolumen(cuanto: number): Promise<number> { this.objetivos.clear(); return this.vigilado(this.volumen.bajar(cuanto)); }
  async subirVolumen(): Promise<number> { this.escribible(); return this.vigilado(this.volumen.subir()); }
  fijarTope(a: number, desde: number, confirmado: boolean): void { this.volumen.fijarTope(a, desde, confirmado); this.avisar(); }

  /** `null` al terminar la conversación por voz. Solo la persona dice si los cambios se aplican solos. */
  conversar(auto: boolean | null): void { this.voz = auto === null ? null : { auto }; }
  /** Lo pidió hablando y dijo que se aplique solo: nada vuelve a preguntar. Si se perdiera algo sin guardar, antes se guarda. */
  private sinPreguntar(turno: TurnoIA): boolean { return !!turno.voz && !turno.sinPersona && this.voz?.auto === true; }

  /** La tarjeta de la propuesta ya es el aviso: tocar «Probar», o decirlo, lo confirma. */
  async aceptarPropuesta(id: string, soltar = false): Promise<void> {
    this.escribible();
    const prop = this.pendiente(id);
    if (prop.tono) this.cuidar(soltar);
    prop.estado = 'probada';
    this.objetivos.clear();
    try {
      await this.enviar(async () => {
        const ahora = this.listo().program;
        const meta = decodeProgram(encodeProgram(completeProgram(prop.parche, ahora)));
        const cambios = diferencias(ahora, meta);
        const clave = `propuesta-${id}`;
        this.recordarSonidoIA(prop.turno, prop.tono?.name ?? this.tono?.name ?? prop.titulo, meta);
        if (!prop.tono && cambios.every((c) => typeof c.a === 'number')) {
          for (const c of cambios) this.objetivos.set(c.ruta, { valor: c.a as number, quien: 'ia', clave, titulo: prop.titulo });
          void this.bombear();
          return;
        }
        await this.aplicar(prop.parche, 'ia', prop.titulo, clave);
        if (prop.tono) this.tono = deIA(prop.tono, this.listo().program);
      });
    } catch (e) { prop.estado = 'pendiente'; throw e; } finally { this.avisar(); }
  }
  descartarPropuesta(id: string): void { this.pendiente(id).estado = 'descartada'; this.avisar(); }

  // ---- Lo que puede hacer la IA -----------------------------------------------------------

  /** Aplica el cambio, salvo que pueda sonar más fuerte: entonces queda como propuesta para la persona. */
  async iaCambiar(turno: TurnoIA, parche: PartialProgram, titulo: string, tono: TonoIA | null = null): Promise<ResultadoIA> {
    const copia = tono && this.sinPreguntar(turno) ? await this.conservar() : null;
    const r = await this.iaCambiarAhora(turno, parche, titulo, tono);
    const nota = [copia && `Lo que sonaba tenía cambios sin guardar y quedó como el preset «${copia}».`, r.nota].filter(Boolean).join(' ');
    return { ...r, ...(nota ? { nota } : {}), ...(r.aplicado && this.tono ? { preset: { nombre: this.tono.name, nuevo: !!tono && !tono.id && !tono.preset } } : {}) };
  }
  /** Guarda como preset propio lo que se perdería al poner otro sonido. Lo que hizo la IA ya queda en el chat, listo para guardar. */
  private async conservar(): Promise<string | null> {
    for (let i = 0; i < 200 && this.objetivos.size; i++) await espera(this.ritmoMs);
    if (!this.sinGuardar() || this.sonidosIA.todos().some((x) => !diferencias(x.program, this.listo().program).length)) return null;
    const base = this.tono!.name.slice(0, 50), usados = new Set(this.store.listTones().map((t) => t.name));
    let nombre = base;
    for (let n = 2; usados.has(nombre) || (n === 2 && !this.tono!.nuevo); n++) nombre = `${base} (${n})`;
    await this.guardarTono({ nombre });
    this.emit('aviso', `Tenía cambios sin guardar. Los guardé en tus presets como «${nombre}».`);
    return nombre;
  }
  private async iaCambiarAhora(turno: TurnoIA, parche: PartialProgram, titulo: string, tono: TonoIA | null): Promise<ResultadoIA> {
    const r = await this.iaPreparar(turno, parche, titulo, tono);
    // En una conversación por voz manda lo que eligió al empezarla; si no, el aviso.
    if (!r.esperandoPersona || turno.sinPersona || (turno.voz ? !this.sinPreguntar(turno) : this.avisos.mostrar('ia'))) return r;
    // Se aplica de una vez, y se espera a que las perillas lleguen.
    const p = this.propuestas.find((x) => x.turno === turno.id && x.estado === 'pendiente');
    const solo = this.sinPreguntar(turno);
    if (!p || (!solo && p.tono && this.sinGuardar())) return r;
    await this.aceptarPropuesta(p.id, solo);
    for (let i = 0; i < 200 && this.objetivos.size; i++) await espera(this.ritmoMs);
    return { ...r, aplicado: true, esperandoPersona: false };
  }
  private iaPreparar(turno: TurnoIA, parche: PartialProgram, titulo: string, tono: TonoIA | null): Promise<ResultadoIA> {
    const traeVolumen = parche.amp?.volume !== undefined;
    parche = sinVolumen(parche);
    return this.enviar(async () => {
      this.escribible();
      const ahora = this.listo().program;
      const abierta = this.propuestas.find((p) => p.turno === turno.id && p.estado === 'pendiente');
      const total = abierta ? unir(abierta.parche, parche) : parche;
      const meta = decodeProgram(encodeProgram(completeProgram(total, ahora)));
      const cambios = diferencias(ahora, meta);
      const motivos = puedeSonarMasFuerte(ahora, meta);
      // Otro sonido reemplazaría ajustes sin guardar: decide la persona, al tocar «Probar».
      const pierde = !!(tono ?? abierta?.tono) && this.sinGuardar() && !this.sinPreguntar(turno);
      const notas = [...(traeVolumen ? ['El volumen no se tocó: solo lo mueve la persona.'] : []), ...(pierde ? [`«${this.tono!.name}» tiene algo sin guardar. Al tocar Probar, la app le preguntará a la persona si quiere guardarlos.`] : [])];
      const nota = notas.length ? { nota: notas.join(' ') } : {};
      if (!cambios.length) return { aplicado: false, esperandoPersona: false, cambios: [], nota: `El sonido ya está así.${traeVolumen ? ` ${notas[0]}` : ''}` };
      this.recordarSonidoIA(turno.id, (tono ?? abierta?.tono ?? this.tono)?.name ?? titulo, meta);
      if (abierta || motivos.length || pierde || turno.sinPersona) {
        const datos = { titulo: titulo.slice(0, 80), cambios, motivos: motivos.map(nombreDe), parche: total, tono: tono ?? abierta?.tono ?? null };
        if (abierta) Object.assign(abierta, datos);
        else {
          for (const p of this.propuestas) if (p.estado === 'pendiente') p.estado = 'descartada';
          this.propuestas = [...this.propuestas.slice(-10), { id: randomUUID(), turno: turno.id, estado: 'pendiente', ...datos }];
        }
        this.avisar();
        return { aplicado: false, esperandoPersona: true, cambios: cambios.map((c) => c.texto), ...nota };
      }
      await this.aplicar(parche, 'ia', titulo.slice(0, 80), `ia-${turno.id}`);
      if (tono) this.tono = deIA(tono, this.listo().program);
      this.avisar();
      return { aplicado: true, esperandoPersona: false, cambios: cambios.map((c) => c.texto), ...nota };
    });
  }

  iaAjustar(turno: TurnoIA, ruta: string, valor: Value): Promise<ResultadoIA> {
    if (ruta === 'amp.volume') return Promise.reject(new Aviso('El volumen solo lo mueve la persona, con los botones de la página. No se cambió nada.'));
    return this.iaCambiar(turno, changeFor(ruta, valor), `${nombreDe(ruta)}: ${textoValor(ruta, valor)}`);
  }

  iaCargarTono(turno: TurnoIA, id: string): Promise<ResultadoIA> {
    const t = this.store.getTone(id);
    return this.iaCambiar(turno, t.program, `Preset «${t.name}»`, { id, name: t.name });
  }

  async iaDeshacer(turno: TurnoIA): Promise<ResultadoIA> {
    const e = this.ultima();
    const antes = this.listo().program;
    if (turno.sinPersona || (!this.sinPreguntar(turno) && puedeSonarMasFuerte(antes, e.antes).length)) return this.iaCambiar(turno, e.antes, `Deshacer: ${e.titulo}`.slice(0, 80), e.tonoAntes ? { id: e.tonoAntes.id ?? '', name: e.tonoAntes.name } : null);
    await this.deshacer(true);
    this.sonidosIA.quitar(turno.id);
    return { aplicado: true, esperandoPersona: false, cambios: diferencias(antes, this.listo().program).map((c) => c.texto) };
  }

  paraIA() {
    const p = this.listo().program;
    return {
      tono: this.estado().tono, sonido: p, volumen: { actual: this.vivo!.volumen, bloqueado: this.volumen.bloqueado, nota: 'Solo lo mueve la persona, y solo ella quita o pone el bloqueo. Que no esté bloqueado no te permite nada.' },
      ...(this.soloLectura ? { soloLectura: SOLO_LECTURA } : {}),
      movidoPorLaPersona: [...this.movidos].map(([r, m]) => `${nombreDe(r)}: ${textoValor(r, m.de)} → ${textoValor(r, m.a)}`),
      propuestaEsperando: this.propuestas.filter((x) => x.estado === 'pendiente').map((x) => x.titulo),
      puedeDeshacer: this.historial.some((e) => !e.deshecho),
    };
  }
  olvidarMovidos(): void { this.movidos.clear(); }

  // ---- Interno ----------------------------------------------------------------------------

  private escribible(): void { if (this.soloLectura) throw new Aviso(SOLO_LECTURA); }
  /** `entero` pregunta aunque no haya motivos a la vista: es un sonido completo. */
  private confirmar(confirmado: boolean, motivos: string[], aviso: NombreAviso, entero = false): void {
    if (this.opciones.real && !confirmado && this.avisos.mostrar(aviso) && (entero || motivos.length)) throw new PideConfirmar(motivos, aviso);
  }
  /** El sonido se perdería, entero o en parte, al cambiar a otro. */
  private sinGuardar(): boolean {
    return !!this.tono && !!this.vivo && this.avisos.mostrar('guardar') && (!!this.tono.nuevo || this.objetivos.size > 0 || diferencias(this.tono.program, this.vivo.program).length > 0);
  }
  private cuidar(soltar: boolean): void {
    if (!soltar && this.sinGuardar()) throw new PideGuardar(this.tono!.name, this.tono!.id, !!this.tono!.nuevo);
  }
  private habilitar(): void {
    this.guardia.soloLectura = this.soloLectura = false;
    this.motivo = null;
    this.avisar();
  }
  /** Nada de lo que estaba en camino se envía después. */
  private pausar(motivo: string, volumen: number | null = null): void {
    this.objetivos.clear();
    this.volumen.reiniciar(volumen);
    if (this.opciones.real) { this.guardia.soloLectura = this.soloLectura = true; this.motivo = motivo; this.cola.vaciar(new Aviso(`${motivo} Se detuvo lo que estaba pendiente.`)); }
    if (!this.error && !this.avisos.mostrar('activar')) this.guardia.alAviso();
    this.avisar();
  }
  private desconectar(mensaje: string): void {
    this.guardia.cerrar();
    if (this.error === mensaje) return;
    this.error = mensaje;
    this.pausar('Se perdió la conexión con el ampli.');
    this.cola.vaciar(new Aviso('Se perdió la conexión con el ampli. No se envió.'));
  }
  private async vigilado<T>(trabajo: Promise<T>): Promise<T> {
    try { return await trabajo; } catch (e) { if (this.guardia.perdida) this.desconectar((e as Error).message); throw e; }
  }
  /** Un cambio de sonido: en la cola, y con la conexión vigilada. */
  private enviar<T>(trabajo: () => Promise<T>): Promise<T> {
    return this.cola.hacer(() => this.vigilado((async () => { this.escribible(); return await trabajo(); })()));
  }
  private mismoPrograma(live: LiveState): void {
    if (!this.vivo || live.mode === this.vivo.mode) return;
    this.fijar(live);
    this.pausar('El ampli cambió de programa.', this.vivo.volumen);
    throw new Aviso('El ampli cambió de programa. No se envió nada.');
  }
  /**
   * Todo sonido completo pasa por aquí. Lleva el volumen recién leído; si alguien mueve algo en el ampli
   * después de esa lectura, no se envía: se espera y se lee otra vez. Al final se comprueba, sin corregir.
   */
  private async poner(meta: Uint8Array | ((live: LiveState) => Uint8Array), razon: string) {
    let copia: string | null = null;
    for (let intento = 0; ; intento++) {
      await this.guardia.calma();
      this.escribible();
      try {
        return await this.conAmp(async (amp) => {
          const live = await amp.readLive();
          this.mismoPrograma(live);
          this.fijar(live);
          const datos = typeof meta === 'function' ? meta(live) : meta;
          const antes = live.program;
          copia ??= this.store.saveSnapshot(razon, live.mode, live.data).id;
          const desde = Date.now();
          const r = await amp.applyLive(datos);
          const { valor, cuando } = this.guardia.volumenAvisado;
          const esperado = cuando >= desde ? valor : antes.amp.volume;
          if (r.volume !== esperado) this.emit('aviso', `Revisa el volumen en el ampli: quedó en ${textoValor('amp.volume', r.volume)}. La app no lo corrige.`);
          return { ...r, antes, snapshotId: copia };
        });
      } catch (e) { if (!(e instanceof LecturaVieja) || intento >= 5) throw e; }
    }
  }

  private listo() {
    if (!this.vivo) throw new Aviso('Todavía no hay conexión con el ampli.');
    return this.vivo;
  }
  private pendiente(id: string): PropuestaInterna {
    const p = this.propuestas.find((x) => x.id === id && x.estado === 'pendiente');
    if (!p) throw new Aviso('Esa propuesta ya no está disponible.');
    return p;
  }
  private ultima(): EntradaInterna {
    const e = this.historial.filter((x) => !x.deshecho).at(-1);
    if (!e) throw new Aviso('No hay nada que deshacer.');
    return e;
  }
  private recargarTonos(): void { this.tonos = this.store.listTones().map(resumen); this.efectos = this.store.listEffects(); this.compararSonidosIA(); }
  private async conAmp<T>(trabajo: (amp: Amp) => Promise<T>): Promise<T> {
    const amp = new Amp(this.guardia.abrir('sonido'), { few: POCOS });
    try { return await trabajo(amp); } finally { amp.close(); }
  }
  private fijar(live: LiveState): void {
    this.vivo = { mode: live.mode, program: live.program, volumen: live.program.amp.volume as number };
    this.volumen.iniciar(this.vivo.volumen);
  }
  private fijarPrograma(program: Program): void { this.fijar({ mode: this.vivo?.mode ?? '', data: new Uint8Array(), program }); }

  /** El valor tal como lo guardaría el ampli. Lanza un error si está fuera de rango. */
  private normal(ruta: string, valor: Value): number {
    return valorEn(decodeProgram(encodeProgram(completeProgram(changeFor(ruta, valor), this.listo().program))), ruta) as number;
  }

  /** Dentro de la cola: copia, envía el sonido completo en un mensaje y anota. Amp conserva el volumen. */
  private async aplicar(parche: PartialProgram, quien: Quien, titulo: string, clave = `${quien}-${randomUUID()}`): Promise<void> {
    await this.guardia.calma();
    const live = await this.conAmp((amp) => amp.readLive());
    this.mismoPrograma(live);
    this.fijar(live);
    const datos = (l: LiveState) => encodeProgram(completeProgram(sinVolumen(parche), l.program), l.data);
    if (toHex(datos(live)) === toHex(live.data)) return;
    const r = await this.poner(datos, 'antes-de-ajustar');
    this.anotar(quien, titulo, r.snapshotId, r.program, clave);
    if (quien === 'persona') for (const c of diferencias(r.antes, r.program)) this.anotarMovido(c.ruta, c.de, c.a);
    this.fijarPrograma(r.program);
    this.fallos(r);
    this.avisar();
  }

  private fallos(r: { mismatches: { path: string }[]; rejected: string[] }): void {
    if (r.mismatches.length || r.rejected.length) this.emit('aviso', `El ampli no aceptó todo: ${r.mismatches.map((m) => nombreDe(m.path)).join(', ') || 'revisa el sonido'}.`);
  }

  /** Une en una entrada los cambios seguidos de una misma perilla o de un mismo turno de la IA. */
  private anotar(quien: Quien, titulo: string, copia: string, despues: Program, clave: string): void {
    const ultima = this.historial.at(-1);
    const antes = this.store.getSnapshot(copia).program;
    if (ultima && ultima.clave === clave && !ultima.deshecho) {
      ultima.cambios = diferencias(ultima.antes, despues);
      ultima.masFuerte = motivosDe(ultima.antes, despues);
      ultima.titulo = ultima.titulo === titulo ? titulo : 'Varios ajustes';
      ultima.tocado = Date.now();
      return;
    }
    this.historial = [...this.historial.slice(-49), {
      id: randomUUID(), quien, titulo, copia, antes, clave, cambios: diferencias(antes, despues), masFuerte: motivosDe(antes, despues),
      cuando: new Date().toISOString(), deshecho: false, tonoAntes: this.tono, tocado: Date.now(),
    }];
  }
  private anotarMovido(ruta: string, de: Value, a: Value): void {
    const previo = this.movidos.get(ruta);
    if (previo?.de === a) this.movidos.delete(ruta);
    else this.movidos.set(ruta, { de: previo?.de ?? de, a });
  }

  /** Lleva cada perilla a su objetivo. Lo que puede sonar más fuerte sube de a poco. */
  private async bombear(): Promise<void> {
    if (this.bombeando) return;
    this.bombeando = true;
    try {
      while (this.objetivos.size) {
        for (const ruta of [...this.objetivos.keys()]) {
          try { await this.enviar(() => this.paso(ruta)); } catch (e) {
            this.objetivos.delete(ruta);
            this.emit('aviso', (e as Error).message);
          }
        }
        this.avisar();
        if (this.objetivos.size) await espera(this.ritmoMs);
      }
    } finally { this.bombeando = false; }
  }

  private async paso(ruta: string): Promise<void> {
    if (!this.objetivos.has(ruta)) return;
    await this.conAmp(async (amp) => {
      const live = await amp.readLive();
      this.mismoPrograma(live);
      const o = this.objetivos.get(ruta);
      const actual = valorEn(live.program, ruta);
      if (!o || typeof actual !== 'number' || actual === o.valor) { if (this.objetivos.get(ruta) === o) this.objetivos.delete(ruta); return this.fijar(live); }
      const hacia = (v: number) => encodeProgram(completeProgram(changeFor(ruta, v), live.program), live.data);
      let datos = hacia(o.valor);
      if (puedeSonarMasFuerte(live.program, decodeProgram(datos)).length && o.valor > actual + ESCALON) datos = hacia(Math.round((actual + ESCALON) * 10) / 10);
      const ultima = this.historial.at(-1);
      const mismoGesto = ultima?.clave === o.clave && !ultima.deshecho && (o.clave !== ruta || Date.now() - ultima.tocado < GESTO_MS);
      const copia = mismoGesto ? ultima.copia : this.store.saveSnapshot('antes-de-ajustar', live.mode, live.data).id;
      const r = await amp.adjust(ruta, datos);
      this.fijar(live);
      if (!mismoGesto && ultima?.clave === o.clave) ultima.clave = `${ultima.clave}-cerrado`;
      this.anotar(o.quien, o.titulo, copia, r.program, o.clave);
      this.fijarPrograma(r.program);
      if (o.quien === 'persona') this.anotarMovido(ruta, actual, valorEn(r.program, ruta)!);
      if (r.mismatches.length || r.rejected.length) { this.objetivos.delete(ruta); this.fallos(r); } else if (valorEn(r.program, ruta) === o.valor && this.objetivos.get(ruta)?.valor === o.valor) this.objetivos.delete(ruta);
    });
  }

  /** Junta los avisos seguidos en uno, para no saturar las pantallas. */
  avisar(): void {
    if (this.avisado) return;
    this.avisado = true;
    setTimeout(() => { this.avisado = false; this.emit('estado'); }, 30);
  }
}
