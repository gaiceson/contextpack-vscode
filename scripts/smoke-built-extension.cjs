#!/usr/bin/env node
/**
 * Smoke test for the BUILT bundle (dist/extension.js).
 *
 * Loads the esbuild output into a stubbed VS Code host and exercises the real
 * commands end-to-end against a temporary workspace on disk:
 *   Free: multi-file copy, .gitignore/binary filtering, token header, 15-file gate
 *         (modal → "Copy first 15"), Free secret warning.
 *   Pro:  Claude XML + Refactor wrapper + [REDACTED] masking, JSON output.
 *
 * Writes evidence/smoke-built-extension.json and exits non-zero on any failure.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");

const ROOT = path.resolve(__dirname, "..");
const BUNDLE = path.join(ROOT, "dist/extension.js");
const EVIDENCE = path.join(ROOT, "evidence/smoke-built-extension.json");
// Synthetic token assembled at runtime so the source has no token-shaped literal.
const SMOKE_OPENAI_KEY = ["sk-proj-", "smokeTestSmokeTestSmokeTest", "123456"].join("");

/* ---------------------------- vscode stub ---------------------------- */

const FileType = { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 };
const StatusBarAlignment = { Left: 1, Right: 2 };
const ConfigurationTarget = { Global: 1, Workspace: 2, WorkspaceFolder: 3 };

class Uri {
  constructor(scheme, fsPath) {
    this.scheme = scheme;
    this.fsPath = fsPath;
  }
  static file(p) {
    return new Uri("file", path.resolve(p));
  }
  static parse(value) {
    if (value.startsWith("file://")) return new Uri("file", value.slice("file://".length));
    return new Uri("https", value);
  }
  static joinPath(base, ...segments) {
    return new Uri(base.scheme, path.join(base.fsPath, ...segments));
  }
  toString() {
    return this.scheme === "file" ? `file://${this.fsPath}` : this.fsPath;
  }
}

function createHost() {
  const state = {
    config: new Map(),
    clipboard: "",
    messages: [],
    responses: { info: [], warning: [] },
    openedUrls: [],
    commands: new Map(),
    workspaceFolders: [],
    statusBarItems: []
  };

  const handleMessage = (level, args) => {
    const message = String(args[0]);
    let rest = args.slice(1);
    let modal = false;
    if (rest[0] && typeof rest[0] === "object" && !(rest[0] instanceof String)) {
      modal = Boolean(rest[0].modal);
      rest = rest.slice(1);
    }
    const items = rest.map(String);
    state.messages.push({ level, message, items, modal });
    const queue = state.responses[level];
    return Promise.resolve(queue.length ? queue.shift() : undefined);
  };

  const vscode = {
    FileType,
    StatusBarAlignment,
    ConfigurationTarget,
    Uri,
    workspace: {
      get workspaceFolders() {
        return state.workspaceFolders.length ? state.workspaceFolders : undefined;
      },
      getWorkspaceFolder(uri) {
        return state.workspaceFolders.find((f) => {
          const rel = path.relative(f.uri.fsPath, uri.fsPath);
          return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
        });
      },
      getConfiguration(section) {
        const full = (key) => (section ? `${section}.${key}` : key);
        return {
          get(key, defaultValue) {
            return state.config.has(full(key)) ? state.config.get(full(key)) : defaultValue;
          },
          async update(key, value) {
            state.config.set(full(key), value);
          }
        };
      },
      fs: {
        async readFile(uri) {
          return new Uint8Array(await fs.readFile(uri.fsPath));
        },
        async stat(uri) {
          const s = await fs.stat(uri.fsPath);
          return {
            type: s.isDirectory() ? FileType.Directory : s.isFile() ? FileType.File : FileType.Unknown,
            size: s.size,
            ctime: s.ctimeMs,
            mtime: s.mtimeMs
          };
        },
        async readDirectory(uri) {
          const entries = await fs.readdir(uri.fsPath, { withFileTypes: true });
          return entries.map((e) => [
            e.name,
            e.isSymbolicLink() ? FileType.SymbolicLink : e.isDirectory() ? FileType.Directory : e.isFile() ? FileType.File : FileType.Unknown
          ]);
        }
      }
    },
    window: {
      activeTextEditor: undefined,
      createStatusBarItem() {
        const item = { text: "", tooltip: "", command: "", visible: false, show() { this.visible = true; }, hide() { this.visible = false; }, dispose() {} };
        state.statusBarItems.push(item);
        return item;
      },
      showInformationMessage(...args) {
        return handleMessage("info", args);
      },
      showWarningMessage(...args) {
        return handleMessage("warning", args);
      },
      async showInputBox() {
        return undefined;
      },
      async showQuickPick() {
        return undefined;
      }
    },
    commands: {
      registerCommand(id, handler) {
        state.commands.set(id, handler);
        return { dispose() { state.commands.delete(id); } };
      },
      async executeCommand(id, ...args) {
        const h = state.commands.get(id);
        if (!h) throw new Error(`command not registered: ${id}`);
        return h(...args);
      }
    },
    env: {
      clipboard: {
        async writeText(text) { state.clipboard = text; },
        async readText() { return state.clipboard; }
      },
      async openExternal(uri) { state.openedUrls.push(uri.toString()); return true; }
    }
  };

  const context = {
    subscriptions: [],
    secrets: (() => {
      const m = new Map();
      return {
        async get(k) { return m.get(k); },
        async store(k, v) { m.set(k, v); },
        async delete(k) { m.delete(k); }
      };
    })(),
    globalState: (() => {
      const m = new Map();
      return {
        get(k, d) { return m.has(k) ? m.get(k) : d; },
        async update(k, v) { m.set(k, v); }
      };
    })()
  };

  return { vscode, state, context };
}

