// El idioma de esta página. El servidor ya entrega el HTML traducido, con `lang` puesto.
import { crearTraductor } from '/traducir.js';

export const idioma = document.documentElement.lang;
export const coma = (1.5).toLocaleString(idioma).charAt(1);
/** Lo que se mostró sin traducir. Sirve para revisar un idioma nuevo. */
export const faltan = new Set();
let textos = null;
if (idioma !== 'es') try { textos = (await (await fetch(`/idiomas/${idioma}.json`)).json()).textos; } catch { /* queda en español */ }
export const { t, tr } = crearTraductor(textos, coma, (x) => faltan.add(x));
