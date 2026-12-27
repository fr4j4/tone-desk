/** Qué puerto MIDI usa la app. Lo elige la persona o, si no eligió, se busca el del ampli por su nombre. La IA no puede tocarlo. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseReply, requestMode } from '../messages.js';
import { listPorts, openMidi, PORT_NAME, type MidiLib, type Transport } from '../transport.js';

const RESPUESTA_MS = 800;

export class Conexion {
  elegido: string | null = null;
  /** El puerto abierto, para mostrarlo. */
  enUso: string | null = null;

  /** Sin archivo, o con uno dañado, se busca solo. */
  constructor(private readonly archivo: string | null = null, private readonly lib?: MidiLib) {
    if (!archivo) return;
    try {
      const v = JSON.parse(readFileSync(archivo, 'utf8')) as { puerto?: unknown };
      if (typeof v.puerto === 'string' && v.puerto.trim()) this.elegido = v.puerto;
    } catch { /* todavía no eligió, o está dañado */ }
  }

  /** Solo mira la lista: no abre ningún puerto ni envía nada. */
  puertos(): string[] { return listPorts(this.lib); }
  /** El nombre completo de lo que se eligió o se escribió a mano. Vacío: ninguno o varios. */
  buscar(texto: string): string[] {
    const todos = this.puertos(), t = texto.trim().toLowerCase();
    if (!t) return [];
    const igual = todos.filter((p) => p.toLowerCase() === t);
    return igual.length ? igual : todos.filter((p) => p.toLowerCase().includes(t));
  }
  automatico(): string | null { return this.puertos().find((p) => p.includes(PORT_NAME)) ?? null; }

  abrir(): Transport {
    this.enUso = null;
    const t = openMidi(this.lib, this.elegido ?? undefined);
    this.enUso = this.elegido ?? this.automatico();
    return t;
  }

  /**
   * Pregunta en qué modo está, una lectura con la marca y el modelo de Vox: otro aparato no la entiende,
   * y solo un Valvetronix X la contesta. Un puerto que devuelve lo mismo que recibe tampoco pasa.
   */
  async comprobar(puerto: string): Promise<boolean> {
    const t = openMidi(this.lib, puerto);
    try {
      return await new Promise<boolean>((resolve) => {
        const reloj = setTimeout(() => resolve(false), RESPUESTA_MS);
        t.onMessage((m) => { if (parseReply(m).kind === 'mode') { clearTimeout(reloj); resolve(true); } });
        t.send(requestMode());
      });
    } finally { t.close(); }
  }

  guardar(puerto: string | null): void {
    this.elegido = puerto;
    if (!this.archivo) return;
    mkdirSync(path.dirname(this.archivo), { recursive: true });
    const nuevo = `${this.archivo}.nuevo`;
    writeFileSync(nuevo, JSON.stringify({ puerto }), { mode: 0o600 });
    renameSync(nuevo, this.archivo);
  }
}
