// Los textos de la app están escritos en español. Un idioma es una lista «español -> traducción» (idiomas/<id>.json).
// En las claves, {0} es algo que no se traduce (un nombre, un número); {0t}, un texto de la app que sí; {0l}, varios separados por coma.
const rellenar = (texto, args) => texto.replace(/\{(\d)\}/g, (_, i) => args[i] ?? '');
const minuscula = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** `textos` nulo: el idioma original. `coma`: el separador decimal. `alFaltar` recibe lo que no tiene traducción. */
export function crearTraductor(textos, coma = ',', alFaltar = () => undefined) {
  if (!textos) return { t: (texto, ...args) => rellenar(texto, args), tr: (texto) => texto };
  const tiene = (k) => Object.hasOwn(textos, k);
  const moldes = Object.entries(textos).filter(([k]) => /\{\d[tl]?\}/.test(k)).map(([k, v]) => {
    const huecos = [];
    const patron = k.split(/(\{\d[tl]?\})/).map((p) => {
      const h = /^\{(\d)([tl]?)\}$/.exec(p);
      if (!h) return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      huecos.push(h);
      return '(.+?)';
    }).join('');
    return { re: new RegExp(`^${patron}$`, 's'), huecos, v, largo: k.replace(/\{\d[tl]?\}/g, '').length };
  }).sort((a, b) => b.largo - a.largo);

  function buscar(texto) {
    if (tiene(texto)) return textos[texto];
    const n = /^(-?\d+)(?:,(\d+))?( ms| por segundo)?$/.exec(texto);
    if (n) return `${n[1]}${n[2] ? coma + n[2] : ''}${n[3] ? textos[n[3].trim()] ? ` ${textos[n[3].trim()]}` : n[3] : ''}`;
    if (texto.includes(' → ')) { const p = texto.split(' → '); return p.map((x) => buscar(x) ?? x).join(' → '); }
    // «Pedal 1: empuje», «Ganancia: 5,5 → 6»
    const [control, ...resto] = texto.split(': ');
    if (resto.length && tiene(control)) return [textos[control], ...resto.map((x) => { const y = mayuscula(x); return buscar(x) ?? (y !== x && tiene(y) ? minuscula(textos[y]) : x); })].join(': ');
    for (const { re, huecos, v } of moldes) {
      const m = re.exec(texto);
      if (!m) continue;
      const args = [];
      huecos.forEach(([, i, modo], j) => { const x = m[j + 1]; args[i] = modo === 't' ? tr(x) : modo === 'l' ? x.split(', ').map(tr).join(', ') : x; });
      return rellenar(v, args);
    }
    return null;
  }
  /** Un texto que llega hecho del servidor. Lo que no reconoce queda igual: puede ser de la persona o del asistente. */
  function tr(texto) {
    if (!texto) return texto;
    const r = buscar(texto);
    if (r === null) alFaltar(texto);
    return r ?? texto;
  }
  /** Un texto escrito en la página. */
  const t = (texto, ...args) => {
    if (!tiene(texto)) alFaltar(texto);
    return rellenar(tiene(texto) ? textos[texto] : texto, args);
  };
  return { t, tr };
}
