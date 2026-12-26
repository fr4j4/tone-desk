/** El centro de la app: un solo dueño del ampli, el estado que ven todas las pantallas y las reglas de la IA. */
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { Amp, type LiveState } from '../amp.js';
import { completeProgram, decodeProgram, encodeProgram, type PartialProgram, type Program } from '../program.js';
import { changeFor, louderSettings, Service } from '../service.js';
import { AMP_FIELDS, PEDALS, PEDAL_SLOTS, type FieldSpec, type PedalSlot, type Value } from '../spec.js';
import { toHex, type Store, type Tone } from '../store.js';
import type { Transport } from '../transport.js';
import { Cola } from './cola.js';
import { diferencias, nombreDe, textoValor, type Cambio } from './etiquetas.js';
import { PASO, PASO_TOPE, Volumen } from './volumen.js';

/** Error con un mensaje pensado para la persona. */
export class Aviso extends Error {}

export type Quien = 'persona' | 'ia' | 'ampli';
export interface Entrada {
  id: string; quien: Quien; titulo: string; cambios: Cambio[]; cuando: string; deshecho: boolean; masFuerte: string[];
}
interface EntradaInterna extends Entrada { copia: string; antes: Program; tonoAntes: TonoActual | null; clave: string; tocado: number }
export interface Propuesta { id: string; titulo: string; cambios: Cambio[]; motivos: string[]; estado: 'pendiente' | 'probada' | 'descartada' }
interface PropuestaInterna extends Propuesta { turno: string; parche: PartialProgram; tono: { id: string; name: string } | null }
interface TonoActual { id: string | null; name: string; program: Program }
interface Objetivo { valor: number; quien: Quien; clave: string; titulo: string }
export interface ResultadoIA { aplicado: boolean; esperandoPersona: boolean; cambios: string[]; nota?: string }

/** Escalón de las perillas que pueden sonar más fuerte. */
const ESCALON = 0.3;
const GESTO_MS = 1500;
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
const resumen = ({ id, name, song, comments, program }: Tone) => ({ id, name, song, comments, modelo: program.amp.model as string });
const publica = ({ id, quien, titulo, cambios, cuando, deshecho, masFuerte }: EntradaInterna): Entrada => ({ id, quien, titulo, cambios, cuando, deshecho, masFuerte });

export class Estudio extends EventEmitter {
  readonly cola = new Cola();
  readonly volumen: Volumen;
  private readonly service: Service;
  private vivo: { mode: string; program: Program; volumen: number } | null = null;
  private error: string | null = null;
  private tono: TonoActual | null = null;
  private historial: EntradaInterna[] = [];
  private propuestas: PropuestaInterna[] = [];
  private objetivos = new Map<string, Objetivo>();
  private movidos = new Map<string, { de: Value; a: Value }>();
  private bombeando = false;
  private avisado = false;
  private tonos: ReturnType<typeof resumen>[] = [];
  private vigia: NodeJS.Timeout | undefined;

  constructor(readonly store: Store, private readonly abrir: () => Transport, private readonly ritmoMs = 60) {
    super();
    this.service = new Service(store, abrir);
    this.volumen = new Volumen(abrir, this.cola, (v) => { if (this.vivo) { this.vivo.volumen = v; this.vivo.program.amp.volume = v; } this.avisar(); }, ritmoMs);
  }

  async iniciar(vigilarMs = 0): Promise<void> {
    this.recargarTonos();
    await this.leer();
    const p = this.vivo!.program;
    const t = this.store.listTones().find((x) => diferencias(x.program, p).length === 0);
    this.tono = { id: t?.id ?? null, name: t?.name ?? (p.name || 'Sin nombre'), program: p };
    this.avisar();
    if (vigilarMs) {
      this.vigia = setInterval(() => { if (this.cola.libre && !this.objetivos.size) void this.leer().catch(() => undefined); }, vigilarMs);
      this.vigia.unref();
    }
  }
  cerrar(): void { clearInterval(this.vigia); this.objetivos.clear(); }

