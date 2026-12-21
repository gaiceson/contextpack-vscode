# ContextPack — AI Code Context & Token Bundler

Right-click any file or folder in VS Code (or a VS Code-compatible editor) and copy an AI-ready context bundle in one click: **file tree + language-tagged code blocks + estimated Claude/GPT token count**.

- [Download the latest `.vsix` from GitHub Releases](https://github.com/gaiceson/contextpack-vscode/releases)
- [Source code on GitHub](https://github.com/gaiceson/contextpack-vscode)

---

## Features

| Feature | Free | Pro ($19 one-time lifetime license) |
| --- | :---: | :---: |
| Bundle selected files / folders from the Explorer right-click menu | ✅ up to **15 files** per copy | ✅ **unlimited** files & workspaces |
| File tree + language-aware fenced code blocks (Markdown) | ✅ | ✅ |
| Estimated token count — Claude & GPT (bundle header and status bar) | ✅ | ✅ |
| Automatic `.gitignore` and binary file exclusion | ✅ | ✅ |
| **Sensitive data masking** — secrets become `[REDACTED]` before copying | — | ✅ |
| **Output formats** — Markdown / Claude XML (`<file path="...">`) / JSON | Markdown | ✅ all three |
| **Preset profiles** — save and apply format, wrapper and filters in one click | — | ✅ |
| **Prompt wrappers** — Code Review / Bug Hunt / Refactor | — | ✅ |

### ContextPack Pro — $19 one-time lifetime license

Unlock unlimited bundling, automatic secret masking, Claude XML / JSON output, saved presets and one-click prompt wrappers with a single purchase — no subscription.

👉 **https://gaiceson.gumroad.com/l/contextpack-pro**

After checkout your receipt includes a license key. In the editor run **`ContextPack: Activate Pro License…`**, paste the key, and Pro unlocks immediately. The license is verified with the license service and cached locally for **7 days offline grace** — Pro keeps working without internet for up to 7 days after the last successful check. Refunds, disputes and chargebacks lock Pro immediately.

---

## Usage

1. **Explorer right-click** — select one or more files / folders → **Copy Context**.
2. **Command Palette** (`Ctrl/Cmd + Shift + P`):
   - `ContextPack: Copy Context` — bundle the Explorer selection
   - `ContextPack: Copy Active File Context` — bundle the open file
   - `ContextPack: Copy Workspace Context` — bundle the whole workspace
   - `ContextPack: Open Menu` — every command in one Quick Pick
3. Paste the bundle into your AI chat or coding assistant.

Example output:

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

When **ContextPack: Mask Secrets** is on (default), Pro bundles replace sensitive values with `[REDACTED]` before anything reaches the clipboard:

- API keys and access tokens in common formats (AI services, cloud providers, code hosting, payments, messaging)
- JWTs, `Bearer` tokens and credentials embedded in connection URLs
- PEM private key blocks
- Sensitive `key = value` / `"key": "value"` assignments
- **every value inside `.env` / `.env.*` files**

The Free tier never modifies file contents, so secrets are **not** masked on Free. If ContextPack spots a potential secret in a Free bundle it shows a warning after copying.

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
- **Network use:** the only network request is license verification — `POST https://api.gumroad.com/v2/licenses/verify` — made when you activate a Pro key and at most once every 24 hours afterwards. It sends only your license key and the product ID. Your code never leaves your machine.
- **No obfuscation.** The extension is a normal, readable esbuild bundle built from the TypeScript source in this repository (`minify: false`), with zero runtime npm dependencies.
- **Open source:** MIT License (see `LICENSE`).

---

## Install from a `.vsix`

1. Download `contextpack-1.0.3.vsix` from the GitHub Releases page.
2. In VS Code: **Extensions → `…` → Install from VSIX…** (or `code --install-extension contextpack-1.0.3.vsix`).

---

## Development

```bash
npm install
npm run typecheck     # tsc --noEmit
npm test              # Vitest unit + integration suite
npm run build         # esbuild → dist/extension.js (unminified)
npm run smoke         # loads the built dist/extension.js against a mock host
npm run package       # @vscode/vsce package → contextpack-1.0.3.vsix
```

## License

MIT © Ohtoson — https://github.com/gaiceson
