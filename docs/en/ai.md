# How the app uses AI

English · [Español](../es/ia.md) · [Home](../../README.md)

**The AI is optional.** Knobs, presets, library, undo and the phone page work without it. Nothing goes to an AI until you write to the assistant. If Claude Code is not installed or signed in, the assistant panel says so and the rest works the same.

## What exists today

| Option | Status | Needs | Cost |
|---|---|---|---|
| No AI | Works | Nothing | None |
| Assistant in the app, through Claude Code | Works | [Claude Code](https://claude.com/claude-code) installed and signed in with your claude.ai account | Counts against your plan's limits |
| Your own MCP client with this project's server | Works with Claude Code; other clients not tested | An MCP client. See [AGENTS.md](../../AGENTS.md#mcp-server) | Whatever that client costs |

<!-- PROVIDERS: update this section when provider settings land in the app. -->
> **In progress: choosing a provider.** Settings to pick a provider, use an API key with your own endpoint, or use other models such as Gemini are being built. **None of that is available yet.** This section will describe them when they are.

## Setting up the assistant

1. Install Claude Code from [its official page](https://claude.com/claude-code). This project does not install it for you.
2. Run `claude auth login` in a terminal and sign in with your account. The app never sees your password or token.
3. Check it with `claude auth status`, then start the app.

It uses the Sonnet model. To change it, set the `VOX_IA_MODELO` variable when starting the app. Long research uses more of your plan: see [threads](app.md#threads).

## What is sent, and where

When you write to the assistant, the app runs Claude Code on your PC, and Claude Code sends this to Anthropic:

- your message, the conversation so far and the app's instructions;
- what the AI looks up with its tools: the current sound, the controls you just moved, any pending proposal, your saved tones and effects, with the names, songs, guitar and comments you wrote, and the presets.

If the AI searches the web, its search text goes to Claude Code's search, and Claude Code opens the pages it reads. The instructions tell the AI not to put your personal data in a search. That is an instruction, not a technical block.

**Not sent:** audio, because the amp's USB does not carry any, and other files on your PC, because the AI has no tool to read them.

## What stays on your PC

- The conversation and the research are in `asistente.json`, inside your data folder. "Start over" clears the conversation, not the research.
- Claude Code keeps its own copy of the conversations in its usual folder.

How long Anthropic keeps the data, and whether it may be used for training, depends on your account and its settings: see [Claude Code data usage](https://code.claude.com/docs/en/data-usage).

**Known limit:** the app passes Claude Code only a closed list of environment variables. If you turned off its telemetry with `DISABLE_TELEMETRY` or a similar variable, that choice does not reach it here.

## What the AI cannot do

It cannot move the volume, write to the amp's programs, or delete or replace your tones. No tool exists for any of that. Changes that may sound louder wait for you to tap "Try it", unless you turn that notice off. Details in [the app](app.md#the-assistant).

It cannot hear the amp either. It works from the settings and from what you tell it.