  /** Lee el ampli. Si alguien movió una perilla física, queda anotado. */
  async leer(): Promise<void> {
    await this.cola.hacer(async () => {
      try {
        const antes = this.vivo?.program;
        const live = await this.conAmp((amp) => amp.readLive());
        if (antes) for (const c of diferencias(antes, live.program)) this.anotarMovido(c.ruta, c.de, c.a);
        const igual = !this.error && antes && this.vivo!.volumen === live.program.amp.volume && !diferencias(antes, live.program).length;
        this.fijar(live);
        this.error = null;
        if (!igual) this.avisar();
      } catch (e) {
        const nuevo = (e as Error).message;
        if (this.error !== nuevo) { this.error = nuevo; this.avisar(); }
        throw e;
      }
    });
  }

  estado() {
    const v = this.vivo;
    const pendientes = Object.fromEntries([...this.objetivos].map(([r, o]) => [r, o.valor]));
    return {
      conexion: { modo: 'simulador' as const, ok: !!v && !this.error, error: this.error },
      programa: v?.program ?? null, objetivos: pendientes,
      tono: this.tono && v ? { id: this.tono.id, nombre: this.tono.name, modificado: diferencias(this.tono.program, v.program).length > 0 } : null,
      volumen: { actual: v?.volumen ?? null, tope: this.volumen.tope, paso: PASO, pasoTope: PASO_TOPE, subiendo: this.volumen.subiendo },
      historial: this.historial.slice(-12).reverse().map(publica),
      puedeDeshacer: this.historial.some((e) => !e.deshecho),
      propuestas: this.propuestas.filter((p) => p.estado === 'pendiente').map(({ id, titulo, cambios, motivos, estado }): Propuesta => ({ id, titulo, cambios, motivos, estado })),
      tonos: this.tonos,
    };
  }

  copias() {
    return this.store.listSnapshots().slice(-30).reverse().map((id) => {
      const s = this.store.getSnapshot(id);
      return { id, cuando: s.takenAt, nombre: s.program.name || 'Sin nombre' };
    });
  }

  // ---- Lo que hace la persona -------------------------------------------------------------

  async ajustar(ruta: string, valor: Value): Promise<void> {
    if (ruta === 'amp.volume') throw new Aviso('El volumen no se mueve por aquí. Usa los botones de volumen.');
    const p = this.listo().program;
    const f = campo(p, ruta);
    if (f && typeof valor === 'number' && f.kind !== 'bool' && f.kind !== 'choice') {
      this.objetivos.set(ruta, { valor: this.normal(ruta, valor), quien: 'persona', clave: ruta, titulo: nombreDe(ruta) });
      this.avisar();
      void this.bombear();
      return;
    }
    if (!f && !['type', 'enabled'].includes(ruta.split('.')[1] ?? '') && ruta !== 'amp.model') throw new Aviso(`No existe el control "${ruta.slice(0, 40)}".`);
    this.objetivos.clear();
    await this.cola.hacer(() => this.aplicar(changeFor(ruta, valor), 'persona', nombreDe(ruta)));
  }

  async cargarTono(id: string): Promise<void> {
    this.objetivos.clear();
    await this.cola.hacer(async () => {
      const tono = this.store.getTone(id);
      const r = await this.service.tryTone({ toneId: id });
      this.anotar('persona', `tono «${tono.name}»`, r.snapshotId, r.program, `tono-${randomUUID()}`);
      this.fijarPrograma(r.program);
      this.tono = { id, name: tono.name, program: r.program };
      this.movidos.clear();
      this.fallos(r);
    });
    this.avisar();
  }

  async deshacer(): Promise<void> {
    this.objetivos.clear();
    await this.cola.hacer(async () => {
      const e = this.ultima();
      const r = await this.service.tryTone({ snapshotId: e.copia });
      for (const c of diferencias(this.listo().program, r.program)) this.anotarMovido(c.ruta, c.de, c.a);
      this.fijarPrograma(r.program);
      e.deshecho = true;
      this.tono = e.tonoAntes;
      this.fallos(r);
    });
    this.avisar();
  }

  async restaurar(copia: string): Promise<void> {
    this.objetivos.clear();
    await this.cola.hacer(async () => {
      const r = await this.service.tryTone({ snapshotId: copia });
      this.anotar('persona', 'Volver a una copia', r.snapshotId, r.program, `copia-${randomUUID()}`);
      this.fijarPrograma(r.program);
      this.tono = { id: null, name: r.program.name || 'Copia anterior', program: r.program };
      this.fallos(r);
    });
    this.avisar();
  }

