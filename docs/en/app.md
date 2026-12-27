# The graphical app and its assistant

English · [Español](../es/app.md) · [Home](../../README.md)

> **Status:** it works with a simulator, and connects to a real amp with `--ampli`. On a real amp, gain and loading whole sounds were tried; the rest, only with the simulator.

```sh
npm ci
npm run app            # opens http://127.0.0.1:4040
npm run app -- --red   # also for your phone: prints an address, a code and a QR
```

| Option | What it does |
|---|---|
| `--ampli` | Uses the real amp instead of the simulator |
| `--red` | Also listens on the local network |
| `--puerto 4041` | Uses another port |
| `--datos <folder>` | Uses another data folder |
| `--copiar-biblioteca <folder>` | Copies your tones into the simulator without touching the originals |

The simulator keeps its tones and copies in `data-simulador/`, which Git ignores. It refuses any folder called `data`, where the real library lives.

![On a PC](../capturas/en/desktop.png)

| Rig | One effect | Library |
|---|---|---|
| ![](../capturas/en/phone.png) | ![](../capturas/en/phone-effect.png) | ![](../capturas/en/phone-library.png) |

## Interface

- **PC** (from 1240 px wide): library, amp with its three effects, and assistant, all on one screen without scrolling the page.
- **Side widths:** drag the edges of the library and the assistant (`web/tamanos.js`). Double-click restores the normal width. Each browser remembers its own.
- **Phone and tablet:** a strip shows the whole signal path; tap what you want to adjust. The box for asking for changes is always at the bottom.
- The signal path is at the top, in its real order. Below it are the amp panel and the three effects, in the amp's three positions.
- Each of the 21 effects has its colour (`web/equipo.js`) and a graph that follows its knobs (`web/graficos.js`). The graphs are a visual aid: they do not measure sound.
- Nothing changes height when an effect changes or a message appears. The explanation of each control goes on a fixed line.

## Library on the PC

- **One list, "Presets".** Yours carry a **U** and come first; the "Mine" filter shows only those. The app's own presets never change: saving one makes a copy of yours.
- **Creating one by hand:** "Create a new preset" starts from scratch (clean amp, no effects) or from what is playing. Only the name is required; category, artist, song, guitar and notes are optional, can be edited later, and are searchable.
- **Save** is always next to the name of what is playing, and turns yellow when something is not saved. The three-dot menu has the rest: edit details, save a copy, discard changes, delete.
- **App presets:** 238 sounds that ship with the app, by style, with their sources and how close they are to the original. See [presets](presets.md). Loading one does not change the volume.
- No limit on how many presets you keep, against the amp's 8 programs.
- **Single effects.** An effect is saved with its settings in `<data>/effects/`, and can be used with any preset, always in its own position.
- Favourites, search, filter by category, edit details, update, and delete. When you delete or update, the previous version stays in `<data>/papelera/`; nothing is really erased.
- "Settings → Copies → The amp's 8 programs" only reads them, and skips the ones you already have.

## Unsaved changes

If the sound has unsaved adjustments, or you or the assistant created it and it was never saved, and you pick another one (a preset, a copy or a proposal from the assistant), the app asks: save and switch, switch without saving, or stay. With nothing pending it does not ask, and the notice can be turned off. The server enforces it (`PideGuardar`), so it applies to every screen. The assistant never replaces pending adjustments on its own: it leaves a proposal. This does not cover a program change made on the amp itself.

Each assistant answer that prepared a sound keeps it underneath, with "Use it" and "Save", even if another sound is playing or you never tried it. The last 60 are kept, in `<data>/sonidos-ia.json`.

## Languages

