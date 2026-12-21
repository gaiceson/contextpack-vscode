import { describe, expect, it } from "vitest";
import {
  isEnvFilePath,
  isSensitiveKeyName,
  maskSecrets,
  REDACTED
} from "../src/core/secrets";
import { TOKENS } from "./fixtures";

describe("secrets — token patterns", () => {
  it("masks OpenAI keys (classic and sk-proj)", () => {
    const classic = `const key = "${TOKENS.openaiClassic}";`;
    const masked = maskSecrets(classic);
    expect(masked.text).toContain(REDACTED);
    expect(masked.text).not.toContain("sk-abc");
    expect(masked.findings[0].kind).toBe("openai_api_key");

    const proj = `OPENAI="${TOKENS.openaiProj}"`;
    const m2 = maskSecrets(proj);
    expect(m2.text).toBe(`OPENAI="${REDACTED}"`);
  });

  it("masks Anthropic keys as anthropic_api_key", () => {
    const text = `ANTHROPIC_API_KEY=${TOKENS.anthropic}`;
    const res = maskSecrets(text);
    expect(res.text).toBe(`ANTHROPIC_API_KEY=${REDACTED}`);
    expect(res.findings.some((f) => f.kind === "anthropic_api_key")).toBe(true);
  });

  it("masks GitHub tokens (ghp_, github_pat_)", () => {
    const text = [`token: ${TOKENS.githubClassic}`, `fine: ${TOKENS.githubPat}`].join("\n");
    const res = maskSecrets(text);
    expect(res.text).not.toContain("ghp_abc");
    expect(res.text).not.toContain("github_pat_11");
    expect(res.findings.filter((f) => f.kind === "github_token")).toHaveLength(2);
  });

  it("masks AWS access key IDs", () => {
    const res = maskSecrets(`aws_access_key_id = ${TOKENS.aws}`);
    expect(res.text).toBe(`aws_access_key_id = ${REDACTED}`);
    expect(res.findings[0].kind).toBe("aws_access_key");
  });

  it("masks Google API keys, Slack tokens, Stripe keys, HF and npm tokens", () => {
    const text = [
      `google=${TOKENS.google}`,
      `slack=${TOKENS.slack}`,
      `stripe=${TOKENS.stripe}`,
      `hf=${TOKENS.hf}`,
      `npm=${TOKENS.npm}`
    ].join("\n");
    const res = maskSecrets(text);
    expect(res.text).not.toContain("AIzaSy");
    expect(res.text).not.toContain("xoxb-");
    expect(res.text).not.toContain("sk_live_");
    expect(res.text).not.toContain("hf_");
    expect(res.text).not.toContain("npm_");
    const found = new Set(res.findings.map((f) => f.kind));
    expect(found).toEqual(
      new Set(["google_api_key", "slack_token", "stripe_key", "huggingface_token", "npm_token"])
    );
  });

  it("masks JWTs and Bearer tokens", () => {
    const res = maskSecrets(`Authorization: Bearer ${TOKENS.jwt}`);
    expect(res.text).toBe(`Authorization: Bearer ${REDACTED}`);
    expect(res.findings.map((f) => f.kind)).toContain("jwt");
  });

  it("keeps the Bearer prefix when masking", () => {
    const res = maskSecrets(`headers: { Authorization: "Bearer ${TOKENS.bearer}" }`);
    expect(res.text).toContain(`Bearer ${REDACTED}`);
    expect(res.findings.some((f) => f.kind === "bearer_token")).toBe(true);
  });

  it("masks credentials inside URLs", () => {
    const res = maskSecrets("postgres://admin:supersecretpassword@db.example.com:5432/app");
    expect(res.text).toBe(`postgres://admin:${REDACTED}@db.example.com:5432/app`);
    expect(res.findings[0].kind).toBe("url_credentials");
  });

  it("masks multi-line private key blocks and keeps line count", () => {
    const text = [
      "before",
      "-----BEGIN RSA PRIVATE KEY-----",
      "MIIEowIBAAKCAQEA1234567890",
      "abcdefg",
      "-----END RSA PRIVATE KEY-----",
      "after"
    ].join("\n");
    const res = maskSecrets(text);
    expect(res.text).toBe(["before", REDACTED, "after"].join("\n"));
    expect(res.findings).toHaveLength(1);
    expect(res.findings[0].kind).toBe("private_key");
    expect(res.findings[0].line).toBe(2);
  });
});