  /** Guarda el sonido actual con un nombre nuevo. Nunca reemplaza otro tono. */
  async guardarTono(meta: { nombre: string; cancion?: string; comentarios?: string }): Promise<{ id: string; nombre: string }> {
    const nombre = meta.nombre.trim().slice(0, 60);
    if (!nombre) throw new Aviso('Ponle un nombre al tono.');
    const base = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'tono';
    let id = base;
    await this.cola.hacer(async () => {
      const hay = new Set(this.store.listTones().map((t) => t.id));
      for (let n = 2; hay.has(id); n++) id = `${base}-${n}`;
      await this.service.saveTone({ id, name: nombre, song: (meta.cancion ?? '').trim().slice(0, 80), guitar: '', comments: (meta.comentarios ?? '').trim().slice(0, 300) }, { live: true });
      this.tono = { id, name: nombre, program: this.listo().program };
      this.recargarTonos();
    });
    this.avisar();
    return { id, nombre };
  }

  /** Detiene también las perillas que venían subiendo. */
  bajarVolumen(cuanto: number): Promise<number> { this.objetivos.clear(); return this.volumen.bajar(cuanto); }
  subirVolumen(): Promise<number> { return this.volumen.subir(); }
  fijarTope(a: number, desde: number, confirmado: boolean): void { this.volumen.fijarTope(a, desde, confirmado); this.avisar(); }

  async aceptarPropuesta(id: string): Promise<void> {
    const prop = this.pendiente(id);
    prop.estado = 'probada';
    this.objetivos.clear();
    try {
      await this.cola.hacer(async () => {
        const ahora = this.listo().program;
        const meta = completeProgram(prop.parche, ahora);
        const cambios = diferencias(ahora, meta);
        const clave = `propuesta-${id}`;
        if (!prop.tono && cambios.every((c) => typeof c.a === 'number')) {
          for (const c of cambios) this.objetivos.set(c.ruta, { valor: c.a as number, quien: 'ia', clave, titulo: prop.titulo });
          void this.bombear();
          return;
        }
        await this.aplicar(prop.parche, 'ia', prop.titulo, clave);
        if (prop.tono) this.tono = { id: prop.tono.id || null, name: prop.tono.name, program: this.listo().program };
      });
    } catch (e) { prop.estado = 'pendiente'; throw e; } finally { this.avisar(); }
  }
  descartarPropuesta(id: string): void { this.pendiente(id).estado = 'descartada'; this.avisar(); }

  // ---- Lo que puede hacer la IA -----------------------------------------------------------

  /** Aplica el cambio, salvo que pueda sonar más fuerte: entonces queda como propuesta para la persona. */
  iaCambiar(turno: string, parche: PartialProgram, titulo: string, tono: { id: string; name: string } | null = null): Promise<ResultadoIA> {
    const traeVolumen = parche.amp?.volume !== undefined;
    parche = sinVolumen(parche);
    return this.cola.hacer(async () => {
      const ahora = this.listo().program;
      const abierta = this.propuestas.find((p) => p.turno === turno && p.estado === 'pendiente');
      const total = abierta ? unir(abierta.parche, parche) : parche;
      const meta = decodeProgram(encodeProgram(completeProgram(total, ahora)));
      const cambios = diferencias(ahora, meta);
      const motivos = puedeSonarMasFuerte(ahora, meta);
      const nota = traeVolumen ? { nota: 'El volumen no se tocó: solo lo mueve la persona.' } : {};
      if (!cambios.length) return { aplicado: false, esperandoPersona: false, cambios: [], nota: `El sonido ya está así.${traeVolumen ? ` ${nota.nota}` : ''}` };
      if (abierta || motivos.length) {
        const datos = { titulo: titulo.slice(0, 80), cambios, motivos: motivos.map(nombreDe), parche: total, tono: tono ?? abierta?.tono ?? null };
        if (abierta) Object.assign(abierta, datos);
        else {
          for (const p of this.propuestas) if (p.estado === 'pendiente') p.estado = 'descartada';
          this.propuestas = [...this.propuestas.slice(-10), { id: randomUUID(), turno, estado: 'pendiente', ...datos }];
        }
        this.avisar();
        return { aplicado: false, esperandoPersona: true, cambios: cambios.map((c) => c.texto), ...nota };
      }
      await this.aplicar(parche, 'ia', titulo.slice(0, 80), `ia-${turno}`);
      if (tono) this.tono = { ...tono, id: tono.id || null, program: this.listo().program };
      this.avisar();
      return { aplicado: true, esperandoPersona: false, cambios: cambios.map((c) => c.texto), ...nota };
    });
  }

