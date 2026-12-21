/**
 * Secret masking for Pro bundles.
 *
 * Replaces known API key / token formats, private key blocks, URL credentials,
 * sensitive key=value assignments and every value inside `.env*` files with
 * `[REDACTED]`. Values themselves are never returned in findings.
 */

import { basenameOf } from "./languages";

export const REDACTED = "[REDACTED]";

export interface SecretFinding {
  kind: string;
  /** 1-based line number in the original file. */
  line: number;
}

export interface MaskResult {
  text: string;
  findings: SecretFinding[];
}

export interface MaskOptions {
  /** Workspace-relative path — used to detect `.env*` files. */
  path?: string;
}

interface TokenPattern {
  kind: string;
  regex: RegExp;
  /** Replacement using regex capture groups; defaults to REDACTED. */
  replace?: (...groups: string[]) => string;
}

const TOKEN_PATTERNS: TokenPattern[] = [
  {
    kind: "anthropic_api_key",
    regex: /\bsk-ant-(?:api\d+-)?[A-Za-z0-9_-]{20,}\b/g
  },
  {
    kind: "openai_api_key",
    regex: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}\b/g
  },
  {
    kind: "github_token",
    regex: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g
  },
  {
    kind: "aws_access_key",
    regex: /\b(?:AKIA|ASIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA)[0-9A-Z]{16}\b/g
  },
  {
    kind: "google_api_key",
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/g
  },
  {
    kind: "slack_token",
    regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g
  },
  {
    kind: "stripe_key",
    regex: /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{16,}\b/g
  },
  {
    kind: "huggingface_token",
    regex: /\bhf_[A-Za-z0-9]{20,}\b/g
  },
  {
    kind: "npm_token",
    regex: /\bnpm_[A-Za-z0-9]{30,}\b/g
  },
  {
    kind: "sendgrid_key",
    regex: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g
  },
  {
    kind: "jwt",
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g
  },
  {
    kind: "bearer_token",
    regex: /\b(Bearer\s+)[A-Za-z0-9._~+/-]{16,}=*/g,
    replace: (match, prefix) => `${prefix}${REDACTED}`
  },
  {
    kind: "url_credentials",
    regex: /\b([a-z][a-z0-9+.-]*:\/\/[^:\s/@]+:)([^@\s/]+)(@)/gi,
    replace: (_match, schemeUser, _pass, at) => `${schemeUser}${REDACTED}${at}`
  }
];

const PRIVATE_KEY_BLOCK =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

