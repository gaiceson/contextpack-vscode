import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { __mock, commands, createMockContext, Uri } from "./mocks/vscode";
import { activate, deactivate, type ContextPackApi } from "../src/extension";
import { FREE_MAX_FILES, GUMROAD_PRODUCT_URL, SECRET_LICENSE_KEY, STATE_LICENSE, STATE_PRESETS } from "../src/config";
import type { LicenseState } from "../src/core/license";
import { TOKENS } from "./fixtures";

const DAY = 24 * 60 * 60 * 1000;

let root = "";
let ctx: any;
let api: ContextPackApi | undefined;

async function writeFiles(dir: string, files: Record<string, string | Buffer>): Promise<void> {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content);
  }
}

function proState(now: number): LicenseState {
  return {
    key: "TEST-LICENSE-KEY",
    status: "active",
    lastVerifiedAt: now,
    lastAttemptAt: now,
    email: "buyer@example.com",
    purchaseId: "purchase-1",
    productName: "ContextPack Pro",
    reason: "none",
    message: "Pro is active.",
    offline: false
  };
}

async function seedProLicense(now = Date.now()): Promise<void> {
  ctx = createMockContext();
  await ctx.secrets.store(SECRET_LICENSE_KEY, "TEST-LICENSE-KEY");
  await ctx.globalState.update(STATE_LICENSE, proState(now));
}

async function start(): Promise<ContextPackApi> {
  if (!ctx) ctx = createMockContext();
  api = await activate(ctx);
  return api;
}

beforeEach(async () => {
  __mock.reset();
  ctx = undefined;
  api = undefined;
  root = await fs.mkdtemp(path.join(os.tmpdir(), "contextpack-test-"));
  await writeFiles(root, {
    "src/index.ts": "export const hello = (name: string) => `hi ${name}`;\n",
    "src/utils.ts": "export const add = (a: number, b: number) => a + b;\n",
    "README.md": "# Demo Project\n",
    ".gitignore": "dist/\n*.log\n",
    "dist/bundle.js": "console.log('built');\n",
    "debug.log": "log line\n",
    "assets/logo.png": "PNG-BINARY-DATA",
    "src/config.ts": `export const apiKey = "${TOKENS.openaiClassic}";\n`
  });
  __mock.setWorkspace(root);
});

afterEach(async () => {
  deactivate();
  if (ctx?.subscriptions) {
    for (const sub of ctx.subscriptions) {
      try {
        sub.dispose?.();
      } catch {
        /* ignore */
      }
    }
  }
  if (root) await fs.rm(root, { recursive: true, force: true });
});

describe("extension — activation", () => {
  it("registers commands, creates a status bar item and starts on Free", async () => {
    const a = await start();
    expect(__mock.commands.size).toBeGreaterThanOrEqual(13);
    expect(a.isPro()).toBe(false);
    const bar = __mock.statusBarItems[0];
    expect(bar.visible).toBe(true);
    expect(bar.text).toContain("ContextPack");
    expect(bar.text).not.toContain("Pro");
    expect(bar.command).toBe("contextpack.showMenu");
    expect(bar.tooltip).toContain("Free");
  });

  it("restores a stored, recently verified Pro license on activation", async () => {
    await seedProLicense();
    const a = await start();
    expect(a.isPro()).toBe(true);
    expect(__mock.statusBarItems[0].text).toContain("ContextPack Pro");
    expect(__mock.statusBarItems[0].tooltip).toContain("Pro active (buyer@example.com)");
  });

  it("treats a license verified more than 7 days ago as expired (Free) on activation", async () => {
    await seedProLicense(Date.now() - 8 * DAY);
    const a = await start();
    expect(a.isPro()).toBe(false);
  });

  it("ignores a stored license state when no secret key is present", async () => {
    ctx = createMockContext();
    await ctx.globalState.update(STATE_LICENSE, proState(Date.now()));
    const a = await start();
    expect(a.isPro()).toBe(false);
  });
});

