/*
ContextPack — AI Code Context & Token Bundler
Built from the TypeScript source in src/ with esbuild. No minification or obfuscation.
No telemetry. Network access: api.gumroad.com (license verification only).
License: MIT (see LICENSE)
*/
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/extension.ts
var extension_exports = {};
__export(extension_exports, {
  __testing: () => __testing,
  activate: () => activate,
  deactivate: () => deactivate,
  httpsFetcher: () => httpsFetcher
});
module.exports = __toCommonJS(extension_exports);
var vscode = __toESM(require("vscode"));
var path = __toESM(require("node:path"));
var https = __toESM(require("node:https"));

// src/config.ts
var PRODUCT_NAME = "ContextPack";
var PRODUCT_VERSION = "1.0.3";
var AUTHOR_URL = "https://github.com/gaiceson";
var FREE_MAX_FILES = 15;
var GUMROAD_PRODUCT_PERMALINK = "contextpack-pro";
var GUMROAD_PRODUCT_URL = `https://gaiceson.gumroad.com/l/${GUMROAD_PRODUCT_PERMALINK}`;
var GUMROAD_PRODUCT_ID = "xmHGcTbch9NrY0tLiu_tFw==";
var GUMROAD_VERIFY_URL = "https://api.gumroad.com/v2/licenses/verify";
var OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1e3;
var REVERIFY_INTERVAL_MS = 24 * 60 * 60 * 1e3;
var LICENSE_REQUEST_TIMEOUT_MS = 15e3;
var SECRET_LICENSE_KEY = "contextpack.licenseKey";
var STATE_LICENSE = "contextpack.licenseState";
var STATE_PRESETS = "contextpack.presets";
var STATE_LAST_BUNDLE = "contextpack.lastBundle";
var ALWAYS_IGNORED_DIRS = [".git", "node_modules"];
var ALWAYS_IGNORED_PATTERNS = [".git/", "node_modules/", ".DS_Store", ".gitignore"];

// src/core/tokenizer.ts
var CJK_RANGES = [
  [4352, 4607],
  // Hangul Jamo
  [11904, 12255],
  // CJK radicals
  [12352, 12543],
  // Hiragana / Katakana
  [12592, 12687],
  // Hangul compatibility Jamo
  [13312, 19903],
  // CJK Ext A
  [19968, 40959],
  // CJK Unified
  [43360, 43391],
  // Hangul Jamo Ext A
  [44032, 55215],
  // Hangul Syllables
  [63744, 64255],
  // CJK compatibility
  [131072, 195103]
  // CJK Ext B-F
];
function isCjkCodePoint(code) {
  for (const [start, end] of CJK_RANGES) {
    if (code >= start && code <= end) return true;
  }
  return false;
}
function isWordChar(ch) {
  const c = ch.charCodeAt(0);
  return c >= 48 && c <= 57 || // 0-9
  c >= 65 && c <= 90 || // A-Z
  c >= 97 && c <= 122 || // a-z
  c === 95;
}
function estimateTokens(text, model = "gpt") {
  if (!text) return 0;
  const claude = model === "claude";
  const wordDivisor = claude ? 3.8 : 4;
  const spaceDivisor = claude ? 5 : 4;
  const spaceWeight = claude ? 0.55 : 0.5;
  const newlineWeight = claude ? 0.65 : 0.6;
  const punctWeight = claude ? 0.55 : 0.6;
  const cjkWeight = claude ? 0.9 : 1;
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
    if (ch === " " || ch === "	" || ch === "\r") {
      let j = i;
      while (j < n && (text[j] === " " || text[j] === "	" || text[j] === "\r")) j++;
      score += Math.ceil((j - i) / spaceDivisor) * spaceWeight;
      i = j;
      continue;
    }
    const code = text.codePointAt(i) ?? 0;
    if (code > 65535) {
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
    score += punctWeight;
    i++;
  }
  return Math.max(1, Math.round(score));
}
function estimateTokensBoth(text) {
  return {
    claude: estimateTokens(text, "claude"),
    gpt: estimateTokens(text, "gpt")
  };
}
function formatNumber(n) {
  return Math.round(n).toLocaleString("en-US");
}
function formatCompact(n) {
  if (n < 1e3) return String(Math.round(n));
  if (n < 1e5) return `${(n / 1e3).toFixed(1)}k`;
  return `${Math.round(n / 1e3)}k`;
}
function describeTokenSummary(tokens, model = "both") {
  if (model === "claude") return `~${formatNumber(tokens.claude)} tokens (Claude)`;
  if (model === "gpt") return `~${formatNumber(tokens.gpt)} tokens (GPT)`;
  return `~${formatNumber(tokens.claude)} tokens (Claude) / ~${formatNumber(tokens.gpt)} (GPT)`;
}

