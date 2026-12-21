# Changelog

## 1.0.0 — 2026-12-21

First public release.

### Free
- Copy selected files / folders from the Explorer right-click menu or the Command Palette ("ContextPack: Copy Context").
- Up to **15 files** per bundle.
- ASCII file tree + language-tagged Markdown code blocks.
- Estimated token count for Claude and GPT (bundle header + status bar).
- Automatic `.gitignore` (workspace root) and binary file exclusion; `.git` and `node_modules` always skipped.
- Active file / whole workspace copy commands and a Quick Pick menu.

### Pro ($19 one-time lifetime license via Gumroad)
- Unlimited files and workspaces.
- Automatic secret masking: OpenAI / Anthropic / GitHub / AWS / Google / Slack / Stripe / Hugging Face / npm / SendGrid tokens, JWTs, Bearer tokens, URL credentials, private key blocks, sensitive key=value assignments and every value in `.env*` files → `[REDACTED]`.
- Output formats: Claude XML (`<file path="...">`) and JSON with per-file token counts.
- Preset profiles (save / apply / delete).
- One-click prompt wrappers: Code Review, Bug Hunt, Refactor.
- Gumroad license verification with a 7-day offline grace cache.

### Policy
- No telemetry, no obfuscation (unminified esbuild bundle), MIT license.
- Only network request: `api.gumroad.com` license verification.
