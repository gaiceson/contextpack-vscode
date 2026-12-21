import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { GUMROAD_PRODUCT_ID, GUMROAD_PRODUCT_URL, FREE_MAX_FILES, OFFLINE_GRACE_MS } from "../src/config";

const ROOT = path.resolve(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

describe("manifest — package.json", () => {
  it("declares identity, publisher and license", () => {
    expect(pkg.name).toBe("contextpack");
    expect(pkg.displayName).toContain("ContextPack");
    expect(pkg.publisher).toBe("ohtoson");
    expect(pkg.version).toBe("1.0.3");
    expect(pkg.license).toBe("MIT");
    expect(pkg.pricing).toBe("Free");
    expect(pkg.icon).toBe("assets/icon.png");
    expect(fs.existsSync(path.join(ROOT, pkg.icon))).toBe(true);
  });

  it("targets VS Code engines and bundles with esbuild", () => {
    expect(pkg.engines.vscode).toBe("^1.85.0");
    expect(pkg.main).toBe("./dist/extension.js");
  });

  it("points to the public GitHub repository and lists the Pro checkout page in the README", () => {
    expect(pkg.repository.url).toBe("https://github.com/gaiceson/contextpack-vscode.git");
    expect(pkg.homepage).toBe("https://github.com/gaiceson/contextpack-vscode");
    expect(pkg.bugs.url).toContain("github.com/gaiceson/contextpack-vscode");
    const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
    expect(readme).toContain(GUMROAD_PRODUCT_URL);
  });

  it("has no runtime dependencies (zero supply-chain surface)", () => {
    expect(pkg.dependencies).toBeUndefined();
  });

  it("contributes the core commands and explorer context menu", () => {
    const commandIds = pkg.contributes.commands.map((c: { command: string }) => c.command);
    for (const id of [
      "contextpack.copyContext",
      "contextpack.copyActiveFile",
      "contextpack.copyWorkspace",
      "contextpack.activateLicense",
      "contextpack.verifyLicense",
      "contextpack.removeLicense",
      "contextpack.selectOutputFormat",
      "contextpack.selectPromptWrapper",
      "contextpack.savePreset",
      "contextpack.applyPreset",
      "contextpack.deletePreset",
      "contextpack.openUpgrade"
    ]) {
      expect(commandIds).toContain(id);
    }
    const copyCmd = pkg.contributes.commands.find((c: { command: string }) => c.command === "contextpack.copyContext");
    expect(copyCmd.title).toBe("Copy Context");
    expect(copyCmd.category).toBe("ContextPack");

    const explorer = pkg.contributes.menus["explorer/context"];
    expect(explorer.some((m: { command: string }) => m.command === "contextpack.copyContext")).toBe(true);
    expect(explorer[0].when).toBe("!explorerResourceIsRoot");
  });

  it("contributes all settings with sensible defaults", () => {
    const props = pkg.contributes.configuration.properties;
    expect(props["contextpack.outputFormat"].default).toBe("markdown");
    expect(props["contextpack.outputFormat"].enum).toEqual(["markdown", "claude-xml", "json"]);
    expect(props["contextpack.promptWrapper"].default).toBe("none");
    expect(props["contextpack.promptWrapper"].enum).toEqual(["none", "code-review", "bug-hunt", "refactor"]);
    expect(props["contextpack.includeFileTree"].default).toBe(true);
    expect(props["contextpack.maskSecrets"].default).toBe(true);
    expect(props["contextpack.respectGitignore"].default).toBe(true);
    expect(props["contextpack.maxFileSizeKB"].default).toBe(256);
    expect(props["contextpack.excludePatterns"].default).toEqual([]);
  });
});

describe("manifest — licensing & product config", () => {
  it("has a real Gumroad product id wired in (not a placeholder)", () => {
    expect(GUMROAD_PRODUCT_ID).not.toBe("REPLACE_AFTER_GUMROAD_PRODUCT_CREATED");
    expect(GUMROAD_PRODUCT_ID.length).toBeGreaterThan(8);
  });

  it("uses the $19 one-time lifetime product URL and 7-day offline grace", () => {
    expect(GUMROAD_PRODUCT_URL).toBe("https://gaiceson.gumroad.com/l/contextpack-pro");
    expect(OFFLINE_GRACE_MS).toBe(7 * 24 * 60 * 60 * 1000);
    expect(FREE_MAX_FILES).toBe(15);
  });
});

describe("manifest — policy compliance (docs, license, network, no obfuscation)", () => {
  it("ships MIT LICENSE", () => {
    const license = fs.readFileSync(path.join(ROOT, "LICENSE"), "utf8");
    expect(license).toContain("MIT License");
    expect(license).toContain("Permission is hereby granted");
  });

  it("README documents Free vs Pro, price, network use and no telemetry", () => {
    const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
    expect(readme).toContain("Free");
    expect(readme).toContain("Pro");
    expect(readme).toContain("$19");
    expect(readme).toContain("15 files");
    expect(readme).toContain("api.gumroad.com");
    expect(readme).toMatch(/no telemetry/i);
    expect(readme).toContain("MIT");
    expect(readme).toContain("claude-xml");
    expect(readme).toContain("[REDACTED]");
  });

  it("CHANGELOG exists", () => {
    expect(fs.existsSync(path.join(ROOT, "CHANGELOG.md"))).toBe(true);
  });

  it("esbuild config is unminified (no obfuscation) and externalizes only vscode", () => {
    const cfg = fs.readFileSync(path.join(ROOT, "esbuild.config.mjs"), "utf8");
    expect(cfg).toContain("minify: false");
    expect(cfg).toContain('external: ["vscode"]');
  });

  it("source code only references the allowed network endpoints", () => {
    const allowed = ["api.gumroad.com", "gaiceson.gumroad.com", "github.com/gaiceson"];
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".ts")) files.push(full);
      }
    };
    walk(path.join(ROOT, "src"));
    expect(files.length).toBeGreaterThan(5);
    let urls = 0;
    for (const file of files) {
      const text = fs.readFileSync(file, "utf8");
      const matches = text.match(/https?:\/\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+/g) ?? [];
      for (const url of matches) {
        urls++;
        expect(
          allowed.some((host) => url.includes(host)),
          `Unexpected URL in ${path.relative(ROOT, file)}: ${url}`
        ).toBe(true);
      }
      expect(/telemetry|analytics\.|posthog|mixpanel|sentry/i.test(text.replace(/no telemetry/gi, ""))).toBe(false);
    }
    expect(urls).toBeGreaterThan(0);
  });
});
