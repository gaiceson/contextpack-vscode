import { describe, expect, it } from "vitest";
import { buildContextPack, utf8ByteLength } from "../src/core/bundler";
import { FREE_MAX_FILES } from "../src/config";
import type { BuildOptions, ContextFileInput } from "../src/core/types";
import { TOKENS } from "./fixtures";

function file(path: string, content = `// ${path}\nexport const value = "${path}";\n`): ContextFileInput {
  return { path, content, bytes: utf8ByteLength(content) };
}

function manyFiles(count: number, prefix = "src"): ContextFileInput[] {
  return Array.from({ length: count }, (_, i) => file(`${prefix}/file${String(i + 1).padStart(2, "0")}.ts`));
}

const FREE = { pro: false };
const PRO = { pro: true };

const BASE: Partial<BuildOptions> = {
  format: "markdown",
  promptWrapper: "none",
  includeTree: true,
  includeSummary: true,
  maskSecrets: false,
  respectGitignore: true,
  gitignore: "",
  excludePatterns: [],
  maxFileSizeKB: 256
};

describe("bundler — Free tier basics", () => {
  it("bundles a single file with header, tree and code block", () => {
    const res = buildContextPack([file("src/a.ts")], BASE, FREE);
    expect(res.gated).toBeNull();
    expect(res.files).toHaveLength(1);
    expect(res.files[0].language).toBe("typescript");
    expect(res.output).toContain("# Context Pack");
    expect(res.output).toContain("**Files:** 1");
    expect(res.output).toContain("## File Tree");
    expect(res.output).toContain("### `src/a.ts`");
    expect(res.output).toContain("```typescript");
    expect(res.tokens.claude).toBeGreaterThan(0);
    expect(res.tokens.gpt).toBeGreaterThan(0);
    expect(res.output).toContain(`~${res.tokens.claude.toLocaleString("en-US")} tokens (Claude)`);
  });

  it("allows exactly 15 files on Free and gates the 16th", () => {
    const fifteen = buildContextPack(manyFiles(FREE_MAX_FILES), BASE, FREE);
    expect(fifteen.gated).toBeNull();
    expect(fifteen.files).toHaveLength(15);

    const sixteen = buildContextPack(manyFiles(FREE_MAX_FILES + 1), BASE, FREE);
    expect(sixteen.gated?.reason).toBe("free_file_limit");
    expect(sixteen.gated?.fileCount).toBe(16);
    expect(sixteen.gated?.limit).toBe(15);
    expect(sixteen.output).toBe("");
    expect(sixteen.files).toHaveLength(0);
  });

  it("truncates to the first 15 sorted files when truncateToFreeLimit is set", () => {
    const files = manyFiles(18);
    const res = buildContextPack(files, { ...BASE, truncateToFreeLimit: true }, FREE);
    expect(res.gated).toBeNull();
    expect(res.truncatedToFreeLimit).toBe(true);
    expect(res.files).toHaveLength(15);
    expect(res.files.map((f) => f.path)).not.toContain("src/file16.ts");
    expect(res.skipped.filter((s) => s.reason === "free_limit")).toHaveLength(3);
    expect(res.output).toContain("Free tier limit");
    expect(res.output).toContain("### `src/file01.ts`");
  });

  it("gates Claude XML / JSON formats on Free", () => {
    const xml = buildContextPack([file("a.ts")], { ...BASE, format: "claude-xml" }, FREE);
    expect(xml.gated?.reason).toBe("pro_format_locked");
    expect(xml.gated?.feature).toBe("format");
    expect(xml.output).toBe("");

    const json = buildContextPack([file("a.ts")], { ...BASE, format: "json" }, FREE);
    expect(json.gated?.reason).toBe("pro_format_locked");
  });

  it("gates prompt wrappers on Free", () => {
    const res = buildContextPack([file("a.ts")], { ...BASE, promptWrapper: "bug-hunt" }, FREE);
    expect(res.gated?.reason).toBe("pro_prompt_locked");
    expect(res.gated?.feature).toBe("promptWrapper");
  });

  it("does not mask secrets on Free but reports potential unmasked secrets", () => {
    const secretFile = file("src/config.ts", `export const apiKey = "${TOKENS.openaiClassic}";\n`);
    const res = buildContextPack([secretFile], { ...BASE, maskSecrets: true }, FREE);
    expect(res.maskingApplied).toBe(false);
    expect(res.maskingSkippedForFree).toBe(true);
    expect(res.secretsMasked).toBe(0);
    expect(res.potentialSecretsUnmasked).toBeGreaterThan(0);
    expect(res.output).toContain(TOKENS.openaiClassic); // untouched
    expect(res.output).not.toContain("[REDACTED]");
  });

  it("reports zero potential secrets for clean code", () => {
    const res = buildContextPack([file("src/a.ts")], { ...BASE, maskSecrets: true }, FREE);
    expect(res.maskingSkippedForFree).toBe(true);
    expect(res.potentialSecretsUnmasked).toBe(0);
  });
});

