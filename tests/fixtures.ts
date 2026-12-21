/**
 * Test-only synthetic tokens, assembled at runtime from parts.
 * Splitting them keeps the repository free of token-shaped string literals
 * (GitHub push protection / secret scanners would otherwise flag these dummy fixtures).
 */
const j = (...parts: string[]): string => parts.join("");

export const TOKENS = {
  openaiClassic: j("sk-", "abcdefghijklmnopqrstuvwxyz", "123456"),
  openaiProj: j("sk-proj-", "abcDEF1234567890_", "xyzXYZ1234567890"),
  anthropic: j("sk-ant-", "api03-", "abcdefghijklmnopqrstuvwxyz0123456789"),
  githubClassic: j("ghp_", "abcdefghijklmnopqrstuvwxyz", "1234567890"),
  githubPat: j("github_pat_", "11ABCDEFG0123456789_", "abcdefghijklmnopqrstuvwxyz"),
  aws: j("AKIA", "IOSFODNN7EXAMPLE"),
  google: j("AIza", "SyA1234567890", "abcdefghijklmnopqrstuv"),
  slack: j("xoxb-", "123456789012-", "abcdefghijklmnop"),
  stripe: j("sk_live_", "51H", "abcdefghijklmnopqrstuv"),
  hf: j("hf_", "abcdefghijklmnopqrstuvwxyz", "1234"),
  npm: j("npm_", "abcdefghijklmnopqrstuvwxyz", "1234567890"),
  jwt: j("eyJhbGciOiJIUzI1NiJ9.", "eyJzdWIiOiIxMjM0NTY3ODkwIn0.", "abcdefghijklmnopqrstuv"),
  bearer: j("abcdefghijklmnopqrstuvwxyz", "123456")
} as const;
