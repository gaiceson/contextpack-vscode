import { describe, expect, it } from "vitest";
import { buildFileTree, normalizeRelativePath } from "../src/core/tree";

describe("tree — normalizeRelativePath", () => {
  it("converts backslashes and strips leading ./ and /", () => {
    expect(normalizeRelativePath("./src\\core\\a.ts")).toBe("src/core/a.ts");
    expect(normalizeRelativePath("/src//a.ts")).toBe("src/a.ts");
    expect(normalizeRelativePath("a/./b/c.ts")).toBe("a/b/c.ts");
    expect(normalizeRelativePath("  ")).toBe("");
  });
});

describe("tree — buildFileTree", () => {
  it("renders nested directories with box-drawing connectors", () => {
    const tree = buildFileTree(["src/index.ts", "src/core/a.ts", "src/core/b.ts", "README.md"]);
    expect(tree).toBe(
      [
        "├── src/",
        "│   ├── core/",
        
        "│   │   ├── a.ts",
        "│   │   └── b.ts",
        "│   └── index.ts",
        "└── README.md"
      ].join("\n")
    );
  });

  it("sorts directories before files and alphabetically", () => {
    const tree = buildFileTree(["z.ts", "a.ts", "lib/x.ts", "docs/y.md"]);
    expect(tree.split("\n")[0]).toBe("├── docs/");
  });

  it("handles a single file", () => {
    expect(buildFileTree(["index.ts"])).toBe("└── index.ts");
  });

  it("returns an empty string for no paths", () => {
    expect(buildFileTree([])).toBe("");
  });

  it("deduplicates identical paths", () => {
    const tree = buildFileTree(["a.ts", "a.ts", "./a.ts"]);
    expect(tree).toBe("└── a.ts");
  });

  it("handles deeply nested paths", () => {
    const tree = buildFileTree(["a/b/c/d.ts"]);
    expect(tree).toBe(["└── a/", "    └── b/", "        └── c/", "            └── d.ts"].join("\n"));
  });
});
