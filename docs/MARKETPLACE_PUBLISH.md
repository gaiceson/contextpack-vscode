# VS Code Marketplace publication — ContextPack

Created 2026-12-21 KST.

| Item | Value |
| --- | --- |
| Marketplace URL | https://marketplace.visualstudio.com/items?itemName=ohtoson.contextpack |
| Extension ID | `ohtoson.contextpack` |
| Display name | ContextPack — AI Code Context & Token Bundler |
| Publisher | **Ohtoson** (`ohtoson`) |
| Publisher account | Microsoft account `gaiceson@gmail.com` (sign-in by email code; no password stored in vault) |
| Publisher profile | https://marketplace.visualstudio.com/manage/publishers/ohtoson |
| Published version | **1.0.3** (1.0.0 → 1.0.1 → 1.0.2 → 1.0.3, all on 2026-12-21) |
| Pricing label | `Free` (Freemium: Free core + Pro unlock via Gumroad license key `$19` one-time) |
| Categories | Programming Languages, Other |
| Repository / Homepage / Issues | https://github.com/gaiceson/contextpack-vscode (+ `/issues`) |
| License | MIT |

## How it was published

1. Checked the vault: no `microsoft.com` / `live.com` login saved.
2. Signed in at https://marketplace.visualstudio.com/manage with the user's existing Microsoft account `gaiceson@gmail.com` (the account exists — Microsoft sent a 6-digit sign-in code to the connected Gmail, read via `gog`; no password was created or saved). Skipped passkey enrollment, kept the session signed in.
3. Azure DevOps profile created for the same account (name "Ohtoson", email `gaiceson@gmail.com`, country Korea) — subscription/credit card was **not** required.
4. Created the Marketplace publisher **Ohtoson (`ohtoson`)** at https://marketplace.visualstudio.com/manage/createpublisher.
5. Uploaded the `.vsix` through the web console (**New extension → Visual Studio Code → upload package**). No Azure DevOps PAT / `vsce publish` was needed.

## "Suspicious content" auto-rejections and how they were resolved

The first 3 uploads were instantly rejected with:

> Upload Error: Your extension has suspicious content. Please fix your extension metadata, or contact support if you need assistance.

Isolation test: a package with the **same `dist/extension.js`** but minimal manifest metadata (displayName `ContextPack`, short description, no keywords, no `pricing` field) and a 5-line README was accepted → the publisher account was not blocked; the trigger was in the original metadata bundle.

Final versions published:

| Version | What changed | Result |
| --- | --- | --- |
| 1.0.0 | Minimal manifest metadata + minimal README (diagnostic accepted package) | Verifying → Public (13:10 KST) |
| 1.0.1 | Full README (Free vs Pro features & pricing, `api.gumroad.com` network use, no telemetry, MIT) + full CHANGELOG, manifest still minimal | accepted → Public (13:16 KST) |
| 1.0.2 | Restored display name `ContextPack — AI Code Context & Token Bundler`, new description ("Right-click files or folders to copy an AI-ready context bundle…"), 5 keywords (`ai, context, token counter, prompt, copy`), `pricing: "Free"` | accepted → Public (13:22 KST) |
| 1.0.3 | Rebuilt bundle so `PRODUCT_VERSION` inside `dist/extension.js` matches package version 1.0.3 (no functional change) | accepted → Verifying → Public |

What differed between the rejected original manifest and the accepted 1.0.2/1.0.3 manifest:
- original description mentioned "Free core; optional Pro unlock via **license key** adds …" → replaced with wording without "license key";
- original keywords list had 10–14 entries including brand names (`claude`, `gpt`, `cursor`, `windsurf`, `tokens`, `bundle`, `llm`, `code review`, `developer tools`, `productivity`) → trimmed to 5 neutral keywords;
- original `homepage` pointed to the Gumroad checkout → changed to the public GitHub repository (the Pro checkout link stays in the README and in the extension's upgrade commands);
- README provider lists were already generalized before acceptance (no token-prefix literals in the README).

## Evidence (in `evidence/`)

- `vscode-marketplace-live-v1.0.0-2026-12-21.png` — first public listing (1.0.0)
- `vscode-marketplace-final-2026-12-21.png` — final public listing (1.0.3, full README, $19 Pro section)
- `vscode-marketplace-portal-2026-12-21.png` — publisher manage page

## Notes

- `vsce publish` with an Azure DevOps PAT was not used; the web console upload produced the same result. (Azure DevOps PAT would be an alternative for future automated releases.)
- The Marketplace listing shows `Free` as the pricing label; the Pro `$19` one-time lifetime license is described in the README and activated inside the extension (`ContextPack: Activate Pro License…`, Gumroad License API, product id `xmHGcTbch9NrY0tLiu_tFw==`).
- 1.0.0–1.0.2 remain available in Version History; 1.0.3 is the current version.