/** QUOTED_ASSIGNMENT: key = "value" | key: 'value' */
const QUOTED_ASSIGNMENT = /([A-Za-z_][A-Za-z0-9_.-]*)(\s*[:=]\s*)(["'])([^"'\n]{4,})\3/g;
const UNQUOTED_ASSIGNMENT = /([A-Za-z_][A-Za-z0-9_.-]*)(\s*[:=]\s*)([^"'\s#]{6,})/g;
const JSON_ASSIGNMENT = /("([A-Za-z0-9_.-]+)"\s*:\s*")([^"\n]{4,})(")/g;
const ENV_LINE = /^(\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*=\s*)(.*)$/;

export function isEnvFilePath(filePath: string | undefined): boolean {
  if (!filePath) return false;
  const base = basenameOf(filePath).toLowerCase();
  return base === ".env" || base.startsWith(".env.") || base.endsWith(".env") || base === "env.local";
}

export function isSensitiveKeyName(name: string): boolean {
  const cleaned = name.replace(/["']/g, "").trim();
  if (!cleaned) return false;
  const lower = cleaned.toLowerCase();
  // Clearly non-secret names (public keys, token counters, tokenizer settings, ...)
  if (/(public|publish|pubkey|pub_key|max_?tokens?|token_?count|tokenizer|token_?limit|token_?estimate|token_?usage|count)/i.test(cleaned)) {
    return false;
  }
  if (
    /(^|[_-])(api[_-]?key|apikey|secret|secrets|secret[_-]?key|token|password|passwd|pwd|private[_-]?key|access[_-]?key|client[_-]?secret|credentials?|auth[_-]?token|authorization|license[_-]?key|encryption[_-]?key|signing[_-]?key|session[_-]?id)$/i.test(
      lower
    )
  ) {
    return true;
  }
  // camelCase endings: apiKey, accessToken, clientSecret, dbPassword, secretKey ...
  if (/(apikey|secret|token|password|passwd|credential|privatekey|accesskey|clientsecret|secretkey)$/i.test(lower)) {
    return true;
  }
  return false;
}

function alreadyRedacted(line: string): boolean {
  return line.includes(REDACTED);
}

function maskTokenPatternsInLine(
  line: string,
  lineNo: number,
  findings: SecretFinding[]
): string {
  let current = line;
  for (const pattern of TOKEN_PATTERNS) {
    pattern.regex.lastIndex = 0;
    current = current.replace(pattern.regex, (...args: unknown[]) => {
      // args = [match, ...groups, offset, string]
      const match = String(args[0]);
      if (match.includes(REDACTED)) return match;
      findings.push({ kind: pattern.kind, line: lineNo });
      if (pattern.replace) {
        const groups = args.slice(1, -2).map((g) => (g === undefined ? "" : String(g)));
        return pattern.replace(match, ...groups);
      }
      return REDACTED;
    });
  }
  return current;
}

function maskEnvLine(line: string, lineNo: number, findings: SecretFinding[]): string {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return line;
  const m = ENV_LINE.exec(line);
  if (!m) return line;
  const prefix = m[1];
  const value = m[2];
  if (!value.trim()) return line;
  if (value.trim() === REDACTED || alreadyRedacted(value)) return line;
  findings.push({ kind: "env_value", line: lineNo });
  return `${prefix}${REDACTED}`;
}

function maskAssignmentsInLine(
  line: string,
  lineNo: number,
  findings: SecretFinding[]
): string {
  let current = line;

  current = current.replace(QUOTED_ASSIGNMENT, (match, key: string, sep: string, quote: string, value: string) => {
    if (value.includes(REDACTED)) return match;
    if (!isSensitiveKeyName(key)) return match;
    findings.push({ kind: "sensitive_assignment", line: lineNo });
    return `${key}${sep}${quote}${REDACTED}${quote}`;
  });

  current = current.replace(JSON_ASSIGNMENT, (match, prefix: string, key: string, value: string, quote: string) => {
    if (value.includes(REDACTED)) return match;
    if (!isSensitiveKeyName(key)) return match;
    findings.push({ kind: "sensitive_assignment", line: lineNo });
    return `${prefix}${REDACTED}${quote}`;
  });

  current = current.replace(UNQUOTED_ASSIGNMENT, (match, key: string, sep: string, value: string) => {
    if (value.includes(REDACTED)) return match;
    if (!isSensitiveKeyName(key)) return match;
    // Do not touch code-like references or auth scheme keywords (e.g. "Bearer [REDACTED]").
    if (/^(process\.env|\$|import\.|require\(|\{|\(|\[|new\s)/.test(value)) return match;
    if (/^(Bearer|Basic|Digest|Token|Apikey|ApiKey)$/i.test(value)) return match;
    if (/[(){}[\];]/.test(value)) return match;
    findings.push({ kind: "sensitive_assignment", line: lineNo });
    return `${key}${sep}${REDACTED}`;
  });

  return current;
}

/**
 * Masks secrets in `text`. Deterministic and synchronous.
 * Findings list only the kind and line — never the secret value.
 */
export function maskSecrets(text: string, options: MaskOptions = {}): MaskResult {
  if (!text) return { text, findings: [] };
  const findings: SecretFinding[] = [];

  // 1) Private key blocks (may span multiple lines) — process on the whole text.
  let working = text.replace(PRIVATE_KEY_BLOCK, (match, offset: number) => {
    const line = text.slice(0, offset).split("\n").length;
    findings.push({ kind: "private_key", line });
    return REDACTED;
  });

  // 2) Token patterns + assignments, line by line.
  const envFile = isEnvFilePath(options.path);
  const lines = working.split("\n");
  const out: string[] = new Array(lines.length);
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    let line = lines[i];
    if (!line.trim()) {
      out[i] = line;
      continue;
    }
    if (envFile) {
      // In .env files every value (not only sensitive-looking names) is masked.
      line = maskEnvLine(lines[i], lineNo, findings);
    } else {
      line = maskTokenPatternsInLine(line, lineNo, findings);
      line = maskAssignmentsInLine(line, lineNo, findings);
    }
    out[i] = line;
  }
  working = out.join("\n");

  return { text: working, findings };
}
