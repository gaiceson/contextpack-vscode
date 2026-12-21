/** File extension / basename → Markdown fence language and binary detection. */

const EXTENSION_LANGUAGE: Record<string, string> = {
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

const BASENAME_LANGUAGE: Record<string, string> = {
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

const BINARY_EXTENSIONS = new Set([
  // images
  "png", "jpg", "jpeg", "gif", "bmp", "webp", "ico", "tif", "tiff", "psd", "heic", "avif",
  // documents / archives
  "pdf", "zip", "gz", "tgz", "tar", "7z", "rar", "jar", "war", "ear", "bz2", "xz", "zst",
  // executables / libraries / objects
  "exe", "dll", "so", "dylib", "o", "obj", "lib", "a", "bin", "class", "wasm", "node", "pyc", "pyo", "pyd",
  // media
  "mp3", "mp4", "mov", "avi", "mkv", "webm", "wav", "flac", "ogg", "m4a", "aac", "3gp",
  // fonts
  "woff", "woff2", "ttf", "otf", "eot",
  // design / 3d
  "fig", "sketch", "xd", "blend", "fbx", "glb", "gltf",
  // databases / misc
  "db", "sqlite", "sqlite3", "realm", "pak", "dmg", "iso", "msi", "apk", "ipa", "deb", "rpm",
  "lockb", "node_modules"
]);

export function getExtensionLower(filePath: string): string {
  const base = basenameOf(filePath).toLowerCase();
  if (!base) return "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return "";
  return base.slice(dot + 1);
}

export function basenameOf(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

export function detectLanguage(filePath: string): string {
  const base = basenameOf(filePath).toLowerCase();
  if (BASENAME_LANGUAGE[base]) return BASENAME_LANGUAGE[base];
  // .env.local, .env.production, Dockerfile.dev etc.
  if (base === ".env" || base.startsWith(".env.")) return "dotenv";
  if (base.startsWith("dockerfile.")) return "dockerfile";
  if (base.startsWith("makefile.")) return "makefile";
  const ext = getExtensionLower(base);
  if (ext && EXTENSION_LANGUAGE[ext]) return EXTENSION_LANGUAGE[ext];
  // Dockerfile without extension (dockerfile.dev covered above)
  if (base === "dockerfile") return "dockerfile";
  return "plaintext";
}

export function isBinaryPath(filePath: string): boolean {
  const ext = getExtensionLower(filePath);
  return ext !== "" && BINARY_EXTENSIONS.has(ext);
}

/** NUL byte check for content read as UTF-8 (or decoded bytes with replacement chars). */
export function looksBinaryText(content: string): boolean {
  if (content.length === 0) return false;
  const sample = content.slice(0, 8192);
  if (sample.includes("\u0000")) return true;
  let replacement = 0;
  for (let i = 0; i < sample.length; i++) {
    if (sample.charCodeAt(i) === 0xfffd) replacement++;
  }
  return replacement / sample.length > 0.1;
}
