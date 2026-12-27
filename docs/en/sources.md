# Sources and licences

English · [Español](../es/fuentes.md) · [Home](../../README.md)

Licences were read in each repository's licence file on 26 December 2026.

## VOX documentation

| Source | What was used | Licence |
|---|---|---|
| [Valvetronix X MIDI Implementation 1.0](https://voxamps.com/wp-content/uploads/2019/07/VTX_Midi_Implementation.pdf) | Messages, positions, indexes, ranges and names | Not verified. Not copied into the project |
| [VT20X/VT40X manual](https://voxamps.com/wp-content/uploads/2019/12/VT20X_VT40X_OM_EFGSJ1_WEB.pdf) | Panel, connections, modes and counts | Not verified. Not copied into the project |

## Other projects

| Source | What was used | Licence | Anything reused? |
|---|---|---|---|
| [vox-amp-librarian](https://github.com/tmarsteel/vox-amp-librarian) | Protocol, VTXPROG format and burst handling | MIT | **Yes:** default values and model descriptions in `src/spec.ts`. Notice in [NOTICES.md](../../NOTICES.md) |
| [vox-preset-cli](https://github.com/fran2007-k/vox-preset-cli) | Observations on a VT40X. It was run, separately, for the first backup | MIT with Commons Clause, which restricts selling | No, reference only |
| [pi-velvetronix](https://github.com/TomKalina/pi-velvetronix) | Protocol notes and tests on a VT100X | MIT | No, reference only |
| [OsciTronix](https://github.com/Houston4444/OsciTronix) | Confirming in its code that it sends `40` and `4C` | GPL-2.0 (COPYING file) | No, reference only |
| [toneroom-presets](https://github.com/marcosmoura/toneroom-presets) | Nothing yet. They are tones in `.vtxprog` format | Beerware | No |

vox-preset-cli and OsciTronix set their own conditions. Do not copy code from them without first checking how it affects this project's licence, which is still undecided.

The sources of each preset are listed inside the preset itself. See [presets](presets.md).

## Direct dependencies

| Package | Version | Licence | Use |
|---|---|---|---|
| `@julusian/midi` | 3.8.1 | MIT | MIDI port |
| `@modelcontextprotocol/sdk` | 1.32.3 | MIT | MCP server |
| `qrcode-generator` | 2.0.4 | MIT | QR code to open the app from a phone |
| `zod` | 4.6.7 | MIT | Validating input |
| `typescript` | 7.1.2 | Apache-2.0 | Development only |
| `@types/node` | 22.20.8 | MIT | Development only |

Licences come from each installed package's `package.json`. Indirect dependencies declare MIT, ISC, BSD-2-Clause, BSD-3-Clause, 0BSD or Apache-2.0. Repeat this review before publishing.
