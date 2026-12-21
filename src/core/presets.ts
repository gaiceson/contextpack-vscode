import type { OutputFormat, PromptWrapperId } from "./types";

export interface BundleSettings {
  outputFormat: OutputFormat;
  promptWrapper: PromptWrapperId;
  includeFileTree: boolean;
  maskSecrets: boolean;
  respectGitignore: boolean;
  maxFileSizeKB: number;
  excludePatterns: string[];
}

export interface PresetProfile extends BundleSettings {
  name: string;
  createdAt: number;
}

export const MAX_PRESET_NAME_LENGTH = 48;
export const MAX_PRESETS = 30;

export function defaultBundleSettings(): BundleSettings {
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

export function normalizePresetName(raw: unknown): string {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim();
  return name.slice(0, MAX_PRESET_NAME_LENGTH);
}

export function sanitizeSettings(input: Partial<BundleSettings> | null | undefined): BundleSettings {
  const base = defaultBundleSettings();
  if (!input || typeof input !== "object") return base;
  const formats: OutputFormat[] = ["markdown", "claude-xml", "json"];
  const wrappers: PromptWrapperId[] = ["none", "code-review", "bug-hunt", "refactor"];
  const format = formats.includes(input.outputFormat as OutputFormat)
    ? (input.outputFormat as OutputFormat)
    : base.outputFormat;
  const wrapper = wrappers.includes(input.promptWrapper as PromptWrapperId)
    ? (input.promptWrapper as PromptWrapperId)
    : base.promptWrapper;
  const maxKB = Number(input.maxFileSizeKB);
  return {
    outputFormat: format,
    promptWrapper: wrapper,
    includeFileTree: typeof input.includeFileTree === "boolean" ? input.includeFileTree : base.includeFileTree,
    maskSecrets: typeof input.maskSecrets === "boolean" ? input.maskSecrets : base.maskSecrets,
    respectGitignore: typeof input.respectGitignore === "boolean" ? input.respectGitignore : base.respectGitignore,
    maxFileSizeKB: Number.isFinite(maxKB) ? Math.min(5120, Math.max(1, Math.round(maxKB))) : base.maxFileSizeKB,
    excludePatterns: Array.isArray(input.excludePatterns)
      ? input.excludePatterns.filter((p): p is string => typeof p === "string" && p.trim().length > 0)
      : base.excludePatterns
  };
}

export function createPreset(name: unknown, settings: BundleSettings, now: number): PresetProfile {
  const cleanName = normalizePresetName(name);
  if (!cleanName) throw new Error("Preset name is required.");
  const sanitized = sanitizeSettings(settings);
  return {
    name: cleanName,
    createdAt: now,
    ...sanitized
  };
}

export function parsePresets(raw: unknown): PresetProfile[] {
  if (!Array.isArray(raw)) return [];
  const out: PresetProfile[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const name = normalizePresetName(rec.name);
    if (!name) continue;
    const settings = sanitizeSettings(rec as Partial<BundleSettings>);
    out.push({
      name,
      createdAt: typeof rec.createdAt === "number" && Number.isFinite(rec.createdAt) ? rec.createdAt : 0,
      ...settings
    });
  }
  return out;
}

export function upsertPreset(presets: PresetProfile[], preset: PresetProfile): PresetProfile[] {
  const without = presets.filter((p) => p.name !== preset.name);
  return [...without, preset].slice(-MAX_PRESETS);
}

export function removePreset(presets: PresetProfile[], name: string): PresetProfile[] {
  return presets.filter((p) => p.name !== name);
}

export function findPreset(presets: PresetProfile[], name: string): PresetProfile | undefined {
  return presets.find((p) => p.name === name);
}

export function presetSettings(preset: PresetProfile): BundleSettings {
  const { name: _name, createdAt: _createdAt, ...settings } = preset;
  return sanitizeSettings(settings);
}
