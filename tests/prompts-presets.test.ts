import { describe, expect, it } from "vitest";
import {
  getPromptText,
  isPromptWrapperId,
  PROMPT_WRAPPERS,
  PROMPT_WRAPPER_IDS
} from "../src/core/prompts";
import {
  createPreset,
  defaultBundleSettings,
  findPreset,
  MAX_PRESETS,
  normalizePresetName,
  parsePresets,
  presetSettings,
  removePreset,
  sanitizeSettings,
  upsertPreset
} from "../src/core/presets";

describe("prompts", () => {
  it("defines none + 3 one-click prompt wrappers", () => {
    expect(PROMPT_WRAPPER_IDS).toEqual(["none", "code-review", "bug-hunt", "refactor"]);
    expect(getPromptText("none")).toBe("");
    expect(PROMPT_WRAPPERS["code-review"].text).toContain("code review");
    expect(PROMPT_WRAPPERS["bug-hunt"].text.toLowerCase()).toContain("bug");
    expect(PROMPT_WRAPPERS.refactor.text.toLowerCase()).toContain("refactor");
  });

  it("validates prompt wrapper ids", () => {
    expect(isPromptWrapperId("code-review")).toBe(true);
    expect(isPromptWrapperId("nope")).toBe(false);
    expect(isPromptWrapperId(undefined)).toBe(false);
  });
});

describe("presets", () => {
  it("sanitizes settings and fills defaults", () => {
    expect(sanitizeSettings(undefined)).toEqual(defaultBundleSettings());
    expect(
      sanitizeSettings({
        outputFormat: "json" as any,
        promptWrapper: "refactor" as any,
        includeFileTree: false,
        maskSecrets: false,
        respectGitignore: false,
        maxFileSizeKB: 999999,
        excludePatterns: ["**/*.snap", "", "  ", 42 as any]
      })
    ).toEqual({
      outputFormat: "json",
      promptWrapper: "refactor",
      includeFileTree: false,
      maskSecrets: false,
      respectGitignore: false,
      maxFileSizeKB: 5120,
      excludePatterns: ["**/*.snap"]
    });
  });

  it("falls back on invalid enum values", () => {
    const s = sanitizeSettings({ outputFormat: "yaml" as any, promptWrapper: "mystery" as any, maxFileSizeKB: -5 });
    expect(s.outputFormat).toBe("markdown");
    expect(s.promptWrapper).toBe("none");
    expect(s.maxFileSizeKB).toBe(1);
  });

  it("normalizes preset names", () => {
    expect(normalizePresetName("  My   Review  ")).toBe("My Review");
    expect(normalizePresetName("x".repeat(80)).length).toBe(48);
    expect(normalizePresetName(undefined)).toBe("");
  });

  it("creates a preset with a required name", () => {
    expect(() => createPreset("   ", defaultBundleSettings(), 1000)).toThrow();
    const preset = createPreset("Review mode", { ...defaultBundleSettings(), outputFormat: "claude-xml", promptWrapper: "code-review" }, 1000);
    expect(preset.name).toBe("Review mode");
    expect(preset.createdAt).toBe(1000);
    expect(preset.outputFormat).toBe("claude-xml");
    expect("name" in presetSettings(preset)).toBe(false);
  });

  it("upserts presets by name and caps at MAX_PRESETS", () => {
    let list = createPresetList();
    list = upsertPreset(list, createPreset("Review mode", { ...defaultBundleSettings(), outputFormat: "json" }, 2000));
    expect(list).toHaveLength(1);
    expect(list[0].outputFormat).toBe("json");
    for (let i = 0; i < MAX_PRESETS + 5; i++) {
      list = upsertPreset(list, createPreset(`p${i}`, defaultBundleSettings(), i));
    }
    expect(list).toHaveLength(MAX_PRESETS);
  });

  it("removes and finds presets by name", () => {
    let list = createPresetList();
    list = upsertPreset(list, createPreset("A", defaultBundleSettings(), 1));
    expect(findPreset(list, "A")?.name).toBe("A");
    const next = removePreset(list, "A");
    expect(next).toHaveLength(0);
  });

  it("parses persisted presets safely", () => {
    expect(parsePresets(undefined)).toEqual([]);
    expect(parsePresets("garbage")).toEqual([]);
    expect(parsePresets([{ name: "" }, null, 42])).toEqual([]);
    const parsed = parsePresets([
      { name: "Mine", outputFormat: "json", promptWrapper: "bug-hunt", createdAt: 5, extra: true }
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({ name: "Mine", outputFormat: "json", promptWrapper: "bug-hunt", createdAt: 5 });
  });
});

function createPresetList() {
  return [] as ReturnType<typeof createPreset>[];
}
