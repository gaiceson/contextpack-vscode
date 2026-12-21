/** Builds an ASCII file tree from workspace-relative POSIX paths. */

interface TreeNode {
  dirs: Map<string, TreeNode>;
  files: Set<string>;
}

function createNode(): TreeNode {
  return { dirs: new Map(), files: new Set() };
}

export function normalizeRelativePath(p: string): string {
  let out = p.replace(/\\/g, "/").trim();
  while (out.startsWith("./")) out = out.slice(2);
  out = out.replace(/^\/+/, "");
  // collapse duplicate slashes and resolve "." segments
  out = out
    .split("/")
    .filter((seg) => seg !== "" && seg !== ".")
    .join("/");
  return out;
}

export function buildFileTree(paths: string[]): string {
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

  const lines: string[] = [];

  function walk(node: TreeNode, prefix: string): void {
    const dirNames = [...node.dirs.keys()].sort((a, b) => a.localeCompare(b));
    const fileNames = [...node.files].sort((a, b) => a.localeCompare(b));
    const entries: Array<{ name: string; isDir: boolean }> = [
      ...dirNames.map((name) => ({ name, isDir: true })),
      ...fileNames.map((name) => ({ name, isDir: false }))
    ];
    entries.forEach((entry, index) => {
      const isLast = index === entries.length - 1;
      const connector = isLast ? "└── " : "├── ";
      lines.push(`${prefix}${connector}${entry.name}${entry.isDir ? "/" : ""}`);
      if (entry.isDir) {
        const child = node.dirs.get(entry.name)!;
        walk(child, prefix + (isLast ? "    " : "│   "));
      }
    });
  }

  walk(root, "");
  return lines.join("\n");
}