/* ------------------------------ harness ------------------------------ */

const results = [];
function check(name, fn) {
  try {
    fn();
    results.push({ name, pass: true });
    console.log(`  PASS  ${name}`);
  } catch (error) {
    results.push({ name, pass: false, error: String(error && error.message ? error.message : error) });
    console.log(`  FAIL  ${name}: ${error.message}`);
  }
}

async function writeFiles(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content);
  }
}

async function main() {
  assert.ok(fsSync.existsSync(BUNDLE), "dist/extension.js must be built before smoke test");

  const report = {
    generatedAt: new Date().toISOString(),
    bundle: { path: "dist/extension.js", bytes: fsSync.statSync(BUNDLE).size, requires: [] },
    results: []
  };
  const bundleSource = fsSync.readFileSync(BUNDLE, "utf8");
  report.bundle.requires = [...new Set([...bundleSource.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]))].sort();
  report.bundle.unminified = bundleSource.split("\n").length > 500;
  report.bundle.hasBanner = bundleSource.includes("No telemetry");

  console.log("ContextPack built-bundle smoke test");
  check("bundle only requires vscode + node builtins", () => {
    const allowed = new Set(["vscode", "node:https", "node:path", "node:url", "node:fs", "node:os", "node:crypto", "node:http"]);
    for (const r of report.bundle.requires) assert.ok(allowed.has(r), `unexpected require: ${r}`);
  });
  check("bundle is readable (unminified) and carries the policy banner", () => {
    assert.ok(report.bundle.unminified);
    assert.ok(report.bundle.hasBanner);
  });

  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "contextpack-smoke-"));
  await writeFiles(workspace, {
    "src/index.ts": "export function greet(name: string) {\n  return `Hello, ${name}!`;\n}\n",
    "src/math.ts": "export const add = (a: number, b: number): number => a + b;\n",
    "README.md": "# ContextPack Smoke Fixture\n",
    ".gitignore": "dist/\n*.log\n",
    "dist/bundle.js": "console.log('should be ignored');\n",
    "debug.log": "ignored log line\n",
    "assets/pixel.png": "BINARY",
    ".env.local": `NODE_ENV=production\nOPENAI_API_KEY=${SMOKE_OPENAI_KEY}\nPORT=4321\n`
  });

  // 16 files outside the workspace (so the workspace copy below stays under the Free limit).
  const manyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "contextpack-many-"));
  await writeFiles(
    manyRoot,
    Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`f${String(i + 1).padStart(2, "0")}.ts`, `export const f${i + 1} = ${i + 1};\n`]))
  );

  const host = createHost();
  host.state.workspaceFolders = [{ uri: Uri.file(workspace), name: path.basename(workspace), index: 0 }];

  const originalLoad = Module._load;
  Module._load = function patched(request, parent, isMain) {
    if (request === "vscode") return host.vscode;
    return originalLoad.apply(this, arguments);
  };
  const ext = require(BUNDLE);

  /* ---------------- Free tier ---------------- */
  await ext.activate(host.context);

  check("activate registers 13 commands and shows the Free status bar", () => {
    assert.equal(host.state.commands.size, 13);
    assert.ok(host.state.statusBarItems[0].visible);
    assert.ok(host.state.statusBarItems[0].text.includes("ContextPack"));
    assert.ok(!host.state.statusBarItems[0].text.includes("Pro"));
  });

  const srcUri = Uri.file(path.join(workspace, "src"));
  const freeResult = await host.vscode.commands.executeCommand("contextpack.copyContext", srcUri, [srcUri]);
  check("Free: folder copy bundles both TS files with tree, fences and token header", () => {
    assert.equal(freeResult.files.length, 2);
    const out = host.state.clipboard;
    assert.ok(out.startsWith("# Context Pack"));
    assert.ok(out.includes("**Files:** 2"));
    assert.ok(/~\d[\d,]* tokens \(Claude\) \/ ~\d[\d,]* \(GPT\)/.test(out));
    assert.ok(out.includes("├── index.ts"));
    assert.ok(out.includes("```typescript"));
    assert.ok(out.includes("export const add"));
  });

  check("Free: info toast and status bar badge updated", () => {
    const info = host.state.messages.filter((m) => m.level === "info").pop();
    assert.ok(info.message.includes("ContextPack copied: 2 files"));
    assert.ok(host.state.statusBarItems[0].text.includes("2 files"));
  });

  const rootUri = Uri.file(workspace);
  host.state.clipboard = "";
  const wsResult = await host.vscode.commands.executeCommand("contextpack.copyContext", rootUri, [rootUri]);
  check("Free: workspace copy skips dist/, *.log, .gitignore, binaries, .env (ignored?) — collects sources", () => {
    const paths = wsResult.files.map((f) => f.path);
    assert.ok(paths.includes("src/index.ts"));
    assert.ok(paths.includes("README.md"));
    assert.ok(!paths.includes("dist/bundle.js"));
    assert.ok(!paths.includes("debug.log"));
    assert.ok(!paths.includes("assets/pixel.png"));
    assert.ok(!paths.includes(".gitignore"));
  });

  host.state.messages.length = 0;
  const envUri = Uri.file(path.join(workspace, ".env.local"));
  host.state.clipboard = "";
  await host.vscode.commands.executeCommand("contextpack.copyContext", envUri, [envUri]);
  check("Free: .env copy is NOT masked and triggers the potential-secret warning", () => {
    assert.ok(host.state.clipboard.includes("NODE_ENV=production"));
    assert.ok(!host.state.clipboard.includes("[REDACTED]"));
    const warn = host.state.messages.find((m) => m.level === "warning");
    assert.ok(warn, "expected a warning message");
    assert.ok(warn.message.includes("WITHOUT masking"));
    assert.deepEqual(warn.items, ["Get Pro — $19", "Enter License Key"]);
  });

  const manyUri = Uri.file(manyRoot);
  host.state.clipboard = "";
  host.state.messages.length = 0;
  const gated = await host.vscode.commands.executeCommand("contextpack.copyContext", manyUri, [manyUri]);
  check("Free: 16-file selection opens the limit modal and copies nothing if dismissed", () => {
    assert.equal(gated, undefined);
    assert.equal(host.state.clipboard, "");
    const modal = host.state.messages.find((m) => m.level === "warning" && m.modal);
    assert.ok(modal.message.includes("16 files"));
    assert.deepEqual(modal.items, ["Copy first 15 (Free)", "Get Pro — $19", "Enter License Key"]);
  });

  host.state.responses.warning.push("Copy first 15 (Free)");
  const truncated = await host.vscode.commands.executeCommand("contextpack.copyContext", manyUri, [manyUri]);
  check("Free: choosing 'Copy first 15 (Free)' bundles exactly 15 files", () => {
    assert.ok(truncated.files.length === 15);
    assert.equal(truncated.truncatedToFreeLimit, true);
    assert.ok(host.state.clipboard.includes("f01.ts"));
    assert.ok(!host.state.clipboard.includes("f16.ts"));
    assert.ok(host.state.clipboard.includes("Free tier limit"));
  });

  /* ---------------- Pro tier ---------------- */
  for (const sub of host.context.subscriptions) {
    try { sub.dispose(); } catch {}
  }
  const proHost = createHost();
  proHost.state.workspaceFolders = [{ uri: Uri.file(workspace), name: path.basename(workspace), index: 0 }];
  Module._load = function patched(request, parent, isMain) {
    if (request === "vscode") return proHost.vscode;
    return originalLoad.apply(this, arguments);
  };
  delete require.cache[require.resolve(BUNDLE)];
  const extPro = require(BUNDLE);

  const now = Date.now();
  await proHost.context.secrets.store("contextpack.licenseKey", "SMOKE-TEST-KEY");
  await proHost.context.globalState.update("contextpack.licenseState", {
    key: "SMOKE-TEST-KEY",
    status: "active",
    lastVerifiedAt: now,
    lastAttemptAt: now,
    email: "smoke@example.com",
    purchaseId: "smoke-1",
    productName: "ContextPack Pro",
    reason: "none",
    message: "Pro is active.",
    offline: false
  });
  proHost.state.config.set("contextpack.outputFormat", "claude-xml");
  proHost.state.config.set("contextpack.promptWrapper", "refactor");
  await extPro.activate(proHost.context);

  check("Pro: activation restores the verified license", () => {
    assert.ok(proHost.state.statusBarItems[0].text.includes("ContextPack Pro"));
    assert.ok(proHost.state.statusBarItems[0].tooltip.includes("Pro active"));
  });

  const envProUri = Uri.file(path.join(workspace, ".env.local"));
  const proXml = await proHost.vscode.commands.executeCommand("contextpack.copyContext", envProUri, [envProUri]);
  check("Pro: Claude XML + Refactor wrapper + .env masking", () => {
    assert.equal(proXml.format, "claude-xml");
    assert.equal(proXml.maskingApplied, true);
    assert.ok(proXml.secretsMasked >= 3);
    const out = proHost.state.clipboard;
    assert.ok(out.startsWith("<prompt>"));
    assert.ok(out.toLowerCase().includes("refactoring plan"));
    assert.ok(out.includes('<file path=".env.local" language="dotenv"'));
    assert.ok(out.includes("NODE_ENV=[REDACTED]"));
    assert.ok(out.includes("PORT=[REDACTED]"));
    assert.ok(!out.includes("production"));
    assert.ok(!out.includes("sk-proj-smokeTest"));
    assert.ok(out.includes('secrets_masked="'));
    assert.ok(out.includes("</context_pack>"));
  });

  const manyPro = await proHost.vscode.commands.executeCommand("contextpack.copyContext", manyUri, [manyUri]);
  check("Pro: 16 files copy with no limit modal", () => {
    assert.equal(manyPro.files.length, 16);
    assert.ok(!proHost.state.messages.some((m) => m.modal));
  });

  proHost.state.config.set("contextpack.outputFormat", "json");
  proHost.state.config.set("contextpack.promptWrapper", "none");
  const jsonPro = await proHost.vscode.commands.executeCommand("contextpack.copyContext", srcUri, [srcUri]);
  check("Pro: JSON output parses with files, tokens and stats", () => {
    const parsed = JSON.parse(proHost.state.clipboard);
    assert.equal(parsed.generator, "ContextPack");
    assert.equal(parsed.files.length, 2);
    assert.ok(parsed.files[0].tokens.claude > 0);
    assert.equal(parsed.stats.estimatedTokens.claude, jsonPro.tokens.claude);
    assert.equal(parsed.stats.truncatedToFreeLimit, false);
  });

  Module._load = originalLoad;
  for (const sub of proHost.context.subscriptions) {
    try { sub.dispose(); } catch {}
  }
  await fs.rm(workspace, { recursive: true, force: true });
  await fs.rm(manyRoot, { recursive: true, force: true });

  report.results = results;
  report.result = results.every((r) => r.pass) ? "PASS" : "FAIL";
  report.passed = results.filter((r) => r.pass).length;
  report.total = results.length;
  await fs.mkdir(path.dirname(EVIDENCE), { recursive: true });
  await fs.writeFile(EVIDENCE, JSON.stringify(report, null, 2));
  console.log(`\n${report.result}: ${report.passed}/${report.total} checks passed → ${path.relative(ROOT, EVIDENCE)}`);
  process.exit(report.result === "PASS" ? 0 : 1);
}

main().catch((error) => {
  console.error("Smoke test crashed:", error);
  process.exit(1);
});
