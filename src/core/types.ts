export type OutputFormat = "markdown" | "claude-xml" | "json";

export type PromptWrapperId = "none" | "code-review" | "bug-hunt" | "refactor";

export type TokenModel = "claude" | "gpt";

export interface ContextFileInput {
  /** Workspace-relative POSIX path (used in the tree, headers and JSON). */
  path: string;
  /** UTF-8 text content. */
  content: string;
  /** Original file size in bytes (optional; falls back to UTF-8 byte length). */
  bytes?: number;
}

export type SkipReason = "binary" | "ignored" | "too_large" | "empty" | "free_limit";

export interface SkippedFile {
  path: string;
  reason: SkipReason;
}

export interface BundledFile {
  path: string;
  language: string;
  content: string;
  bytes: number;
  tokens: { claude: number; gpt: number };
  secretsMasked: number;
}

export interface TokenStats {
  claude: number;
  gpt: number;
  totalChars: number;
  totalBytes: number;
}

export interface BuildOptions {
  format: OutputFormat;
  promptWrapper: PromptWrapperId;
  includeTree: boolean;
  /** Include the "Files: N · Estimated tokens" header in the output. */
  includeSummary: boolean;
  /* Pro features — the Free tier coerce/ignore these. */
  maskSecrets: boolean;
  respectGitignore: boolean;
  /** Contents of the workspace root .gitignore (or multiple files joined by newline). */
  gitignore?: string;
  excludePatterns?: string[];
  maxFileSizeKB: number;
  /** When true, Free builds keep the first FREE_MAX_FILES files instead of gating. */
  truncateToFreeLimit?: boolean;
  tokenModel?: "both" | TokenModel;
}

export interface Entitlement {
  pro: boolean;
}

export type GateReason = "free_file_limit" | "pro_format_locked" | "pro_prompt_locked";

export interface GateInfo {
  reason: GateReason;
  message: string;
  fileCount: number;
  limit: number;
  feature?: "format" | "promptWrapper";
}

export interface BundleResult {
  output: string;
  format: OutputFormat;
  files: BundledFile[];
  skipped: SkippedFile[];
  tree: string;
  tokens: TokenStats;
  secretsMasked: number;
  /** True when Pro masking was applied. */
  maskingApplied: boolean;
  /** True when masking was requested but skipped because the tier is Free. */
  maskingSkippedForFree: boolean;
  /** In Free tier with maskSecrets requested: how many potential secrets were left unmasked (detection only). */
  potentialSecretsUnmasked: number;
  truncatedToFreeLimit: boolean;
  gated: GateInfo | null;
}

export const DEFAULT_BUILD_OPTIONS: BuildOptions = {
  format: "markdown",
  promptWrapper: "none",
  includeTree: true,
  includeSummary: true,
  maskSecrets: true,
  respectGitignore: true,
  gitignore: "",
  excludePatterns: [],
  maxFileSizeKB: 256,
  tokenModel: "both"
};