describe("extension — Free tier copy flow", () => {
  it("copies multiple selected files with tree, code blocks and token estimate", async () => {
    await start();
    const indexUri = Uri.file(path.join(root, "src/index.ts"));
    const utilsUri = Uri.file(path.join(root, "src/utils.ts"));
    const res = await commands.executeCommand<any>("contextpack.copyContext", indexUri, [indexUri, utilsUri]);

    expect(res.files).toHaveLength(2);
    expect(__mock.clipboard).toContain("# Context Pack");
    expect(__mock.clipboard).toContain("**Files:** 2");
    expect(__mock.clipboard).toContain("### `src/index.ts`");
    expect(__mock.clipboard).toContain("### `src/utils.ts`");
    expect(__mock.clipboard).toContain("```typescript");
    expect(__mock.clipboard).toContain("export const add");
    expect(__mock.clipboard).not.toContain("[REDACTED]");

    const info = __mock.messages.find((m) => m.level === "info");
    expect(info?.message).toContain("ContextPack copied: 2 files");
    expect(info?.message).toContain("tokens (Claude)");
    expect(__mock.statusBarItems[0].text).toContain("2 files");
  });

  it("copies the active file via copyActiveFile", async () => {
    await start();
    const indexUri = Uri.file(path.join(root, "src/index.ts"));
    __mock.activeTextEditor = { document: { uri: indexUri, getText: () => "" } };
    const res = await commands.executeCommand<any>("contextpack.copyActiveFile");
    expect(res.files).toHaveLength(1);
    expect(__mock.clipboard).toContain("### `src/index.ts`");
  });

  it("warns when copyActiveFile runs with no editor", async () => {
    await start();
    await commands.executeCommand("contextpack.copyActiveFile");
    expect(__mock.clipboard).toBe("");
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("open a file"))).toBe(true);
  });

  it("walks a folder recursively, skipping .gitignore matches, binaries and .gitignore itself", async () => {
    await start();
    const res = await commands.executeCommand<any>("contextpack.copyWorkspace");
    const paths = res.files.map((f: { path: string }) => f.path);
    expect(paths).toEqual(["README.md", "src/config.ts", "src/index.ts", "src/utils.ts"]);
    expect(__mock.clipboard).not.toContain("dist/bundle.js");
    expect(__mock.clipboard).not.toContain("debug.log");
    expect(__mock.clipboard).not.toContain("logo.png");
    expect(__mock.clipboard).not.toContain(".gitignore");
  });

  it("does not mask secrets on Free but warns when potential secrets were copied", async () => {
    await start();
    await commands.executeCommand("contextpack.copyWorkspace");
    expect(__mock.clipboard).toContain(TOKENS.openaiClassic);
    expect(__mock.clipboard).not.toContain("[REDACTED]");
    const warn = __mock.messages.find((m) => m.level === "warning");
    expect(warn?.message).toContain("potential secret");
    expect(warn?.message).toContain("WITHOUT masking");
    expect(warn?.items).toEqual(["Get Pro — $19", "Enter License Key"]);
  });

  it("gates selections over 15 files with a modal and lets the user copy the first 15", async () => {
    const manyDir = path.join(root, "many");
    await writeFiles(
      manyDir,
      Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`f${String(i + 1).padStart(2, "0")}.ts`, `export const n${i} = ${i};\n`]))
    );
    await start();
    const dirUri = Uri.file(manyDir);

    // Dismissed modal → nothing copied
    const first = await commands.executeCommand<any>("contextpack.copyContext", dirUri, [dirUri]);
    expect(first).toBeUndefined();
    expect(__mock.clipboard).toBe("");
    const modal = __mock.messages.find((m) => m.level === "warning" && m.modal);
    expect(modal?.message).toContain("16 files");
    expect(modal?.message).toContain("15 files");
    expect(modal?.items).toEqual([`Copy first ${FREE_MAX_FILES} (Free)`, "Get Pro — $19", "Enter License Key"]);

    // Choose "Copy first 15 (Free)"
    __mock.responses.warning.push(`Copy first ${FREE_MAX_FILES} (Free)`);
    const res = await commands.executeCommand<any>("contextpack.copyContext", dirUri, [dirUri]);
    expect(res.files).toHaveLength(15);
    expect(res.truncatedToFreeLimit).toBe(true);
    expect(__mock.clipboard).toContain("### `many/f01.ts`");
    expect(__mock.clipboard).not.toContain("### `many/f16.ts`");
    expect(__mock.clipboard).toContain("Free tier limit");
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("Free limit: first 15 files only"))).toBe(true);
  });

  it("opens the Gumroad checkout when the user picks Get Pro from the limit modal", async () => {
    const manyDir = path.join(root, "many");
    await writeFiles(manyDir, Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`f${String(i + 1).padStart(2, "0")}.ts`, "export const x = 1;\n"])));
    await start();
    __mock.responses.warning.push("Get Pro — $19");
    const res = await commands.executeCommand<any>("contextpack.copyContext", Uri.file(manyDir), [Uri.file(manyDir)]);
    expect(res).toBeUndefined();
    expect(__mock.openedUrls).toContain(GUMROAD_PRODUCT_URL);
    expect(__mock.clipboard).toBe("");
  });

  it("triggers the license activation prompt when the user picks Enter License Key from the limit modal", async () => {
    const manyDir = path.join(root, "many");
    await writeFiles(manyDir, Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`f${String(i + 1).padStart(2, "0")}.ts`, "export const x = 1;\n"])));
    await start();
    __mock.responses.warning.push("Enter License Key");
    __mock.inputBoxResponses.push(undefined); // user cancels the input box
    const res = await commands.executeCommand<any>("contextpack.copyContext", Uri.file(manyDir), [Uri.file(manyDir)]);
    expect(res).toBeUndefined();
    expect(__mock.clipboard).toBe("");
    expect(__mock.inputBoxResponses).toHaveLength(0); // the input box was actually shown
  });

  it("falls back to Markdown without a prompt wrapper when Pro-only settings are left over on Free", async () => {
    __mock.config.set("contextpack.outputFormat", "claude-xml");
    __mock.config.set("contextpack.promptWrapper", "code-review");
    await start();
    const indexUri = Uri.file(path.join(root, "src/index.ts"));
    const res = await commands.executeCommand<any>("contextpack.copyContext", indexUri, [indexUri]);
    expect(res.format).toBe("markdown");
    expect(__mock.clipboard).toContain("# Context Pack");
    expect(__mock.clipboard).not.toContain("<context_pack");
    expect(__mock.clipboard).not.toContain("senior software engineer");
    expect(__mock.messages.some((m) => m.modal)).toBe(false);
  });

  it("warns when no URI is passed", async () => {
    await start();
    const res = await commands.executeCommand<any>("contextpack.copyContext");
    expect(res).toBeUndefined();
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("select a file or folder"))).toBe(true);
  });

  it("warns when all selected files are skipped (binary only)", async () => {
    await start();
    const pngUri = Uri.file(path.join(root, "assets/logo.png"));
    const res = await commands.executeCommand<any>("contextpack.copyContext", pngUri, [pngUri]);
    expect(res.files).toHaveLength(0);
    expect(__mock.clipboard).toBe("");
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("nothing to copy"))).toBe(true);
  });

  it("skips files over maxFileSizeKB and reports them", async () => {
    await fs.writeFile(path.join(root, "src/huge.ts"), "x".repeat(300 * 1024));
    __mock.config.set("contextpack.maxFileSizeKB", 100);
    await start();
    const res = await commands.executeCommand<any>("contextpack.copyWorkspace");
    expect(res.files.map((f: { path: string }) => f.path)).not.toContain("src/huge.ts");
    expect(res.skipped.some((s: { path: string; reason: string }) => s.path === "src/huge.ts" && s.reason === "too_large")).toBe(true);
  });

  it("warns when copyWorkspace runs without an open workspace", async () => {
    __mock.workspaceFolders = [];
    await start();
    await commands.executeCommand("contextpack.copyWorkspace");
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("open a workspace"))).toBe(true);
  });
});