describe("bundler — Pro tier unlocks", () => {
  it("allows unlimited files on Pro (18 files)", () => {
    const res = buildContextPack(manyFiles(18), BASE, PRO);
    expect(res.gated).toBeNull();
    expect(res.files).toHaveLength(18);
  });

  it("supports Claude XML output with <file path=\"...\">", () => {
    const res = buildContextPack([file("src/a.ts"), file("README.md", "# Hi")], { ...BASE, format: "claude-xml" }, PRO);
    expect(res.gated).toBeNull();
    expect(res.format).toBe("claude-xml");
    expect(res.output).toContain('<file path="src/a.ts" language="typescript"');
    expect(res.output).toContain('<file path="README.md" language="markdown"');
    expect(res.output).toContain("</context_pack>");
  });

  it("supports JSON output with per-file token counts", () => {
    const res = buildContextPack([file("src/a.ts")], { ...BASE, format: "json" }, PRO);
    expect(res.gated).toBeNull();
    const parsed = JSON.parse(res.output);
    expect(parsed.files).toHaveLength(1);
    expect(parsed.files[0].path).toBe("src/a.ts");
    expect(parsed.files[0].tokens.claude).toBeGreaterThan(0);
    expect(parsed.stats.fileCount).toBe(1);
    expect(parsed.stats.estimatedTokens).toEqual({ claude: res.tokens.claude, gpt: res.tokens.gpt });
  });

  it("prepends prompt wrappers on Pro", () => {
    const res = buildContextPack([file("src/a.ts")], { ...BASE, promptWrapper: "code-review" }, PRO);
    expect(res.gated).toBeNull();
    expect(res.output).toContain("senior software engineer performing a thorough code review");
    expect(res.output.indexOf("senior software engineer")).toBeLessThan(res.output.indexOf("## File Tree"));

    const refactor = buildContextPack([file("src/a.ts")], { ...BASE, promptWrapper: "refactor" }, PRO);
    expect(refactor.output.toLowerCase()).toContain("refactoring plan");

    const xml = buildContextPack([file("src/a.ts")], { ...BASE, format: "claude-xml", promptWrapper: "bug-hunt" }, PRO);
    expect(xml.output).toContain("<prompt>");
    expect(xml.output.toLowerCase()).toContain("debugging expert");
  });

  it("masks secrets automatically on Pro when maskSecrets is true", () => {
    const content = [
      `export const openai = "${TOKENS.openaiClassic}";`,
      `const gh = '${TOKENS.githubClassic}';`,
      `const aws = '${TOKENS.aws}';`
    ].join("\n");
    const res = buildContextPack([file("src/config.ts", content)], { ...BASE, maskSecrets: true }, PRO);
    expect(res.maskingApplied).toBe(true);
    expect(res.secretsMasked).toBe(3);
    expect(res.output).not.toContain("sk-abc");
    expect(res.output).not.toContain("ghp_abc");
    expect(res.output).not.toContain(TOKENS.aws);
    expect(res.output).toContain("[REDACTED]");
    expect(res.output).toContain("**Secrets masked:** 3");
    expect(res.files[0].secretsMasked).toBe(3);
  });

  it("masks .env values on Pro and records the masked file", () => {
    const res = buildContextPack(
      [file(".env.local", "NODE_ENV=production\nPORT=3000\nAPI_KEY=abc123456\n")],
      { ...BASE, maskSecrets: true },
      PRO
    );
    expect(res.secretsMasked).toBe(3);
    expect(res.output).not.toContain("production");
    expect(res.output).not.toContain("3000");
    expect(res.output).toContain("API_KEY=[REDACTED]");
    expect(res.output).toContain(".env.local");
  });

  it("respects maskSecrets=false on Pro", () => {
    const secretFile = file("src/a.ts", `const k = "${TOKENS.openaiClassic}";`);
    const res = buildContextPack([secretFile], { ...BASE, maskSecrets: false }, PRO);
    expect(res.maskingApplied).toBe(false);
    expect(res.secretsMasked).toBe(0);
    expect(res.output).toContain(TOKENS.openaiClassic);
  });

  it("counting only lines in the source when masking multi-line private keys", () => {
    const content = "-----BEGIN PRIVATE KEY-----\nABCDEF\n-----END PRIVATE KEY-----\nconst a = 1;";
    const res = buildContextPack([file("key.pem", content)], { ...BASE, maskSecrets: true }, PRO);
    expect(res.secretsMasked).toBe(1);
    expect(res.output).toContain("[REDACTED]");
  });
});

