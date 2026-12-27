# tone-desk

[English](README.md) · Español

Un controlador para el ampli VOX Valvetronix VT40X (VT20X y VT100X sin probar), desde Linux por USB. Ajústalo desde una página en el PC o el teléfono, carga 238 presets y crea y guarda los tuyos. Un [asistente de IA](#el-asistente) opcional también puede proponer cambios.

![La app, con el simulador](docs/capturas/es/escritorio.png)

Puedes probar todo sin un ampli: parte con un simulador.

## Antes de conectar un ampli

**Un cambio de tono puede sonar mucho más fuerte de golpe.** Baja POWER LEVEL al mínimo antes de conectar, cargar un preset o cambiar de programa, y después súbelo de a poco. El volumen viene bloqueado, pero el programa no mide el sonido, y elegir un programa en el ampli carga el volumen que tenga guardado.

## Instalar

Necesitas [Node.js](https://nodejs.org) 20 o posterior y Git.

```sh
git clone https://github.com/fr4j4/tone-desk.git
cd tone-desk
npm ci
npm run app
```

Abre <http://127.0.0.1:4040> y elige tu idioma. En **Ajustes** (la rueda) están el idioma, el asistente y tus copias. La app se cierra con Ctrl+C.

**¿Prefieres que lo instale una IA?** Pásale esto a tu agente: *«Instala https://github.com/fr4j4/tone-desk siguiendo su AGENTS.md. Usa solo el simulador.»*

## Usar tu ampli

Solo en Linux. Cierra cualquier otro editor, baja POWER LEVEL al mínimo, enciende el ampli y conéctalo por USB. No hace falta un controlador.

```sh
mkdir -p data
npm run app -- --ampli
```

Parte en solo lectura. Para cambiar el sonido, toca **Activar cambios**. Para usarlo también desde el teléfono, agrega `--red` después de `--ampli`, solo en una red de confianza.

## El asistente

Es opcional: las perillas, los presets y la biblioteca funcionan sin él. Eliges qué IA usa en **Ajustes** (la rueda) → **Asistente**:

| Opción | Qué necesitas | Qué se ha probado |
|---|---|---|
| Claude Code (viene preseleccionado) | El programa, con tu cuenta de Claude | Usado de verdad |
| Antigravity CLI | El programa de Google, con tu cuenta de Google | Solo con un programa simulado |
| API key: Anthropic, OpenAI, Google Gemini u OpenRouter | Una key de ese servicio, que ellos cobran | Solo con un servicio simulado |
| Ollama o LM Studio | Un modelo en tu PC que sepa usar herramientas | Solo con un servicio simulado |
| Otro servicio | Una dirección compatible con OpenAI | Solo con un servicio simulado |

Una suscripción gasta de los límites de tu plan; una API key se cobra a los precios del servicio. Mira [cómo preparar cada una, qué envía y cuánto cuesta](docs/es/ia.md#elegir-la-ia).

Elijas la que elijas, no puede mover el volumen ni escribir en los programas del ampli. Antes de publicar esta app falta revisar los términos de los proveedores: los de Anthropic [no están confirmados](docs/es/licencias.md#antes-de-publicar-los-términos-del-proveedor-de-ia) y los de Google no se han revisado.

También puedes manejar el ampli desde un cliente MCP, como Claude Code: ver [AGENTS.es.md](AGENTS.es.md#servidor-mcp).

## Qué se ha probado

| | Estado |
|---|---|
| VT40X en Linux (CachyOS): leer, cambiar en vivo, cargar y restaurar sonidos | Probado en un ampli real |
| La app con el ampli real | La ganancia y cargar sonidos completos; el resto, solo con el simulador |
| Guardar en los programas del ampli (A1 a B4), disponible solo por MCP | **Solo con el simulador** |
| Presets | Validados, **sin comprobar de oído** |
| VT20X y VT100X | Sin probar. VOX documenta el mismo protocolo |
| Otras distribuciones de Linux | Sin probar |
| Windows y macOS | Sin probar. El ampli real no funciona ahí |

## Tus datos

Tus presets y copias quedan en `data/` (`data-simulador/` con el simulador). Git ignora ambas carpetas, así que **haz tu propio respaldo**.

## Documentación

- [La app y su asistente](docs/es/app.md)
- [Cómo usa la IA](docs/es/ia.md): qué se envía, cuánto cuesta y cómo usarla sin IA
- [Los presets y sus fuentes](docs/es/presets.md)
- [El ampli](docs/es/ampli.md) y [su protocolo MIDI](docs/es/protocolo.md)
- [Diseño y seguridad](docs/es/diseno.md)
- [Ideas](docs/es/ideas.md)
- [Fuentes](docs/es/fuentes.md) y [revisión de licencias](docs/es/licencias.md)

## Licencia

Todavía no tiene, así que no se ha dado permiso para reutilizar el código. Los avisos de terceros están en [NOTICES.md](NOTICES.md).

Proyecto independiente, sin relación con VOX, KORG, Anthropic, Google, OpenAI ni los artistas que nombran los presets, y sin su aval. Los nombres y marcas son de sus dueños, y solo describen compatibilidad o a qué se parece un sonido.