  iaAjustar(turno: string, ruta: string, valor: Value): Promise<ResultadoIA> {
    if (ruta === 'amp.volume') return Promise.reject(new Aviso('El volumen solo lo mueve la persona, con los botones de la página. No se cambió nada.'));
    return this.iaCambiar(turno, changeFor(ruta, valor), `${nombreDe(ruta)}: ${textoValor(ruta, valor)}`);
  }

  iaCargarTono(turno: string, id: string): Promise<ResultadoIA> {
    const t = this.store.getTone(id);
    return this.iaCambiar(turno, t.program, `Tono «${t.name}»`, { id, name: t.name });
  }

  async iaDeshacer(turno: string): Promise<ResultadoIA> {
    const e = this.ultima();
    const antes = this.listo().program;
    if (puedeSonarMasFuerte(antes, e.antes).length) return this.iaCambiar(turno, e.antes, `Deshacer: ${e.titulo}`.slice(0, 80), e.tonoAntes ? { id: e.tonoAntes.id ?? '', name: e.tonoAntes.name } : null);
    await this.deshacer();
    return { aplicado: true, esperandoPersona: false, cambios: diferencias(antes, this.listo().program).map((c) => c.texto) };
  }

  paraIA() {
    const p = this.listo().program;
    return {
      tono: this.estado().tono, sonido: p, volumen: { actual: this.vivo!.volumen, nota: 'Solo lectura. Lo mueve la persona.' },
      movidoPorLaPersona: [...this.movidos].map(([r, m]) => `${nombreDe(r)}: ${textoValor(r, m.de)} → ${textoValor(r, m.a)}`),
      propuestaEsperando: this.propuestas.filter((x) => x.estado === 'pendiente').map((x) => x.titulo),
      puedeDeshacer: this.historial.some((e) => !e.deshecho),
    };
  }
  olvidarMovidos(): void { this.movidos.clear(); }

  // ---- Interno ----------------------------------------------------------------------------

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
  private recargarTonos(): void { this.tonos = this.store.listTones().map(resumen); }
  private async conAmp<T>(trabajo: (amp: Amp) => Promise<T>): Promise<T> {
    const amp = new Amp(this.abrir());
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
    await this.conAmp(async (amp) => {
      const live = await amp.readLive();
      const meta = completeProgram(sinVolumen(parche), live.program);
      const datos = encodeProgram(meta, live.data);
      if (toHex(datos) === toHex(live.data)) return this.fijar(live);
      const copia = this.store.saveSnapshot('antes-de-ajustar', live.mode, live.data);
      const r = await amp.applyLive(datos);
      this.fijar(live);
      this.anotar(quien, titulo, copia.id, r.program, clave);
      if (quien === 'persona') for (const c of diferencias(live.program, r.program)) this.anotarMovido(c.ruta, c.de, c.a);
      this.fijarPrograma(r.program);
      this.fallos(r);
    });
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
      ultima.masFuerte = puedeSonarMasFuerte(ultima.antes, despues).map(nombreDe);
      ultima.titulo = ultima.titulo === titulo ? titulo : 'Varios ajustes';
      ultima.tocado = Date.now();
      return;
    }
    this.historial = [...this.historial.slice(-49), {
      id: randomUUID(), quien, titulo, copia, antes, clave, cambios: diferencias(antes, despues), masFuerte: puedeSonarMasFuerte(antes, despues).map(nombreDe),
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
          try { await this.cola.hacer(() => this.paso(ruta)); } catch (e) {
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