describe("extension — Pro tier copy flow", () => {
  it("unlocks Claude XML output, prompt wrapper and secret masking", async () => {
    await seedProLicense();
    __mock.config.set("contextpack.outputFormat", "claude-xml");
    __mock.config.set("contextpack.promptWrapper", "code-review");
    await start();
    const configUri = Uri.file(path.join(root, "src/config.ts"));
    const res = await commands.executeCommand<any>("contextpack.copyContext", configUri, [configUri]);

    expect(res.maskingApplied).toBe(true);
    expect(res.secretsMasked).toBe(1);
    expect(__mock.clipboard).toContain("<prompt>");
    expect(__mock.clipboard).toContain("senior software engineer performing a thorough code review");
    expect(__mock.clipboard).toContain('<file path="src/config.ts" language="typescript"');
    expect(__mock.clipboard).toContain("[REDACTED]");
    expect(__mock.clipboard).not.toContain(TOKENS.openaiClassic);
    expect(__mock.clipboard).toContain('secrets_masked="1"');
    const info = __mock.messages.find((m) => m.level === "info");
    expect(info?.message).toContain("1 secret masked");
    expect(__mock.statusBarItems[0].text).toContain("ContextPack Pro");
  });

  it("unlocks JSON output with per-file token counts", async () => {
    await seedProLicense();
    __mock.config.set("contextpack.outputFormat", "json");
    await start();
    const indexUri = Uri.file(path.join(root, "src/index.ts"));
    const utilsUri = Uri.file(path.join(root, "src/utils.ts"));
    const res = await commands.executeCommand<any>("contextpack.copyContext", indexUri, [indexUri, utilsUri]);
    const parsed = JSON.parse(__mock.clipboard);
    expect(parsed.files).toHaveLength(2);
    expect(parsed.files[0].tokens.claude).toBeGreaterThan(0);
    expect(parsed.stats.estimatedTokens.claude).toBe(res.tokens.claude);
    expect(parsed.stats.estimatedTokens.gpt).toBe(res.tokens.gpt);
  });

  it("allows more than 15 files with no modal on Pro", async () => {
    const manyDir = path.join(root, "many");
    await writeFiles(manyDir, Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`f${String(i + 1).padStart(2, "0")}.ts`, `export const n = ${i};\n`])));
    await seedProLicense();
    await start();
    const dirUri = Uri.file(manyDir);
    const res = await commands.executeCommand<any>("contextpack.copyContext", dirUri, [dirUri]);
    expect(res.files).toHaveLength(17);
    expect(__mock.clipboard).toContain("### `many/f17.ts`");
    expect(__mock.messages.some((m) => m.modal)).toBe(false);
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("17 files"))).toBe(true);
  });

  it("masks .env values in Pro bundles by default", async () => {
    await writeFiles(root, { ".env.local": `NODE_ENV=production\nOPENAI_API_KEY=${TOKENS.openaiClassic}\nPORT=3000\n` });
    await seedProLicense();
    await start();
    const envUri = Uri.file(path.join(root, ".env.local"));
    const res = await commands.executeCommand<any>("contextpack.copyContext", envUri, [envUri]);
    expect(res.maskingApplied).toBe(true);
    expect(__mock.clipboard).toContain(`NODE_ENV=[REDACTED]`);
    expect(__mock.clipboard).toContain(`PORT=[REDACTED]`);
    expect(__mock.clipboard).not.toContain("production");
  });
});

