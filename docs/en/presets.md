# Preset library

English · [Español](../es/presets.md) · [Home](../../README.md)

Artist and song sounds that ship with the project, separate from each person's own tones. They live in `presets/`, one file per style. `src/presets.ts` reads and validates them.

> **None has been checked by ear on a real amp. [Untested]** They were validated against the specifications and the simulator. They are starting points: speaker, guitar and volume change the result a lot.

## What the certainty means

The files store it in Spanish.

| Certainty | What the source says | What comes from this project |
|---|---|---|
| `ajustes publicados` (published settings) | A magazine published the knob settings of that recording's gear | The translation of that gear to what the VT40X has |
| `equipo conocido` (known gear) | It names the gear, without full settings | The knob settings |
| `aproximado` (approximate) | A site's suggestion, or nothing specific | The knob settings, and sometimes the choice of gear |

Even "published settings" are not necessarily the artist's: they are usually the magazine's reconstruction. The `equipo` field sums up what the source says and what was changed.

## Rules

- **No volume.** `validarPreset` rejects a preset that carries `amp.volume`. The app keeps the amp's own.
- **Complete sound.** Every control is included, so the result does not depend on the previous sound.
- **No extremes.** Pedal 1 level never goes above 7, and echo feedback never above 6. Even so, a preset with more gain can sound louder.
- **Only what exists.** The VT40X has no wah, octaver, Hiwatt, Laney or Mesa Mark, and takes one effect per position. When the source names something like that, `equipo` says what replaced it.
- **Written here.** Facts were taken from the sources, and the texts are our own. No preset file made by others was included.
- **Artist and song names** only describe what the sound resembles. There is no affiliation or endorsement.

## Adding one

Add an object to its style's list, with the fields of `Preset` in `src/presets.ts`, and run `npm test`. It needs at least one `https` source that supports what `equipo` says.

Add its English text to `presets/idiomas/en.json` too, under the same `id`: `guitarra`, `descripcion` and `equipo`, plus `nombre` only if the name is not a song title. `npm test` tells you if it is missing.