describe("bundler — filtering", () => {
  it("excludes .gitignore matches and reports them as skipped", () => {
    const files = [file("src/a.ts"), file("dist/bundle.js"), file("debug.log"), file("node_modules/x/index.js")];
    const res = buildContextPack(files, { ...BASE, gitignore: "dist/\n*.log\nnode_modules/" }, FREE);
    expect(res.files.map((f) => f.path)).toEqual(["src/a.ts"]);
    expect(res.skipped).toEqual(
      expect.arrayContaining([
        { path: "dist/bundle.js", reason: "ignored" },
        { path: "debug.log", reason: "ignored" },
        { path: "node_modules/x/index.js", reason: "ignored" }
      ])
    );
  });

  it("still applies always-ignored patterns (.git, node_modules) even when respectGitignore is false", () => {
    const files = [file(".git/HEAD", "ref: refs/heads/main"), file("node_modules/pkg/index.js", "module.exports = 1;"), file("bundle.log", "x")];
    const res = buildContextPack(files, { ...BASE, respectGitignore: false, gitignore: "*.log" }, FREE);
    expect(res.files.map((f) => f.path)).toEqual(["bundle.log"]);
    expect(res.skipped).toEqual(
      expect.arrayContaining([
        { path: ".git/HEAD", reason: "ignored" },
        { path: "node_modules/pkg/index.js", reason: "ignored" }
      ])
    );
  });

  it("applies custom excludePatterns", () => {
    const files = [file("src/a.ts"), file("src/a.test.ts"), file("docs/manual.pdf.txt"), file("src/__snapshots__/x.snap")];
    const res = buildContextPack(files, { ...BASE, excludePatterns: ["**/*.test.ts", "**/*.snap"] }, FREE);
    expect(res.files.map((f) => f.path)).toEqual(["docs/manual.pdf.txt", "src/a.ts"]);
  });

  it("excludes binary files by extension and by NUL content", () => {
    const files = [
      file("logo.png", "not really png"),
      file("src/a.ts"),
      { path: "src/data.bin.txt", content: "abc\u0000def", bytes: 7 }
    ];
    const res = buildContextPack(files, BASE, FREE);
    expect(res.files.map((f) => f.path)).toEqual(["src/a.ts"]);
    expect(res.skipped).toEqual(
      expect.arrayContaining([
        { path: "logo.png", reason: "binary" },
        { path: "src/data.bin.txt", reason: "binary" }
      ])
    );
  });

  it("skips files larger than maxFileSizeKB", () => {
    const big = file("src/big.ts", "x".repeat(3000));
    const res = buildContextPack([file("src/small.ts", "const a = 1;"), big], { ...BASE, maxFileSizeKB: 2 }, FREE);
    expect(res.files.map((f) => f.path)).toEqual(["src/small.ts"]);
    expect(res.skipped).toContainEqual({ path: "src/big.ts", reason: "too_large" });
  });

  it("skips empty files", () => {
    const res = buildContextPack([file("src/empty.ts", ""), file("src/a.ts")], BASE, FREE);
    expect(res.files.map((f) => f.path)).toEqual(["src/a.ts"]);
    expect(res.skipped).toContainEqual({ path: "src/empty.ts", reason: "empty" });
  });

  it("sorts and deduplicates files deterministically", () => {
    const res = buildContextPack(
      [file("src/b.ts"), file("src/a.ts"), file("./src/b.ts"), file("src\\c.ts")],
      BASE,
      FREE
    );
    expect(res.files.map((f) => f.path)).toEqual(["src/a.ts", "src/b.ts", "src/c.ts"]);
  });

  it("returns an empty bundle when nothing remains", () => {
    const res = buildContextPack([file("logo.png", "x")], BASE, FREE);
    expect(res.files).toHaveLength(0);
    expect(res.gated).toBeNull();
    expect(res.output).toBe("");
    expect(res.tokens.claude).toBe(0);
    expect(res.skipped).toEqual([{ path: "logo.png", reason: "binary" }]);
  });

  it("detects languages from extensions and special basenames", () => {
    const res = buildContextPack(
      [
        file("Dockerfile", "FROM node:20"),
        file("src/app.py", "print('hi')"),
        file(".env", "A=b"),
        file("src/main.go", "package main")
      ],
      { ...BASE, maskSecrets: false },
      FREE
    );
    const langs = Object.fromEntries(res.files.map((f) => [f.path, f.language]));
    expect(langs).toEqual({
      ".env": "dotenv",
      Dockerfile: "dockerfile",
      "src/app.py": "python",
      "src/main.go": "go"
    });
  });
});

