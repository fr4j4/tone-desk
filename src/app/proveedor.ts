/** Lo mínimo que debe cumplir una IA para usarse en la app. */
export type Fallo = 'sin-programa' | 'sin-sesion' | 'limite' | 'tiempo' | 'cancelado' | 'sin-conversacion' | 'otro';

export interface Pedido {
  mensaje: string;
  instrucciones: string;
  /** Conversación anterior, si la hay. */
  sesion: string | null;
  /** Puerta privada a las herramientas. El secreto solo vale durante este turno. */
  mcp: { url: string; secreto: string };
  herramientas: readonly string[];
  /** Buscar y leer páginas de internet. */
  web: boolean;
  /** Topes del turno. Sin ellos, los del programa. */
  pasos?: number;
  limiteMs?: number;
  signal: AbortSignal;
}
/** Una página de internet. `leida`: se abrió; si no, solo apareció en la búsqueda. */
export interface Fuente { url: string; titulo: string; leida: boolean }
export type Suceso = { tipo: 'texto'; texto: string } | { tipo: 'herramienta'; nombre: string; detalle?: string } | { tipo: 'fuente'; fuente: Fuente };
/** `texto`: todo lo que dijo. `final`: solo su último mensaje. */
export interface Resultado { sesion: string | null; texto: string; final?: string; fallo?: Fallo; detalle?: string }
export interface Disponible { ok: boolean; fallo?: Fallo; mensaje?: string }

/** Los modelos que se pueden elegir. */
export interface Lista { ok: boolean; motivo?: string; modelos: string[] }

export interface Proveedor {
  readonly nombre: string;
  /** Qué servicio y qué modelo, si se puede elegir. */
  readonly servicio?: string;
  readonly modelo?: string;
  /** Sabe buscar y leer páginas de internet. */
  readonly web: boolean;
  disponible(): Promise<Disponible>;
  /** Nunca lanza: los problemas llegan en `fallo`. */
  responder(pedido: Pedido, alSuceder: (s: Suceso) => void): Promise<Resultado>;
}
