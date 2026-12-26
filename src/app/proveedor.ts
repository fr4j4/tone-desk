/** Lo mínimo que debe cumplir un programa de IA para usarse en la app. */
export type Fallo = 'sin-programa' | 'sin-sesion' | 'limite' | 'tiempo' | 'cancelado' | 'otro';

export interface Pedido {
  mensaje: string;
  instrucciones: string;
  /** Conversación anterior, si la hay. */
  sesion: string | null;
  /** Puerta privada a las herramientas. El secreto solo vale durante este turno. */
  mcp: { url: string; secreto: string };
  herramientas: readonly string[];
  signal: AbortSignal;
}
export type Suceso = { tipo: 'texto'; texto: string } | { tipo: 'herramienta'; nombre: string };
export interface Resultado { sesion: string | null; texto: string; fallo?: Fallo; detalle?: string }
export interface Disponible { ok: boolean; fallo?: Fallo; mensaje?: string }

export interface Proveedor {
  readonly nombre: string;
  disponible(): Promise<Disponible>;
  /** Nunca lanza: los problemas llegan en `fallo`. */
  responder(pedido: Pedido, alSuceder: (s: Suceso) => void): Promise<Resultado>;
}
