import {
  ALWAYS_IGNORED_PATTERNS,
  FREE_MAX_FILES
} from "../config";
import { fenceFor, formatBundle, type FormatterFile, type FormatterInput, type FormatterStats } from "./formatters";
import { IgnoreMatcher } from "./ignore";
import { detectLanguage, isBinaryPath, looksBinaryText } from "./languages";
import { getPromptText } from "./prompts";
import { maskSecrets } from "./secrets";
import { estimateTokensBoth } from "./tokenizer";
import { buildFileTree, normalizeRelativePath } from "./tree";
import {
  DEFAULT_BUILD_OPTIONS,
  type BuildOptions,
  type BundledFile,
  type BundleResult,
  type ContextFileInput,
  type Entitlement,
  type GateInfo,
  type SkippedFile
} from "./types";

const textEncoder = new TextEncoder();

export function utf8ByteLength(text: string): number {
  return textEncoder.encode(text).length;
}

export function makeGateMessage(
  reason: GateInfo["reason"],
  fileCount: number,
  feature?: GateInfo["feature"],
  format?: string
): string {
  switch (reason) {
    case "free_file_limit":
      return `This selection has ${fileCount} files, but the Free tier bundles up to ${FREE_MAX_FILES} files at a time. Upgrade to ContextPack Pro ($19 lifetime) for unlimited files, or copy the first ${FREE_MAX_FILES}.`;
    case "pro_format_locked":
      return `The "${format ?? "advanced"}" output format is a Pro feature. The Free tier outputs Markdown. Upgrade to ContextPack Pro ($19 lifetime) to unlock Claude XML and JSON output.`;
    case "pro_prompt_locked":
      return `Prompt wrappers (Code Review / Bug Hunt / Refactor) are a Pro feature. Upgrade to ContextPack Pro ($19 lifetime) to unlock them.`;
    default:
      return "This feature requires ContextPack Pro ($19 lifetime).";
  }
}

function emptyTokens(): { claude: number; gpt: number } {
  return { claude: 0, gpt: 0 };
}

function gatedResult(
  gate: GateInfo,
  skipped: SkippedFile[],
  format: BuildOptions["format"],
  files: ContextFileInput[],
  maskingSkippedForFree: boolean
): BundleResult {
  return {
    output: "",
    format,
    files: [],
    skipped,
    tree: "",
    tokens: { claude: 0, gpt: 0, totalChars: 0, totalBytes: 0 },
    secretsMasked: 0,
    maskingApplied: false,
    maskingSkippedForFree,
    potentialSecretsUnmasked: 0,
    truncatedToFreeLimit: false,
    gated: gate
  };
}

/**
 * Pure core: filters, gates, masks and formats a context bundle.
 * Contains no VS Code imports so it can be exhaustively unit tested.
 */
