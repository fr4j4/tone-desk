# vox-ai

[English](README.md) · Español

Maneja un ampli VOX Valvetronix VT20X, VT40X o VT100X por USB: ajústalo desde una página en el PC o el teléfono, carga 238 presets, guarda todos los tonos que quieras y pídele cambios a un asistente de IA, como «menos ganancia, más cuerpo».

![La app, con el simulador](docs/capturas/es/escritorio.png)

Puedes probar todo sin un ampli: parte con un simulador.

## Antes de conectar un ampli

**Un cambio de tono puede sonar mucho más fuerte de golpe.** Baja POWER LEVEL al mínimo antes de conectar, cargar un preset o cambiar de programa, y después súbelo de a poco. El volumen viene bloqueado, pero el programa no mide el sonido, y elegir un programa en el ampli carga el volumen que tenga guardado.

## Instalar

Necesitas [Node.js](https://nodejs.org) 20 o posterior y Git.

```sh
git clone https://github.com/fr4j4/vox-valvetronix-ai.git
cd vox-valvetronix-ai
npm ci
npm run app
```

Abre <http://127.0.0.1:4040> y elige tu idioma. Se cierra con Ctrl+C.

**¿Prefieres que lo instale una IA?** Pásale esto a tu agente: *«Instala https://github.com/fr4j4/vox-valvetronix-ai siguiendo su AGENTS.md. Usa solo el simulador.»*

## Usar tu ampli

Solo en Linux. Cierra cualquier otro editor, baja POWER LEVEL al mínimo, enciende el ampli y conéctalo por USB. No hace falta un controlador.

```sh
mkdir -p data
npm run app -- --ampli
```

Parte en solo lectura. Para cambiar el sonido, toca **Activar cambios**. Para usarlo también desde el teléfono, agrega `--red` después de `--ampli`, solo en una red de confianza.

## El asistente

Es opcional: las perillas, los presets y la biblioteca funcionan sin él. Usa el [Claude Code](https://claude.com/claude-code) instalado en tu PC, con **tu propia cuenta de Claude**. Cada mensaje gasta de los límites de tu plan. Para iniciar sesión, usa `claude auth login`. También puedes usar Antigravity CLI de Google, todavía sin probar con el programa real, una API key de Anthropic, OpenAI, Gemini u otro servicio, o un modelo en tu PC: ver [elegir la IA](docs/es/ia.md#elegir-la-ia).

No puede mover el volumen ni escribir en los programas del ampli. Mira [qué envía y cuánto cuesta](docs/es/ia.md). Todavía no hemos confirmado con Anthropic que sus términos permitan [distribuir una app que funciona así](docs/es/licencias.md#antes-de-publicar-los-términos-del-proveedor-de-ia).

También puedes manejar el ampli desde Claude Code u otro cliente MCP: ver [AGENTS.md](AGENTS.md#mcp-server) (en inglés).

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

Tus tonos y copias quedan en `data/` (`data-simulador/` con el simulador). Git ignora ambas carpetas, así que **haz tu propio respaldo**.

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

Proyecto independiente, sin relación con VOX, KORG, Anthropic ni los artistas que nombran los presets, y sin su aval. Los nombres y marcas son de sus dueños, y solo describen compatibilidad o a qué se parece un sonido.