- Spanish and English. The app asks the first time, remembers the answer in `<data>/idioma.json`, and you change it with the flag in the header. It is one language for the whole app: other screens follow.
- Texts are written in Spanish in the code. `web/idiomas/<id>.json` holds the translation of each one; the server translates the HTML, and the page translates the rest (`web/traducir.js`). What a person writes is not translated.
- The assistant answers in the chosen language, using the names shown on screen.
- **Adding a language:** `web/idiomas/<id>.json`, its flag `web/idiomas/<id>.svg`, and the presets in `presets/idiomas/<id>.json`. `test/idioma.test.ts` tells you what is missing. In `web/*.js`, every text goes inside `_('…')`.
- Terminal messages are still in Spanish.

## Parts

| File | Responsibility |
|---|---|
| `src/app/main.ts` | Start-up and options |
| `src/app/servidor.ts` | Page, API, live updates and access control |
| `src/app/estudio.ts` | State, knobs, tones, undo, proposals |
| `src/app/volumen.ts` | The only code that moves the volume |
| `src/app/guardia.ts` | Owns the connection; checks every message before it is sent |
| `src/candado.ts` | Lock: only one program uses the amp at a time |
| `src/app/dictado.ts`, `dictado-motor.ts` | Optional dictation: download, and the process that turns voice into text |
| `src/app/conversacion.ts` | Voice conversation: what to do with each phrase, and when it ends |
| `src/app/cola.ts` | One operation at a time; lowering the volume goes first |
| `src/app/asistente.ts` | Main conversation, threads, message queue, stop, memory |
| `src/app/instrucciones.ts` | What the AI is told, including when to use threads |
| `src/app/herramientas-ia.ts` | The only things the AI can do |
| `src/app/proveedor.ts`, `claude.ts`, `proveedor-falso.ts` | Interface for AI providers, Claude Code, and a fake one for tests |
| `src/app/proveedores.ts`, `ia-config.ts` | The chosen AI, its settings and key, and the official installers |
| `src/app/programa.ts`, `antigravity.ts`, `puente-mcp.ts` | Running the official programs, Antigravity CLI, and the bridge that gives it the amp's tools |
| `src/app/proveedor-api.ts`, `anthropic.ts`, `openai.ts` | AI by API key: same tools and limits, for Anthropic and for OpenAI-style services |
| `src/fake-amp.ts` | Simulator, shared with the tests |
| `src/app/favoritos.ts` | Library favourites |
| `src/app/idioma.ts` | Chosen language and translated pages |
| `web/` | The page, with no dependencies and no build step |

A single process owns the amp. The screens and the AI go through it.

## Volume

- The AI cannot move it, up or down. There is no tool for it, `amp.volume` is rejected, and a volume inside a tone is discarded. `Amp` also always sends back the one it read from the amp.
- Tones, copies and undo do not move it either.
- **Lock volume**, under the knobs, is on at every start. While it is on, **the app does not change the volume in any way, up or down**, and does not raise the ceiling. You move it on the amp, and the app shows the new value. The AI can see whether it is on but cannot switch it, and having it off allows the AI nothing.
- **Lowering**, with the lock off, is immediate: it interrupts a raise in progress and also stops knobs that were moving up.
- **Raising** goes 0.5 per tap, in steps of 0.1. The command takes no value, and another raise cannot be requested until it ends.
- **The ceiling** starts at the volume read from the amp. Raising it needs a separate confirmation and goes 1 point at a time. It resets when the app closes.
- **Limits:** the app does not measure sound, does not control Power Level, and does not stop anyone from turning the volume up with the amp's knob.

## Changes that can sound louder

- If the AI asks for them they are not applied: they stay as a proposal with a "Try it" button, unless the person chooses to apply them directly. Undo goes through the same check. One turn gathers everything in a single card.
- If the person moves a knob, it goes up in steps of 0.3 until it gets there.
- Changing tone, amp or pedal, or tapping "Try it" on a proposal with those changes, is applied at once, at the same volume.
- Detection extends `louderSettings` with bright cap, bias, class, pedal 1 EQ and other cases. It is a hand-written rule: it can be wrong.

When a pedal type changes, the app sends the whole sound with this project's default values. The MCP server, instead, lets the amp set its own.

## The assistant

