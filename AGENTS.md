# Instructions for AI agents

tone-desk (called `vox-ai` in its code and folders) controls a VOX Valvetronix VT20X/VT40X/VT100X guitar amp over USB MIDI. A real amp can get loud enough to hurt someone's hearing, so read the rules first. Human documentation: [README.md](README.md) (English), [README.es.md](README.es.md) (Spanish). This file in Spanish: [AGENTS.es.md](AGENTS.es.md).

## Rules

1. **Use the simulator unless the person asks for the real amp.** Never add `--ampli` on your own.
2. **Never change the amp's volume**, and never work around the volume lock, by script or otherwise.
3. **Do not change the live sound without the person's OK.** Before the first change, ask them to turn POWER LEVEL to minimum. This includes the MCP tools `try_tone`, `adjust_parameter` and `restore_live`.
4. **Do not write to the amp's programs (A1 to B4).** `save_to_slot` is permanent and has not been tested on a real amp. Use it only if the person names the tone and the program, sees what would be replaced and confirms.
5. **Do not use `sudo`** or install system packages without asking. A normal install does not need it.
6. **Only one program may use the amp.** Do not kill a process to free it: ask the person to close it.
7. **Do not commit** `data/`, `data-simulador/` or `personal/`: they hold the person's own tones.
8. Do not turn on "changes" in the app, tick "Don't show again", or use `--red` for the person.

## Install and check

Needs Node.js 20 or later, npm and Git. Run each step and check its result before the next one.

```sh
node --version     # v20 or later
git clone https://github.com/fr4j4/tone-desk.git
cd tone-desk
npm ci             # exit code 0
npm test           # "fail 0"; one test is skipped without personal backups
```

- Recent npm versions may warn that the install script of `@julusian/midi` was not approved. If `npm test` passes, nothing needs approving: the package ships ready-made binaries.
- The tests use a simulated amp. They never open the real one.

## Run with the simulator

```sh
npm run app        # keeps running; start it in the background
```

It prints `SIMULADOR: no hay ningún ampli conectado.` when it is ready (terminal messages are in Spanish). In another terminal:

```sh
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4040   # 200
```

Then tell the person to open <http://127.0.0.1:4040>. If the port is taken, use `npm run app -- --puerto 4041`. Stop it with Ctrl+C or SIGTERM.

## Run with the real amp

Linux only, and only when the person asks. First ask them to turn POWER LEVEL to minimum, connect the amp and close other editors.

```sh
grep -i valvetronix /proc/asound/cards   # the amp should be listed
mkdir -p data                            # created on its own if missing
npm run app -- --ampli                   # prints "AMPLI REAL" and starts read-only
```

The person turns on changes in the page. That step is theirs, not yours.

| Message | Meaning |
|---|---|
| `No encuentro el puerto MIDI` | The amp is off or not connected. The app opens anyway and connects by itself; see Settings → Connection |
| `Otro programa de vox-ai está usando el ampli` | The app or an MCP server is already using it |
| `No encuentro la biblioteca` | The folder given with `--datos` does not exist |

## The app's assistant

Optional. The person chooses the AI in the page, under Settings → Assistant: Claude Code (preselected), Antigravity CLI, an API key (Anthropic, OpenAI, Google Gemini, OpenRouter or another compatible service) or a local model (Ollama, LM Studio). See [the options](docs/en/ai.md#choosing-the-ai).

The official programs need the person's own sign-in: check Claude Code with `claude auth status`; they sign in themselves with `claude auth login` or `agy login`. They type any API key in the page themselves. Do not ask for a key, type it or read `~/.local/state/vox-ai/ia.json`, and do not press the page's install button for them.

## MCP server

`.mcp.json` registers a server called `vox-ai` for Claude Code, which asks the person to approve it. Other MCP clients can run it too (see below). **It talks to the real amp; there is no simulator mode.** It takes the amp only during each operation, and cannot use it while the app is open with `--ampli`.

```sh
npm run build      # creates dist/, needed before the first use
```

For another MCP client, run `node dist/src/main.js` over stdio from this folder. Set the environment variable `VOX_READ_ONLY=1` to block every change to the amp.

| Tools | Changes the amp? |
|---|---|
| `read_current_tone`, `read_slot`, `list_options` | No |
| `list_tones`, `get_tone`, `save_tone`, `list_snapshots` | No, only the library on the PC |
| `try_tone`, `adjust_parameter`, `restore_live` | The current sound, unsaved |
| `save_to_slot` | **Yes, permanently** |

After a change, report `mismatches`, `mayBeLouder` and `ignoredVolume` if they are not empty.

## Working on the code

- TypeScript in `src/`, tests in `test/`, the page in `web/` with no build step. Run `npm test` before you finish.
- Code comments and on-screen texts are mostly in Spanish. Every new on-screen text needs its translation in `web/idiomas/en.json`, and every preset in `presets/idiomas/en.json`; the tests check it.
- Documentation exists in both languages: change `docs/en/` and `docs/es/` together (also `AGENTS.md` with `AGENTS.es.md`, and the two READMEs), and keep the marks that say how each claim was checked.
- Do not copy code from vox-preset-cli or OsciTronix: their licences set conditions. See [sources](docs/en/sources.md).
- Start with [design and safety](docs/en/design.md) and [the app](docs/en/app.md).
