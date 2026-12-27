# Fuentes y licencias

[English](../en/sources.md) · Español · [Inicio](../../README.es.md)

> **Cómo leer las marcas.** **[VT40X]** comprobado en un VT40X real. **[Oficial]** según documentación de VOX. **[Terceros]** según otro proyecto; aquí no se comprobó. **[Sin probar]** suposición, deducción o función que falta probar en un ampli.

Las licencias se leyeron en el archivo de licencia de cada repositorio el 26 de diciembre de 2026.

## Documentación de VOX

| Fuente | Qué se usó | Licencia |
|---|---|---|
| [Valvetronix X MIDI Implementation 1.0](https://voxamps.com/wp-content/uploads/2019/07/VTX_Midi_Implementation.pdf) | Mensajes, posiciones, índices, rangos y nombres | Sin verificar. No se copia en el proyecto |
| [Manual VT20X/VT40X](https://voxamps.com/wp-content/uploads/2019/12/VT20X_VT40X_OM_EFGSJ1_WEB.pdf) | Panel, conexiones, modos y cantidades | Sin verificar. No se copia en el proyecto |

## Otros proyectos

| Fuente | Qué se usó | Licencia | ¿Se reutilizó algo? |
|---|---|---|---|
| [vox-amp-librarian](https://github.com/tmarsteel/vox-amp-librarian) | Protocolo, formato VTXPROG y manejo de la ráfaga | MIT | **Sí:** valores por defecto y descripciones de modelos en `src/spec.ts`. Aviso en [NOTICES.md](../../NOTICES.md) |
| [vox-preset-cli](https://github.com/fran2007-k/vox-preset-cli) | Observaciones en un VT40X. Se ejecutó, aparte, para el primer respaldo | MIT con Commons Clause, que restringe la venta | No, solo referencia |
| [pi-velvetronix](https://github.com/TomKalina/pi-velvetronix) | Notas de protocolo y pruebas en un VT100X | MIT | No, solo referencia |
| [OsciTronix](https://github.com/Houston4444/OsciTronix) | Confirmar en su código que envía `40` y `4C` | GPL-2.0 (archivo COPYING) | No, solo referencia |
| [toneroom-presets](https://github.com/marcosmoura/toneroom-presets) | Nada todavía. Son tonos en formato `.vtxprog` | Beerware | No |

vox-preset-cli y OsciTronix imponen condiciones propias. No se debe copiar código de ellos sin revisar antes cómo afecta a la licencia de este proyecto, que está pendiente.

## Dependencias directas

| Paquete | Versión | Licencia | Uso |
|---|---|---|---|
| `@julusian/midi` | 3.8.1 | MIT | Puerto MIDI |
| `@modelcontextprotocol/sdk` | 1.32.3 | MIT | Servidor MCP |
| `qrcode-generator` | 2.0.4 | MIT | Código QR para entrar desde el teléfono |
| `zod` | 4.6.7 | MIT | Validar los datos de entrada |
| `typescript` | 7.1.2 | Apache-2.0 | Solo desarrollo |
| `@types/node` | 22.20.8 | MIT | Solo desarrollo |

Las licencias salen del `package.json` de cada paquete instalado. Las dependencias indirectas declaran MIT, ISC, BSD-2-Clause, BSD-3-Clause, 0BSD o Apache-2.0. Antes de publicar hay que repetir esta revisión.