// src/core/formatters.ts
function longestBacktickRun(text) {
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
function fenceFor(content) {
  const len = Math.max(3, longestBacktickRun(content) + 1);
  return "`".repeat(len);
}
function escapeXmlText(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeXmlAttr(text) {
  return escapeXmlText(text).replace(/"/g, "&quot;");
}
function tokenSummaryText(tokens, model = "both") {
  if (model === "claude") return `~${formatNumber(tokens.claude)} tokens (Claude)`;
  if (model === "gpt") return `~${formatNumber(tokens.gpt)} tokens (GPT)`;
  return `~${formatNumber(tokens.claude)} tokens (Claude) / ~${formatNumber(tokens.gpt)} (GPT)`;
}
function formatMarkdown(input) {
  const sections = [];
  if (input.includeSummary) {
    const bits = [`**Files:** ${input.stats.fileCount}`, `**Estimated tokens:** ${tokenSummaryText(input.stats.tokens, input.tokenModel)}`];
    if (input.stats.secretsMasked > 0) bits.push(`**Secrets masked:** ${input.stats.secretsMasked}`);
    if (input.truncatedToFreeLimit) bits.push(`**Free tier limit:** first ${input.stats.fileCount} files copied`);
    sections.push(`# Context Pack

> ${bits.join(" \xB7 ")}`);
  } else {
    sections.push("# Context Pack");
  }
  if (input.promptText) {
    sections.push(input.promptText);
  }
  if (input.includeTree && input.tree) {
    sections.push(`## File Tree

\`\`\`text
${input.tree}
\`\`\``);
  }
  const fileBlocks = input.files.map((file) => {
    const fence = fenceFor(file.content);
    const body = file.content.endsWith("\n") ? file.content.slice(0, -1) : file.content;
    return `### \`${file.path}\`

${fence}${file.language}
${body}
${fence}`;
  });
  if (fileBlocks.length > 0) {
    sections.push(`## Files

${fileBlocks.join("\n\n")}`);
  }
  return sections.join("\n\n") + "\n";
}
function formatClaudeXml(input) {
  const parts = [];
  if (input.promptText) {
    parts.push(`<prompt>
${escapeXmlText(input.promptText)}
</prompt>`);
  }
  const attrs = [
    `version="${PRODUCT_VERSION}"`,
    `files="${input.stats.fileCount}"`,
    `estimated_tokens_claude="${input.stats.tokens.claude}"`,
    `estimated_tokens_gpt="${input.stats.tokens.gpt}"`
  ];
  if (input.stats.secretsMasked > 0) attrs.push(`secrets_masked="${input.stats.secretsMasked}"`);
  if (input.truncatedToFreeLimit) attrs.push(`truncated="true"`);
  const inner = [];
  if (input.includeTree && input.tree) {
    inner.push(`<file_tree>
${escapeXmlText(input.tree)}
</file_tree>`);
  }
  for (const file of input.files) {
    inner.push(
      `<file path="${escapeXmlAttr(file.path)}" language="${escapeXmlAttr(file.language)}" tokens="${file.tokens.claude}">
${escapeXmlText(file.content)}</file>`
    );
  }
  parts.push(`<context_pack ${attrs.join(" ")}>
${inner.join("\n")}
</context_pack>`);
  return parts.join("\n\n") + "\n";
}
function buildJsonPayload(input) {
  const payload = {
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
function formatJson(input) {
  return JSON.stringify(buildJsonPayload(input), null, 2) + "\n";
}
function formatBundle(input) {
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

// src/core/tree.ts
function createNode() {
  return { dirs: /* @__PURE__ */ new Map(), files: /* @__PURE__ */ new Set() };
}
function normalizeRelativePath(p) {
  let out = p.replace(/\\/g, "/").trim();
  while (out.startsWith("./")) out = out.slice(2);
  out = out.replace(/^\/+/, "");
  out = out.split("/").filter((seg) => seg !== "" && seg !== ".").join("/");
  return out;
}
function buildFileTree(paths) {
  const root = createNode();
  const normalized = paths.map(normalizeRelativePath).filter((p) => p.length > 0);
  for (const p of normalized) {
    const parts = p.split("/");
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      let child = node.dirs.get(part);
      if (!child) {
        child = createNode();
        node.dirs.set(part, child);
      }
      node = child;
    }
    node.files.add(parts[parts.length - 1]);
  }
  const lines = [];
  function walk(node, prefix) {
    const dirNames = [...node.dirs.keys()].sort((a, b) => a.localeCompare(b));
    const fileNames = [...node.files].sort((a, b) => a.localeCompare(b));
    const entries = [
      ...dirNames.map((name) => ({ name, isDir: true })),
      ...fileNames.map((name) => ({ name, isDir: false }))
    ];
    entries.forEach((entry, index) => {
      const isLast = index === entries.length - 1;
      const connector = isLast ? "\u2514\u2500\u2500 " : "\u251C\u2500\u2500 ";
      lines.push(`${prefix}${connector}${entry.name}${entry.isDir ? "/" : ""}`);
      if (entry.isDir) {
        const child = node.dirs.get(entry.name);
        walk(child, prefix + (isLast ? "    " : "\u2502   "));
      }
    });
  }
  walk(root, "");
  return lines.join("\n");
}

// src/core/ignore.ts
function escapeRegex(ch) {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function globToRegexSource(glob, anchored) {
  let out = "";
  let i = 0;
  while (i < glob.length) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        if (glob[i + 2] === "/") {
          out += "(?:.*/)?";
          i += 3;
          continue;
        }
        out += ".*";
        i += 2;
        continue;
      }
      out += "[^/]*";
      i++;
      continue;
    }
    if (ch === "?") {
      out += "[^/]";
      i++;
      continue;
    }
    if (ch === "[") {
      const end = glob.indexOf("]", i + 1);
      if (end > i + 1) {
        let body = glob.slice(i + 1, end);
        if (body.startsWith("!")) body = "^" + body.slice(1);
        out += "[" + body.replace(/\\/g, "\\\\") + "]";
        i = end + 1;
        continue;
      }
    }
    out += escapeRegex(ch);
    i++;
  }
  const prefix = anchored ? "^" : "(?:^|/)";
  return `${prefix}${out}$`;
}
function parseIgnoreLines(lines) {
  if (!lines) return [];
  const list = Array.isArray(lines) ? lines : lines.split(/\r?\n/);
  const rules = [];
  for (const rawLine of list) {
    let line = rawLine;
    if (!line) continue;
    line = line.replace(/\r$/, "");
    while (line.endsWith(" ") && !line.endsWith("\\ ")) line = line.slice(0, -1);
    if (!line || line.trim() === "") continue;
    if (line.startsWith("#")) continue;
    let negated = false;
    if (line.startsWith("!")) {
      negated = true;
      line = line.slice(1);
    } else if (line.startsWith("\\#") || line.startsWith("\\!")) {
      line = line.slice(1);
    }
    if (!line) continue;
    line = line.replace(/\\/g, "/");
    let dirOnly = false;
    if (line.endsWith("/")) {
      dirOnly = true;
      line = line.replace(/\/+$/, "");
    }
    if (!line) continue;
    let anchored = false;
    if (line.startsWith("/")) {
      anchored = true;
      line = line.replace(/^\/+/, "");
    } else if (line.includes("/")) {
      anchored = true;
    }
    if (!line) continue;
    let regex;
    try {
      regex = new RegExp(globToRegexSource(line, anchored));
    } catch {
      continue;
    }
    rules.push({ raw: rawLine.trim(), negated, dirOnly, anchored, regex });
  }
  return rules;
}
function ancestorsOf(path2) {
  const parts = path2.split("/");
  const out = [];
  for (let i = 1; i < parts.length; i++) {
    out.push(parts.slice(0, i).join("/"));
  }
  return out;
}
var IgnoreMatcher = class _IgnoreMatcher {
  constructor(rules) {
    this.rules = rules;
  }
  static fromLines(lines) {
    return new _IgnoreMatcher(parseIgnoreLines(lines));
  }
  static fromSources(...sources) {
    const all = [];
    for (const source of sources) all.push(...parseIgnoreLines(source));
    return new _IgnoreMatcher(all);
  }
  get ruleCount() {
    return this.rules.length;
  }
  /**
   * Returns true when `relativePath` is ignored by the rules.
   * A rule that matches a parent directory also ignores everything below it.
   */
  ignores(relativePath) {
    const path2 = normalizeRelativePath(relativePath);
    if (!path2) return false;
    const ancestors = ancestorsOf(path2);
    let ignored = false;
    for (const rule of this.rules) {
      const direct = rule.regex.test(path2);
      const parentMatch = !direct && ancestors.some((dir) => rule.regex.test(dir));
      if (direct) {
        ignored = !rule.negated;
      } else if (parentMatch && !rule.negated) {
        ignored = true;
      }
    }
    return ignored;
  }
  /** True when a directory path itself is ignored (used to prune folder walks). */
  ignoresDirectory(relativePath) {
    const path2 = normalizeRelativePath(relativePath);
    if (!path2) return false;
    let ignored = false;
    for (const rule of this.rules) {
      if (rule.regex.test(path2)) {
        ignored = !rule.negated;
      }
    }
    return ignored;
  }
};

// src/core/languages.ts
var EXTENSION_LANGUAGE = {
  ts: "typescript",
  tsx: "tsx",
  mts: "typescript",
  cts: "typescript",
  js: "javascript",
  jsx: "jsx",
  mjs: "javascript",
  cjs: "javascript",
  json: "json",
  jsonc: "jsonc",
  json5: "json5",
  md: "markdown",
  mdx: "mdx",
  txt: "text",
  py: "python",
  pyi: "python",
  ipynb: "json",
  java: "java",
  kt: "kotlin",
  kts: "kotlin",
  scala: "scala",
  groovy: "groovy",
  go: "go",
  rs: "rust",
  rb: "ruby",
  php: "php",
  cs: "csharp",
  fs: "fsharp",
  c: "c",
  h: "c",
  cc: "cpp",
  cpp: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hh: "cpp",
  m: "objectivec",
  mm: "objectivec",
  swift: "swift",
  dart: "dart",
  lua: "lua",
  pl: "perl",
  r: "r",
  sql: "sql",
  html: "html",
  htm: "html",
  xml: "xml",
  svg: "xml",
  css: "css",
  scss: "scss",
  sass: "sass",
  less: "less",
  vue: "vue",
  svelte: "svelte",
  astro: "astro",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  fish: "fish",
  bat: "bat",
  cmd: "bat",
  ps1: "powershell",
  yml: "yaml",
  yaml: "yaml",
  toml: "toml",
  ini: "ini",
  cfg: "ini",
  conf: "ini",
  env: "dotenv",
  properties: "properties",
  graphql: "graphql",
  gql: "graphql",
  proto: "protobuf",
  prisma: "prisma",
  tf: "hcl",
  tfvars: "hcl",
  hcl: "hcl",
  dockerfile: "dockerfile",
  gradle: "groovy",
  makefile: "makefile",
  cmake: "cmake",
  tex: "latex",
  sol: "solidity",
  zig: "zig",
  ex: "elixir",
  exs: "elixir",
  erl: "erlang",
  clj: "clojure",
  hs: "haskell",
  ml: "ocaml",
  diff: "diff",
  patch: "diff",
  csv: "csv",
  tsv: "tsv"
};
var BASENAME_LANGUAGE = {
  dockerfile: "dockerfile",
  makefile: "makefile",
  gnumakefile: "makefile",
  cmakelists: "cmake",
  rakefile: "ruby",
  gemfile: "ruby",
  ".bashrc": "bash",
  ".zshrc": "bash",
  ".env": "dotenv"
};
var BINARY_EXTENSIONS = /* @__PURE__ */ new Set([
  // images
  "png",
  "jpg",
  "jpeg",
  "gif",
  "bmp",
  "webp",
  "ico",
  "tif",
  "tiff",
  "psd",
  "heic",
  "avif",
  // documents / archives
  "pdf",
  "zip",
  "gz",
  "tgz",
  "tar",
  "7z",
  "rar",
  "jar",
  "war",
  "ear",
  "bz2",
  "xz",
  "zst",
  // executables / libraries / objects
  "exe",
  "dll",
  "so",
  "dylib",
  "o",
  "obj",
  "lib",
  "a",
  "bin",
  "class",
  "wasm",
  "node",
  "pyc",
  "pyo",
  "pyd",
  // media
  "mp3",
  "mp4",
  "mov",
  "avi",
  "mkv",
  "webm",
  "wav",
  "flac",
  "ogg",
  "m4a",
  "aac",
  "3gp",
  // fonts
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  // design / 3d
  "fig",
  "sketch",
  "xd",
  "blend",
  "fbx",
  "glb",
  "gltf",
  // databases / misc
  "db",
  "sqlite",
  "sqlite3",
  "realm",
  "pak",
  "dmg",
  "iso",
  "msi",
  "apk",
  "ipa",
  "deb",
  "rpm",
  "lockb",
  "node_modules"
]);
function getExtensionLower(filePath) {
  const base = basenameOf(filePath).toLowerCase();
  if (!base) return "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return "";
  return base.slice(dot + 1);
}
function basenameOf(filePath) {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}
function detectLanguage(filePath) {
  const base = basenameOf(filePath).toLowerCase();
  if (BASENAME_LANGUAGE[base]) return BASENAME_LANGUAGE[base];
  if (base === ".env" || base.startsWith(".env.")) return "dotenv";
  if (base.startsWith("dockerfile.")) return "dockerfile";
  if (base.startsWith("makefile.")) return "makefile";
  const ext = getExtensionLower(base);
  if (ext && EXTENSION_LANGUAGE[ext]) return EXTENSION_LANGUAGE[ext];
  if (base === "dockerfile") return "dockerfile";
  return "plaintext";
}
function isBinaryPath(filePath) {
  const ext = getExtensionLower(filePath);
  return ext !== "" && BINARY_EXTENSIONS.has(ext);
}
function looksBinaryText(content) {
  if (content.length === 0) return false;
  const sample = content.slice(0, 8192);
  if (sample.includes("\0")) return true;
  let replacement = 0;
  for (let i = 0; i < sample.length; i++) {
    if (sample.charCodeAt(i) === 65533) replacement++;
  }
  return replacement / sample.length > 0.1;
}

// src/core/prompts.ts
var PROMPT_WRAPPERS = {
  none: {
    id: "none",
    label: "None \u2014 context only",
    description: "Copy just the file tree and code context with no instructions.",
    text: ""
  },
  "code-review": {
    id: "code-review",
    label: "Code Review",
    description: "Prepend a senior code-reviewer prompt.",
    text: [
      "You are a senior software engineer performing a thorough code review.",
      "Review the code context below and report:",
      "1. Bugs, edge cases and correctness issues (with file path and line references).",
      "2. Security concerns (injection, auth, secrets handling, unsafe input).",
      "3. Performance and scalability problems.",
      "4. Readability, maintainability and test coverage gaps.",
      "5. Concrete, minimal-diff fixes for each issue you find.",
      "Be specific and cite the relevant file and code. If something looks correct, say so briefly."
    ].join("\n")
  },
  "bug-hunt": {
    id: "bug-hunt",
    label: "Bug Hunt",
    description: "Prepend a bug-hunting / root-cause prompt.",
    text: [
      "You are a debugging expert. Analyze the code context below and hunt for likely bugs.",
      "For each suspected bug: explain the trigger, the root cause, the affected file and the fix.",
      "Prioritize runtime errors, race conditions, off-by-one mistakes, null/undefined handling,",
      "error-handling gaps, and mismatches between the code and its intended behavior.",
      "Finish with a prioritized checklist of fixes."
    ].join("\n")
  },
  refactor: {
    id: "refactor",
    label: "Refactor",
    description: "Prepend a refactoring prompt.",
    text: [
      "You are a software architect. Propose a focused refactoring plan for the code context below.",
      "Focus on clearer boundaries, removing duplication, improving naming and types,",
      "reducing complexity and making the code easier to test \u2014 without changing behavior.",
      "For each change, show the affected file and the concrete before/after code."
    ].join("\n")
  }
};
var PROMPT_WRAPPER_IDS = ["none", "code-review", "bug-hunt", "refactor"];
function getPromptText(id) {
  return PROMPT_WRAPPERS[id]?.text ?? "";
}

// src/core/secrets.ts
var REDACTED = "[REDACTED]";
var TOKEN_PATTERNS = [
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
var PRIVATE_KEY_BLOCK = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
var QUOTED_ASSIGNMENT = /([A-Za-z_][A-Za-z0-9_.-]*)(\s*[:=]\s*)(["'])([^"'\n]{4,})\3/g;
var UNQUOTED_ASSIGNMENT = /([A-Za-z_][A-Za-z0-9_.-]*)(\s*[:=]\s*)([^"'\s#]{6,})/g;
var JSON_ASSIGNMENT = /("([A-Za-z0-9_.-]+)"\s*:\s*")([^"\n]{4,})(")/g;
var ENV_LINE = /^(\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*=\s*)(.*)$/;
function isEnvFilePath(filePath) {
  if (!filePath) return false;
  const base = basenameOf(filePath).toLowerCase();
  return base === ".env" || base.startsWith(".env.") || base.endsWith(".env") || base === "env.local";
}
function isSensitiveKeyName(name) {
  const cleaned = name.replace(/["']/g, "").trim();
  if (!cleaned) return false;
  const lower = cleaned.toLowerCase();
  if (/(public|publish|pubkey|pub_key|max_?tokens?|token_?count|tokenizer|token_?limit|token_?estimate|token_?usage|count)/i.test(cleaned)) {
    return false;
  }
  if (/(^|[_-])(api[_-]?key|apikey|secret|secrets|secret[_-]?key|token|password|passwd|pwd|private[_-]?key|access[_-]?key|client[_-]?secret|credentials?|auth[_-]?token|authorization|license[_-]?key|encryption[_-]?key|signing[_-]?key|session[_-]?id)$/i.test(
    lower
  )) {
    return true;
  }
  if (/(apikey|secret|token|password|passwd|credential|privatekey|accesskey|clientsecret|secretkey)$/i.test(lower)) {
    return true;
  }
  return false;
}
function alreadyRedacted(line) {
  return line.includes(REDACTED);
}
function maskTokenPatternsInLine(line, lineNo, findings) {
  let current = line;
  for (const pattern of TOKEN_PATTERNS) {
    pattern.regex.lastIndex = 0;
    current = current.replace(pattern.regex, (...args) => {
      const match = String(args[0]);
      if (match.includes(REDACTED)) return match;
      findings.push({ kind: pattern.kind, line: lineNo });
      if (pattern.replace) {
        const groups = args.slice(1, -2).map((g) => g === void 0 ? "" : String(g));
        return pattern.replace(match, ...groups);
      }
      return REDACTED;
    });
  }
  return current;
}
function maskEnvLine(line, lineNo, findings) {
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
function maskAssignmentsInLine(line, lineNo, findings) {
  let current = line;
  current = current.replace(QUOTED_ASSIGNMENT, (match, key, sep2, quote, value) => {
    if (value.includes(REDACTED)) return match;
    if (!isSensitiveKeyName(key)) return match;
    findings.push({ kind: "sensitive_assignment", line: lineNo });
    return `${key}${sep2}${quote}${REDACTED}${quote}`;
  });
  current = current.replace(JSON_ASSIGNMENT, (match, prefix, key, value, quote) => {
    if (value.includes(REDACTED)) return match;
    if (!isSensitiveKeyName(key)) return match;
    findings.push({ kind: "sensitive_assignment", line: lineNo });
    return `${prefix}${REDACTED}${quote}`;
  });
  current = current.replace(UNQUOTED_ASSIGNMENT, (match, key, sep2, value) => {
    if (value.includes(REDACTED)) return match;
    if (!isSensitiveKeyName(key)) return match;
    if (/^(process\.env|\$|import\.|require\(|\{|\(|\[|new\s)/.test(value)) return match;
    if (/^(Bearer|Basic|Digest|Token|Apikey|ApiKey)$/i.test(value)) return match;
    if (/[(){}[\];]/.test(value)) return match;
    findings.push({ kind: "sensitive_assignment", line: lineNo });
    return `${key}${sep2}${REDACTED}`;
  });
  return current;
}
function maskSecrets(text, options = {}) {
  if (!text) return { text, findings: [] };
  const findings = [];
  let working = text.replace(PRIVATE_KEY_BLOCK, (match, offset) => {
    const line = text.slice(0, offset).split("\n").length;
    findings.push({ kind: "private_key", line });
    return REDACTED;
  });
  const envFile = isEnvFilePath(options.path);
  const lines = working.split("\n");
  const out = new Array(lines.length);
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    let line = lines[i];
    if (!line.trim()) {
      out[i] = line;
      continue;
    }
    if (envFile) {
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

// src/core/types.ts
var DEFAULT_BUILD_OPTIONS = {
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

// src/core/bundler.ts
var textEncoder = new TextEncoder();
function utf8ByteLength(text) {
  return textEncoder.encode(text).length;
}
function makeGateMessage(reason, fileCount, feature, format) {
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
function emptyTokens() {
  return { claude: 0, gpt: 0 };
}
function gatedResult(gate, skipped, format, files, maskingSkippedForFree) {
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
function buildContextPack(inputFiles, options, entitlement) {
  const opts = { ...DEFAULT_BUILD_OPTIONS, ...options };
  const pro = entitlement.pro === true;
  const skipped = [];
  const byPath = /* @__PURE__ */ new Map();
  for (const file of inputFiles) {
    const path2 = normalizeRelativePath(file.path);
    if (!path2) continue;
    if (!byPath.has(path2)) byPath.set(path2, { ...file, path: path2 });
  }
  const sortedInputs = [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
  const matcher = IgnoreMatcher.fromSources(
    ALWAYS_IGNORED_PATTERNS,
    opts.respectGitignore ? opts.gitignore ?? "" : "",
    (opts.excludePatterns ?? []).join("\n")
  );
  const accepted = [];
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
  if (!pro && opts.format !== "markdown") {
    const feature = "format";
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
    const feature = "promptWrapper";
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
  const maskingApplied = pro && opts.maskSecrets === true;
  let secretsMasked = 0;
  let potentialSecretsUnmasked = 0;
  const maskedFiles = [];
  const bundled = effectiveFiles.map((file) => {
    let content = file.content;
    let fileFindings = 0;
    if (maskingApplied) {
      const masked = maskSecrets(content, { path: file.path });
      content = masked.text;
      fileFindings = masked.findings.length;
      if (fileFindings > 0) maskedFiles.push(file.path);
      secretsMasked += fileFindings;
    } else if (maskingSkippedForFree) {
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
  const formatterFiles = bundled.map((f) => ({
    path: f.path,
    language: f.language,
    content: f.content,
    bytes: f.bytes,
    tokens: f.tokens
  }));
  const makeStats = (tokens) => ({
    fileCount: bundled.length,
    totalChars,
    totalBytes,
    tokens,
    secretsMasked,
    maskedFiles
  });
  const tokenModel = opts.tokenModel ?? "both";
  const formatterInput = {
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
  let output;
  let finalTokens = payloadTokens;
  if (opts.format === "json") {
    output = formatBundle(formatterInput);
  } else {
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

// src/core/license.ts
var LICENSE_MESSAGES = {
  none: "Pro is active.",
  missing_key: "Enter your Gumroad license key to activate ContextPack Pro.",
  invalid_key: "That license key was not recognized for ContextPack Pro. Check the key on your Gumroad receipt and try again.",
  product_mismatch: "That license key belongs to a different product.",
  refunded: "This purchase was refunded, so Pro is no longer active.",
  disputed: "This purchase is under dispute, so Pro is locked.",
  chargebacked: "This purchase was charged back, so Pro is locked.",
  subscription_ended: "This membership has ended, so Pro is locked.",
  subscription_failed: "This membership could not be renewed, so Pro is locked.",
  subscription_cancelled: "This membership has been cancelled, so Pro is locked.",
  network_error: "Could not reach Gumroad to verify the license. Check your connection and try again.",
  server_error: "Gumroad could not verify the license right now. Try again in a moment.",
  invalid_response: "Gumroad returned an unexpected response. Try again in a moment.",
  offline_grace_expired: "Gumroad could not be reached for more than 7 days. Connect to the internet and verify again."
};
function createEmptyLicenseState() {
  return {
    key: "",
    status: "free",
    lastVerifiedAt: 0,
    lastAttemptAt: 0,
    email: "",
    purchaseId: "",
    productName: "",
    reason: "missing_key",
    message: LICENSE_MESSAGES.missing_key,
    offline: false
  };
}
function normalizeLicenseKey(key) {
  return String(key ?? "").trim().toUpperCase();
}
function buildLicenseVerifyBody(key, productId) {
  return [
    `product_id=${encodeURIComponent(productId)}`,
    `license_key=${encodeURIComponent(normalizeLicenseKey(key))}`,
    "increment_uses_count=false"
  ].join("&");
}
function parseTime(value) {
  if (value === null || value === void 0 || value === "") return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return value < 1e12 ? value * 1e3 : value;
  }
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}
function toResult(outcome, reason, now, httpStatus, extra = {}) {
  return {
    outcome,
    reason,
    checkedAt: now,
    email: "",
    purchaseId: "",
    productName: "",
    message: LICENSE_MESSAGES[reason],
    endsAt: null,
    httpStatus,
    ...extra
  };
}
function evaluateGumroadResponse(data, httpStatus, now, expectedProductId = GUMROAD_PRODUCT_ID) {
  if (httpStatus === 0) {
    return toResult("network_error", "network_error", now, 0);
  }
  if (httpStatus >= 500 || httpStatus === 429) {
    const extra = {};
    if (data && typeof data === "object") {
      const message = data.message;
      if (typeof message === "string" && message.trim()) extra.message = message.trim();
    }
    return toResult("server_error", "server_error", now, httpStatus, extra);
  }
  if (httpStatus === 404) {
    const message = data && typeof data === "object" && typeof data.message === "string" ? String(data.message) : "";
    return toResult("invalid_key", "invalid_key", now, httpStatus, message ? { message } : {});
  }
  if (httpStatus >= 400) {
    return toResult("invalid_key", "invalid_key", now, httpStatus);
  }
  if (!data || typeof data !== "object") {
    return toResult("invalid_response", "invalid_response", now, httpStatus);
  }
  const payload = data;
  if (payload.success !== true) {
    if (typeof payload.message === "string" && payload.message.trim().toLowerCase().includes("does not exist")) {
      return toResult("invalid_key", "invalid_key", now, httpStatus);
    }
    if (payload.message !== void 0) {
      return toResult("invalid_key", "invalid_key", now, httpStatus, {
        message: String(payload.message)
      });
    }
    return toResult("invalid_response", "invalid_response", now, httpStatus);
  }
  const purchase = payload.purchase;
  if (!purchase || typeof purchase !== "object") {
    return toResult("invalid_response", "invalid_response", now, httpStatus);
  }
  const purchaseProductId = typeof purchase.product_id === "string" ? purchase.product_id.trim() : "";
  if (expectedProductId && purchaseProductId && purchaseProductId !== expectedProductId) {
    return toResult("invalid_key", "product_mismatch", now, httpStatus);
  }
  const baseExtra = {
    email: typeof purchase.email === "string" ? purchase.email.trim() : "",
    purchaseId: purchase.id !== void 0 && purchase.id !== null ? String(purchase.id) : "",
    productName: typeof purchase.product_name === "string" ? purchase.product_name.trim() : ""
  };
  if (purchase.refunded === true || purchase.refunded && typeof purchase.refunded === "string" && purchase.refunded !== "false") {
    return toResult("revoked", "refunded", now, httpStatus, baseExtra);
  }
  if (purchase.disputed === true) {
    return toResult("revoked", "disputed", now, httpStatus, baseExtra);
  }
  if (purchase.chargebacked === true) {
    return toResult("revoked", "chargebacked", now, httpStatus, baseExtra);
  }
  const endedAt = parseTime(purchase.subscription_ended_at);
  if (endedAt !== null && endedAt <= now) {
    return toResult("revoked", "subscription_ended", now, httpStatus, baseExtra);
  }
  const failedAt = parseTime(purchase.subscription_failed_at);
  if (failedAt !== null && failedAt <= now) {
    return toResult("revoked", "subscription_failed", now, httpStatus, baseExtra);
  }
  const cancelledAt = parseTime(purchase.subscription_cancelled_at);
  if (cancelledAt !== null && cancelledAt <= now) {
    return toResult("revoked", "subscription_cancelled", now, httpStatus, baseExtra);
  }
  const futureEnd = [endedAt, cancelledAt].filter((value) => value !== null && value > now).sort((a, b) => a - b)[0] ?? null;
  return toResult("active", "none", now, httpStatus, {
    ...baseExtra,
    endsAt: futureEnd
  });
}
async function verifyGumroadLicense(key, fetcher, now, options = {}) {
  const normalizedKey = normalizeLicenseKey(key);
  if (!normalizedKey) {
    return toResult("missing_key", "missing_key", now, 0);
  }
  const productId = options.productId ?? GUMROAD_PRODUCT_ID;
  const verifyUrl = options.verifyUrl ?? GUMROAD_VERIFY_URL;
  const request2 = {
    url: verifyUrl,
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: buildLicenseVerifyBody(normalizedKey, productId)
  };
  let response;
  try {
    response = await fetcher(request2);
  } catch {
    return toResult("network_error", "network_error", now, 0);
  }
  if (!response || typeof response.status !== "number" || response.status === 0) {
    return toResult("network_error", "network_error", now, 0);
  }
  let data = response.json;
  if (data === void 0 && typeof response.text === "string" && response.text.trim()) {
    try {
      data = JSON.parse(response.text);
    } catch {
      data = void 0;
    }
  }
  if (response.status >= 500 || response.status === 429) {
    return evaluateGumroadResponse(data, response.status, now, productId);
  }
  if (response.status === 200 && data === void 0) {
    return toResult("invalid_response", "invalid_response", now, response.status);
  }
  return evaluateGumroadResponse(data, response.status, now, productId);
}
function applyLicenseVerification(previous, key, result, now) {
  const prev = previous ?? createEmptyLicenseState();
  const normalizedKey = normalizeLicenseKey(key);
  if (!normalizedKey) {
    return {
      ...createEmptyLicenseState(),
      lastAttemptAt: now
    };
  }
  if (result.outcome === "active") {
    return {
      key: normalizedKey,
      status: "active",
      lastVerifiedAt: result.checkedAt || now,
      lastAttemptAt: now,
      email: result.email || prev.email || "",
      purchaseId: result.purchaseId || prev.purchaseId || "",
      productName: result.productName || prev.productName || "",
      reason: "none",
      message: LICENSE_MESSAGES.none,
      offline: false
    };
  }
  const sameKey = prev.key === normalizedKey;
  if (result.outcome === "network_error" || result.outcome === "server_error") {
    const withinGrace = sameKey && prev.status === "active" && prev.lastVerifiedAt > 0 && now - prev.lastVerifiedAt <= OFFLINE_GRACE_MS;
    if (withinGrace) {
      return {
        ...prev,
        key: normalizedKey,
        status: "active",
        lastAttemptAt: now,
        offline: true,
        reason: result.reason,
        message: result.outcome === "network_error" ? "Could not reach Gumroad. Pro stays active during the 7-day offline grace period." : "Gumroad could not verify the license right now. Pro stays active during the 7-day offline grace period."
      };
    }
    const expiredGrace = sameKey && prev.status === "active" && prev.lastVerifiedAt > 0 && now - prev.lastVerifiedAt > OFFLINE_GRACE_MS;
    return {
      key: normalizedKey,
      status: "free",
      lastVerifiedAt: sameKey ? prev.lastVerifiedAt : 0,
      lastAttemptAt: now,
      email: "",
      purchaseId: "",
      productName: "",
      offline: false,
      reason: expiredGrace ? "offline_grace_expired" : result.reason,
      message: expiredGrace ? LICENSE_MESSAGES.offline_grace_expired : result.message
    };
  }
  return {
    key: normalizedKey,
    status: "free",
    lastVerifiedAt: sameKey ? prev.lastVerifiedAt : 0,
    lastAttemptAt: now,
    email: "",
    purchaseId: "",
    productName: "",
    offline: false,
    reason: result.reason,
    message: result.message
  };
}
function isLicenseActive(state, now) {
  if (!state || state.status !== "active") return false;
  if (!state.lastVerifiedAt || state.lastVerifiedAt <= 0) return false;
  return now - state.lastVerifiedAt <= OFFLINE_GRACE_MS;
}
function licenseGraceUntil(state) {
  if (!state.lastVerifiedAt) return 0;
  return state.lastVerifiedAt + OFFLINE_GRACE_MS;
}
function shouldReverify(state, now, intervalMs = REVERIFY_INTERVAL_MS) {
  if (!state) return false;
  if (!normalizeLicenseKey(state.key)) return false;
  if (!state.lastAttemptAt) return true;
  return now - state.lastAttemptAt >= intervalMs;
}
function describeLicenseState(state, now) {
  if (!state || !normalizeLicenseKey(state.key)) {
    return "Free \u2014 no license key saved.";
  }
  if (isLicenseActive(state, now)) {
    const who = state.email ? ` (${state.email})` : "";
    if (state.offline) {
      const until = new Date(licenseGraceUntil(state)).toISOString().slice(0, 10);
      return `Pro active \u2014 offline grace until ${until}. Reconnect to verify.`;
    }
    return `Pro active${who}. Lifetime license.`;
  }
  if (state.status === "active") {
    return `Free \u2014 offline grace expired. ${LICENSE_MESSAGES.offline_grace_expired}`;
  }
  return `Free \u2014 ${state.message || LICENSE_MESSAGES[state.reason] || LICENSE_MESSAGES.invalid_key}`;
}

// src/core/presets.ts
var MAX_PRESET_NAME_LENGTH = 48;
var MAX_PRESETS = 30;
function defaultBundleSettings() {
  return {
    outputFormat: "markdown",
    promptWrapper: "none",
    includeFileTree: true,
    maskSecrets: true,
    respectGitignore: true,
    maxFileSizeKB: 256,
    excludePatterns: []
  };
}
function normalizePresetName(raw) {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim();
  return name.slice(0, MAX_PRESET_NAME_LENGTH);
}
function sanitizeSettings(input) {
  const base = defaultBundleSettings();
  if (!input || typeof input !== "object") return base;
  const formats = ["markdown", "claude-xml", "json"];
  const wrappers = ["none", "code-review", "bug-hunt", "refactor"];
  const format = formats.includes(input.outputFormat) ? input.outputFormat : base.outputFormat;
  const wrapper = wrappers.includes(input.promptWrapper) ? input.promptWrapper : base.promptWrapper;
  const maxKB = Number(input.maxFileSizeKB);
  return {
    outputFormat: format,
    promptWrapper: wrapper,
    includeFileTree: typeof input.includeFileTree === "boolean" ? input.includeFileTree : base.includeFileTree,
    maskSecrets: typeof input.maskSecrets === "boolean" ? input.maskSecrets : base.maskSecrets,
    respectGitignore: typeof input.respectGitignore === "boolean" ? input.respectGitignore : base.respectGitignore,
    maxFileSizeKB: Number.isFinite(maxKB) ? Math.min(5120, Math.max(1, Math.round(maxKB))) : base.maxFileSizeKB,
    excludePatterns: Array.isArray(input.excludePatterns) ? input.excludePatterns.filter((p) => typeof p === "string" && p.trim().length > 0) : base.excludePatterns
  };
}
function createPreset(name, settings, now) {
  const cleanName = normalizePresetName(name);
  if (!cleanName) throw new Error("Preset name is required.");
  const sanitized = sanitizeSettings(settings);
  return {
    name: cleanName,
    createdAt: now,
    ...sanitized
  };
}
function parsePresets(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item;
    const name = normalizePresetName(rec.name);
    if (!name) continue;
    const settings = sanitizeSettings(rec);
    out.push({
      name,
      createdAt: typeof rec.createdAt === "number" && Number.isFinite(rec.createdAt) ? rec.createdAt : 0,
      ...settings
    });
  }
  return out;
}
function upsertPreset(presets, preset) {
  const without = presets.filter((p) => p.name !== preset.name);
  return [...without, preset].slice(-MAX_PRESETS);
}
function removePreset(presets, name) {
  return presets.filter((p) => p.name !== name);
}
function presetSettings(preset) {
  const { name: _name, createdAt: _createdAt, ...settings } = preset;
  return sanitizeSettings(settings);
}

// src/extension.ts
var runtime = null;
var httpsFetcher = (request2) => new Promise((resolve, reject) => {
  let settled = false;
  try {
    const url = new URL(request2.url);
    const req = https.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method: request2.method,
        headers: {
          ...request2.headers,
          "Content-Length": Buffer.byteLength(request2.body),
          Accept: "application/json",
          "User-Agent": `ContextPack/${PRODUCT_VERSION} (VS Code extension)`
        }
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          if (settled) return;
          settled = true;
          let json;
          try {
            json = JSON.parse(body);
          } catch {
            json = void 0;
          }
          resolve({ status: res.statusCode ?? 0, text: body, json });
        });
      }
    );
    req.setTimeout(LICENSE_REQUEST_TIMEOUT_MS, () => {
      req.destroy(new Error("ContextPack license request timed out"));
    });
    req.on("error", (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
    req.write(request2.body);
    req.end();
  } catch (error) {
    if (!settled) {
      settled = true;
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
});
function getConfig() {
  return vscode.workspace.getConfiguration("contextpack");
}
function readSettings() {
  const cfg = getConfig();
  return sanitizeSettings({
    outputFormat: cfg.get("outputFormat", "markdown"),
    promptWrapper: cfg.get("promptWrapper", "none"),
    includeFileTree: cfg.get("includeFileTree", true),
    maskSecrets: cfg.get("maskSecrets", true),
    respectGitignore: cfg.get("respectGitignore", true),
    maxFileSizeKB: cfg.get("maxFileSizeKB", 256),
    excludePatterns: cfg.get("excludePatterns", [])
  });
}
async function writeSetting(key, value) {
  await getConfig().update(key, value, vscode.ConfigurationTarget.Global);
}
function readTokenModel() {
  const v = getConfig().get("tokenModel", "both");
  return v === "claude" || v === "gpt" ? v : "both";
}
function isProNow() {
  return runtime ? isLicenseActive(runtime.licenseState, Date.now()) : false;
}
function refreshStatusBar() {
  if (!runtime) return;
  const pro = isProNow();
  const badge = runtime.lastBadge ? ` \xB7 ${runtime.lastBadge}` : "";
  runtime.statusBar.text = `$(package) ContextPack${pro ? " Pro" : ""}${badge}`;
  runtime.statusBar.tooltip = `${PRODUCT_NAME} ${PRODUCT_VERSION} \u2014 ${describeLicenseState(runtime.licenseState, Date.now())}
Click for the ContextPack menu. Free: up to ${FREE_MAX_FILES} files per copy.`;
  runtime.statusBar.command = "contextpack.showMenu";
  runtime.statusBar.show();
}
function saveLastBundle(result) {
  if (!runtime) return;
  if (result.files.length === 0) return;
  runtime.lastBadge = `${result.files.length} file${result.files.length === 1 ? "" : "s"} \xB7 ${formatCompact(result.tokens.claude)} tok`;
  void runtime.context.globalState.update(STATE_LAST_BUNDLE, {
    files: result.files.length,
    tokens: result.tokens,
    at: Date.now()
  });
  refreshStatusBar();
}
async function runVerification(key, now = Date.now()) {
  if (!runtime) throw new Error("ContextPack is not activated");
  const result = await verifyGumroadLicense(key, httpsFetcher, now);
  const next = applyLicenseVerification(runtime.licenseState, key, result, now);
  runtime.licenseState = next;
  await runtime.context.globalState.update(STATE_LICENSE, next);
  refreshStatusBar();
  return next;
}
async function maybeReverifyInBackground(now) {
  if (!runtime) return;
  const state = runtime.licenseState;
  if (!shouldReverify(state, now)) return;
  try {
    await runVerification(state.key, now);
  } catch {
  }
}
async function activateLicenseCommand() {
  if (!runtime) return;
  const input = await vscode.window.showInputBox({
    title: "ContextPack Pro \u2014 Activate License",
    prompt: `Paste the Gumroad license key from your ${PRODUCT_NAME} Pro receipt (${GUMROAD_PRODUCT_URL}).`,
    placeHolder: "XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX",
    ignoreFocusOut: true,
    password: true,
    validateInput: (value) => value && value.trim().length < 8 ? "That looks too short for a Gumroad license key." : void 0
  });
  if (!input || !input.trim()) return;
  const key = normalizeLicenseKey(input);
  await runtime.context.secrets.store(SECRET_LICENSE_KEY, key);
  const next = await runVerification(key);
  const now = Date.now();
  if (isLicenseActive(next, now)) {
    const who = next.email ? ` for ${next.email}` : "";
    runtime.lastBadge = "Pro";
    refreshStatusBar();
    void vscode.window.showInformationMessage(
      `${PRODUCT_NAME} Pro activated${who}. Unlimited files, secret masking, Claude XML / JSON output, presets and prompt wrappers are unlocked.`
    );
  } else {
    const choice = await vscode.window.showWarningMessage(
      `${PRODUCT_NAME} Pro could not be activated: ${next.message}`,
      "Get Pro \u2014 $19",
      "Try Another Key"
    );
    if (choice === "Get Pro \u2014 $19") {
      await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
    } else if (choice === "Try Another Key") {
      await vscode.commands.executeCommand("contextpack.activateLicense");
    }
  }
}
async function verifyLicenseCommand() {
  if (!runtime) return;
  if (!runtime.licenseState.key) {
    await vscode.commands.executeCommand("contextpack.activateLicense");
    return;
  }
  const next = await runVerification(runtime.licenseState.key);
  const now = Date.now();
  if (isLicenseActive(next, now)) {
    void vscode.window.showInformationMessage(
      next.offline ? "Gumroad is unreachable right now \u2014 Pro stays active during the 7-day offline grace period." : `License verified. ${describeLicenseState(next, now)}`
    );
  } else {
    void vscode.window.showWarningMessage(`${PRODUCT_NAME} Pro is not active: ${next.message}`);
  }
}
async function removeLicenseCommand() {
  if (!runtime) return;
  const answer = await vscode.window.showWarningMessage(
    "Remove the saved ContextPack Pro license key from this editor? You can re-activate it anytime with the same key.",
    { modal: true },
    "Remove License Key"
  );
  if (answer !== "Remove License Key") return;
  await runtime.context.secrets.delete(SECRET_LICENSE_KEY);
  runtime.licenseState = createEmptyLicenseState();
  runtime.lastBadge = "";
  await runtime.context.globalState.update(STATE_LICENSE, runtime.licenseState);
  refreshStatusBar();
  void vscode.window.showInformationMessage("ContextPack license key removed. You are back on the Free tier.");
}
async function promptUpgrade(reasonText) {
  const choice = await vscode.window.showWarningMessage(
    reasonText ?? `${PRODUCT_NAME} Pro ($19 one-time lifetime license) unlocks unlimited files, secret masking, Claude XML / JSON output, presets and prompt wrappers.`,
    "Get Pro \u2014 $19",
    "Enter License Key"
  );
  if (choice === "Get Pro \u2014 $19") {
    await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
  } else if (choice === "Enter License Key") {
    await vscode.commands.executeCommand("contextpack.activateLicense");
  }
}
async function openUpgradeCommand() {
  await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
}
function ensurePro(featureLabel) {
  if (isProNow()) return true;
  void promptUpgrade(`${featureLabel} is a ${PRODUCT_NAME} Pro feature ($19 one-time lifetime license).`);
  return false;
}
var FORMAT_CHOICES = [
  { id: "markdown", label: "Markdown", description: "File tree + fenced code blocks (Free default)" },
  { id: "claude-xml", label: "Claude XML", description: '<file path="..."> tags \u2014 ideal for Claude projects (Pro)' },
  { id: "json", label: "JSON", description: "Structured bundle with per-file token counts (Pro)" }
];
async function selectOutputFormatCommand() {
  if (!ensurePro("Output format selection (Claude XML / JSON)")) return;
  const current = readSettings().outputFormat;
  const items = FORMAT_CHOICES.map((c) => ({
    label: `${c.id === current ? "$(check) " : "$(blank) "}${c.label}`,
    description: c.description,
    id: c.id
  }));
  const pick = await vscode.window.showQuickPick(items, {
    title: "ContextPack \u2014 Output Format",
    placeHolder: "Choose the output format for Copy Context"
  });
  if (!pick) return;
  await writeSetting("outputFormat", pick.id);
  void vscode.window.showInformationMessage(`ContextPack output format set to ${pick.label}.`);
}
async function selectPromptWrapperCommand() {
  if (!ensurePro("Prompt wrappers (Code Review / Bug Hunt / Refactor)")) return;
  const current = readSettings().promptWrapper;
  const items = PROMPT_WRAPPER_IDS.map((id) => ({
    label: `${id === current ? "$(check) " : "$(blank) "}${PROMPT_WRAPPERS[id].label}`,
    description: PROMPT_WRAPPERS[id].description,
    id
  }));
  const pick = await vscode.window.showQuickPick(items, {
    title: "ContextPack \u2014 Prompt Wrapper",
    placeHolder: "Choose a prompt wrapper to prepend to the bundle"
  });
  if (!pick) return;
  await writeSetting("promptWrapper", pick.id);
  void vscode.window.showInformationMessage(`ContextPack prompt wrapper set to "${PROMPT_WRAPPERS[pick.id].label}".`);
}
function getPresets() {
  if (!runtime) return [];
  return parsePresets(runtime.context.globalState.get(STATE_PRESETS));
}
async function savePresets(presets) {
  if (!runtime) return;
  await runtime.context.globalState.update(STATE_PRESETS, presets);
}
async function savePresetCommand() {
  if (!ensurePro("Preset profiles")) return;
  const existing = getPresets();
  const name = await vscode.window.showInputBox({
    title: "ContextPack \u2014 Save Preset",
    prompt: "Name this preset profile (format, prompt wrapper, masking, filters). Saving with an existing name overwrites it.",
    value: `Preset ${existing.length + 1}`,
    ignoreFocusOut: true,
    validateInput: (value) => value && value.trim() ? void 0 : "Enter a preset name."
  });
  if (!name || !name.trim()) return;
  const preset = createPreset(name, readSettings(), Date.now());
  await savePresets(upsertPreset(existing, preset));
  void vscode.window.showInformationMessage(`Saved ContextPack preset "${preset.name}".`);
}
async function pickPreset(presets, title, placeHolder) {
  if (presets.length === 0) {
    void vscode.window.showInformationMessage('No ContextPack presets saved yet. Run "ContextPack: Save Current Settings as Preset" first.');
    return void 0;
  }
  const pick = await vscode.window.showQuickPick(
    presets.map((p) => ({
      label: p.name,
      description: `${p.outputFormat} \xB7 ${p.promptWrapper} \xB7 ${p.maskSecrets ? "masking on" : "masking off"}`,
      preset: p
    })),
    { title, placeHolder }
  );
  return pick?.preset;
}
async function applyPresetCommand() {
  if (!ensurePro("Preset profiles")) return;
  const preset = await pickPreset(getPresets(), "ContextPack \u2014 Apply Preset", "Pick a preset to load its settings");
  if (!preset) return;
  const settings = presetSettings(preset);
  for (const key of Object.keys(settings)) {
    await writeSetting(key, settings[key]);
  }
  void vscode.window.showInformationMessage(`Applied ContextPack preset "${preset.name}".`);
}
async function deletePresetCommand() {
  if (!ensurePro("Preset profiles")) return;
  const presets = getPresets();
  const preset = await pickPreset(presets, "ContextPack \u2014 Delete Preset", "Pick a preset to delete");
  if (!preset) return;
  await savePresets(removePreset(presets, preset.name));
  void vscode.window.showInformationMessage(`Deleted ContextPack preset "${preset.name}".`);
}
var textDecoder = new TextDecoder("utf-8", { fatal: false });
function fileTypeIs(type, flag) {
  return (type & flag) !== 0;
}
function relativePathFor(uri) {
  const folder = vscode.workspace.getWorkspaceFolder(uri);
  if (folder) {
    const rel = path.relative(folder.uri.fsPath, uri.fsPath);
    if (rel === "") return "";
    if (!rel.startsWith("..")) return rel.split(path.sep).join("/");
  }
  return path.basename(uri.fsPath);
}
async function readOneFile(uri, relPath, ctx) {
  if (isBinaryPath(relPath)) return;
  let stat;
  try {
    stat = await vscode.workspace.fs.stat(uri);
  } catch {
    return;
  }
  if (stat.size / 1024 > ctx.maxFileSizeKB) {
    ctx.files.push({ path: relPath, content: "", bytes: stat.size });
    return;
  }
  let bytes;
  try {
    bytes = await vscode.workspace.fs.readFile(uri);
  } catch {
    return;
  }
  const content = textDecoder.decode(bytes);
  if (looksBinaryText(content)) return;
  ctx.files.push({ path: relPath, content, bytes: stat.size || bytes.byteLength });
}
async function walkDirectory(dirUri, relBase, ctx) {
  let entries;
  try {
    entries = await vscode.workspace.fs.readDirectory(dirUri);
  } catch {
    return;
  }
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  for (const [name, type] of entries) {
    const childRel = relBase ? `${relBase}/${name}` : name;
    const childUri = vscode.Uri.joinPath(dirUri, name);
    if (fileTypeIs(type, vscode.FileType.SymbolicLink)) continue;
    if (fileTypeIs(type, vscode.FileType.Directory)) {
      if (ALWAYS_IGNORED_DIRS.includes(name)) continue;
      if (ctx.matcher.ignoresDirectory(childRel) || ctx.matcher.ignores(childRel)) continue;
      await walkDirectory(childUri, childRel, ctx);
    } else if (fileTypeIs(type, vscode.FileType.File)) {
      await readOneFile(childUri, childRel, ctx);
    }
  }
}
async function loadGitignore(rootUri) {
  try {
    const bytes = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(rootUri, ".gitignore"));
    return textDecoder.decode(bytes);
  } catch {
    return "";
  }
}
async function collectFromUris(uris, settings) {
  const firstFolder = vscode.workspace.getWorkspaceFolder(uris[0]);
  const rootUri = firstFolder ? firstFolder.uri : vscode.Uri.file(path.dirname(uris[0].fsPath));
  const gitignore = settings.respectGitignore ? await loadGitignore(rootUri) : "";
  const matcher = IgnoreMatcher.fromSources(
    ALWAYS_IGNORED_PATTERNS,
    settings.respectGitignore ? gitignore : "",
    settings.excludePatterns.join("\n")
  );
  const ctx = {
    matcher,
    maxFileSizeKB: settings.maxFileSizeKB,
    files: []
  };
  const seen = /* @__PURE__ */ new Set();
  const ordered = [...uris].filter((u) => u && u.scheme === "file").filter((u) => {
    const k = u.fsPath;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).sort((a, b) => a.fsPath.localeCompare(b.fsPath));
  for (const uri of ordered) {
    let stat;
    try {
      stat = await vscode.workspace.fs.stat(uri);
    } catch {
      continue;
    }
    const rel = relativePathFor(uri);
    if (fileTypeIs(stat.type, vscode.FileType.Directory)) {
      if (rel && (matcher.ignoresDirectory(rel) || matcher.ignores(rel))) continue;
      await walkDirectory(uri, rel, ctx);
    } else {
      await readOneFile(uri, rel, ctx);
    }
  }
  return { inputs: ctx.files, gitignore };
}
function buildOptionsFromSettings(settings, overrides) {
  return {
    format: settings.outputFormat,
    promptWrapper: settings.promptWrapper,
    includeTree: settings.includeFileTree,
    includeSummary: true,
    maskSecrets: settings.maskSecrets,
    respectGitignore: settings.respectGitignore,
    gitignore: overrides.gitignore ?? "",
    excludePatterns: settings.excludePatterns,
    maxFileSizeKB: settings.maxFileSizeKB,
    tokenModel: readTokenModel(),
    ...overrides
  };
}
function summarizeSkipped(result) {
  const counts = /* @__PURE__ */ new Map();
  for (const s of result.skipped) counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
  return [...counts.entries()].map(([reason, n]) => `${n} ${reason.replace("_", " ")}`).join(", ");
}
async function copyContextFlow(rawUris) {
  if (!runtime) return void 0;
  const uris = (rawUris ?? []).filter(Boolean);
  if (uris.length === 0) {
    void vscode.window.showWarningMessage('ContextPack: select a file or folder in the Explorer first, then run "ContextPack: Copy Context".');
    return void 0;
  }
  const now = Date.now();
  await maybeReverifyInBackground(now);
  const settings = readSettings();
  const pro = isProNow();
  const { inputs, gitignore } = await collectFromUris(uris, settings);
  const format = pro ? settings.outputFormat : "markdown";
  const promptWrapper = pro ? settings.promptWrapper : "none";
  let result = buildContextPack(
    inputs,
    buildOptionsFromSettings(settings, { gitignore, format, promptWrapper }),
    { pro }
  );
  if (result.gated?.reason === "free_file_limit") {
    const copyFirst = `Copy first ${FREE_MAX_FILES} (Free)`;
    const getPro = "Get Pro \u2014 $19";
    const enterKey = "Enter License Key";
    const choice = await vscode.window.showWarningMessage(result.gated.message, { modal: true }, copyFirst, getPro, enterKey);
    if (choice === copyFirst) {
      result = buildContextPack(
        inputs,
        buildOptionsFromSettings(settings, { gitignore, format, promptWrapper, truncateToFreeLimit: true }),
        { pro: false }
      );
    } else if (choice === getPro) {
      await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
      return void 0;
    } else if (choice === enterKey) {
      await vscode.commands.executeCommand("contextpack.activateLicense");
      return void 0;
    } else {
      return void 0;
    }
  } else if (result.gated) {
    await promptUpgrade(result.gated.message);
    return void 0;
  }
  if (result.files.length === 0) {
    const detail = summarizeSkipped(result);
    void vscode.window.showWarningMessage(
      `ContextPack: nothing to copy \u2014 all selected files were skipped${detail ? ` (${detail})` : ""}.`
    );
    return result;
  }
  await vscode.env.clipboard.writeText(result.output);
  saveLastBundle(result);
  const tokenText = describeTokenSummary(result.tokens, readTokenModel());
  const bits = [`${result.files.length} file${result.files.length === 1 ? "" : "s"}`, tokenText];
  if (result.maskingApplied && result.secretsMasked > 0) bits.push(`${result.secretsMasked} secret${result.secretsMasked === 1 ? "" : "s"} masked`);
  if (result.truncatedToFreeLimit) bits.push(`Free limit: first ${FREE_MAX_FILES} files only`);
  void vscode.window.showInformationMessage(`ContextPack copied: ${bits.join(" \xB7 ")}.`);
  if (!pro && result.maskingSkippedForFree && result.potentialSecretsUnmasked > 0) {
    const n = result.potentialSecretsUnmasked;
    void vscode.window.showWarningMessage(
      `ContextPack (Free): ${n} potential secret${n === 1 ? "" : "s"} were copied WITHOUT masking (API keys, tokens or .env values). Pro masks them automatically.`,
      "Get Pro \u2014 $19",
      "Enter License Key"
    );
  }
  return result;
}
async function copyContextCommand(uri, selectedUris) {
  const uris = Array.isArray(selectedUris) && selectedUris.length > 0 ? selectedUris : uri ? [uri] : [];
  return copyContextFlow(uris);
}
async function copyActiveFileCommand() {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage("ContextPack: open a file in the editor first.");
    return void 0;
  }
  return copyContextFlow([editor.document.uri]);
}
async function copyWorkspaceCommand() {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    void vscode.window.showWarningMessage("ContextPack: open a workspace folder first.");
    return void 0;
  }
  return copyContextFlow(folders.map((f) => f.uri));
}
async function showMenuCommand() {
  const pro = isProNow();
  const items = [
    { label: "$(file-code) Copy Active File Context", command: "contextpack.copyActiveFile" },
    { label: "$(folder-library) Copy Workspace Context", command: "contextpack.copyWorkspace" },
    { label: "$(copy) Copy Context (Explorer selection)", command: "contextpack.copyContext" },
    {
      label: `${pro ? "$(check)" : "$(lock)"} Output Format (Pro)`,
      description: readSettings().outputFormat,
      command: "contextpack.selectOutputFormat"
    },
    {
      label: `${pro ? "$(check)" : "$(lock)"} Prompt Wrapper (Pro)`,
      description: readSettings().promptWrapper,
      command: "contextpack.selectPromptWrapper"
    },
    { label: "$(bookmark) Apply Preset (Pro)", command: "contextpack.applyPreset" },
    { label: "$(save) Save Current Settings as Preset (Pro)", command: "contextpack.savePreset" },
    { label: "$(key) Activate Pro License\u2026", description: pro ? "Pro is active" : "Free tier", command: "contextpack.activateLicense" },
    { label: "$(sync) Verify License Now", command: "contextpack.verifyLicense" },
    { label: "$(rocket) Get Pro \u2014 $19 Lifetime\u2026", command: "contextpack.openUpgrade" }
  ];
  const pick = await vscode.window.showQuickPick(items, {
    title: `ContextPack ${PRODUCT_VERSION} \u2014 ${pro ? "Pro" : "Free"}`,
    placeHolder: describeLicenseState(runtime?.licenseState, Date.now())
  });
  if (!pick) return;
  await vscode.commands.executeCommand(pick.command);
}
async function activate(context) {
  const savedKey = await context.secrets.get(SECRET_LICENSE_KEY);
  const storedState = context.globalState.get(STATE_LICENSE);
  let licenseState = createEmptyLicenseState();
  if (savedKey) {
    if (storedState && normalizeLicenseKey(storedState.key) === normalizeLicenseKey(savedKey)) {
      licenseState = storedState;
    } else {
      licenseState = { ...createEmptyLicenseState(), key: normalizeLicenseKey(savedKey) };
    }
  }
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  runtime = { context, statusBar, licenseState, lastBadge: "" };
  const register = (id, handler) => {
    context.subscriptions.push(vscode.commands.registerCommand(id, handler));
  };
  register("contextpack.copyContext", copyContextCommand);
  register("contextpack.copyActiveFile", copyActiveFileCommand);
  register("contextpack.copyWorkspace", copyWorkspaceCommand);
  register("contextpack.showMenu", showMenuCommand);
  register("contextpack.activateLicense", activateLicenseCommand);
  register("contextpack.verifyLicense", verifyLicenseCommand);
  register("contextpack.removeLicense", removeLicenseCommand);
  register("contextpack.selectOutputFormat", selectOutputFormatCommand);
  register("contextpack.selectPromptWrapper", selectPromptWrapperCommand);
  register("contextpack.savePreset", savePresetCommand);
  register("contextpack.applyPreset", applyPresetCommand);
  register("contextpack.deletePreset", deletePresetCommand);
  register("contextpack.openUpgrade", openUpgradeCommand);
  context.subscriptions.push(statusBar);
  refreshStatusBar();
  void maybeReverifyInBackground(Date.now());
  const timer = setInterval(() => {
    void maybeReverifyInBackground(Date.now());
  }, 60 * 60 * 1e3);
  if (typeof timer === "object" && typeof timer.unref === "function") {
    timer.unref();
  }
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
  return {
    getLicenseState: () => runtime.licenseState,
    isPro: () => isProNow(),
    refreshStatusBar
  };
}
function deactivate() {
  runtime = null;
}
var __testing = {
  makeGateMessage,
  AUTHOR_URL
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  __testing,
  activate,
  deactivate,
  httpsFetcher
});
