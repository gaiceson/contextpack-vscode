import { describe, expect, it } from "vitest";
import { IgnoreMatcher, parseIgnoreLines } from "../src/core/ignore";

describe("ignore — parseIgnoreLines", () => {
  it("ignores blank lines and comments", () => {
    const rules = parseIgnoreLines(["", "  ", "# comment", "node_modules/"]);
    expect(rules).toHaveLength(1);
    expect(rules[0].dirOnly).toBe(true);
  });

  it("handles negated and anchored patterns", () => {
    const rules = parseIgnoreLines(["!important.log", "/dist", "src/*.ts"]);
    expect(rules[0].negated).toBe(true);
    expect(rules[1].anchored).toBe(true);
    expect(rules[2].anchored).toBe(true);
  });
});

describe("ignore — IgnoreMatcher", () => {
  const matcher = IgnoreMatcher.fromLines(
    [
      "# deps",
      "node_modules/",
      "*.log",
      "!important.log",
      "/dist",
      "build/",
      "**/tmp/**",
      "coverage/",
      "*.env.local",
      "docs/*.pdf"
    ].join("\n")
  );

  it("ignores files inside an ignored directory", () => {
    expect(matcher.ignores("node_modules/foo/index.js")).toBe(true);
    expect(matcher.ignores("packages/a/node_modules/b.js")).toBe(true);
    expect(matcher.ignores("build/output/main.js")).toBe(true);
  });

  it("ignores glob matches anywhere in the tree", () => {
    expect(matcher.ignores("debug.log")).toBe(true);
    expect(matcher.ignores("logs/app.log")).toBe(true);
    expect(matcher.ignores("deep/nested/error.log")).toBe(true);
  });

  it("supports negation for re-included files", () => {
    expect(matcher.ignores("important.log")).toBe(false);
    expect(matcher.ignores("logs/important.log")).toBe(false);
  });

  it("supports anchored patterns only at the root", () => {
    expect(matcher.ignores("dist/bundle.js")).toBe(true);
    expect(matcher.ignores("packages/dist/bundle.js")).toBe(false);
  });

  it("supports ** patterns", () => {
    expect(matcher.ignores("tmp/cache.json")).toBe(true);
    expect(matcher.ignores("packages/app/tmp/cache.json")).toBe(true);
  });

  it("does not ignore unrelated files", () => {
    expect(matcher.ignores("src/index.ts")).toBe(false);
    expect(matcher.ignores("README.md")).toBe(false);
    expect(matcher.ignores("docs/guide.pdf")).toBe(true);
    expect(matcher.ignores("docs/guide.md")).toBe(false);
  });

  it("matches basename patterns for files in subdirectories", () => {
    expect(matcher.ignores("apps/web/.env.local")).toBe(true);
    expect(matcher.ignores("apps/web/.env")).toBe(false);
  });

  it("ignoresDirectory prunes directories", () => {
    expect(matcher.ignoresDirectory("node_modules")).toBe(true);
    expect(matcher.ignoresDirectory("packages/a/node_modules")).toBe(true);
    expect(matcher.ignoresDirectory("src")).toBe(false);
  });

  it("combines multiple sources (always-ignored + gitignore + excludePatterns)", () => {
    const combined = IgnoreMatcher.fromSources([".git/", "node_modules/"], "*.snap\nsecret.txt", ["**/*.min.js"]);
    expect(combined.ignores(".git/HEAD")).toBe(true);
    expect(combined.ignores("src/node_modules/x.js")).toBe(true);
    expect(combined.ignores("src/__snapshots__/a.snap")).toBe(true);
    expect(combined.ignores("secret.txt")).toBe(true);
    expect(combined.ignores("public/app.min.js")).toBe(true);
    expect(combined.ignores("public/app.js")).toBe(false);
  });

  it("handles undefined / empty sources safely", () => {
    const empty = IgnoreMatcher.fromSources(undefined, null, "");
    expect(empty.ruleCount).toBe(0);
    expect(empty.ignores("anything.ts")).toBe(false);
  });

  it("handles Windows-style paths and CRLF gitignore files", () => {
    const m = IgnoreMatcher.fromLines("secret/\r\n*.bak\r\n");
    expect(m.ignores("secret\\key.txt")).toBe(true);
    expect(m.ignores("notes.bak")).toBe(true);
  });
});
