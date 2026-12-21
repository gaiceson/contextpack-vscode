import type { TokenModel } from "./types";

/**
 * Heuristic, dependency-free token estimator for Claude / GPT style tokenizers.
 *
 * It is intentionally deterministic and runs locally (no tokenizer model, no network).
 * Rules of thumb:
 *  - English/code words: ~4 chars per token (GPT), ~3.8 chars per token (Claude)
 *  - CJK characters: 1 token per character (Claude slightly denser)
 *  - newlines / indentation / punctuation: fractional tokens
 *
 * Typical accuracy is within ±20-25% of real tokenizer counts for mixed code,
 * which is the right level for "will this fit in my context window?" decisions.
 */

const CJK_RANGES: Array<[number, number]> = [
  [0x1100, 0x11ff], // Hangul Jamo
  [0x2e80, 0x2fdf], // CJK radicals
  [0x3040, 0x30ff], // Hiragana / Katakana
  [0x3130, 0x318f], // Hangul compatibility Jamo
  [0x3400, 0x4dbf], // CJK Ext A
  [0x4e00, 0x9fff], // CJK Unified
  [0xa960, 0xa97f], // Hangul Jamo Ext A
  [0xac00, 0xd7af], // Hangul Syllables
  [0xf900, 0xfaff], // CJK compatibility
  [0x20000, 0x2fa1f] // CJK Ext B-F
];

export function isCjkCodePoint(code: number): boolean {
  for (const [start, end] of CJK_RANGES) {
    if (code >= start && code <= end) return true;
  }
  return false;
}

function isWordChar(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (
    (c >= 48 && c <= 57) || // 0-9
    (c >= 65 && c <= 90) || // A-Z
    (c >= 97 && c <= 122) || // a-z
    c === 95 // _
  );
}

export function estimateTokens(text: string, model: TokenModel = "gpt"): number {
  if (!text) return 0;
  const claude = model === "claude";
  const wordDivisor = claude ? 3.8 : 4.0;
  const spaceDivisor = claude ? 5 : 4;
  const spaceWeight = claude ? 0.55 : 0.5;
  const newlineWeight = claude ? 0.65 : 0.6;
  const punctWeight = claude ? 0.55 : 0.6;
  const cjkWeight = claude ? 0.9 : 1.0;

  let score = 0;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];

    if (ch === "\n") {
      score += newlineWeight;
      i++;
      continue;
    }
    if (ch === " " || ch === "\t" || ch === "\r") {
      let j = i;
      while (j < n && (text[j] === " " || text[j] === "\t" || text[j] === "\r")) j++;
      score += Math.ceil((j - i) / spaceDivisor) * spaceWeight;
      i = j;
      continue;
    }

    // Surrogate pairs (emoji, CJK ext B): consume both code units.
    const code = text.codePointAt(i) ?? 0;
    if (code > 0xffff) {
      score += claude ? 1.2 : 1.5;
      i += 2;
      continue;
    }

    if (isCjkCodePoint(code)) {
      score += cjkWeight;
      i++;
      continue;
    }

    if (isWordChar(ch)) {
      let j = i;
      while (j < n && isWordChar(text[j])) j++;
      const len = j - i;
      score += Math.max(1, len / wordDivisor);
      i = j;
      continue;
    }

    // Punctuation / symbols (single character)
    score += punctWeight;
    i++;
  }

  return Math.max(1, Math.round(score));
}

export interface DualTokenCount {
  claude: number;
  gpt: number;
}

export function estimateTokensBoth(text: string): DualTokenCount {
  return {
    claude: estimateTokens(text, "claude"),
    gpt: estimateTokens(text, "gpt")
  };
}

/** 1234 → "1,234"; 12345 → "12.3k" (compact) */
export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function formatCompact(n: number): string {
  if (n < 1000) return String(Math.round(n));
  if (n < 100000) return `${(n / 1000).toFixed(1)}k`;
  return `${Math.round(n / 1000)}k`;
}

export function describeTokenSummary(
  tokens: DualTokenCount,
  model: "both" | TokenModel = "both"
): string {
  if (model === "claude") return `~${formatNumber(tokens.claude)} tokens (Claude)`;
  if (model === "gpt") return `~${formatNumber(tokens.gpt)} tokens (GPT)`;
  return `~${formatNumber(tokens.claude)} tokens (Claude) / ~${formatNumber(tokens.gpt)} (GPT)`;
}
