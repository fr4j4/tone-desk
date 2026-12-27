# Design and safety

English · [Español](../es/diseno.md) · [Home](../../README.md)

> **How to read the marks.** **[VT40X]** checked on a real VT40X. **[Official]** from VOX documentation. **[Third party]** from another project, not checked here. **[Untested]** an assumption, a deduction, or a feature not yet tried on an amp.

This page covers the core and the MCP server. The graphical app adds its own layer, described in [the app](app.md).

## Parts

| File | Responsibility |
|---|---|
| `src/spec.ts` | Table of fields, models and pedals |
| `src/program.ts` | Packing, decoding, encoding and validation |
| `src/messages.ts` | Building and parsing messages |
| `src/transport.ts` | MIDI port, looked up by name |
| `src/amp.ts` | Conversation with the amp: waiting, errors and reading back |
| `src/store.ts` | Library and copies as JSON files |
| `src/service.ts` | Safety rules |
| `src/server.ts` | MCP tools |

## Safety rules

All of them are tested against a simulated amp. On a VT40X, the copy before each change, live changes and restoring were checked. **[VT40X]** Saving to a slot is still **[Untested]** on a real one.

1. **Copy before changing.** `try_tone`, `adjust_parameter` and `restore_live` first save the current sound.
2. **The volume is locked.** Only the person changes it, with the knob. No tool has an option to move it.
   - Before each change the amp's volume is read, and that same value is sent inside the tone. If a tone or a copy carries another one, it is ignored and reported (`ignoredVolume`). `adjust_parameter` rejects `amp.volume`.
   - Changing only the model makes the amp load its own values. We did not check whether that includes the volume, because testing it could cause the very jump we want to avoid. **[Untested]** So the model is changed by sending the whole tone in one message, and if the amp refuses it nothing changes.
   - A slot is never saved with a higher volume than the current one.
   - **Limits:** other settings can sound louder at the same volume (model, gain, levels, EQ). `mayBeLouder` lists them, but the program does not measure sound. Nor can it stop the amp from loading a program's stored volume when you select that program on the panel or switch the amp on.
3. **Saving to the amp needs confirmation.** The first call only shows what would be replaced. To write, it must be repeated with an exact phrase that includes the slot.
4. **Slot backup and read-back.** The old contents are copied before writing; afterwards the slot is read and compared byte by byte.
5. **Validate before sending.** An out-of-range value never reaches the amp.
6. **One operation at a time.** The port is opened for each operation, and the MIDI client is released at the end. Closing only the port left ALSA clients open until they ran out. **[VT40X]** Avoid using another editor at the same time: its messages could get mixed in. **[Untested]**
7. **Read-only mode** with `VOX_READ_ONLY=1`.

The confirmation phrase protects against mistakes, but whoever calls the tool can repeat it without asking. The real protection is the person reviewing that permission in their MCP client.

## Decisions

- **The official document wins** when sources disagree. The differences are in [the protocol](protocol.md#where-the-sources-differ).
- **Keep the bytes we do not understand.** Each tone stores its 62 bytes as well as the readable values, and editing changes only what was edited.
- **Send the whole tone in one message.** This avoids in-between states and the burst from the pedals. A VT40X accepted it. **[VT40X]** If an amp refuses it, values are sent one by one, unless the model changes. **[Untested]**
- **Save without changing program.** `4C` does not select the slot, so it should not alter what is sounding. Afterwards the sound is compared, and any change is reported.
- **When only a pedal type changes, the amp picks the other values.** This respects any the person has customised.
- **Personal data stays out of Git.** The library, copies and backups live in `data/` and `personal/`. The tests use invented tones and a reference message written from the official document.
- **TypeScript and `@julusian/midi`.** The package ships ready-made binaries, and also suits the MCP server.

## Open decisions

- **The project's licence**, if it is published. It has none today.
- A public name, and whether to use the VOX trademark in it.
- Whether to import and export Tone Room `.vtxprog` files.
- Whether to save customised data (USER A, B, C) from here.
