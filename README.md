# vox-ai

Maneja un VOX VT20X, VT40X o VT100X desde Linux por USB: lee sus tonos, prueba otros, los ajusta y guarda una biblioteca en el PC. Incluye un servidor MCP para pedirle los cambios a una IA.

> **Estado:** leer, probar tonos, ajustar parámetros y restaurar están comprobados en un VT40X. **Guardar en un espacio del ampli solo se ha probado contra un simulador.** Empieza siempre con POWER LEVEL bajo: un tono puede sonar mucho más fuerte que otro.

## Instalar

Necesitas Node 20 o posterior, y el ampli encendido y conectado por USB. En Linux no hace falta instalar un controlador.

```sh
npm install
npm test
```

## Usar con Claude Code

Compila una vez con `npm run build` y abre Claude Code en esta carpeta. El archivo `.mcp.json` registra el servidor `vox-ai`; Claude Code te pedirá aprobarlo la primera vez. Después puedes pedir, por ejemplo:

- «¿Cómo está sonando el ampli ahora?»
- «Prueba un tono limpio con un poco de reverb.»
- «Menos ganancia y más medios.»
- «Vuelve a como estaba antes.»
- «Guarda este tono en la biblioteca como "limpio para practicar".»

| Herramienta | Qué hace | ¿Cambia el ampli? |
|---|---|---|
| `read_current_tone`, `read_slot` | Leen el sonido actual o un espacio | No |
| `list_options` | Modelos, pedales, parámetros y rangos | No |
| `list_tones`, `get_tone`, `save_tone` | Biblioteca en el PC | No |
| `try_tone` | Hace sonar un tono, sin guardarlo | Solo el sonido actual |
| `adjust_parameter` | Cambia un parámetro, sin guardarlo | Solo el sonido actual |
| `list_snapshots`, `restore_live` | Ver las copias y volver a un sonido anterior | `restore_live`, solo el sonido actual |
| `save_to_slot` | Sobrescribe un espacio (A1 a B4), con confirmación | **Sí, de forma permanente** |

Para impedir cualquier cambio en el ampli, define la variable de entorno `VOX_READ_ONLY=1` para el servidor.

## App gráfica

```sh
npm run app              # con un simulador
npm run app -- --ampli   # con el ampli real; parte en solo lectura
```

Perillas, tonos y un asistente que usa tu sesión de Claude Code, sin API keys. Ver [la app](docs/app.md).

## Otros comandos

`<carpeta>` contiene respuestas originales del ampli, de `A1.syx` a `B4.syx`. La comprobación necesita además `live.syx`.

```sh
npm run seed -- <carpeta>       # carga un respaldo en la biblioteca
npm run check:amp -- <carpeta>  # compara el ampli con un respaldo, solo lectura
```

## Tus datos

La biblioteca y las copias quedan en `data/`, y los respaldos propios en `personal/`. Git ignora ambas carpetas, así que **haz tu propia copia de ellas**.

## Documentación

- [Biblioteca de presets](docs/presets.md): sonidos de artistas y canciones, con sus fuentes.
- [El ampli](docs/ampli.md)
- [El protocolo](docs/protocolo.md)
- [Diseño y seguridad](docs/diseno.md)
- [App gráfica y asistente](docs/app.md)
- [Ideas](docs/ideas.md)
- [Fuentes y licencias](docs/fuentes.md)

El proyecto todavía no tiene licencia. Proyecto independiente, sin relación con VOX ni KORG.