By default it uses the **Claude Code** program installed on the PC, with the session the person already started in it, and every message counts against that account's plan. The person can choose [another AI](ai.md#choosing-the-ai) with an API key. The controls work without any of them. What is sent and what it costs is in [how the app uses AI](ai.md).

```text
claude -p --output-format stream-json --verbose --include-partial-messages
  --tools WebSearch,WebFetch --strict-mcp-config --mcp-config <private file>
  --allowedTools <the amp's, the threads' and the two web ones>
  --disallowedTools WebFetch(domain:localhost),WebFetch(domain:127.0.0.1)
  --permission-mode dontAsk --permission-prompts none
  --restricted --setting-sources "" --disable-slash-commands --no-chrome
  --system-prompt <instructions> --max-turns 30 --model sonnet [--resume <session>]
```

- It runs by its full path and without a shell. The message goes through standard input.
- It only receives a closed list of environment variables, so `ANTHROPIC_API_KEY` and the like never reach it. If `claude auth status` does not report a claude.ai account, or the program says it is using an API key, the app stops, unless the person allowed it where the AI is chosen; then it gets the whole environment.
- If the program offers any tool outside the list, the app also stops.
- It works in its own empty folder, `~/.local/state/vox-ai/asistente`. Claude Code keeps its conversations for that folder in its usual place.
- The tools arrive through a separate port, for this PC only, with a different secret each turn. The secret goes in a private temporary file that is deleted at the end.
- Each conversation takes one turn at a time: 4 minutes for the main one, 10 for a thread. What you write while it answers waits its turn. Stop halts everything, threads included.
- `VOX_IA_MODELO` changes the model.

It can: see the state and what the person moved, see options and tones, adjust, try a saved tone or effect, save both under a new name (up to 3 per turn), and undo. **It cannot:** move the volume, save to A1–B4, delete, rename or replace.

Tone names and comments are treated as data. The instructions help, but the real protection is the tools: even if a comment fools the AI, no tool moves the volume.

### Internet

It uses the web search and page reading of Claude Code, Anthropic or OpenAI. Antigravity CLI only searches. Other services have none, and the assistant is told so. Under each answer the page shows which sites it opened and which only appeared in the search. A web page can carry misleading instructions, so what matters does not depend on the text given to the AI but on what the tools allow.

### Threads

The AI decides when to open a thread: a separate conversation, with its own memory, for a song, a guitarist or any topic. A thread can open sub-threads. The person only talks to the main conversation.

- A thread returns a report to whoever opened it. When the main conversation receives one, it carries on by itself and tells the person.
- **Only the main conversation changes the amp.** Threads can look, not change or save.
- If the main conversation carries on by itself, its changes always wait for "Try it", even with that notice turned off: the sound does not change by surprise while someone is playing.
- Each thread only reaches the ones it opened, and does not see the person's conversation.
- Limits against a loop that burns through the plan: 3 working at once, 3 levels, and 12 threads opened or continued per message from the person. If the plan runs out, everything stops and the app says so.
- The conversation and threads are remembered in `<data>/asistente.json`, on this PC only.

To add another AI program, implement `Proveedor`. It must allow the same things: removing its own tools and using only ours.

## Dictation

Optional, and only on the PC. Settings → Dictation downloads it once (about 690 MB) into `~/.local/share/vox-ai/dictado`, and removes it. The microphone button next to the chat box records until you tap it again, up to one minute, and sends what you said to the assistant. The text appears in the box while you speak, and earlier words may be corrected as you go on. "Check the text before sending it" leaves it in the box instead. If the box already had text, nothing is sent on its own.

- It understands Spanish and English without choosing one, and works without internet once downloaded.
- The audio goes from the page to the app on the same PC, stays in memory and is dropped after writing the text. The assistant only gets the text.
- `src/app/dictado.ts` downloads and checks each file against a fixed SHA-256 or SHA-512, and runs the model in a separate process (`dictado-motor.ts`) that closes after 5 minutes without use. That process uses about 1.3 GB of memory.
- It does not touch the amp or the volume.
- **On the phone the button does not appear:** browsers refuse the microphone without HTTPS. The phone keyboard's own dictation works.