describe("extension — Pro commands and gating", () => {
  it("gates selectOutputFormat on Free and offers upgrade", async () => {
    await start();
    await commands.executeCommand("contextpack.selectOutputFormat");
    const warn = __mock.messages.find((m) => m.level === "warning");
    expect(warn?.message).toContain("Pro feature");
    expect(warn?.items).toEqual(["Get Pro — $19", "Enter License Key"]);
    expect(__mock.configUpdates).toHaveLength(0);

    __mock.responses.warning.push("Get Pro — $19");
    await commands.executeCommand("contextpack.selectOutputFormat");
    expect(__mock.openedUrls).toContain(GUMROAD_PRODUCT_URL);
  });

  it("changes the output format on Pro via QuickPick", async () => {
    await seedProLicense();
    await start();
    __mock.quickPickResponses.push("claude-xml");
    await commands.executeCommand("contextpack.selectOutputFormat");
    expect(__mock.config.get("contextpack.outputFormat")).toBe("claude-xml");
    expect(__mock.configUpdates).toContainEqual({ key: "contextpack.outputFormat", value: "claude-xml" });
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("Claude XML"))).toBe(true);
  });

  it("does nothing when the format QuickPick is dismissed", async () => {
    await seedProLicense();
    await start();
    __mock.quickPickResponses.push(undefined);
    await commands.executeCommand("contextpack.selectOutputFormat");
    expect(__mock.configUpdates).toHaveLength(0);
  });

  it("gates and then selects prompt wrappers", async () => {
    await start();
    await commands.executeCommand("contextpack.selectPromptWrapper");
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("Prompt wrappers"))).toBe(true);

    deactivate();
    for (const s of ctx.subscriptions) s.dispose?.();
    __mock.reset();
    __mock.setWorkspace(root);
    await seedProLicense();
    await start();
    __mock.quickPickResponses.push("refactor");
    await commands.executeCommand("contextpack.selectPromptWrapper");
    expect(__mock.config.get("contextpack.promptWrapper")).toBe("refactor");
  });

  it("saves, applies and deletes preset profiles on Pro", async () => {
    await seedProLicense();
    await start();
    __mock.config.set("contextpack.outputFormat", "json");
    __mock.config.set("contextpack.promptWrapper", "bug-hunt");
    __mock.inputBoxResponses.push("Bug hunt JSON");
    await commands.executeCommand("contextpack.savePreset");
    const saved = ctx.globalState.get(STATE_PRESETS);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ name: "Bug hunt JSON", outputFormat: "json", promptWrapper: "bug-hunt" });

    __mock.config.set("contextpack.outputFormat", "markdown");
    __mock.config.set("contextpack.promptWrapper", "none");
    __mock.quickPickResponses.push("Bug hunt JSON");
    await commands.executeCommand("contextpack.applyPreset");
    expect(__mock.config.get("contextpack.outputFormat")).toBe("json");
    expect(__mock.config.get("contextpack.promptWrapper")).toBe("bug-hunt");

    __mock.quickPickResponses.push("Bug hunt JSON");
    await commands.executeCommand("contextpack.deletePreset");
    expect(ctx.globalState.get(STATE_PRESETS)).toHaveLength(0);
  });

  it("gates presets on Free", async () => {
    await start();
    await commands.executeCommand("contextpack.savePreset");
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("Preset profiles"))).toBe(true);
    expect(ctx.globalState.get(STATE_PRESETS)).toBeUndefined();
  });

  it("opens the Gumroad upgrade page via openUpgrade", async () => {
    await start();
    await commands.executeCommand("contextpack.openUpgrade");
    expect(__mock.openedUrls).toEqual([GUMROAD_PRODUCT_URL]);
  });

  it("showMenu executes the picked command", async () => {
    await start();
    const indexUri = Uri.file(path.join(root, "src/index.ts"));
    __mock.activeTextEditor = { document: { uri: indexUri, getText: () => "" } };
    __mock.quickPickResponses.push("Copy Active File Context");
    await commands.executeCommand("contextpack.showMenu");
    expect(__mock.clipboard).toContain("### `src/index.ts`");
  });

  it("verifyLicense without a key opens the activation input box (cancel is a no-op)", async () => {
    await start();
    __mock.inputBoxResponses.push(undefined);
    await commands.executeCommand("contextpack.verifyLicense");
    expect(__mock.inputBoxResponses).toHaveLength(0);
    expect(__mock.clipboard).toBe("");
  });

  it("removeLicense clears the stored key after confirmation and returns to Free", async () => {
    await seedProLicense();
    const a = await start();
    expect(a.isPro()).toBe(true);
    __mock.responses.warning.push("Remove License Key");
    await commands.executeCommand("contextpack.removeLicense");
    expect(ctx.__secrets.has(SECRET_LICENSE_KEY)).toBe(false);
    expect(a.isPro()).toBe(false);
    expect(__mock.statusBarItems[0].text).not.toContain("Pro");
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("removed"))).toBe(true);
  });

  it("removeLicense does nothing when the confirmation is dismissed", async () => {
    await seedProLicense();
    const a = await start();
    __mock.responses.warning.push(undefined);
    await commands.executeCommand("contextpack.removeLicense");
    expect(ctx.__secrets.has(SECRET_LICENSE_KEY)).toBe(true);
    expect(a.isPro()).toBe(true);
  });
});
