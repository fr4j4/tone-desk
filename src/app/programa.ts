/** Lo común a los programas oficiales de IA: buscarlos, con qué entorno corren, leer su salida y detenerlos. */
import { spawn, type ChildProcess } from 'node:child_process';
import { accessSync, constants, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { Fallo } from './proveedor.js';

/** Lista cerrada: lo que no está aquí no llega al programa, en particular las API keys. */
const ENTORNO = ['HOME', 'USER', 'LOGNAME', 'PATH', 'SHELL', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME',
  'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'CLAUDE_CONFIG_DIR', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS',
  // Lo que la persona haya decidido no enviar.
  'DISABLE_TELEMETRY', 'DISABLE_ERROR_REPORTING', 'DISABLE_AUTOUPDATER', 'DO_NOT_TRACK', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC'];

export const entornoBase = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => Object.fromEntries(ENTORNO.filter((k) => env[k] !== undefined).map((k) => [k, env[k]]));

export function buscarPrograma(nombre: string, env: NodeJS.ProcessEnv = process.env): string | null {
  for (const dir of [...(env.PATH ?? '').split(path.delimiter), path.join(homedir(), '.local/bin')]) {
    if (!path.isAbsolute(dir)) continue;
    try { const f = path.join(dir, nombre); accessSync(f, constants.X_OK); return realpathSync(f); } catch { /* sigue buscando */ }
  }
  return null;
}

function matar(hijo: ChildProcess): void {
  const senal = (s: NodeJS.Signals) => { try { process.kill(-hijo.pid!, s); } catch { /* ya terminó */ } };
  if (hijo.pid === undefined || hijo.exitCode !== null) return;
  senal('SIGTERM');
  setTimeout(() => { if (hijo.exitCode === null && hijo.signalCode === null) senal('SIGKILL'); }, 2000).unref();
}

/** Una consulta corta, como el estado de la sesión. `codigo` nulo: no arrancó o no terminó a tiempo. */
export function consultar(programa: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<{ codigo: number | null; salida: string }> {
  return new Promise((resolve) => {
    let salida = '';
    const hijo = spawn(programa, args, { cwd, env, stdio: ['ignore', 'pipe', 'ignore'], detached: true });
    const reloj = setTimeout(() => matar(hijo), 15000);
    hijo.stdout.on('data', (d: Buffer) => { salida += d; });
    hijo.on('error', () => { clearTimeout(reloj); resolve({ codigo: null, salida: '' }); });
    hijo.on('close', (codigo) => { clearTimeout(reloj); resolve({ codigo, salida }); });
  });
}

export type Parar = (fallo: Fallo, detalle?: string) => void;
/** Un turno: entrega el mensaje por la entrada y lee un JSON por línea. `parar` termina el programa y conserva el primer motivo. */
export function correr(
  programa: string, args: string[], o: { cwd: string; env: NodeJS.ProcessEnv; entrada: string; limiteMs: number; signal: AbortSignal },
  alLeer: (m: any, parar: Parar) => void,
): Promise<{ codigo: number | null; errores: string; fallo?: Fallo; detalle?: string }> {
  return new Promise((resolve) => {
    const hijo = spawn(programa, args, { cwd: o.cwd, env: o.env, stdio: ['pipe', 'pipe', 'pipe'], detached: true });
    let resto = '', errores = '', fallo: Fallo | undefined, detalle: string | undefined;
    const parar: Parar = (f, d) => { if (!fallo) { fallo = f; detalle = d; } matar(hijo); };
    const cancelar = () => parar('cancelado');
    const reloj = setTimeout(() => parar('tiempo'), o.limiteMs);
    o.signal.addEventListener('abort', cancelar, { once: true });
    if (o.signal.aborted) cancelar();
    const linea = (l: string) => {
      let m: unknown;
      try { m = JSON.parse(l); } catch { return; }
      if (m && typeof m === 'object') alLeer(m, parar);
    };
    hijo.stdout.setEncoding('utf8').on('data', (d: string) => {
      const partes = (resto + d).split('\n');
      resto = partes.pop()!;
      for (const l of partes) if (l.trim()) linea(l);
    });
    hijo.stderr.setEncoding('utf8').on('data', (d: string) => { errores = (errores + d).slice(-4000); });
    hijo.stdin.on('error', () => undefined);
    hijo.stdin.end(o.entrada);
    const cerrar = () => { clearTimeout(reloj); o.signal.removeEventListener('abort', cancelar); };
    hijo.on('error', (e) => { cerrar(); resolve({ codigo: null, errores, fallo: 'otro', detalle: e.message }); });
    hijo.on('close', (codigo) => {
      cerrar();
      if (resto.trim()) linea(resto);
      resolve({ codigo, errores, ...(fallo ? { fallo } : {}), ...(detalle ? { detalle } : {}) });
    });
  });
}
