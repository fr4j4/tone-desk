# How the app uses AI

English · [Español](../es/ia.md) · [Home](../../README.md)

**The AI is optional.** Knobs, presets, library, undo and the phone page work without it. Nothing goes to an AI until you write to the assistant. If the chosen AI is not ready, the assistant panel says so and the rest works the same.

## What exists today

| Option | Status | Needs | Cost |
|---|---|---|---|
| No AI | Works | Nothing | None |
| Assistant in the app, through Claude Code (the default) | Works | [Claude Code](https://claude.com/claude-code) installed and signed in with your claude.ai account | Counts against your plan's limits |
| Assistant in the app, with an API key or a program on your PC | Works in tests with a simulated service; of the real ones, only Antigravity CLI | See [choosing the AI](#choosing-the-ai) | The service's own prices |
| Your own MCP client with this project's server | Works with Claude Code; other clients not tested | An MCP client. See [AGENTS.md](../../AGENTS.md#mcp-server) | Whatever that client costs |

## Choosing the AI

Open "Settings" (the gear) → "Assistant". Addresses and API keys can only be typed on the PC, because the phone's connection is not encrypted. From the phone you can still [change the model](#changing-the-model) among the AIs you already set up.

| Service | Needs | Web search | Checked |
|---|---|---|---|
| Claude Code, with your account | The program installed and signed in | Yes | Used for real |
| Antigravity CLI, with your Google account | The program installed and signed in | Yes, without opening pages | Real program, with a simulated amp |
| Anthropic, API key | Key from its console | Yes, billed separately | Simulated service only |
| OpenAI, API key | Key from its platform | Yes, billed separately | Simulated service only |
| Google Gemini, API key | Key from Google AI Studio | No | Simulated service only |
| OpenRouter, API key | Key from OpenRouter | No | Simulated service only |
| Ollama or LM Studio, on this PC | The program open, with a model that supports tools | No | Simulated service only |
| Another service | An address compatible with OpenAI's chat completions | No | Simulated service only |

Fill in the address (endpoint), the API key and the model. The address and a model come filled in for known services. **Test the connection** lists the service's models and checks that the chosen one can use tools, without touching the amp. That test is a real request, so it may cost a very small amount.

- **An API key is billed by the service at its own prices.** A Claude, ChatGPT or Gemini chat subscription does not cover it.
- **The key stays on your PC**, in `~/.local/state/vox-ai/ia.json`, readable only by your user but not encrypted. The page never shows it again, and it is not written to messages or presets. "Delete the saved key" removes it.
- A saved key is used only with the service and site it was typed for. The app requires https, except for programs on this PC or, without a key, on your home network.
- With Anthropic, the app uses `claude-opus-5-6` unless you change it, and turns on the service's own fallback: if a request is declined by a safety filter, another Claude model may answer.

### Changing the model

The button under the assistant's title shows the model in use. It opens a list of the AIs that are ready, on the PC and on the phone.

- The new model answers from the next message. The conversation goes on: if it can't be resumed as it is, the model gets a recap of the latest part. Research uses the same model.
- Claude Code shows short names (Haiku, Sonnet, Opus and Fable), which [always lead to the newest version](https://code.claude.com/docs/en/model-config). Depending on your plan, Fable may be billed separately.
- For the others, each service is asked for its list, which is remembered for 10 minutes. "Refresh the list" asks again. Models whose names suggest they don't chat, such as voice or image models, are hidden.
- If a model is missing, type its exact name in the search box. The list does not check that a model can use tools: **Test the connection** does.

Checked with simulated services and programs.

### Antigravity CLI

Google's official program is Antigravity CLI (`agy`), which replaced Gemini CLI for personal accounts. It has no switch to keep only this app's tools, so the app limits it in three ways:

1. It runs with an agent of its own that leaves out the program's tools and your other MCP servers.
2. Rules for that run deny files, commands and web pages. Your own settings file is not changed.
3. The app checks that the agent was loaded and reads every tool the program says it uses. If one is outside the list, it stops the program and says so. It does not go by the list announced at the start: version 1.6.4 names all of its own tools there, even when the agent does not have them.

Three of the program's own tools cannot be removed: `list_resources`, `read_resource` and `manage_task`. With no other server and no commands, they have nothing to reach. It can search the web but not open the pages.

**Tested with the real program** (version 1.6.4, one model) and a simulated amp: it prepared a sound and adjusted it, and it did not read a file, run a command, open a page or move the volume when asked to. The rules that deny reading files and running commands were also tested without the app's agent, and they blocked both. Stopping it when it uses another tool was only tested with a simulated program that follows [its documentation](https://antigravity.google/docs/cli/headless). When it searches, the program does not hand over the list of pages: the model writes the links, and they can be long Google addresses. Users [report](https://wpnews.pro/news/google-antigravity-acp-using-custom-agent-consumes-4x-quota-per-token) that Google counts requests made with a custom agent at a higher rate, about four times, against the plan's limits.

To set it up, install it from [Google's guide](https://antigravity.google/docs/getting-started/) or with the button in the app, and run `agy login`. The program keeps its own copy of each conversation in `~/.gemini/antigravity-cli`.

## Setting up Claude Code

1. Install Claude Code from [its official guide](https://code.claude.com/docs/en/setup). If it is missing, the page that chooses the AI shows the official install command and can run it for you, only after you press the button. It downloads the program from Anthropic; this project does not include it.
2. Run `claude auth login` in a terminal and sign in with your account. The app never sees your password or token.
3. Check it with `claude auth status`, then start the app.

It starts with the Sonnet model. You can change it [from the chat](#changing-the-model).

If Claude Code is set up with an API key, the app stops and says so, to avoid charges you did not expect. To use that key, tick "Let Claude Code use an API key" where you choose the AI.

Long research uses more of your plan: see [threads](app.md#threads).

## What is sent, and where

When you write to the assistant, this goes to the AI you chose. With Claude Code, the program on your PC sends it to Anthropic; with Antigravity CLI, to Google. With an API key, the app sends it to the address you set. With Ollama or LM Studio it goes to that program on your PC, which decides where the model runs.

- your message, the conversation so far and the app's instructions;
- what the AI looks up with its tools: the current sound, the controls you just moved, any pending proposal, your saved presets and effects, with the names and details you wrote, and the app's presets.

If the AI searches the web, its search text goes to the search of Claude Code, Antigravity CLI, Anthropic or OpenAI, and that service opens the pages, except Antigravity CLI, which only searches. The instructions tell the AI not to put your personal data in a search. That is an instruction, not a technical block.

**Not sent:** the amp's audio, because its USB does not carry any; your voice, because [dictation](app.md#dictation) turns it into text on the PC; and other files on your PC, because the AI has no tool to read them.

## What stays on your PC

- The conversation and the research are in `asistente.json`, inside your data folder. "Start over" clears the conversation, not the research.
- Claude Code keeps its own copy of the conversations in its usual folder. With another AI, the app keeps that copy in `~/.local/state/vox-ai/asistente`.

How long the service keeps the data, and whether it may be used for training, depends on the service, your account and its settings. For Claude Code, see [Claude Code data usage](https://code.claude.com/docs/en/data-usage).

If you turned off Claude Code's telemetry with `DISABLE_TELEMETRY` or a similar variable, the app passes that choice on.

## What the AI cannot do

It cannot move the volume, write to the amp's programs, or delete or replace your presets. No tool exists for any of that. Changes that may sound louder wait for you to tap "Try it", unless you turn that notice off. Details in [the app](app.md#the-assistant).

It cannot hear the amp either. It works from the settings and from what you tell it.
