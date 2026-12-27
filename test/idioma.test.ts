import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { catalogo, diferencias } from '../src/app/etiquetas.js';
import { IDIOMAS, traducirPagina } from '../src/app/idioma.js';
import { cargarPresets } from '../src/presets.js';
import { completeProgram } from '../src/program.js';
import { PROJECT_DIR } from '../src/store.js';

const leer = (...p: string[]) => readFileSync(path.join(PROJECT_DIR, ...p), 'utf8');
type Traductor = { t: (x: string, ...a: unknown[]) => string; tr: (x: string) => string };
const { crearTraductor } = await import(pathToFileURL(path.join(PROJECT_DIR, 'web', 'traducir.js')).href) as { crearTraductor: (textos: object | null, coma?: string, alFaltar?: (x: string) => void) => Traductor };
const otros = [...IDIOMAS].filter(([id]) => id !== 'es');

/** Mensajes que solo lee el modelo, que recibe español. */
const PARA_IA = /^(El volumen solo lo mueve la persona|Aquí ya no puedes|Ya abriste|Ese hilo|No tienes|Ya hay|Espera)/;

for (const [id, { textos }] of otros) {
  test(`idioma ${id}: no falta ningún texto de la página, los controles ni los avisos`, () => {
    const faltan = new Set<string>();
    const { t, tr } = crearTraductor(textos, '.', (x) => faltan.add(x));
    const web = readdirSync(path.join(PROJECT_DIR, 'web')).filter((f) => f.endsWith('.js')).map((f) => leer('web', f)).join('\n');
    for (const [, x] of web.matchAll(/\b_\('((?:[^'\\]|\\.)*)'/g)) t(x!);
    for (const [, x] of leer('web', 'equipo.js').matchAll(/^  \['([^']+)', \[/gm)) t(x!);
    for (const [, x] of /HACEN = \{(.*?)\}/s.exec(web)![1]!.matchAll(/'([^']+)'/g)) t(x!);
    for (const [, x] of /const CORTO = \{(.*?)\}/s.exec(web)![1]!.matchAll(/: '([^']+)'/g)) t(x!);
    for (const f of ['index.html', 'entrar.html']) {
      const html = leer('web', f);
      for (const [, x] of html.matchAll(/>([^<>]*\p{L}{2}[^<>]*)</gu)) t(x!.trim());
      for (const [, , x] of html.matchAll(/ (aria-label|title|placeholder)="([^"]+)"/g)) t(x!);
    }
    const c = catalogo();
    for (const m of c.modelos) if (/ canal | limpio /.test(m.nombre)) tr(m.nombre);
    const uno = (x: { nombre: string; ayuda: string }) => { t(x.nombre); t(x.ayuda); };
    Object.values(c.amp).forEach(uno);
    for (const { nombre, tipos } of Object.values(c.efectos)) { t(nombre); for (const x of tipos) { uno(x); Object.values(x.params).forEach(uno); } }
    for (const x of new Set(cargarPresets().map((p) => p.estilo))) t(x);
    // Lo que el servidor le dice a la persona.
    const ts = ['app/estudio.ts', 'app/volumen.ts', 'app/guardia.ts', 'app/servidor.ts', 'app/asistente.ts', 'app/claude.ts', 'app/antigravity.ts', 'app/ia-config.ts', 'app/proveedor-api.ts', 'app/proveedores.ts', 'app/dictado.ts', 'app/conversacion.ts', 'candado.ts', 'transport.ts'].map((f) => leer('src', f)).join('\n');
    for (const [, x] of ts.matchAll(/(?:Aviso|Error|ErrorVolumen|Prohibido|Rechazo|pausar)\((?:\d+, )?'([^']+)'/g)) if (!PARA_IA.test(x!)) tr(x!);
    for (const [, x] of ts.matchAll(/(?:Aviso|ErrorVolumen|'aviso', )\(?`([^`]+)`/g)) if (!/^Ponle|^Aquí/.test(x!)) tr(x!.replace(/\$\{[^`]*?\}(?=[ ".)?])/g, '7'));
    for (const [, x] of ts.matchAll(/^  '?[\w-]+'?: '([A-ZÑ][^']+\.)',$/gm)) tr(x!);
    for (const [, x] of /const HACIENDO.*?\n\};/s.exec(ts)![0].matchAll(/: '([^']+)'/g)) tr(x!);
    for (const [, x] of ts.matchAll(/^const SIN_\w+ = '([^']+)'/gm)) tr(x!);
    assert.deepEqual([...faltan], []);
    assert.ok(Object.entries(textos).every(([k, v]) => v.trim() && [...k.matchAll(/\{(\d)/g)].every(([, n]) => v.includes(`{${n}}`) || /^(Falta|No existe|Ya existe)/.test(k))), 'los huecos se conservan');
  });
}

test('idioma en: los textos armados en el servidor se entienden, y los nombres de la persona no se tocan', () => {
  const { tr } = crearTraductor(IDIOMAS.get('en')!.textos, '.');
  const casos: Record<string, string> = {
    'Ganancia: 5,5 → 6': 'Gain: 5.5 → 6', 'Pedal 1: empuje': 'Pedal 1: drive', 'Pedal 2: tiempo: 300 ms → 420 ms': 'Pedal 2: time: 300 ms → 420 ms',
    'Reverb: apagado → encendido': 'Reverb: off → on', 'Pedal 2: velocidad: 0,5 por segundo → 2 por segundo': 'Pedal 2: speed: 0.5 per second → 2 per second',
    'Tipo de ampli: Marshall 1959, canal Treble → Marshall JCM800': 'Amp type: Marshall 1959, Treble channel → Marshall JCM800',
    'Pedal 1: tipo: Fuzz → Solo británico': 'Pedal 1: type: Fuzz → British lead', 'preset «Graves y Medios»': 'preset “Graves y Medios”',
    'El ampli no aceptó todo: Ganancia, Pedal 1: empuje.': 'The amp did not accept everything: Gain, Pedal 1: drive.',
    'El ampli cambió de programa. Se detuvo lo que estaba pendiente.': 'The amp switched programs. Pending changes were stopped.',
    'Mi solo épico': 'Mi solo épico',
  };
  for (const [es, en] of Object.entries(casos)) assert.equal(tr(es), en);
  // Cualquier diferencia entre dos presets se lee en inglés.
  const p = cargarPresets().map((x) => completeProgram(x.program));
  const quedan = p.slice(1).flatMap((x, i) => diferencias(p[i]!, x)).map((c) => tr(c.texto)).filter((x) => /[áéíóúñ]|\b(canal|de|sí|tipo|nivel)\b/.test(x));
  assert.deepEqual([...new Set(quedan)], []);
});

test('página: sale traducida, con el mismo esqueleto', () => {
  const es = leer('web', 'index.html'), en = traducirPagina(es, 'en');
  const esqueleto = (h: string) => h.replace(/>[^<]*</g, '><').replace(/(aria-label|title|placeholder|lang)="[^"]*"/g, '$1');
  assert.equal(esqueleto(en), esqueleto(es));
  assert.equal(traducirPagina(es, 'es'), es);
});