describe("secrets — sensitive key assignments", () => {
  it("masks quoted and unquoted values for sensitive keys", () => {
    const env = "API_KEY=abcdef123456\nSECRET_KEY=mysecretvalue123\nDB_PASSWORD=hunter2hunter2";
    const res = maskSecrets(env);
    expect(res.text).toBe(`API_KEY=${REDACTED}\nSECRET_KEY=${REDACTED}\nDB_PASSWORD=${REDACTED}`);
    expect(res.findings.length).toBe(3);
  });

  it("masks quoted values with spaces", () => {
    const res = maskSecrets('const clientSecret = "my secret value with spaces";');
    expect(res.text).toBe(`const clientSecret = "${REDACTED}";`);
    expect(res.findings[0].kind).toBe("sensitive_assignment");
  });

  it("masks JSON fields with sensitive names", () => {
    const res = maskSecrets('{\n  "apiKey": "abcd1234efgh5678",\n  "name": "demo"\n}');
    expect(res.text).toContain(`"apiKey": "${REDACTED}"`);
    expect(res.text).toContain('"name": "demo"');
  });

  it("does not mask non-sensitive keys or token-counter variables", () => {
    const text = [
      "const tokenCount = tokens.length;",
      "const maxTokens = 4096;",
      "const PUBLIC_KEY = \"public-value-123\";",
      "name=John",
      "tokenizer = 'cl100k_base'"
    ].join("\n");
    const res = maskSecrets(text);
    expect(res.text).toBe(text);
    expect(res.findings).toHaveLength(0);
  });

  it("does not touch process.env references or code-like calls", () => {
    const text = "const apiKey = process.env.OPENAI_API_KEY;\nconst secret = getSecretFromVault();";
    const res = maskSecrets(text);
    expect(res.text).toBe(text);
  });

  it("masks camelCase sensitive names", () => {
    const res = maskSecrets('const accessToken = "tok_abcdef1234567890";');
    expect(res.text).toBe(`const accessToken = "${REDACTED}";`);
  });
});

describe("secrets — .env files", () => {
  it("detects .env paths", () => {
    expect(isEnvFilePath(".env")).toBe(true);
    expect(isEnvFilePath("config/.env.local")).toBe(true);
    expect(isEnvFilePath("prod.env")).toBe(true);
    expect(isEnvFilePath("src/env.ts")).toBe(false);
    expect(isEnvFilePath(undefined)).toBe(false);
  });

  it("masks every value in .env files, including non-secret names, keeping comments", () => {
    const text = [
      "# app config",
      "NODE_ENV=production",
      "PORT=3000",
      "DATABASE_URL=postgres://user:pass@host/db",
      "EMPTY_VALUE=",
      "export QUOTED=\"hello world\""
    ].join("\n");
    const res = maskSecrets(text, { path: ".env.local" });
    expect(res.text).toBe(
      [
        "# app config",
        `NODE_ENV=${REDACTED}`,
        `PORT=${REDACTED}`,
        `DATABASE_URL=${REDACTED}`,
        "EMPTY_VALUE=",
        `export QUOTED=${REDACTED}`
      ].join("\n")
    );
    expect(res.findings.filter((f) => f.kind === "env_value").length).toBe(4);
  });

  it("does not double-report already redacted env lines", () => {
    const res = maskSecrets(`API_KEY=${REDACTED}\nFOO=bar`, { path: ".env" });
    expect(res.text).toBe(`API_KEY=${REDACTED}\nFOO=${REDACTED}`);
    expect(res.findings).toHaveLength(1);
  });
});

describe("secrets — misc", () => {
  it("returns original text for empty input", () => {
    const res = maskSecrets("");
    expect(res.text).toBe("");
    expect(res.findings).toEqual([]);
  });

  it("is idempotent when masking twice", () => {
    const input = `API_KEY=${TOKENS.openaiClassic}\npassword: hunter2hunter2`;
    const once = maskSecrets(input).text;
    const twice = maskSecrets(once);
    expect(twice.text).toBe(once);
    expect(twice.findings).toHaveLength(0);
  });

  it("never includes secret values in findings", () => {
    const res = maskSecrets(`token=${TOKENS.githubClassic}`);
    expect(JSON.stringify(res.findings)).not.toContain("ghp_");
  });

  it("identifies sensitive key names correctly", () => {
    for (const name of ["API_KEY", "OPENAI_API_KEY", "apiKey", "accessToken", "clientSecret", "dbPassword", "AWS_SECRET_ACCESS_KEY", "GITHUB_TOKEN", "license_key"]) {
      expect(isSensitiveKeyName(name)).toBe(true);
    }
    for (const name of ["maxTokens", "tokenCount", "PUBLIC_KEY", "tokenizer", "username", "name", "tokenUsage"]) {
      expect(isSensitiveKeyName(name)).toBe(false);
    }
  });
});
