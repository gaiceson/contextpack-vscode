# ContextPack — AI Code Context & Token Bundler

Right-click any file or folder in VS Code (or Cursor / Windsurf and other VS Code-compatible editors) and copy a complete, AI-ready context bundle — **file tree + language-tagged code blocks + estimated Claude/GPT token count** — in one click.

Paste it straight into Claude, ChatGPT, Gemini, Cursor, Windsurf, Continue or any chat-based coding assistant.

- [Install from the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=ohtoson.contextpack)
- [Download the latest `.vsix` from GitHub Releases](https://github.com/gaiceson/contextpack-vscode/releases)
- [Get ContextPack Pro ($19 one-time lifetime license)](https://gaiceson.gumroad.com/l/contextpack-pro)

---

## Features

| Feature | Free | Pro ($19 one-time, lifetime) |
| --- | :---: | :---: |
| Bundle selected files / folders from the Explorer right-click menu | ✅ up to **15 files** per copy | ✅ **unlimited** files & workspaces |
| File tree + language-aware fenced code blocks (Markdown) | ✅ | ✅ |
| Estimated token count — Claude & GPT (real-time, in the status bar & header) | ✅ | ✅ |
| Automatic `.gitignore` + binary file exclusion | ✅ | ✅ |
| **Sensitive data masking** — API keys, AWS / OpenAI / GitHub / Stripe / Slack tokens, private keys, JWTs, `.env` values → `[REDACTED]` | — | ✅ |
| **Output formats** — Markdown, Claude XML (`<file path="...">`), JSON | Markdown | ✅ Markdown / Claude XML / JSON |
| **Preset profiles** — save & one-click apply format, wrapper, filters | — | ✅ |
| **Prompt wrappers** — Code Review / Bug Hunt / Refactor | — | ✅ |

### ContextPack Pro — $19 one-time lifetime license

Unlock unlimited bundling, automatic secret masking, Claude XML / JSON output, saved presets and one-click prompt wrappers with a single purchase — no subscription.

👉 **https://gaiceson.gumroad.com/l/contextpack-pro**

After checkout, Gumroad emails you a license key. In VS Code run **`ContextPack: Activate Pro License…`**, paste the key, and Pro unlocks immediately. The license is verified with Gumroad and cached locally for **7 days offline grace** (Pro keeps working without internet for up to 7 days after the last successful check). Refunds, disputes and chargebacks lock Pro immediately.

---

## Usage

1. **Explorer right-click** — select one or more files / folders → **Copy Context**.
2. **Command Palette** (`Ctrl/Cmd + Shift + P`):
   - `ContextPack: Copy Context` — bundle the Explorer selection
   - `ContextPack: Copy Active File Context` — bundle the open file
   - `ContextPack: Copy Workspace Context` — bundle the whole workspace
   - `ContextPack: Open Menu` — all commands in one Quick Pick
3. Paste into your AI chat. The bundle looks like this:

```markdown
# Context Pack

> **Files:** 2 · **Estimated tokens:** ~182 tokens (Claude) / ~175 (GPT)

## File Tree

```text
├── README.md
└── src/
    └── index.ts
```

## Files

### `src/index.ts`

```typescript
export const hello = (name: string) => `hi ${name}`;
```
```

### Output formats (Pro)

- **Markdown** (Free default) — file tree + fenced code blocks.
- **Claude XML** (Pro) — `<context_pack>` with `<file path="...">` elements, ideal for Claude Projects and XML-friendly prompts.
- **JSON** (Pro) — `{ files: [{ path, language, tokens, content }], tree, stats }` with per-file token counts.

### Secret masking (Pro)

When **ContextPack: Mask Secrets** is on (default), Pro bundles replace sensitive values with `[REDACTED]` before anything touches your clipboard:

- OpenAI (`sk-…`, `sk-proj-…`), Anthropic (`sk-ant-…`), GitHub (`ghp_…`, `github_pat_…`), AWS access key IDs (`AKIA…`), Google API keys (`AIza…`), Slack (`xoxb-…`), Stripe (`sk_live_…`), Hugging Face, npm, SendGrid tokens
- JWTs, `Bearer` tokens, credentials in URLs (`postgres://user:pass@…`)
- `-----BEGIN … PRIVATE KEY-----` blocks
- `api_key = "…"`, `password: …`, `"clientSecret": "…"` style assignments
- **every value inside `.env` / `.env.*` files**

The Free tier never modifies file contents, so secrets are **not** masked on Free. If ContextPack spots a potential secret in a Free bundle it shows a warning after copying so you can upgrade or remove the file.

### Presets & prompt wrappers (Pro)

- `ContextPack: Save Current Settings as Preset (Pro)` — store output format, prompt wrapper, masking, filters and size limit under a name.
- `ContextPack: Apply Preset (Pro)` / `Delete Preset (Pro)` — one-click switch.
- `ContextPack: Select Prompt Wrapper (Pro)` — prepend a **Code Review**, **Bug Hunt** or **Refactor** instruction block.
- `ContextPack: Select Output Format (Pro)` — Markdown / Claude XML / JSON.

---

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `contextpack.outputFormat` | `markdown` | `markdown` (Free), `claude-xml`, `json` (Pro) |
| `contextpack.promptWrapper` | `none` | `none`, `code-review`, `bug-hunt`, `refactor` (Pro) |
| `contextpack.includeFileTree` | `true` | Include the ASCII file tree |
| `contextpack.maskSecrets` | `true` | Mask secrets (Pro; Free never masks) |
| `contextpack.respectGitignore` | `true` | Respect the workspace root `.gitignore` when collecting folders |
| `contextpack.maxFileSizeKB` | `256` | Skip files larger than this |
| `contextpack.excludePatterns` | `[]` | Extra gitignore-style exclude patterns, e.g. `**/*.snap` |
| `contextpack.tokenModel` | `both` | Show Claude + GPT estimates, or only one |

`.git` and `node_modules` are always skipped while walking folders, and `.gitignore` itself is never bundled.

---

## Privacy & network use

- **No telemetry.** ContextPack collects and sends no analytics, usage data or code.
- **Local by default.** Bundling, filtering, token estimation and secret masking run entirely on your machine.
- **Network use:** the *only* network request is license verification — `POST https://api.gumroad.com/v2/licenses/verify` — made when you activate a Pro key and at most once every 24 hours afterwards. It sends only your license key and the product ID. Your code never leaves your machine.
- **No obfuscation.** The extension is a normal, readable esbuild bundle built from the TypeScript source in this repository (`minify: false`), with zero runtime npm dependencies.
- **Open source:** [MIT License](./LICENSE).

---

## Install from a `.vsix`

1. Download `contextpack-1.0.0.vsix` from [Releases](https://github.com/gaiceson/contextpack-vscode/releases).
2. In VS Code: **Extensions → `…` → Install from VSIX…** (or `code --install-extension contextpack-1.0.0.vsix`).
3. Cursor / Windsurf: same menu (they are VS Code forks and accept `.vsix` files).

---

## Development

```bash
npm install
npm run typecheck     # tsc --noEmit
npm test              # Vitest unit + integration suite
npm run build         # esbuild → dist/extension.js (unminified)
npm run smoke         # loads the built dist/extension.js against a mock VS Code host
npm run package       # @vscode/vsce package → contextpack-1.0.0.vsix
```

Project layout:

```
src/
  extension.ts        VS Code glue: commands, Explorer menu, status bar, clipboard
  config.ts           product / Gumroad / limits configuration
  core/
    bundler.ts        pure pipeline: filter → gate → mask → tree → format → tokens
    tokenizer.ts      Claude / GPT token estimator (no external model)
    tree.ts           ASCII file tree
    ignore.ts         .gitignore matcher
    secrets.ts        secret detection & [REDACTED] masking
    formatters.ts     Markdown / Claude XML / JSON output
    prompts.ts        prompt wrappers
    presets.ts        preset profiles
    license.ts        Gumroad verification + 7-day offline grace cache
    languages.ts      extension → language / binary detection
tests/                Vitest suite (unit + extension integration with a VS Code mock)
scripts/              test runner + built-bundle smoke test
```

---

## License

MIT © Ohtoson — https://github.com/gaiceson
