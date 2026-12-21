import { describe, expect, it } from "vitest";
import {
  escapeXmlAttr,
  escapeXmlText,
  fenceFor,
  formatBundle,
  formatClaudeXml,
  formatJson,
  formatMarkdown,
  type FormatterInput
} from "../src/core/formatters";

function sampleInput(overrides: Partial<FormatterInput> = {}): FormatterInput {
  return {
    format: "markdown",
    files: [
      {
        path: "src/a.ts",
        language: "typescript",
        content: "export const a = 1;\n",
        bytes: 19,
        tokens: { claude: 8, gpt: 7 }
      },
      {
        path: "README.md",
        language: "markdown",
        content: "# Demo",
        bytes: 6,
        tokens: { claude: 3, gpt: 3 }
      }
    ],
    tree: "├── README.md\n└── src/\n    └── a.ts",
    promptText: "",
    stats: {
      fileCount: 2,
      totalChars: 28,
      totalBytes: 25,
      tokens: { claude: 120, gpt: 110 },
      secretsMasked: 0,
      maskedFiles: []
    },
    includeTree: true,
    includeSummary: true,
    tokenModel: "both",
    ...overrides
  };
}

describe("formatters — helpers", () => {
  it("chooses a fence longer than any backtick run in the content", () => {
    expect(fenceFor("plain")).toBe("```");
    expect(fenceFor("code ``` block")).toBe("````");
    expect(fenceFor("a ```` b")).toBe("`````");
  });

  it("escapes XML text and attributes", () => {
    expect(escapeXmlText('a < b && c > d')).toBe("a &lt; b &amp;&amp; c &gt; d");
    expect(escapeXmlAttr('say "hi" <x>')).toBe("say &quot;hi&quot; &lt;x&gt;");
  });
});

describe("formatters — markdown", () => {
  it("includes summary header, file tree and fenced code blocks", () => {
    const out = formatMarkdown(sampleInput());
    expect(out).toContain("# Context Pack");
    expect(out).toContain("**Files:** 2");
    expect(out).toContain("~120 tokens (Claude) / ~110 (GPT)");
    expect(out).toContain("## File Tree");
    expect(out).toContain("```text\n├── README.md\n└── src/\n    └── a.ts\n```");
    expect(out).toContain("### `src/a.ts`");
    expect(out).toContain("```typescript\nexport const a = 1;\n```");
    expect(out).toContain("### `README.md`");
    expect(out).toContain("```markdown\n# Demo\n```");
  });

  it("omits the tree when includeTree is false", () => {
    const out = formatMarkdown(sampleInput({ includeTree: false }));
    expect(out).not.toContain("## File Tree");
    expect(out).toContain("### `src/a.ts`");
  });

  it("prepends the prompt wrapper text", () => {
    const out = formatMarkdown(sampleInput({ promptText: "Review this code carefully." }));
    expect(out.indexOf("Review this code carefully.")).toBeLessThan(out.indexOf("## File Tree"));
  });

  it("uses a longer fence when content contains triple backticks", () => {
    const input = sampleInput({
      files: [{ path: "doc.md", language: "markdown", content: "```js\nx\n```", bytes: 12, tokens: { claude: 5, gpt: 5 } }]
    });
    const out = formatMarkdown(input);
    expect(out).toContain("````markdown\n```js\nx\n```\n````");
  });

  it("shows masked secrets count when > 0", () => {
    const input = sampleInput({
      stats: { ...sampleInput().stats, secretsMasked: 3, maskedFiles: ["src/a.ts"] }
    });
    const out = formatMarkdown(input);
    expect(out).toContain("**Secrets masked:** 3");
  });

  it("omits summary when includeSummary is false", () => {
    const out = formatMarkdown(sampleInput({ includeSummary: false }));
    expect(out.startsWith("# Context Pack\n\n")).toBe(true);
    expect(out).not.toContain("**Files:**");
  });
});

describe("formatters — Claude XML", () => {
  it("emits <file path=...> elements with escaped content", () => {
    const input = sampleInput({
      format: "claude-xml",
      promptText: "Fix <bugs> & issues",
      stats: { ...sampleInput().stats, fileCount: 1 },
      files: [
        {
          path: 'src/we"ird.ts',
          language: "typescript",
          content: "if (a < b && c > d) { return 'x'; }\n",
          bytes: 36,
          tokens: { claude: 12, gpt: 11 }
        }
      ]
    });
    const out = formatClaudeXml(input);
    expect(out).toContain("<prompt>\nFix &lt;bugs&gt; &amp; issues\n</prompt>");
    expect(out).toContain('<context_pack version="1.0.3" files="1" estimated_tokens_claude="120" estimated_tokens_gpt="110">');
    expect(out).toContain("<file_tree>\n├── README.md");
    expect(out).toContain('<file path="src/we&quot;ird.ts" language="typescript" tokens="12">');
    expect(out).toContain("if (a &lt; b &amp;&amp; c &gt; d) { return 'x'; }");
    expect(out).toContain("</context_pack>");
  });

  it("omits <prompt> when there is no wrapper text", () => {
    const out = formatClaudeXml(sampleInput({ format: "claude-xml" }));
    expect(out).not.toContain("<prompt>");
  });

  it("includes secrets_masked attribute when masking happened", () => {
    const input = sampleInput({
      format: "claude-xml",
      stats: { ...sampleInput().stats, secretsMasked: 2 }
    });
    expect(formatClaudeXml(input)).toContain('secrets_masked="2"');
  });
});

describe("formatters — JSON", () => {
  it("emits structured JSON with files, tokens and stats", () => {
    const out = formatJson(sampleInput({ format: "json" }));
    const parsed = JSON.parse(out);
    expect(parsed.generator).toBe("ContextPack");
    expect(parsed.version).toBe("1.0.3");
    expect(parsed.files).toHaveLength(2);
    expect(parsed.files[0]).toMatchObject({
      path: "src/a.ts",
      language: "typescript",
      tokens: { claude: 8, gpt: 7 }
    });
    expect(parsed.files[0].content).toBe("export const a = 1;\n");
    expect(parsed.tree).toContain("src/");
    expect(parsed.stats).toMatchObject({
      fileCount: 2,
      totalChars: 28,
      totalBytes: 25,
      estimatedTokens: { claude: 120, gpt: 110 },
      secretsMasked: 0
    });
  });

  it("includes the prompt only when present", () => {
    const without = JSON.parse(formatJson(sampleInput({ format: "json" })));
    expect(without.prompt).toBeUndefined();
    const withPrompt = JSON.parse(formatJson(sampleInput({ format: "json", promptText: "Refactor this." })));
    expect(withPrompt.prompt).toBe("Refactor this.");
  });
});

describe("formatters — formatBundle dispatch", () => {
  it("dispatches by format", () => {
    expect(formatBundle(sampleInput({ format: "markdown" }))).toContain("# Context Pack");
    expect(formatBundle(sampleInput({ format: "claude-xml" }))).toContain("<context_pack");
    expect(() => JSON.parse(formatBundle(sampleInput({ format: "json" })))).not.toThrow();
  });
});
