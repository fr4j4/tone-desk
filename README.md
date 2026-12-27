# tone-desk

English · [Español](README.es.md)

An amp controller for the VOX Valvetronix VT40X (VT20X and VT100X untested), from Linux over USB. Adjust it from a page on your PC or phone, load 238 presets, and create and save your own. An optional [AI assistant](#the-assistant) can also propose changes.

**Jump to:** [Install with an AI](#install-with-an-ai) · [Install by hand](#install-by-hand) · [Use your amp](#use-your-amp)

You can try everything without an amp: it starts with a simulator.

## Before you connect an amp

> [!WARNING]
> **A tone change can suddenly sound much louder.** Turn POWER LEVEL to minimum before you connect, load a preset or change program, then raise it little by little. The volume is locked by default, but the program does not measure sound, and selecting a program on the amp loads whatever volume is stored in it.

## Install with an AI

Copy this whole block and paste it into a coding agent that can run commands on your computer, such as Claude Code. There is nothing to edit.

```text
Install tone-desk on this computer and leave it running with its simulator.
It controls a guitar amp, but do not use a real amp now.

1. Check that Node.js 20 or later, npm and Git are installed. If one is missing,
   tell me how to install it and wait. Do not use sudo or install system
   packages without asking me.
2. Run: git clone https://github.com/fr4j4/tone-desk.git
3. In the tone-desk folder, run: npm ci
4. In the same folder, run "npm run app" in the background and check that
   http://127.0.0.1:4040 answers. If that port is taken, use:
   npm run app -- --puerto 4041
5. Tell me which address to open and how to stop the app.

Safety rules: an amp can get loud enough to hurt hearing. Never add --ampli or
--red, never change the amp's volume, do not use the amp's MCP tools, and do not
save anything to the amp. If a step fails, show me the error.
The project's AGENTS.md has more detail.
```

## Install by hand

You need [Node.js](https://nodejs.org) 20 or later (npm comes with it) and [Git](https://git-scm.com/downloads). Run these in a terminal, one at a time.

**1. Check what you have.** The first number must be 20 or higher.

```sh
node --version
```

```sh
git --version
```

**2. Download the project.**

```sh
git clone https://github.com/fr4j4/tone-desk.git
```

**3. Enter its folder.**

```sh
cd tone-desk
```

**4. Install what it needs.**

```sh
npm ci
```

**5. Start the app with the simulator.**

```sh
npm run app
```

**6. Open <http://127.0.0.1:4040>** in your browser and choose your language. **Settings** (the gear) holds the amp connection, the language, the assistant and your copies.

To close the app, press Ctrl+C. To open it again, go to the `tone-desk` folder and run `npm run app`. Terminal messages are in Spanish for now.

### If something fails

| What you see | What to do |
|---|---|
| `command not found` for `node` or `git` | Install it from the links above, then open a new terminal |
| `node --version` shows less than 20 | Install a newer Node.js |
| `El puerto 4040 está ocupado` (port taken) | The app may already be open. If not, run `npm run app -- --puerto 4041` and open port 4041 |
| npm warns that an install script was not approved | You can ignore it if the app starts |
| Anything else | Copy the whole message and give it to an AI, or open an issue |

![The app, with the simulator](docs/capturas/en/desktop.png)

## Use your amp

Linux only. Close any other editor, turn POWER LEVEL to minimum, switch the amp on and connect it by USB. No driver is needed.

```sh
mkdir -p data
npm run app -- --ampli
```

If the amp is off, the app opens anyway and connects when you turn it on. If it is not found, go to **Settings → Connection**.

It starts read-only. To change the sound, tap **Turn on changes**. To use it from your phone as well, add `--red` after `--ampli`, only on a network you trust.

## The assistant

Optional: the knobs, presets and library work without it. You choose which AI it uses in **Settings** (the gear) → **Assistant**:

| Option | What you need | What has been tested |
|---|---|---|
| Claude Code (preselected) | The program, signed in with your Claude account | Used for real |
| Antigravity CLI | Google's program, signed in with your Google account | Real program, with a simulated amp |
| API key: Anthropic, OpenAI, Google Gemini or OpenRouter | A key from that service, billed by them | Simulated service only |
| Ollama or LM Studio | A model on your PC that can use tools | Simulated service only |
| Another service | An OpenAI-compatible address | Simulated service only |

A subscription counts against your plan's limits; an API key is billed at the service's prices. See [how to set each one up, what it sends and what it costs](docs/en/ai.md#choosing-the-ai).

Whatever you choose, it cannot move the volume or write to the amp's programs. You use your own account or key, under that provider's terms. Our [reading of Anthropic's terms](docs/en/licences.md#the-ai-providers-terms) has not been confirmed by Anthropic, and Google's terms have not been reviewed.

You can also use the amp from an MCP client, such as Claude Code: see [AGENTS.md](AGENTS.md#mcp-server).

## What has been tested

| | Status |
|---|---|
| VT40X on Linux (CachyOS): reading, live changes, loading and restoring sounds | Tested on a real amp |
| App with the real amp | Gain and loading whole sounds; the rest only with the simulator |
| Saving to the amp's programs (A1 to B4), available only through MCP | **Simulator only** |
| Presets | Validated, **not checked by ear** |
| VT20X and VT100X | Not tested. VOX documents the same protocol |
| Other Linux distributions | Not tested |
| Windows and macOS | Not tested. The real amp does not work there |

## Your data

Your presets and copies live in `data/` (`data-simulador/` with the simulator). Git ignores both, so **make your own backup**.

## Documentation

- [The app and its assistant](docs/en/app.md)
- [How it uses AI](docs/en/ai.md): what is sent, costs, and using it without AI
- [Presets and their sources](docs/en/presets.md)
- [The amp](docs/en/amp.md) and [its MIDI protocol](docs/en/protocol.md)
- [Design and safety](docs/en/design.md)
- [Ideas](docs/en/ideas.md)
- [Sources](docs/en/sources.md) and [licence review](docs/en/licences.md)

## Licence

[MIT](LICENSE). It covers this project's own code and texts. The typefaces and third-party code keep their own licences: see [NOTICES.md](NOTICES.md).

An independent project. It is not affiliated with or endorsed by VOX, KORG, Anthropic, Google, OpenAI or the artists mentioned in the presets. Names and trademarks belong to their owners and only describe compatibility or what a sound resembles.
