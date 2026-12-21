import { describe, expect, it } from "vitest";
import {
  describeTokenSummary,
  estimateTokens,
  estimateTokensBoth,
  formatCompact,
  formatNumber,
  isCjkCodePoint
} from "../src/core/tokenizer";

describe("tokenizer — estimateTokens", () => {
  it("returns 0 for empty text", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("", "claude")).toBe(0);
  });

  it("returns at least 1 for non-empty text", () => {
    expect(estimateTokens("a")).toBe(1);
    expect(estimateTokens("x", "claude")).toBe(1);
  });

  it("estimates a short English sentence in a sane range", () => {
    const gpt = estimateTokens("Hello world", "gpt");
    const claude = estimateTokens("Hello world", "claude");
    expect(gpt).toBe(3);
    expect(claude).toBeGreaterThanOrEqual(3);
    expect(claude).toBeLessThanOrEqual(4);
  });

  it("is monotonic as text grows", () => {
    const base = "const value = computeSomething(input);\n";
    let prev = 0;
    for (let i = 1; i <= 10; i++) {
      const n = estimateTokens(base.repeat(i));
      expect(n).toBeGreaterThan(prev);
      prev = n;
    }
  });

  it("counts CJK characters roughly one token per character", () => {
    expect(estimateTokens("안녕하세요", "gpt")).toBe(5);
    expect(estimateTokens("안녕하세요", "claude")).toBe(5);
    expect(estimateTokens("中文测试文本", "gpt")).toBe(6);
    expect(isCjkCodePoint("한".codePointAt(0)!)).toBe(true);
    expect(isCjkCodePoint("A".charCodeAt(0))).toBe(false);
  });

  it("estimates a TypeScript snippet within a reasonable range", () => {
    const sample = [
      "export function add(a: number, b: number): number {",
      "  // sum two numbers",
      "  return a + b;",
      "}",
      "export const VERSION = '1.0.0';"
    ].join("\n");
    const gpt = estimateTokens(sample, "gpt");
    const claude = estimateTokens(sample, "claude");
    // ~139 characters of code: real tokenizers land around 35-60 tokens.
    expect(gpt).toBeGreaterThan(25);
    expect(gpt).toBeLessThan(90);
    expect(claude).toBeGreaterThan(25);
    expect(claude).toBeLessThan(90);
  });

  it("Chinese/English mixed text does not crash on surrogate pairs", () => {
    const text = "emoji 🚀🚀 and 한글 mixed with code() {}";
    expect(estimateTokens(text, "gpt")).toBeGreaterThan(5);
    expect(estimateTokens(text, "claude")).toBeGreaterThan(5);
  });

  it("returns both counts", () => {
    const both = estimateTokensBoth("function hello() { return 42; }");
    expect(both.gpt).toBeGreaterThan(0);
    expect(both.claude).toBeGreaterThan(0);
  });

  it("handles long indentation and newlines", () => {
    const text = "function a() {\n    return 1;\n}\n";
    expect(estimateTokens(text)).toBeGreaterThan(5);
  });
});

describe("tokenizer — formatting helpers", () => {
  it("formats numbers with locale separators", () => {
    expect(formatNumber(1234)).toBe("1,234");
    expect(formatNumber(999)).toBe("999");
    expect(formatNumber(1234567)).toBe("1,234,567");
  });

  it("formats compact tokens", () => {
    expect(formatCompact(999)).toBe("999");
    expect(formatCompact(1500)).toBe("1.5k");
    expect(formatCompact(123456)).toBe("123k");
  });

  it("describes token summaries per model", () => {
    const tokens = { claude: 1234, gpt: 1150 };
    expect(describeTokenSummary(tokens, "both")).toBe("~1,234 tokens (Claude) / ~1,150 (GPT)");
    expect(describeTokenSummary(tokens, "claude")).toBe("~1,234 tokens (Claude)");
    expect(describeTokenSummary(tokens, "gpt")).toBe("~1,150 tokens (GPT)");
  });
});
