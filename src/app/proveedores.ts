/** La IA elegida por la persona. Cambia sin reiniciar la app. */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { ApiAnthropic } from './anthropic.js';
import { Antigravity } from './antigravity.js';
import { Claude } from './claude.js';
import { type Ajustes, type ConfigIA, MODELOS_CLAUDE, servicioDe } from './ia-config.js';
import { ApiChat, ApiResponses } from './openai.js';
import { buscarPrograma, entornoBase } from './programa.js';
import type { ProveedorApi } from './proveedor-api.js';
import type { Lista, Disponible, Pedido, Proveedor, Resultado, Suceso } from './proveedor.js';

/** Los programas oficiales, con el instalador que publica cada uno: code.claude.com/docs/en/setup y antigravity.google/docs/getting-started */
export const PROGRAMAS: Record<string, { comando: string; orden: string; guia: string; entrar: string }> = {
  'claude-code': { comando: 'claude', orden: 'curl -fsSL https://claude.ai/install.sh | bash', guia: 'https://code.claude.com/docs/en/setup', entrar: 'claude auth login' },
  antigravity: { comando: 'agy', orden: 'curl -fsSL https://antigravity.google/cli/install.sh | bash', guia: 'https://antigravity.google/docs/getting-started/', entrar: 'agy login' },
};
const LISTA_MS = 8000, LISTA_VALE_MS = 10 * 60_000;
/** Los servicios también listan modelos que no conversan: de voz, de imágenes, de búsqueda. Se pueden escribir a mano igual. */
const NO_CONVERSA = /embed|tts|whisper|dall-e|image|imagen|veo|sora|audio|speech|moderation|transcri|realtime|rerank/i;
export interface GrupoIA extends Lista { id: string; nombre: string; elegido: string }
const SIN_INSTALAR = 'No se pudo instalar. Prueba con la orden en una terminal, o mira la guía.';

export class Proveedores implements Proveedor {
  private actual: Proveedor;
  private instalando = false;
  private readonly listas = new Map<string, { hasta: number; lista: Lista }>();

  constructor(readonly config: ConfigIA, private readonly carpeta: string, private readonly programas = PROGRAMAS) { this.actual = this.crear(config.actual()); }

  private crear(a: Ajustes): Proveedor { return servicioDe(a.servicio)!.formato === 'programa' ? this.programa(a) : this.api(a); }
  private programa(a: Ajustes): Claude | Antigravity {
    return a.servicio === 'antigravity' ? new Antigravity(path.join(this.carpeta, 'agy'), { modelo: a.modelo }) : new Claude(this.carpeta, { modelo: a.modelo, conClave: a.conClave });
  }
  private api(a: Ajustes): ProveedorApi {
    const s = servicioDe(a.servicio)!;
    const [nombre, sinClave] = [s.id === 'otro' ? new URL(a.url || 'http://otro').hostname : s.nombre, s.local === true || s.id === 'otro'];
    const Clase = s.formato === 'anthropic' ? ApiAnthropic : s.formato === 'responses' ? ApiResponses : ApiChat;
    return new Clase(nombre, a, this.carpeta, sinClave);
  }

  get nombre(): string { return this.actual.nombre; }
  get servicio(): string { return this.config.elegido.id; }
  get modelo(): string { return this.config.actual().modelo; }
  get web(): boolean { return this.actual.web; }
  disponible(): Promise<Disponible> { return this.actual.disponible(); }
  responder(p: Pedido, alSuceder: (s: Suceso) => void): Promise<Resultado> { return this.actual.responder(p, alSuceder); }

