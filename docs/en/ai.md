# How the app uses AI

English · [Español](../es/ia.md) · [Home](../../README.md)

**The AI is optional.** Knobs, presets, library, undo and the phone page work without it. Nothing goes to an AI until you write to the assistant. If the chosen AI is not ready, the assistant panel says so and the rest works the same.

## What exists today

| Option | Status | Needs | Cost |
|---|---|---|---|
| No AI | Works | Nothing | None |
| Assistant in the app, through Claude Code (the default) | Works | [Claude Code](https://claude.com/claude-code) installed and signed in with your claude.ai account | Counts against your plan's limits |
| Assistant in the app, with an API key or a program on your PC | Works in tests with a simulated service; no real one tried yet | See [choosing the AI](#choosing-the-ai) | The service's own prices |
| Your own MCP client with this project's server | Works with Claude Code; other clients not tested | An MCP client. See [AGENTS.md](../../AGENTS.md#mcp-server) | Whatever that client costs |

## Choosing the AI

Open "More options → Which AI the assistant uses", or click the AI's name under the assistant's title. This works only on the PC: the phone's connection is not encrypted, so it can see which AI is in use but not change it.

| Service | Needs | Web search | Checked |
|---|---|---|---|
| Claude Code, with your account | The program installed and signed in | Yes | Used for real |
| Anthropic, API key | Key from its console | Yes, billed separately | Simulated service only |
| OpenAI, API key | Key from its platform | Yes, billed separately | Simulated service only |
| Google Gemini, API key | Key from Google AI Studio | No | Simulated service only |
| OpenRouter, API key | Key from OpenRouter | No | Simulated service only |
| Ollama or LM Studio, on this PC | The program open, with a model that supports tools | No | Simulated service only |
| Another service | An address compatible with OpenAI's chat completions | No | Simulated service only |

Fill in the address (endpoint), the API key and the model. The address and a model come filled in for known services. **Test the connection** lists the service's models and checks that the chosen one can use tools, without touching the amp. That test is a real request, so it may cost a very small amount.

- **An API key is billed by the service at its own prices.** A Claude, ChatGPT or Gemini chat subscription does not cover it.
- **The key stays on your PC**, in `~/.local/state/vox-ai/ia.json`, readable only by your user but not encrypted. The page never shows it again, and it is not written to messages or tones. "Delete the saved key" removes it.
- A saved key is used only with the service and site it was typed for. The app requires https, except for programs on this PC or, without a key, on your home network.
- With Anthropic, the app uses `claude-opus-5-6` unless you change it, and turns on the service's own fallback: if a request is declined by a safety filter, another Claude model may answer.

**Google's own program (Antigravity CLI) is not connected.** Its terms allow another program to call it, but we have not confirmed that it can be limited to the amp's tools, which this app requires. Gemini works with an API key.

## Setting up Claude Code

1. Install Claude Code from [its official guide](https://code.claude.com/docs/en/setup). If it is missing, the page that chooses the AI shows the official install command and can run it for you, only after you press the button. It downloads the program from Anthropic; this project does not include it.
2. Run `claude auth login` in a terminal and sign in with your account. The app never sees your password or token.
3. Check it with `claude auth status`, then start the app.

It uses the Sonnet model. You can change it where you choose the AI.

If Claude Code is set up with an API key, the app stops and says so, to avoid charges you did not expect. To use that key, tick "Let Claude Code use an API key" where you choose the AI.

Long research uses more of your plan: see [threads](app.md#threads).

## What is sent, and where

When you write to the assistant, this goes to the AI you chose. With Claude Code, the program on your PC sends it to Anthropic. With an API key, the app sends it to the address you set. With Ollama or LM Studio it goes to that program on your PC, which decides where the model runs.

- your message, the conversation so far and the app's instructions;
- what the AI looks up with its tools: the current sound, the controls you just moved, any pending proposal, your saved tones and effects, with the names, songs, guitar and comments you wrote, and the presets.

If the AI searches the web, its search text goes to the search of Claude Code, Anthropic or OpenAI, and that service opens the pages. The instructions tell the AI not to put your personal data in a search. That is an instruction, not a technical block.

**Not sent:** audio, because the amp's USB does not carry any, and other files on your PC, because the AI has no tool to read them.

## What stays on your PC

- The conversation and the research are in `asistente.json`, inside your data folder. "Start over" clears the conversation, not the research.
- Claude Code keeps its own copy of the conversations in its usual folder. With another AI, the app keeps that copy in `~/.local/state/vox-ai/asistente`.

How long the service keeps the data, and whether it may be used for training, depends on the service, your account and its settings. For Claude Code, see [Claude Code data usage](https://code.claude.com/docs/en/data-usage).

If you turned off Claude Code's telemetry with `DISABLE_TELEMETRY` or a similar variable, the app passes that choice on.

## What the AI cannot do

It cannot move the volume, write to the amp's programs, or delete or replace your tones. No tool exists for any of that. Changes that may sound louder wait for you to tap "Try it", unless you turn that notice off. Details in [the app](app.md#the-assistant).

It cannot hear the amp either. It works from the settings and from what you tell it.
