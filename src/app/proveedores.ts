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
import type { Disponible, Pedido, Proveedor, Resultado, Suceso } from './proveedor.js';

/** Los programas oficiales, con el instalador que publica cada uno: code.claude.com/docs/en/setup y antigravity.google/docs/getting-started */
export const PROGRAMAS: Record<string, { comando: string; orden: string; guia: string; entrar: string }> = {
  'claude-code': { comando: 'claude', orden: 'curl -fsSL https://claude.ai/install.sh | bash', guia: 'https://code.claude.com/docs/en/setup', entrar: 'claude auth login' },
  antigravity: { comando: 'agy', orden: 'curl -fsSL https://antigravity.google/cli/install.sh | bash', guia: 'https://antigravity.google/docs/getting-started/', entrar: 'agy login' },
};
const SIN_INSTALAR = 'No se pudo instalar. Prueba con la orden en una terminal, o mira la guía.';

export class Proveedores implements Proveedor {
  private actual: Proveedor;
  private instalando = false;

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
  get web(): boolean { return this.actual.web; }
  disponible(): Promise<Disponible> { return this.actual.disponible(); }
  responder(p: Pedido, alSuceder: (s: Suceso) => void): Promise<Resultado> { return this.actual.responder(p, alSuceder); }

  vista() {
    return { ...this.config.vista(), modelosClaude: MODELOS_CLAUDE, puedeInstalar: process.platform === 'linux' || process.platform === 'darwin',
      programas: Object.fromEntries(Object.entries(this.programas).map(([id, x]) => [id, { ...x, instalado: buscarPrograma(x.comando) !== null }])) };
  }
  elegir(v: Ajustes): void { this.config.guardar(this.config.completar(v)); this.actual = this.crear(this.config.actual()); }
  olvidarClave(id: string): void { this.config.olvidarClave(id); this.actual = this.crear(this.config.actual()); }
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
