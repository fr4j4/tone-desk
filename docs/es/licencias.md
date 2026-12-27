# Revisión de licencias

[English](../en/licences.md) · Español · [Inicio](../../README.es.md)

Este proyecto tiene [licencia MIT](../../LICENSE). Esta página registra la revisión de qué cubre y qué no, hecha el 27 de diciembre de 2026. Es una revisión técnica de archivos y términos publicados, **no asesoría legal**.

**En resumen:** no encontramos nada en el código ni en sus dependencias que impida usar MIT para el código propio. MIT no cubre las letras, las marcas ni los términos de los proveedores de IA, y nadie ha revisado legalmente los presets.

## Calza con MIT

| Elemento | Licencia | Condición |
|---|---|---|
| El código y los textos propios | MIT | Mantener [LICENSE](../../LICENSE) en las copias |
| Valores por defecto y descripciones de modelos en `src/spec.ts`, de vox-amp-librarian | MIT | Mantener su aviso, que ya está en [NOTICES.md](../../NOTICES.md) |
| 108 paquetes que usa la app | MIT, Apache-2.0, ISC, BSD, 0BSD y Unlicense ([lista](#paquetes)) | Los instala npm; no se copian aquí. Si se repartieran dentro de un instalador, habría que incluir sus avisos |
| TypeScript y sus tipos | Apache-2.0 y MIT | Solo desarrollo |
| RtMidi, compilado dentro de `@julusian/midi` | Tipo MIT, con texto propio | Igual que los paquetes |
| Icono, banderas, gráficos y diseño de la página | Dibujados en el código del proyecto | Ninguna |
| Capturas de pantalla | Hechas con el simulador y tonos inventados | Ninguna conocida |

## Mantiene su propia licencia

| Elemento | Por qué no le aplica MIT |
|---|---|
| Letras Barlow en `web/fuentes/` | SIL OFL 1.1. Pueden ir con el proyecto, pero **siguen con OFL**: hay que mantener `OFL.txt` y no venderlas por separado |
| El modelo de voz del dictado, Parakeet TDT 0.6B v3 | CC BY 4.0, de NVIDIA. Se descarga solo cuando la persona lo pide y no se incluye aquí. La app y [NOTICES.md](../../NOTICES.md) lo mencionan. Su motor, sherpa-onnx, es Apache-2.0 |
| Claude Code, y el programa de cualquier otro proveedor | Se rige por los términos de su proveedor. No se incluye aquí, y no debe incluirse |
| Los documentos PDF de VOX | Licencia sin verificar. Se enlazan, no se copian. De ahí se tomaron, como datos, los números de mensajes y los rangos |

## Lo que ninguna licencia de código resuelve

- **VOX, Valvetronix y KORG** son marcas de otras empresas. Decir «funciona con» describe compatibilidad. El proyecto ahora se llama `tone-desk`, sin ellas. Su código, carpetas y servidor MCP todavía usan el nombre interno `vox-ai`.
- **Marshall, Fender, Mesa Boogie y otras marcas de equipos** aparecen en la pantalla para describir los modelos. Los documentos de VOX usan otros nombres, como BRIT 1959.
- **Los nombres de artistas y canciones** en los presets describen a qué se parece un sonido. Un aviso dice que no hay relación, pero un aviso no elimina todo riesgo.

## Los términos del proveedor de IA

Usas tu propia cuenta o API key, bajo los términos de ese proveedor. Lo que sigue es nuestra lectura, y los proveedores no la han confirmado.

Lo que decía [la página de Anthropic](https://code.claude.com/docs/en/legal-and-compliance) el 27 de diciembre de 2026:

- Permite que una persona inicie sesión en el programa Claude Code sin modificar, con su propia suscripción. La app usa ese programa, no lo modifica y no maneja credenciales.
- No permite que otros desarrolladores ofrezcan el inicio de sesión de Claude.ai en sus aplicaciones, ni que envíen pedidos con las credenciales del plan de sus usuarios en nombre de ellos. Quien desarrolla un producto debería usar API keys.
- Un producto que ejecuta Claude Code no debe quitar ni limitar ninguna de sus formas de iniciar sesión, incluida la API key. De entrada la app deja fuera las API keys, para que nadie reciba un cobro inesperado, y ofrece una opción que las permite.

**Sin confirmar:** si usar el asistente de esta app con una suscripción de Claude queda del lado permitido. Ante la duda, usa una API key, o la app sin el asistente: el resto no depende de él. Los términos de Google no se han revisado.

## Búsqueda de copias

| Comparado con | Resultado |
|---|---|
| vox-preset-cli (MIT con Commons Clause) | En todo el historial coinciden dos líneas genéricas de 35 caracteres o más, como `return new Promise(`. Se usó como referencia para notas del protocolo |
| Las páginas que citan los presets | Se pudieron leer 139 de 151. No coincide ninguna frase de 8 o más palabras, salvo listas de ajustes de perillas. 12 no se pudieron leer |

Estas búsquedas encuentran copias literales. No detectan una traducción, una paráfrasis ni código reescrito.

## Sin verificar

- **Los presets, legalmente.** Los textos se escribieron para el proyecto, y algunos ajustes vienen de revistas. No se revisó si 238 presets con esas fuentes dan pie a algún reclamo.
- 12 de las páginas que citan los presets.
- OsciTronix (GPL-2.0) y pi-velvetronix: figuran solo como referencia, pero no se compararon línea por línea.
- Qué protección tiene el código escrito con ayuda de IA, que depende de cada país.

## Paquetes

Leído del `package.json` y del archivo de licencia de cada paquete instalado en Linux x64. Todos coinciden. `qrcode-generator` y `standardwebhooks` declaran MIT, pero no traen archivo de licencia.

| Licencia | Paquetes | Nombres |
|---|---|---|
| MIT | 94 | `@babel/runtime`, `@hono/node-server`, `@julusian/midi`, `@modelcontextprotocol/sdk`, `@stablelib/base64`, `accepts`, `ajv-formats`, `ajv`, `body-parser`, `bytes`, `call-bind-apply-helpers`, `call-bound`, `content-disposition`, `content-type`, `cookie-signature`, `cookie`, `cors`, `cross-spawn`, `debug`, `depd`, `dunder-proto`, `ee-first`, `encodeurl`, `es-define-property`, `es-errors`, `es-object-atoms`, `escape-html`, `etag`, `eventsource-parser`, `eventsource`, `express-rate-limit`, `express`, `fast-deep-equal`, `finalhandler`, `forwarded`, `fresh`, `function-bind`, `get-intrinsic`, `get-proto`, `gopd`, `has-symbols`, `hasown`, `hono`, `http-errors`, `iconv-lite`, `ip-address`, `ipaddr.js`, `is-promise`, `jose`, `json-schema-to-ts`, `json-schema-traverse`, `math-intrinsics`, `media-typer`, `merge-descriptors`, `mime-db`, `mime-types`, `ms`, `negotiator`, `node-addon-api`, `object-assign`, `object-inspect`, `on-finished`, `parseurl`, `path-key`, `path-to-regexp`, `pkce-challenge`, `pkg-prebuilds`, `proxy-addr`, `qrcode-generator`, `range-parser`, `raw-body`, `require-from-string`, `router`, `safer-buffer`, `send`, `serve-static`, `shebang-command`, `shebang-regex`, `side-channel-list`, `side-channel-map`, `side-channel-weakmap`, `side-channel`, `standardwebhooks`, `statuses`, `toidentifier`, `ts-algebra`, `type-is`, `unpipe`, `vary`, `zod` |
| Apache-2.0 | 2 | `@anthropic-ai/sdk`, `@opentelemetry/api` |
| Unlicense | 1 | `fast-sha256` |
| ISC | 7 | `inherits`, `isexe`, `once`, `setprototypeof`, `which`, `wrappy`, `zod-to-json-schema` |
| BSD-3-Clause | 2 | `fast-uri`, `qs` |
| BSD-2-Clause | 1 | `json-schema-typed` |
| 0BSD | 1 | `tslib` |

Desarrollo: `@typescript/typescript-linux-x64`, `typescript` (Apache-2.0), `@types/node`, `undici-types` (MIT).