  vista() {
    return { ...this.config.vista(), modelosClaude: MODELOS_CLAUDE, puedeInstalar: process.platform === 'linux' || process.platform === 'darwin',
      programas: Object.fromEntries(Object.entries(this.programas).map(([id, x]) => [id, { ...x, instalado: buscarPrograma(x.comando) !== null }])) };
  }
  elegir(v: Ajustes): void { this.usar(this.config.completar(v)); }
  /** Solo cambia el modelo, y con él el servicio, entre los que ya están listos. */
  elegirModelo(servicio: string, modelo: string): void {
    this.config.guardar(this.config.conModelo(servicio, modelo));
    this.actual = this.crear(this.config.actual());
  }
  private usar(a: Ajustes): void { this.listas.delete(a.servicio); this.config.guardar(a); this.actual = this.crear(this.config.actual()); }

  /** Los modelos de cada servicio listo. Se piden a la vez, y uno que falla no tapa a los demás. */
  async modelos(refrescar = false): Promise<GrupoIA[]> {
    const { servicio, servicios } = this.config.vista();
    const grupos = await Promise.all(servicios.map(async (s): Promise<GrupoIA | null> => {
      const listo = s.formato === 'programa' ? buscarPrograma(this.programas[s.id]!.comando) !== null : this.config.configurado(s.id);
      if (!listo && !s.local && s.id !== servicio) return null;
      const lista = await this.listar(s.id, refrescar);
      // Un programa local que no está abierto y nunca se usó no aporta nada.
      if (!lista.ok && !listo && s.id !== servicio) return null;
      return { id: s.id, nombre: s.nombre, elegido: s.modelo, ...lista };
    }));
    return grupos.filter((g) => g !== null);
  }
  private async listar(id: string, refrescar: boolean): Promise<Lista> {
    const guardada = this.listas.get(id);
    if (!refrescar && guardada && guardada.hasta > Date.now()) return guardada.lista;
    const a = this.config.conModelo(id, this.config.modeloDe(id) || 'x'), s = servicioDe(id)!;
    let lista: Lista;
    if (s.formato === 'programa') {
      const x = this.programa(a), d = await x.disponible();
      lista = d.ok ? { ok: true, modelos: x instanceof Antigravity ? ['', ...await x.modelos()] : [...MODELOS_CLAUDE] } : { ok: false, motivo: d.mensaje ?? '', modelos: [] };
    } else {
      lista = await this.api(a).lista(LISTA_MS);
      if (id !== 'otro') lista.modelos = lista.modelos.filter((m) => !NO_CONVERSA.test(m));
    }
    if (lista.ok) this.listas.set(id, { hasta: Date.now() + LISTA_VALE_MS, lista });
    return lista;
  }
  olvidarClave(id: string): void {
    this.listas.delete(id); this.config.olvidarClave(id); this.actual = this.crear(this.config.actual()); }
  /** Prueba lo escrito, sin guardarlo. */
  async probar(v: Ajustes): Promise<{ ok: boolean; mensaje: string; modelos: string[] }> {
    const a = this.config.completar(v);
    if (servicioDe(a.servicio)!.formato !== 'programa') return this.api(a).probar();
    const x = this.programa(a), d = await x.disponible();
    return { ok: d.ok, mensaje: d.mensaje ?? 'Está instalado y con una sesión iniciada.', modelos: d.ok && x instanceof Antigravity ? await x.modelos() : [] };
  }

  /** Corre el instalador oficial, solo cuando la persona lo pide. Iniciar sesión queda para el propio programa. */
  async instalar(id: string): Promise<void> {
    const programa = Object.hasOwn(this.programas, id) ? this.programas[id]! : null;
    if (!programa) throw new Error('Ese servicio no está.');
    if (this.instalando) throw new Error('Ya se está instalando. Espera a que termine.');
    this.instalando = true;
    try {
      const bien = await new Promise<boolean>((resolve) => {
        const hijo = spawn('bash', ['-c', `set -o pipefail; ${programa.orden}`], { env: entornoBase(process.env), stdio: 'ignore', timeout: 600_000 });
        hijo.on('error', () => resolve(false));
        hijo.on('close', (c) => resolve(c === 0));
      });
      if (!bien) throw new Error(SIN_INSTALAR);
    } finally { this.instalando = false; }
  }
}