export function buildContextPack(
  inputFiles: ContextFileInput[],
  options: Partial<BuildOptions>,
  entitlement: Entitlement
): BundleResult {
  const opts: BuildOptions = { ...DEFAULT_BUILD_OPTIONS, ...options };
  const pro = entitlement.pro === true;
  const skipped: SkippedFile[] = [];

  // 1) Normalize, dedupe and sort paths deterministically.
  const byPath = new Map<string, ContextFileInput>();
  for (const file of inputFiles) {
    const path = normalizeRelativePath(file.path);
    if (!path) continue;
    if (!byPath.has(path)) byPath.set(path, { ...file, path });
  }
  const sortedInputs = [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));

  // 2) Filter: binary, ignored, too large, empty.
  const matcher = IgnoreMatcher.fromSources(
    ALWAYS_IGNORED_PATTERNS,
    opts.respectGitignore ? opts.gitignore ?? "" : "",
    (opts.excludePatterns ?? []).join("\n")
  );
  const accepted: ContextFileInput[] = [];
  for (const file of sortedInputs) {
    const content = file.content ?? "";
    if (isBinaryPath(file.path) || looksBinaryText(content)) {
      skipped.push({ path: file.path, reason: "binary" });
      continue;
    }
    if (matcher.ignores(file.path)) {
      skipped.push({ path: file.path, reason: "ignored" });
      continue;
    }
    const bytes = typeof file.bytes === "number" && Number.isFinite(file.bytes) ? file.bytes : utf8ByteLength(content);
    if (bytes / 1024 > opts.maxFileSizeKB) {
      skipped.push({ path: file.path, reason: "too_large" });
      continue;
    }
    if (content.length === 0) {
      skipped.push({ path: file.path, reason: "empty" });
      continue;
    }
    accepted.push({ ...file, content, bytes });
  }

  const maskingSkippedForFree = !pro && opts.maskSecrets === true;

  // 3) Tier gates for Pro-only output options.
  if (!pro && opts.format !== "markdown") {
    const feature: GateInfo["feature"] = "format";
    return gatedResult(
      {
        reason: "pro_format_locked",
        feature,
        message: makeGateMessage("pro_format_locked", accepted.length, feature, opts.format),
        fileCount: accepted.length,
        limit: FREE_MAX_FILES
      },
      skipped,
      "markdown",
      accepted,
      maskingSkippedForFree
    );
  }
  if (!pro && opts.promptWrapper !== "none") {
    const feature: GateInfo["feature"] = "promptWrapper";
    return gatedResult(
      {
        reason: "pro_prompt_locked",
        feature,
        message: makeGateMessage("pro_prompt_locked", accepted.length, feature),
        fileCount: accepted.length,
        limit: FREE_MAX_FILES
      },
      skipped,
      opts.format,
      accepted,
      maskingSkippedForFree
    );
  }

  // 4) Free file-count limit.
  let effectiveFiles = accepted;
  let truncatedToFreeLimit = false;
  if (!pro && accepted.length > FREE_MAX_FILES) {
    if (opts.truncateToFreeLimit) {
      effectiveFiles = accepted.slice(0, FREE_MAX_FILES);
      for (const extra of accepted.slice(FREE_MAX_FILES)) {
        skipped.push({ path: extra.path, reason: "free_limit" });
      }
      truncatedToFreeLimit = true;
    } else {
      return gatedResult(
        {
          reason: "free_file_limit",
          message: makeGateMessage("free_file_limit", accepted.length),
          fileCount: accepted.length,
          limit: FREE_MAX_FILES
        },
        skipped,
        opts.format,
        accepted,
        maskingSkippedForFree
      );
    }
  }

  // 5) Build bundled files (Pro masking applies here).
  const maskingApplied = pro && opts.maskSecrets === true;
  let secretsMasked = 0;
  let potentialSecretsUnmasked = 0;
  const maskedFiles: string[] = [];
  const bundled: BundledFile[] = effectiveFiles.map((file) => {
    let content = file.content;
    let fileFindings = 0;
    if (maskingApplied) {
      const masked = maskSecrets(content, { path: file.path });
      content = masked.text;
      fileFindings = masked.findings.length;
      if (fileFindings > 0) maskedFiles.push(file.path);
      secretsMasked += fileFindings;
    } else if (maskingSkippedForFree) {
      // Detection only — Free output is never modified.
      potentialSecretsUnmasked += maskSecrets(content, { path: file.path }).findings.length;
    }
    const tokens = estimateTokensBoth(content);
    return {
      path: file.path,
      language: detectLanguage(file.path),
      content,
      bytes: typeof file.bytes === "number" ? file.bytes : utf8ByteLength(content),
      tokens,
      secretsMasked: fileFindings
    };
  });

  // 6) Nothing left to bundle — return an empty result (extension shows the skip summary).
  if (bundled.length === 0) {
    return {
      output: "",
      format: opts.format,
      files: [],
      skipped,
      tree: "",
      tokens: { claude: 0, gpt: 0, totalChars: 0, totalBytes: 0 },
      secretsMasked: 0,
      maskingApplied,
      maskingSkippedForFree,
      potentialSecretsUnmasked,
      truncatedToFreeLimit,
      gated: null
    };
  }

  // 7) Tree + prompt + stats.
  const tree = opts.includeTree ? buildFileTree(bundled.map((f) => f.path)) : "";
  const promptText = pro ? getPromptText(opts.promptWrapper) : "";
  const totalChars = bundled.reduce((sum, f) => sum + f.content.length, 0);
  const totalBytes = bundled.reduce((sum, f) => sum + f.bytes, 0);
  const contentTokens = bundled.reduce(
    (acc, f) => ({ claude: acc.claude + f.tokens.claude, gpt: acc.gpt + f.tokens.gpt }),
    emptyTokens()
  );
  const extraText = [promptText, tree].filter(Boolean).join("\n");
  const extraTokens = extraText ? estimateTokensBoth(extraText) : emptyTokens();
  const payloadTokens = {
    claude: contentTokens.claude + extraTokens.claude,
    gpt: contentTokens.gpt + extraTokens.gpt
  };

  const formatterFiles: FormatterFile[] = bundled.map((f) => ({
    path: f.path,
    language: f.language,
    content: f.content,
    bytes: f.bytes,
    tokens: f.tokens
  }));

  const makeStats = (tokens: { claude: number; gpt: number }): FormatterStats => ({
    fileCount: bundled.length,
    totalChars,
    totalBytes,
    tokens,
    secretsMasked,
    maskedFiles
  });

  const tokenModel = opts.tokenModel ?? "both";
  const formatterInput: FormatterInput = {
    format: opts.format,
    files: formatterFiles,
    tree,
    promptText,
    stats: makeStats(payloadTokens),
    includeTree: opts.includeTree,
    includeSummary: opts.includeSummary,
    tokenModel,
    truncatedToFreeLimit
  };

  let output: string;
  let finalTokens = payloadTokens;
  if (opts.format === "json") {
    output = formatBundle(formatterInput);
  } else {
    // Two-pass: measure the real output (including the header) and refresh the header.
    const firstPass = formatBundle(formatterInput);
    finalTokens = estimateTokensBoth(firstPass);
    output = formatBundle({ ...formatterInput, stats: makeStats(finalTokens) });
  }

  return {
    output,
    format: opts.format,
    files: bundled,
    skipped,
    tree,
    tokens: {
      claude: finalTokens.claude,
      gpt: finalTokens.gpt,
      totalChars,
      totalBytes
    },
    secretsMasked,
    maskingApplied,
    maskingSkippedForFree,
    potentialSecretsUnmasked,
    truncatedToFreeLimit,
    gated: null
  };
}

/** Exposed for tests / previews. */
export function previewBundleFence(content: string): string {
  return fenceFor(content);
}
