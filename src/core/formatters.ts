import type { OutputFormat, TokenModel } from "./types";
import { PRODUCT_VERSION } from "../config";
import { formatNumber } from "./tokenizer";

export interface FormatterFile {
  path: string;
  language: string;
  content: string;
  bytes: number;
  tokens: { claude: number; gpt: number };
}

export interface FormatterStats {
  fileCount: number;
  totalChars: number;
  totalBytes: number;
  tokens: { claude: number; gpt: number };
  secretsMasked: number;
  maskedFiles: string[];
}

export interface FormatterInput {
  format: OutputFormat;
  files: FormatterFile[];
  tree: string;
  promptText: string;
  stats: FormatterStats;
  includeTree: boolean;
  includeSummary: boolean;
  tokenModel: "both" | TokenModel;
  truncatedToFreeLimit?: boolean;
}

function longestBacktickRun(text: string): number {
  let max = 0;
  let cur = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "`") {
      cur++;
      if (cur > max) max = cur;
    } else {
      cur = 0;
    }
  }
  return max;
}

export function fenceFor(content: string): string {
  const len = Math.max(3, longestBacktickRun(content) + 1);
  return "`".repeat(len);
}

export function escapeXmlText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function escapeXmlAttr(text: string): string {
  return escapeXmlText(text).replace(/"/g, "&quot;");
}

export function tokenSummaryText(
  tokens: { claude: number; gpt: number },
  model: "both" | TokenModel = "both"
): string {
  if (model === "claude") return `~${formatNumber(tokens.claude)} tokens (Claude)`;
  if (model === "gpt") return `~${formatNumber(tokens.gpt)} tokens (GPT)`;
  return `~${formatNumber(tokens.claude)} tokens (Claude) / ~${formatNumber(tokens.gpt)} (GPT)`;
}

export function formatMarkdown(input: FormatterInput): string {
  const sections: string[] = [];

  if (input.includeSummary) {
    const bits = [`**Files:** ${input.stats.fileCount}`, `**Estimated tokens:** ${tokenSummaryText(input.stats.tokens, input.tokenModel)}`];
    if (input.stats.secretsMasked > 0) bits.push(`**Secrets masked:** ${input.stats.secretsMasked}`);
    if (input.truncatedToFreeLimit) bits.push(`**Free tier limit:** first ${input.stats.fileCount} files copied`);
    sections.push(`# Context Pack\n\n> ${bits.join(" · ")}`);
  } else {
    sections.push("# Context Pack");
  }

  if (input.promptText) {
    sections.push(input.promptText);
  }

  if (input.includeTree && input.tree) {
    sections.push(`## File Tree\n\n\`\`\`text\n${input.tree}\n\`\`\``);
  }

  const fileBlocks = input.files.map((file) => {
    const fence = fenceFor(file.content);
    const body = file.content.endsWith("\n") ? file.content.slice(0, -1) : file.content;
    return `### \`${file.path}\`\n\n${fence}${file.language}\n${body}\n${fence}`;
  });
  if (fileBlocks.length > 0) {
    sections.push(`## Files\n\n${fileBlocks.join("\n\n")}`);
  }

  return sections.join("\n\n") + "\n";
}

export function formatClaudeXml(input: FormatterInput): string {
  const parts: string[] = [];
  if (input.promptText) {
    parts.push(`<prompt>\n${escapeXmlText(input.promptText)}\n</prompt>`);
  }
  const attrs = [
    `version="${PRODUCT_VERSION}"`,
    `files="${input.stats.fileCount}"`,
    `estimated_tokens_claude="${input.stats.tokens.claude}"`,
    `estimated_tokens_gpt="${input.stats.tokens.gpt}"`
  ];
  if (input.stats.secretsMasked > 0) attrs.push(`secrets_masked="${input.stats.secretsMasked}"`);
  if (input.truncatedToFreeLimit) attrs.push(`truncated="true"`);
  const inner: string[] = [];
  if (input.includeTree && input.tree) {
    inner.push(`<file_tree>\n${escapeXmlText(input.tree)}\n</file_tree>`);
  }
  for (const file of input.files) {
    inner.push(
      `<file path="${escapeXmlAttr(file.path)}" language="${escapeXmlAttr(file.language)}" tokens="${file.tokens.claude}">\n${escapeXmlText(file.content)}</file>`
    );
  }
  parts.push(`<context_pack ${attrs.join(" ")}>\n${inner.join("\n")}\n</context_pack>`);
  return parts.join("\n\n") + "\n";
}

export function buildJsonPayload(input: FormatterInput): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    generator: "ContextPack",
    version: PRODUCT_VERSION,
    format: "json"
  };
  if (input.promptText) payload.prompt = input.promptText;
  if (input.includeTree && input.tree) payload.tree = input.tree;
  payload.files = input.files.map((file) => ({
    path: file.path,
    language: file.language,
    bytes: file.bytes,
    tokens: { claude: file.tokens.claude, gpt: file.tokens.gpt },
    content: file.content
  }));
  payload.stats = {
    fileCount: input.stats.fileCount,
    totalChars: input.stats.totalChars,
    totalBytes: input.stats.totalBytes,
    estimatedTokens: { claude: input.stats.tokens.claude, gpt: input.stats.tokens.gpt },
    secretsMasked: input.stats.secretsMasked,
    maskedFiles: input.stats.maskedFiles,
    truncatedToFreeLimit: input.truncatedToFreeLimit === true
  };
  return payload;
}

export function formatJson(input: FormatterInput): string {
  return JSON.stringify(buildJsonPayload(input), null, 2) + "\n";
}

export function formatBundle(input: FormatterInput): string {
  switch (input.format) {
    case "claude-xml":
      return formatClaudeXml(input);
    case "json":
      return formatJson(input);
    case "markdown":
    default:
      return formatMarkdown(input);
  }
}