### Voice conversation

The button with bars keeps the microphone open: each time you pause, that phrase goes to the assistant, which answers in writing. The panel shows the phrase while you speak. It starts by asking whether to apply changes on their own. A panel shows that it is listening, lets you change that choice, and ends the conversation. It also ends if you say "end conversation", leave the page or don't speak for 10 minutes.

- **The permission** covers only what you say in that conversation, and ends with it. The server ends it when the page stops sending audio for 6 seconds. What you type still follows the usual notice. If you answered "ask me", it asks even if you had turned that notice off.
- **With permission, nothing asks again.** If you answered yes, everything you ask for by voice is applied, including another amp type, more gain or another sound. If that would lose changes you made and have not saved, they are first saved as a preset of yours, such as "My sound (2)". Some changes can suddenly sound louder; the opening question says so. Undo brings back the previous sound.
- **Current preset or a new one:** the assistant decides from the request. "More echo" adjusts the current preset; "give me a rock sound" makes a new one with its own name. It says which it did. A new one is saved only when you ask or tap Save. This also applies to typed requests.
- The chat keeps showing the latest message. If you scroll up to read, it stays there and an arrow takes you back down; a red dot marks something new.
- "Yes, try it" and "not now" answer the proposal that was on screen when you started speaking. The app matches the whole phrase; the AI does not take part.
- **The volume and its lock do not move.** The AI cannot save to the amp's programs or delete or replace presets, by voice or otherwise.
- **What is not speech:** Silero VAD separates phrases and lets through only speech. In tests with recordings of real guitar, 28 s of distorted guitar gave no phrases and clean guitar gave one false "Hmm.", which conversation mode drops. Speech was understood over a guitar 12 dB quieter; at 6 dB quieter, with distortion, there were errors. It has not been tested in a room with the amp playing. Phrases in other alphabets and fillers are dropped, and the assistant is told not to change anything if the request is unclear. Other people talking nearby are heard too.

**Why this model.** Tested on 27 December 2026 on an i5-9400F, without a graphics card for Parakeet. Whisper's accuracy was measured on a graphics card, and its times on the processor with only 6 clips.

| | Parakeet TDT 0.6B v3 int8 | Whisper small | Whisper large-v3-turbo q5 |
|---|---|---|---|
| Wrong words, real voices in Spanish (20 FLEURS clips) | 2.8 % | 7.9 % | 6.9 % |
| Wrong words, real voices in English (20 FLEURS clips) | 3.9 % | 6.0 % | 4.8 % |
| Spanish phrases with English guitar words, all of those words right (65, synthetic voices) | 17 | 11 (34 with a word list) | 17 (36 with a word list) |
| Time per phrase, median | 0.2 s | 6.8 s | not measured well |
| 2 seconds of silence or noise | writes nothing | invents symbols | invents "Thank you." |

Its weak point is guitar words said in the middle of Spanish: "phaser" comes out as "faser", and "Malmsteen" in several ways. The assistant is told that a name may arrive misheard. The synthetic voices were not always clear, and it has not been measured with a guitarist's own voice.

## Access

- It listens on `127.0.0.1`. With `--red` it also listens on a local network address.
- The phone gets in with a random code that changes at every start, and receives a cookie. 5 mistakes per minute are accepted.
- Every request checks `Host`, `Origin` and the cookie. There is no CORS, and the page loads nothing from the internet.
- **Limits:** on the network it travels as plain HTTP, unencrypted. Anyone with the code controls the app, volume included. Use `--red` only on a network you trust. On the PC itself, any program run by the user can use the app.

## With the real amp

```sh
mkdir -p data           # first time only: the folder for your library
npm run app -- --ampli
```