describe("bundler — options & stats", () => {
  it("omits the tree when includeTree is false", () => {
    const res = buildContextPack([file("src/a.ts")], { ...BASE, includeTree: false }, FREE);
    expect(res.tree).toBe("");
    expect(res.output).not.toContain("## File Tree");
  });

  it("header token numbers match result.tokens", () => {
    const res = buildContextPack([file("src/a.ts"), file("src/b.ts")], BASE, FREE);
    expect(res.output).toContain(`~${res.tokens.claude.toLocaleString("en-US")} tokens (Claude) / ~${res.tokens.gpt.toLocaleString("en-US")} (GPT)`);
  });

  it("supports single-model token summary in the header", () => {
    const res = buildContextPack([file("src/a.ts")], { ...BASE, tokenModel: "gpt" }, FREE);
    expect(res.output).toContain(`~${res.tokens.gpt.toLocaleString("en-US")} tokens (GPT)`);
    expect(res.output).not.toContain("(Claude)");
  });

  it("filters masked content's effect into token counts", () => {
    const content = `const k = "${TOKENS.openaiClassic}5678";`;
    const unmasked = buildContextPack([file("a.ts", content)], { ...BASE, maskSecrets: false }, PRO);
    const masked = buildContextPack([file("a.ts", content)], { ...BASE, maskSecrets: true }, PRO);
    expect(masked.tokens.totalChars).toBeLessThan(unmasked.tokens.totalChars);
  });

  it("works with default options when partial options are omitted", () => {
    const res = buildContextPack([file("src/a.ts")], {}, FREE);
    expect(res.gated).toBeNull();
    expect(res.output).toContain("## File Tree");
  });
});
