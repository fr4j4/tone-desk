# The MIDI protocol

English · [Español](../es/protocolo.md) · [Home](../../README.md)

> **How to read the marks.** **[VT40X]** checked on a real VT40X. **[Official]** from VOX documentation. **[Third party]** from another project, not checked here. **[Untested]** an assumption, a deduction, or a feature not yet tried on an amp.

The main source is VOX's official document, version 1.0 of 31 July 2015 ([sources](sources.md)). Unless noted otherwise, what follows is **[Official]**. Message and position numbers are hexadecimal.

## Message format

Everything is SysEx: `F0 42 30 00 01 34 <function> <data> F7`.

| Function | Direction | What it does | Status here |
|---|---|---|---|
| `12` | PC → amp | Asks for the current mode. Answer: `42 mm pp` | [VT40X] |
| `10` | PC → amp | Asks for the current sound. Answer: `40` + program | [VT40X] |
| `1C 00 pp` | PC → amp | Asks for a user program. Answer: `4C 00 pp` + program | [VT40X] |
| `1C 01 pp` | PC → amp | Asks for a factory program | [Untested] |
| `31 00 pp` | PC → amp | Asks for customised data (0 to 3). Answer: `65 00 pp` + data | [VT40X] |
| `40` + program | PC → amp | Loads a complete program as the current sound, without saving it | [VT40X] |
| `4C 00 pp` + program | PC → amp | Saves a program to internal memory | [Untested] |
| `65 00 pp` + data | PC → amp | Saves customised data | [Untested], not implemented |
| `11 00 pp` | PC → amp | Saves the current sound to a slot. Answer: `21` or `22` | [Untested], not implemented |
| `41 id sub lo hi` | Both | Changes a parameter, or reports that it changed | [VT40X] |
| `4E mm pp` | Both | Changes mode or program, or reports that it changed | [Untested], not implemented |
| `23` | Amp → PC | Received | [VT40X] |
| `24` / `26` | Amp → PC | Data error / format error | [Untested] |

- `pp` goes from 0 to 7 for slots A1 to B4. `mm` is 0 user, 1 factory, 2 manual.
- In `41` the value uses 14 bits: `lo` carries the low 7 and `hi` the high 7. For example, 10 Hz is 10000 mHz, sent as `10 4E`.

### What the amp reports on its own

According to the official document, the amp sends only three unrequested messages: `41` when a panel control moves, `4E` when the mode or program changes, and `21` when a save made from the panel finishes. **[Official]**

It describes no message with the audio level, the tuner or the notes played, and the VT40X's USB carries no audio. A drawing can follow the settings, but reacting to what is played needs another sound input on the PC.

## 7-bit packing

A program takes 62 bytes. MIDI only allows 7 bits per byte, so each group of up to 7 bytes travels after one byte that gathers their high bits; bit 0 belongs to the first byte. The 62 bytes become 71.

Decoding and re-encoding the 8 programs and the current sound of a VT40X returns the same bytes. **[VT40X]**

This explains three oddities described by other projects, which worked on the packed bytes **[Untested: deduction]**:

- The "unknown bytes, almost always 00" are the high-bit bytes.
- The `80` "offset" in pedal 2's first control is that value's high bit.
- The "jumps" every 128 in frequencies and times are the carry from `lo` to `hi`.

## Contents of a program

Positions in the 62 unpacked bytes.

| Position | Contents | Values | `41` id, sub |
|---|---|---|---|
| `00`–`0F` | Name | ASCII `20`–`7E` | `00`, 0–F |
| `10` | Noise reduction | 0–100 | `01`, `00` |
| `11` | Active effects | bit 1 pedal 1, bit 2 pedal 2, bit 4 reverb | `02`, `01` / `02` / `04` |
| `12` | Amp model | 0–19 | `03`, `00` |
| `13`–`17` | Gain, treble, middle, bass, volume | 0–100 | `04`, `00`–`04` |
| `18` | Presence, or tone on the AC30s | 0–100 | `04`, `05` |
| `19` | Resonance | 0–100 | `04`, `06` |
| `1A`–`1C` | Bright cap, low cut, mid boost | 0 or 1 | `04`, `07`–`09` |
| `1D` | Bias | 0 off, 1 cold, 2 hot | `04`, `0A` |
| `1E` | Class | 0 A, 1 A/B | `04`, `0B` |
| `1F` | Pedal 1 type | 0–9 | `03`, `01` |
| `20`–`26` | Pedal 1; the first value takes 2 bytes, low byte first | depends on type | `05`, `00`–`05` |
| `27` | Pedal 2 type | 0–6 | `03`, `02` |
| `28`–`2E` | Pedal 2; the first value takes 2 bytes, low byte first | depends on type | `06`, `00`–`05` |
| `2F`–`36` | Reserved | | |
| `37` | Reverb type | 0–3 | `03`, `04` |
| `38`–`3C` | Reverb | depends on parameter | `08`, `00`–`04` |
| `3D` | No parameter assigned | | |

Values from 0 to 100 are shown as 0.0 to 10.0.

### Parameters, in index order

