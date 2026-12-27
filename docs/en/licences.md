# Licence review

English · [Español](../es/licencias.md) · [Home](../../README.md)

This project is under the [MIT licence](../../LICENSE). This page records the review of what it can and cannot cover, made on 27 December 2026. This is a technical review of files and published terms, **not legal advice**.

**In short:** we found nothing in the code or its dependencies that prevents using MIT for the project's own code. MIT does not cover the typefaces, trademarks or the terms of AI providers, and nobody has reviewed the presets legally.

## Fine with MIT

| Item | Licence | Condition |
|---|---|---|
| The project's own code and texts | MIT | Keep [LICENSE](../../LICENSE) in copies |
| Defaults and model descriptions in `src/spec.ts`, from vox-amp-librarian | MIT | Keep its notice, already in [NOTICES.md](../../NOTICES.md) |
| 108 runtime packages | MIT, Apache-2.0, ISC, BSD, 0BSD and Unlicense ([list](#packages)) | npm installs them; they are not copied here. Shipping them inside an installer would mean including their notices |
| TypeScript and its types | Apache-2.0 and MIT | Development only |
| RtMidi, compiled inside `@julusian/midi` | MIT-style, its own text | Same as the packages |
| Icon, flags, graphs and page design | Drawn in the project's code | None |
| Screenshots | Made with the simulator and invented tones | None known |

## Keeps its own licence

| Item | Why MIT does not apply |
|---|---|
| Barlow typefaces in `web/fuentes/` | SIL OFL 1.1. They can ship with the project, but **they stay under OFL**: keep `OFL.txt` and do not sell them on their own |
| Dictation's speech model, Parakeet TDT 0.6B v3 | CC BY 4.0, by NVIDIA. Downloaded only when the person asks, not included here. The app and [NOTICES.md](../../NOTICES.md) credit it. Its engine, sherpa-onnx, is Apache-2.0 |
| Claude Code, and any other provider's program | Governed by its provider's terms. It is not included here, and must not be |
| VOX's PDF documents | Licence not verified. They are linked, not copied. Message numbers and ranges were taken from them as facts |

## Not solved by any code licence

- **VOX, Valvetronix and KORG** are other companies' trademarks. Saying "works with" describes compatibility. The project is now named `tone-desk`, without them. Its code, folders and MCP server still use the internal name `vox-ai`.
- **Marshall, Fender, Mesa Boogie and other gear brands** appear on screen to describe the models. VOX's own documents use other names, such as BRIT 1959.
- **Artist and song names** in the presets describe what a sound resembles. A notice says there is no affiliation, but a notice does not remove every risk.

## The AI provider's terms

You use your own account or API key, under that provider's terms. What follows is our reading, and the providers have not confirmed it.

What [Anthropic's page](https://code.claude.com/docs/en/legal-and-compliance) said on 27 December 2026:

- It allows a person to sign in to the unmodified Claude Code program with their own subscription. The app uses that program, does not modify it and does not handle credentials.
- It does not allow third-party developers to offer Claude.ai login in their own applications, or to route requests through users' plan credentials on their behalf. Developers building products should use API keys.
- A product that runs Claude Code must not remove or restrict any of its sign-in methods, API key included. By default the app leaves out API keys, so nobody is charged by surprise, and offers a setting that allows them.

**Not confirmed:** whether using this app's assistant with a Claude subscription falls on the allowed side. If in doubt, use an API key, or use the app without the assistant: the rest does not depend on it. Google's terms have not been reviewed.

## Copy checks

| Compared with | Result |
|---|---|
| vox-preset-cli (MIT with Commons Clause) | Across the whole history, two generic lines of 35 characters or more match, such as `return new Promise(`. It was used as a reference for protocol notes |
| The pages cited by the presets | 139 of 151 could be read. No run of 8 or more words matches, except lists of knob settings. 12 could not be read |

These checks find literal copies. They do not detect a translation, a paraphrase or rewritten code.

## Not verified

- **Presets, legally.** The texts were written for the project, and some settings come from magazines. Whether 238 presets with those sources raise any claim was not reviewed.
- 12 of the pages cited by the presets.
- OsciTronix (GPL-2.0) and pi-velvetronix: recorded as reference only, but not compared line by line.
- How much protection applies to code written with AI help, which depends on each country.

## Packages

Read from the `package.json` and licence file of each package installed on Linux x64. All agree. `qrcode-generator` and `standardwebhooks` declare MIT but ship no licence file.

| Licence | Packages | Names |
|---|---|---|
| MIT | 94 | `@babel/runtime`, `@hono/node-server`, `@julusian/midi`, `@modelcontextprotocol/sdk`, `@stablelib/base64`, `accepts`, `ajv-formats`, `ajv`, `body-parser`, `bytes`, `call-bind-apply-helpers`, `call-bound`, `content-disposition`, `content-type`, `cookie-signature`, `cookie`, `cors`, `cross-spawn`, `debug`, `depd`, `dunder-proto`, `ee-first`, `encodeurl`, `es-define-property`, `es-errors`, `es-object-atoms`, `escape-html`, `etag`, `eventsource-parser`, `eventsource`, `express-rate-limit`, `express`, `fast-deep-equal`, `finalhandler`, `forwarded`, `fresh`, `function-bind`, `get-intrinsic`, `get-proto`, `gopd`, `has-symbols`, `hasown`, `hono`, `http-errors`, `iconv-lite`, `ip-address`, `ipaddr.js`, `is-promise`, `jose`, `json-schema-to-ts`, `json-schema-traverse`, `math-intrinsics`, `media-typer`, `merge-descriptors`, `mime-db`, `mime-types`, `ms`, `negotiator`, `node-addon-api`, `object-assign`, `object-inspect`, `on-finished`, `parseurl`, `path-key`, `path-to-regexp`, `pkce-challenge`, `pkg-prebuilds`, `proxy-addr`, `qrcode-generator`, `range-parser`, `raw-body`, `require-from-string`, `router`, `safer-buffer`, `send`, `serve-static`, `shebang-command`, `shebang-regex`, `side-channel-list`, `side-channel-map`, `side-channel-weakmap`, `side-channel`, `standardwebhooks`, `statuses`, `toidentifier`, `ts-algebra`, `type-is`, `unpipe`, `vary`, `zod` |
| Apache-2.0 | 2 | `@anthropic-ai/sdk`, `@opentelemetry/api` |
| Unlicense | 1 | `fast-sha256` |
| ISC | 7 | `inherits`, `isexe`, `once`, `setprototypeof`, `which`, `wrappy`, `zod-to-json-schema` |
| BSD-3-Clause | 2 | `fast-uri`, `qs` |
| BSD-2-Clause | 1 | `json-schema-typed` |
| 0BSD | 1 | `tslib` |

Development: `@typescript/typescript-linux-x64`, `typescript` (Apache-2.0), `@types/node`, `undici-types` (MIT).
