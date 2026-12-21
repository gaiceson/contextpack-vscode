# ContextPack Pro — Gumroad product (created 2026-12-21 KST)

Created in the Gumroad account `gaiceson@gmail.com` (profile `마이더스손`). Existing products were not changed.

| Field | Value |
| --- | --- |
| Product name | ContextPack Pro — AI Code Context & Token Bundler |
| Product type | Digital product (one-time purchase) |
| Price | **$19 one-time lifetime license** |
| Gumroad product id (`product_id`) | `xmHGcTbch9NrY0tLiu_tFw==` |
| Gumroad short id (editor URL) | `wtfxaf` — https://gumroad.com/products/wtfxaf/edit |
| Permalink | `contextpack-pro` |
| Public page / checkout URL | https://gaiceson.gumroad.com/l/contextpack-pro |
| License keys | **Enabled** — Content → Insert → License key block added (unique key per sale) |
| Status | **Published** (2026-12-21 12:47 KST) |
| Cover | `store-assets/contextpack-pro-cover-1280x720.png` uploaded as the product cover |
| Thumbnail | `store-assets/contextpack-pro-thumbnail-600x600.png` uploaded |
| Included files | `store-assets/ContextPack-Pro-Quickstart.pdf` (5.8 KB) and `contextpack-1.0.0.vsix` (40.0 KB) uploaded to Content |
| Evidence screenshot | `evidence/gumroad-product-page-2026-12-21.png` (public page: $19, 2 files PDF + VSIX) |

## Verification wiring in the extension (`src/config.ts`, `src/core/license.ts`)

- Endpoint: `POST https://api.gumroad.com/v2/licenses/verify`
- Body: `product_id=xmHGcTbch9NrY0tLiu_tFw==`, `license_key=<user key>`, `increment_uses_count=false`
- Active: `success=true` and purchase not refunded / disputed / chargebacked and no ended/failed/cancelled subscription in the past.
- Re-checked at most once every 24 h (on startup, hourly timer, and before a copy when due); state is cached in VS Code globalState and the key is stored in SecretStorage.
- **Offline grace:** if Gumroad cannot be reached (network / server error), a previously valid Pro license stays active for up to **7 days** from the last successful verification (`OFFLINE_GRACE_MS`), then locks until the next successful verification. Refund / dispute / chargeback lock immediately.
- Checkout / upgrade buttons open `https://gaiceson.gumroad.com/l/contextpack-pro`.

## Live API check (2026-12-21 KST)

```
curl -X POST https://api.gumroad.com/v2/licenses/verify \
  -d 'product_id=xmHGcTbch9NrY0tLiu_tFw==' -d 'license_key=00000000-00000000-00000000-00000000' \
  -d 'increment_uses_count=false'
→ HTTP 404 {"success":false,"message":"That license does not exist for the provided product."}
```

Saved: `evidence/gumroad-license-api-check.json`. The public page `https://gaiceson.gumroad.com/l/contextpack-pro` returned HTTP 200 and shows `$19`, the cover image, the description, and the included Quick Start PDF + `.vsix`.

## Product description (published)

ContextPack Pro unlocks the full power of ContextPack — the VS Code / Cursor / Windsurf extension that turns any file or folder into AI-ready context in one click.

FREE TIER (included in the extension): right-click any file or folder → Copy Context → file tree + language-tagged code blocks + estimated Claude/GPT token counts (up to 15 files per copy), automatic `.gitignore` and binary exclusion.

PRO ($19 one-time lifetime license): unlimited files & workspaces; automatic secret masking (`[REDACTED]`); Claude XML / JSON output; preset profiles; prompt wrappers (Code Review / Bug Hunt / Refactor). License verified via Gumroad with 7-day offline grace. No telemetry; only network call is Gumroad license verification. MIT open source.
