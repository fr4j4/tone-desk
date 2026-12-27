/**
 * Conversación por voz: el micrófono queda abierto y cada frase va al asistente.
 * La página manda el audio sin parar. Si deja de llegar, la conversación termina, y con ella el permiso de aplicar cambios.
 */
import { randomUUID } from 'node:crypto';
import type { Asistente } from './asistente.js';
import type { Dictado, Escucha } from './dictado.js';
import { Aviso, type Estudio, PideGuardar } from './estudio.js';

const SIN_AUDIO_MS = 6000, SIN_HABLAR_MS = 10 * 60_000;
const SIN_GUARDAR = 'Hay un sonido sin guardar. Toca Probar en la pantalla para decidir qué hacer con él.';
const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Frases enteras, para que un «sí» dentro de otra cosa no confirme nada. */
const SI = /^((si|dale|ok|okay|bueno|yes|yeah|sure) )?(pruebalo|pruebala|aplicalo|aplicala|hazlo|ponlo|dale|try it|apply it|do it|go ahead)$|^(si|yes)$/;
const NO = /^((no|nope) )?(ahora no|descartalo|dejalo asi|no lo apliques|not now|discard it|leave it)$|^no$/;
const FIN = /^(termina(r)?|cierra|cerrar|fin de) (la )?conversacion$|^(end|stop) (the )?conversation$/;
const MULETILLA = /^((e+h*|a+h*|m+|u+h*m*|o+h*|hm+|mhm|yeah|ok|okay|bueno|ya) ?)+$/;

/** Qué hacer con lo que se oyó. Lo dudoso se descarta: el micrófono también oye la guitarra. */
export function entender(texto: string): 'nada' | 'si' | 'no' | 'fin' | 'pedido' {
  const t = llano(texto);
  if (t.length < 2 || /[^\p{Script=Latin}\p{N}\s]/u.test(t)) return 'nada';
  if (SI.test(t)) return 'si';
  if (NO.test(t)) return 'no';
  if (FIN.test(t)) return 'fin';
  return MULETILLA.test(t) ? 'nada' : 'pedido';
}

export class Conversacion {
  private abierta: { id: string; auto: boolean; escucha: Escucha; hablando: boolean; /** Lo que va de la frase, para mostrarlo. */ va: string; /** La propuesta que se veía cuando empezó a hablar. */ propuesta: string | null; ultima: number; reloj: NodeJS.Timeout } | null = null;

  constructor(private readonly estudio: Estudio, private readonly asistente: Asistente, private readonly dictado: Dictado, private readonly sinAudioMs = SIN_AUDIO_MS) {}

  estado() { const c = this.abierta; return c ? { id: c.id, auto: c.auto, hablando: c.hablando, va: c.va } : null; }

  async empezar(auto: boolean, frecuencia: number): Promise<{ id: string }> {
    if (this.abierta) throw new Aviso('Ya hay una conversación por voz abierta.');
    if (!this.asistente.estado().disponible) throw new Aviso('El asistente no está listo. Revísalo en Configuración.');
    const id = randomUUID();
    const escucha = await this.dictado.escuchar(frecuencia, (s) => {
      if (this.abierta?.id !== id) return;
      if (s.tipo === 'fin') return this.terminar('El dictado se detuvo, y la conversación terminó.');
      if (s.tipo === 'hablando') {
        if (s.si && !this.abierta.hablando) this.abierta.propuesta = this.estudio.estado().propuestas[0]?.id ?? null;
        this.abierta.hablando = s.si;
        return this.estudio.avisar();
      }
      const va = s.tipo === 'parcial' && entender(s.texto) !== 'nada' ? s.texto : '';
      if (va !== this.abierta.va) { this.abierta.va = va; this.estudio.avisar(); }
      if (s.tipo === 'frase') void this.oir(s.texto);
    });
    if (this.abierta) { escucha.cerrar(); throw new Aviso('Ya hay una conversación por voz abierta.'); }
    this.abierta = { id, auto, escucha, hablando: false, va: '', propuesta: null, ultima: Date.now(), reloj: this.plazo() };
    console.log(`Conversación por voz: empezó, ${auto ? 'aplica los cambios sola' : 'pregunta antes de cambiar'}.`);
    this.estudio.conversar(auto);
    this.estudio.avisar();
    return { id };
  }
  private plazo(): NodeJS.Timeout { return setTimeout(() => this.terminar('Dejó de llegar el sonido del micrófono y la conversación terminó. Puedes empezar otra.'), this.sinAudioMs); }

  audio(id: string, trozo: Int16Array): void {
    const c = this.abierta;
    if (c?.id !== id) throw new Aviso('La conversación por voz terminó.');
    clearTimeout(c.reloj);
    c.reloj = this.plazo();
    if (Date.now() - c.ultima > SIN_HABLAR_MS) return this.terminar('Terminé la conversación por voz: pasaron 10 minutos sin que hablaras.');
    c.escucha.dar(trozo);
  }
  aplicarSolo(auto: boolean): void {
    if (!this.abierta) throw new Aviso('La conversación por voz terminó.');
    this.abierta.auto = auto;
    this.estudio.conversar(auto);
    this.estudio.avisar();
  }
  terminar(motivo?: string): void {
    const c = this.abierta;
    if (!c) return;
    this.abierta = null;
    clearTimeout(c.reloj);
    // Sin lo que se dijo: solo para saber por qué se cortó.
    console.log(`Conversación por voz: terminó. ${motivo ?? 'La cerró la persona.'}`);
    this.estudio.conversar(null);
    c.escucha.cerrar();
    if (motivo) this.estudio.emit('aviso', motivo);
    this.estudio.avisar();
  }

  private async oir(texto: string): Promise<void> {
    const c = this.abierta!, que = entender(texto);
    if (que === 'nada') return;
    c.ultima = Date.now();
    if (que === 'fin') return this.terminar();
    const { propuesta } = c;
    c.propuesta = null;
    try {
      const sigue = propuesta !== null && this.estudio.estado().propuestas.some((p) => p.id === propuesta);
      if (que === 'si' && sigue) return await this.estudio.aceptarPropuesta(propuesta);
      if (que === 'no' && sigue) return this.estudio.descartarPropuesta(propuesta);
      this.asistente.enviar(texto, true);
    } catch (e) { this.estudio.emit('aviso', e instanceof PideGuardar ? SIN_GUARDAR : (e as Error).message); }
  }
}