| Effect | 0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| Comp | sens | level | attack | voice (0–2) | | |
| Chorus | speed 0.1–10 Hz | depth | manual | mix | low cut | high cut |
| Overdrives and distortions | drive | tone | level | treble | middle | bass |
| Flanger | speed 0.1–5 Hz | depth | manual | low cut | high cut | resonance |
| Phaser (3 types) | speed 0.1–10 Hz | resonance | manual | depth | | |
| Tremolo | speed 1.65–10 Hz | depth | duty | shape | level | |
| Delay (2 types) | time 30–1200 ms | level | feedback | tone | mod speed | mod depth |
| Reverb (4 types) | mix | time | pre-delay 0–70 ms | low damp | high damp | |

The list of models and types, in number order, is in [`src/spec.ts`](../../src/spec.ts). Five models have no bright cap: Deluxe CL Normal, Tweed 4x10 Normal, Brit 1959 Normal, Erupt III CH2 and Boutique Metal.

## Where the sources differ

| Topic | Other sources | Official document | What we use |
|---|---|---|---|
| Chorus | The code of vox-amp-librarian and vox-preset-cli reads depth, manual and mix from pedal 2's bytes | It has its own bytes, `22` to `24` | Official. It matches the VTXPROG format documented by vox-amp-librarian |
| Chorus speed in a program | vox-preset-cli subtracts a "jump" | A normal 2-byte integer | Official |
| Live Phaser | vox-amp-librarian's document gives manual 03 and depth 04; its code uses 02 and 03 | 01 resonance, 02 manual, 03 depth. There is no 04 | Official |
| Live Delay | vox-amp-librarian's document gives mod depth 06; its code uses 05 | mod speed 04, mod depth 05 | Official |
| Pre-delay | vox-amp-librarian gives up to 100 | Up to 70 ms | Official |
| `4E 00 pp` after saving | vox-amp-librarian and vox-preset-cli treat it as "persist" | It changes program. `4C` already saves | `4C` only |
| `40` towards the amp | vox-amp-librarian's document does not describe sending it | Loads the current sound | We send it. OsciTronix does too, in its code |

Two observations on a VT40X support the official Phaser indexes: the amp never accepted 04, and "manual" did not end up as sent. **[Third party: vox-preset-cli]**

## First change test on a VT40X

26 December 2026, with POWER LEVEL at minimum. Everything in this section is **[VT40X]**, from a single test.

| Step | Message | Answer | Result when read back |
|---|---|---|---|
| Lower `reverb.mix` from 3.6 to 3.1 | `41 08 00 1F 00` | `23`, in about 2 ms | Only that byte changed (position `38`, from 36 to 31) |
| Restore the previous sound | `40` + complete program, one message | `23`, in about 58 ms | All 62 bytes identical to the copy |

- The mode and selected program did not change, and the 8 stored programs stayed the same.
- No unrequested messages arrived during the test.
- What was checked is what the amp reports, not how it sounds.

## Test of every parameter on a VT40X

26 December 2026, with the program volume at 0 and through the MCP tools. Everything is **[VT40X]**. What was checked is what the amp reports when read back, not how it sounds.

- **Whole tones (`40`):** it accepted 8 tones in a row with 7 different amp models and different pedals, and every reading matched what was sent.
- **Models:** all 20 can be selected over USB.
- **Effects:** all 10 pedal 1 types, 7 pedal 2 types and 4 reverbs, with every parameter. One value per parameter was tried, not the full range.
- **Indexes:** the Phaser answers with 01 resonance, 02 manual and 03 depth. The delay answers with 04 mod speed and 05 mod depth.
- **Chorus:** its values stay in its own bytes.
- **At the end,** the original sound came back identical and the 8 programs had not changed.

## Live volume on a VT40X

The same day, only the program volume was changed with `41 04 04`, at the person's request: from 1.8 to 5 and from 5 to 8, in steps of 0.1, and from 8 to 2 in a single message. Every reading returned the requested value. For the raises all 62 bytes were compared: only position `17` changed. **[VT40X]**

A tone with a different volume was also requested through the MCP tools, and the amp kept its own. **[VT40X]**

## Not tested

The live name (`41 00`) and out-of-range values. **[Untested]**

## Behaviours to watch for

- **Stale bias and class.** After changing them, reading the current sound may return the old value. **[Third party: vox-amp-librarian]** It did not happen in our test: the three bias values and both classes read correctly straight away. **[VT40X]**
- **Burst when a model or pedal type changes.** The amp confirms and reports the values it set: 13 messages for a model, 6 for a pedal and 5 for a reverb. The whole burst arrived between 17 and 53 ms after the change. **[VT40X]** Pedals with fewer parameters also report 6. The official document does not describe this as an answer to a change made from the PC. We wait until there are 150 ms of silence, up to 1.5 s, and the values sent afterwards are kept. **[VT40X]**
- **Interleaved messages.** Reports may arrive between a request and its answer; they are not taken as the answer. **[Third party: vox-preset-cli]**
- **Out of range.** A VT100X rejected a gain of 101. **[Third party: pi-velvetronix]**
- **Save and read back.** A VT100X returned identical bytes after saving to A1 and A2. **[Third party: pi-velvetronix]**
- **Permanent saving.** Programs saved with `4C` followed by `4E` survive a power cycle on a VT40X. **[Third party: vox-preset-cli]** Whether `4C` alone is enough is **[Untested]**.
