# tone-desk

[English](README.md) · Español

Un controlador para el ampli VOX Valvetronix VT40X (VT20X y VT100X sin probar), desde Linux por USB. Ajústalo desde una página en el PC o el teléfono, carga 238 presets y crea y guarda los tuyos. Un [asistente de IA](#el-asistente) opcional también puede proponer cambios.

**Ir a:** [Instalar con una IA](#instalar-con-una-ia) · [Instalar a mano](#instalar-a-mano) · [Usar tu ampli](#usar-tu-ampli)

Puedes probar todo sin un ampli: parte con un simulador.

## Antes de conectar un ampli

> [!WARNING]
> **Un cambio de tono puede sonar mucho más fuerte de golpe.** Baja POWER LEVEL al mínimo antes de conectar, cargar un preset o cambiar de programa, y después súbelo de a poco. El volumen viene bloqueado, pero el programa no mide el sonido, y elegir un programa en el ampli carga el volumen que tenga guardado.

## Instalar con una IA

Copia todo este bloque y pégalo en un agente de programación que pueda ejecutar comandos en tu computador, como Claude Code. No hay que editar nada.

```text
Instala tone-desk en este computador y déjalo funcionando con su simulador.
Controla un amplificador de guitarra, pero ahora no uses un ampli real.

1. Revisa que estén instalados Node.js 20 o posterior, npm y Git. Si falta
   alguno, dime cómo instalarlo y espera. No uses sudo ni instales paquetes del
   sistema sin preguntarme.
2. Ejecuta: git clone https://github.com/fr4j4/tone-desk.git
3. En la carpeta tone-desk, ejecuta: npm ci
4. En la misma carpeta, ejecuta "npm run app" en segundo plano y comprueba que
   http://127.0.0.1:4040 responda. Si el puerto está ocupado, usa:
   npm run app -- --puerto 4041
5. Dime qué dirección abrir y cómo detener la app.

Reglas de seguridad: un ampli puede sonar tan fuerte que dañe el oído. Nunca
agregues --ampli ni --red, nunca cambies el volumen del ampli, no uses las
herramientas MCP del ampli y no guardes nada en él. Si un paso falla, muéstrame
el error. El archivo AGENTS.md del proyecto tiene más detalle.
```

## Instalar a mano

Necesitas [Node.js](https://nodejs.org) 20 o posterior (incluye npm) y [Git](https://git-scm.com/downloads). Ejecuta estos comandos en una terminal, de a uno.

**1. Revisa lo que tienes.** El primer número debe ser 20 o más.

```sh
node --version
```

```sh
git --version
```

**2. Descarga el proyecto.**

```sh
git clone https://github.com/fr4j4/tone-desk.git
```

**3. Entra a su carpeta.**

```sh
cd tone-desk
```

**4. Instala lo que necesita.**

```sh
npm ci
```

**5. Abre la app con el simulador.**

```sh
npm run app
```

**6. Abre <http://127.0.0.1:4040>** en tu navegador y elige tu idioma. En **Configuración** (la rueda) están la conexión del ampli, el idioma, el asistente y tus copias.

La app se cierra con Ctrl+C. Para abrirla otra vez, entra a la carpeta `tone-desk` y ejecuta `npm run app`.

### Si algo falla

| Lo que ves | Qué hacer |
|---|---|
| `command not found` en `node` o `git` | Instálalo desde los enlaces de arriba y abre una terminal nueva |
| `node --version` muestra menos de 20 | Instala un Node.js más nuevo |
| `El puerto 4040 está ocupado` | Puede que la app ya esté abierta. Si no, ejecuta `npm run app -- --puerto 4041` y abre el puerto 4041 |
| npm avisa que un script de instalación no fue aprobado | Puedes ignorarlo si la app abre |
| Cualquier otra cosa | Copia el mensaje completo y dáselo a una IA, o abre un issue |

![La app, con el simulador](docs/capturas/es/escritorio.png)

## Usar tu ampli

Solo en Linux. Cierra cualquier otro editor, baja POWER LEVEL al mínimo, enciende el ampli y conéctalo por USB. No hace falta un controlador.

```sh
mkdir -p data
npm run app -- --ampli
```

Si el ampli está apagado, la app abre igual y se conecta cuando lo enciendes. Si no lo encuentra, ve a **Configuración → Conexión**.

Parte en solo lectura. Para cambiar el sonido, toca **Activar cambios**. Para usarlo también desde el teléfono, agrega `--red` después de `--ampli`, solo en una red de confianza.

## El asistente

Es opcional: las perillas, los presets y la biblioteca funcionan sin él. Eliges qué IA usa en **Configuración** (la rueda) → **Asistente**:

| Opción | Qué necesitas | Qué se ha probado |
|---|---|---|
| Claude Code (viene preseleccionado) | El programa, con tu cuenta de Claude | Usado de verdad |
| Antigravity CLI | El programa de Google, con tu cuenta de Google | Programa real, con un ampli simulado |
| API key: Anthropic, OpenAI, Google Gemini u OpenRouter | Una key de ese servicio, que ellos cobran | Solo con un servicio simulado |
| Ollama o LM Studio | Un modelo en tu PC que sepa usar herramientas | Solo con un servicio simulado |
| Otro servicio | Una dirección compatible con OpenAI | Solo con un servicio simulado |

Una suscripción gasta de los límites de tu plan; una API key se cobra a los precios del servicio. Mira [cómo preparar cada una, qué envía y cuánto cuesta](docs/es/ia.md#elegir-la-ia).

Elijas la que elijas, no puede mover el volumen ni escribir en los programas del ampli. Usas tu propia cuenta o key, bajo los términos de ese proveedor. Nuestra [lectura de los términos de Anthropic](docs/es/licencias.md#los-términos-del-proveedor-de-ia) no está confirmada por Anthropic, y los de Google no se han revisado.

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

[MIT](LICENSE). Cubre el código y los textos propios del proyecto. Las letras y el código de terceros mantienen sus licencias: ver [NOTICES.md](NOTICES.md).

Proyecto independiente, sin relación con VOX, KORG, Anthropic, Google, OpenAI ni los artistas que nombran los presets, y sin su aval. Los nombres y marcas son de sus dueños, y solo describen compatibilidad o a qué se parece un sonido.