- Linux only. If `data/` does not exist, the app does not start.
- **Before opening**, it refuses to start if another program holds the amp (`src/candado.ts`), or if a `vox-ai` MCP server from before the lock existed is running. It also copies `data/` to `~/.local/state/vox-ai/respaldos/`.
- It uses the real library, `data/`. In a Git worktree, it uses the main folder's.
- **It also opens without the amp.** It shows "No connection", lets you use presets, library and settings, and tries every 4 seconds. When the amp appears, it saves a copy of its sound, shows it and starts read-only, as on opening.
- **It starts read-only.** It only reads the mode and the sound. To change anything, the person taps "Turn on changes" and confirms that Power Level is at minimum. This is needed at every start, unless they turn that notice off. The AI cannot do it.
- If the connection drops or returns, or someone changes program on the amp, the app discards what was pending, goes back to read-only and locks the volume. The ceiling becomes the lower of the previous one and the volume read.
- It uses a single MIDI connection. `src/app/guardia.ts` checks each message just before sending it: it rejects writes to A1–B4, a sound whose volume differs from the last one read, a volume that does not come from its buttons, and changing the amp type on its own.
- Everything sent and received is logged in `~/.local/state/vox-ai/midi-<date>.jsonl`, on this PC only.

If someone moves the volume on the amp, the app shows it and does not correct it, even above the ceiling. Selecting the same program again on the amp looks the same as moving its knobs, so it does not return to read-only.

### Connection

The app looks for the MIDI port named "Valvetronix X" by itself. "Settings → Connection" shows the state and this PC's ports, and lets you look again, choose a port or type its name.

- Looking only reads the list: it opens no port and sends nothing (`src/app/conexion.ts`).
- Before using a chosen port, the app sends it the mode request, which carries Vox's brand and model and changes nothing. If it does not answer like a Valvetronix X, the app does not use it and keeps the previous connection.
- Changing port goes back to read-only and locks the volume. The AI cannot do it.
- The choice is remembered in `~/.local/state/vox-ai/conexion.json`. It applies to the app, not to the MCP server, which always looks for the port by name.

All of this was tested with simulated ports. **[Not tested on a real amp]**

### The volume when loading a whole sound

The whole-sound message always includes a volume, so the app does this:

1. If up to 8 controls change, and neither the amp type nor an effect type does, it sends them one by one. The volume does not travel.
2. Otherwise it waits until nobody has moved an amp knob for 300 ms, reads the volume and immediately sends that same value. If the amp reports any movement after the reading, it does not send: it reads again.
3. At the end it reads once more. If the volume is not the expected one, it says so and does not correct it.

**What cannot be avoided:** the amp takes about 60 ms to confirm a whole sound. If someone starts turning VOLUME at that very moment, the amp could keep the value from before the turn. The physical knob takes over again as soon as it moves.

### Notices

Each notice has "Don't show again": enabling changes, unsaved adjustments, single controls that may sound louder, presets and amp type, and assistant proposals. This is remembered in `~/.local/state/vox-ai/avisos.json` (the simulator uses its own) and can be turned back on. Without the enabling notice, the app allows changes by itself after reading the amp, on opening and on reconnecting; opening still writes nothing. Raising the ceiling always asks. The AI cannot touch this.

### One program at a time

The app and the MCP server share a lock (`src/candado.ts`), so they cannot use the amp at the same time. Other editors do not know about it: close them first. `vox-ai` versions from before the lock do not respect it either. If the app finds one of those servers running it does not start, and if one appears later it goes back to read-only.

## Licences and terms

- Barlow and Barlow Semi Condensed typefaces: SIL OFL 1.1, in `web/fuentes/OFL.txt`. QR code: `qrcode-generator`, MIT. See [NOTICES](../../NOTICES.md).
- The assistant's harness was written for this project. No code was copied from another.
- The project is under the [MIT licence](../../LICENSE). You use the assistant with your own account or key, under that provider's terms; the providers have not confirmed our reading of them: see the [licence review](licences.md#the-ai-providers-terms).
