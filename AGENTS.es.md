# Instrucciones para agentes de IA

tone-desk (en el código y las carpetas se llama `vox-ai`) maneja por USB MIDI un ampli de guitarra VOX Valvetronix VT20X, VT40X o VT100X. Un ampli real puede sonar tan fuerte que dañe el oído, así que lee primero las reglas. [English](AGENTS.md) · Español. Documentación para personas: [README.es.md](README.es.md).

## Reglas

1. **Usa el simulador salvo que la persona pida el ampli real.** Nunca agregues `--ampli` por tu cuenta.
2. **Nunca cambies el volumen del ampli**, ni esquives el bloqueo de volumen, con un script o de otra forma.
3. **No cambies el sonido en vivo sin el visto bueno de la persona.** Antes del primer cambio, pídele que baje POWER LEVEL al mínimo. Esto incluye las herramientas MCP `try_tone`, `adjust_parameter` y `restore_live`.
4. **No escribas en los programas del ampli (A1 a B4).** `save_to_slot` es permanente y no se ha probado en un ampli real. Úsalo solo si la persona nombra el tono y el programa, ve qué se reemplazaría y lo confirma.
5. **No uses `sudo`** ni instales paquetes del sistema sin preguntar. Una instalación normal no lo necesita.
6. **Solo un programa puede usar el ampli.** No mates un proceso para liberarlo: pídele a la persona que lo cierre.
7. **No hagas commit** de `data/`, `data-simulador/` ni `personal/`: tienen los tonos de la persona.
8. No actives los «cambios» en la app, no marques «No volver a mostrar» ni uses `--red` por la persona.

## Instalar y comprobar

Necesita Node.js 20 o posterior, npm y Git. Ejecuta cada paso y revisa su resultado antes del siguiente.

```sh
node --version     # v20 o posterior
git clone https://github.com/fr4j4/tone-desk.git
cd tone-desk
npm ci             # código de salida 0
npm test           # "fail 0"; sin respaldos personales se omite una prueba
```

- Las versiones recientes de npm pueden avisar que no se aprobó el script de instalación de `@julusian/midi`. Si `npm test` pasa, no hay nada que aprobar: el paquete trae los binarios.
- Las pruebas usan un ampli simulado. Nunca abren el real.

## Ejecutar con el simulador

```sh
npm run app        # se queda corriendo; lánzalo en segundo plano
```

Cuando está listo muestra `SIMULADOR: no hay ningún ampli conectado.` En otra terminal:

```sh
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4040   # 200
```

Después pídele a la persona que abra <http://127.0.0.1:4040>. Si el puerto está ocupado, usa `npm run app -- --puerto 4041`. Se detiene con Ctrl+C o SIGTERM.

## Ejecutar con el ampli real

Solo en Linux, y solo cuando la persona lo pida. Primero pídele que baje POWER LEVEL al mínimo, conecte el ampli y cierre otros editores.

```sh
grep -i valvetronix /proc/asound/cards   # debe aparecer el ampli
mkdir -p data                            # si falta, se crea sola
npm run app -- --ampli                   # muestra "AMPLI REAL" y parte en solo lectura
```

La persona activa los cambios en la página. Ese paso es suyo, no tuyo.

| Mensaje | Qué significa |
|---|---|
| `No encuentro el puerto MIDI` | El ampli está apagado o sin conectar. La app abre igual y se conecta sola; ver Configuración → Conexión |
| `Otro programa de vox-ai está usando el ampli` | La app o un servidor MCP ya lo usa |
| `No encuentro la biblioteca` | No existe la carpeta indicada con `--datos` |

## El asistente de la app

Es opcional. La persona elige la IA en la página, en Ajustes → Asistente: Claude Code (preseleccionado), Antigravity CLI, una API key (Anthropic, OpenAI, Google Gemini, OpenRouter u otro servicio compatible) o un modelo local (Ollama, LM Studio). Ver [las opciones](docs/es/ia.md#elegir-la-ia).

Los programas oficiales necesitan la sesión de la persona: revisa Claude Code con `claude auth status`; ella inicia sesión con `claude auth login` o `agy login`. Las API keys las escribe ella en la página. No pidas una key, no la escribas ni leas `~/.local/state/vox-ai/ia.json`, y no presiones por ella el botón de instalar de la página.

## Servidor MCP

`.mcp.json` registra un servidor llamado `vox-ai` para Claude Code, que le pide a la persona aprobarlo. Otros clientes MCP también pueden usarlo (ver más abajo). **Habla con el ampli real; no tiene modo simulador.** Toma el ampli solo durante cada operación, y no puede usarlo mientras la app esté abierta con `--ampli`.

```sh
npm run build      # crea dist/, necesario antes del primer uso
```

Para otro cliente MCP, ejecuta `node dist/src/main.js` por stdio desde esta carpeta. Con la variable de entorno `VOX_READ_ONLY=1` se bloquea todo cambio al ampli.

| Herramientas | ¿Cambian el ampli? |
|---|---|
| `read_current_tone`, `read_slot`, `list_options` | No |
| `list_tones`, `get_tone`, `save_tone`, `list_snapshots` | No, solo la biblioteca del PC |
| `try_tone`, `adjust_parameter`, `restore_live` | El sonido actual, sin guardar |
| `save_to_slot` | **Sí, de forma permanente** |

Después de un cambio, informa `mismatches`, `mayBeLouder` e `ignoredVolume` si no vienen vacíos.

## Trabajar en el código

- TypeScript en `src/`, pruebas en `test/`, la página en `web/` sin paso de compilación. Ejecuta `npm test` antes de terminar.
- Los comentarios del código y los textos en pantalla están casi todos en español. Cada texto nuevo en pantalla necesita su traducción en `web/idiomas/en.json`, y cada preset en `presets/idiomas/en.json`; las pruebas lo comprueban.
- La documentación existe en los dos idiomas: cambia juntos `docs/en/` y `docs/es/`, `AGENTS.md` y `AGENTS.es.md`, y los dos README, y conserva las marcas que dicen cómo se comprobó cada afirmación.
- No copies código de vox-preset-cli ni de OsciTronix: sus licencias ponen condiciones. Ver [fuentes](docs/es/fuentes.md).
- Empieza por [diseño y seguridad](docs/es/diseno.md) y [la app](docs/es/app.md).
