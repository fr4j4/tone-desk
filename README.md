# tone-desk

English · [Español](README.es.md)

An amp controller for the VOX Valvetronix VT40X (VT20X and VT100X untested), from Linux over USB. Adjust it from a page on your PC or phone, load 238 presets, and create and save your own. An optional [AI assistant](#the-assistant) can also propose changes.

![The app, with the simulator](docs/capturas/en/desktop.png)

You can try everything without an amp: it starts with a simulator.

## Before you connect an amp

**A tone change can suddenly sound much louder.** Turn POWER LEVEL to minimum before you connect, load a preset or change program, then raise it little by little. The volume is locked by default, but the program does not measure sound, and selecting a program on the amp loads whatever volume is stored in it.

## Install

You need [Node.js](https://nodejs.org) 20 or later and Git.

```sh
git clone https://github.com/fr4j4/tone-desk.git
cd tone-desk
npm ci
npm run app
```

Open <http://127.0.0.1:4040> and choose your language. **Settings** (the gear) holds the language, the assistant and your copies. Close the app with Ctrl+C. Terminal messages are in Spanish for now.

**Rather have an AI install it?** Give your agent this: *"Install https://github.com/fr4j4/tone-desk following its AGENTS.md. Use only the simulator."*

## Use your amp

Linux only. Close any other editor, turn POWER LEVEL to minimum, switch the amp on and connect it by USB. No driver is needed.

```sh
mkdir -p data
npm run app -- --ampli
```

It starts read-only. To change the sound, tap **Turn on changes**. To use it from your phone as well, add `--red` after `--ampli`, only on a network you trust.

## The assistant

Optional: the knobs, presets and library work without it. You choose which AI it uses in **Settings** (the gear) → **Assistant**:

| Option | What you need | What has been tested |
|---|---|---|
| Claude Code (preselected) | The program, signed in with your Claude account | Used for real |
| Antigravity CLI | Google's program, signed in with your Google account | Simulated program only |
| API key: Anthropic, OpenAI, Google Gemini or OpenRouter | A key from that service, billed by them | Simulated service only |
| Ollama or LM Studio | A model on your PC that can use tools | Simulated service only |
| Another service | An OpenAI-compatible address | Simulated service only |

A subscription counts against your plan's limits; an API key is billed at the service's prices. See [how to set each one up, what it sends and what it costs](docs/en/ai.md#choosing-the-ai).

Whatever you choose, it cannot move the volume or write to the amp's programs. Before this app is published, provider terms still need checking: Anthropic's are [not confirmed](docs/en/licences.md#before-publishing-the-ai-providers-terms) and Google's have not been reviewed.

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

None yet, so no permission to reuse the code has been granted. Third-party notices are in [NOTICES.md](NOTICES.md).

An independent project. It is not affiliated with or endorsed by VOX, KORG, Anthropic, Google, OpenAI or the artists mentioned in the presets. Names and trademarks belong to their owners and only describe compatibility or what a sound resembles.
