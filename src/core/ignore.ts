/**
 * A compact, dependency-free .gitignore matcher.
 *
 * Supported syntax: comments, blank lines, negation (`!`), directory-only
 * patterns (`build/`), anchored patterns (`/dist`, `src/*.ts`), `*`, `?`,
 * `**`, and simple `[...]` character classes.
 */

import { normalizeRelativePath } from "./tree";

export interface IgnoreRule {
  raw: string;
  negated: boolean;
  dirOnly: boolean;
  anchored: boolean;
  regex: RegExp;
}

function escapeRegex(ch: string): string {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function globToRegexSource(glob: string, anchored: boolean): string {
  let out = "";
  let i = 0;
  while (i < glob.length) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        // **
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

export function parseIgnoreLines(lines: string[] | string | undefined | null): IgnoreRule[] {
  if (!lines) return [];
  const list = Array.isArray(lines) ? lines : lines.split(/\r?\n/);
  const rules: IgnoreRule[] = [];
  for (const rawLine of list) {
    let line = rawLine;
    if (!line) continue;
    // strip trailing CR and unescaped trailing spaces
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

    // normalize backslash separators to POSIX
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

    let regex: RegExp;
    try {
      regex = new RegExp(globToRegexSource(line, anchored));
    } catch {
      continue;
    }
    rules.push({ raw: rawLine.trim(), negated, dirOnly, anchored, regex });
  }
  return rules;
}

function ancestorsOf(path: string): string[] {
  const parts = path.split("/");
  const out: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    out.push(parts.slice(0, i).join("/"));
  }
  return out;
}

export class IgnoreMatcher {
  private readonly rules: IgnoreRule[];

  constructor(rules: IgnoreRule[]) {
    this.rules = rules;
  }

  static fromLines(lines: string[] | string | undefined | null): IgnoreMatcher {
    return new IgnoreMatcher(parseIgnoreLines(lines));
  }

  static fromSources(...sources: Array<string[] | string | undefined | null>): IgnoreMatcher {
    const all: IgnoreRule[] = [];
    for (const source of sources) all.push(...parseIgnoreLines(source));
    return new IgnoreMatcher(all);
  }

  get ruleCount(): number {
    return this.rules.length;
  }

  /**
   * Returns true when `relativePath` is ignored by the rules.
   * A rule that matches a parent directory also ignores everything below it.
   */
  ignores(relativePath: string): boolean {
    const path = normalizeRelativePath(relativePath);
    if (!path) return false;
    const ancestors = ancestorsOf(path);
    let ignored = false;
    for (const rule of this.rules) {
      const direct = rule.regex.test(path);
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
  ignoresDirectory(relativePath: string): boolean {
    const path = normalizeRelativePath(relativePath);
    if (!path) return false;
    let ignored = false;
    for (const rule of this.rules) {
      if (rule.regex.test(path)) {
        ignored = !rule.negated;
      }
    }
    return ignored;
  }
}
