import * as vscode from "vscode";
import * as path from "node:path";
import * as https from "node:https";
import {
  ALWAYS_IGNORED_DIRS,
  ALWAYS_IGNORED_PATTERNS,
  AUTHOR_URL,
  FREE_MAX_FILES,
  GUMROAD_PRODUCT_URL,
  LICENSE_REQUEST_TIMEOUT_MS,
  PRODUCT_NAME,
  PRODUCT_VERSION,
  SECRET_LICENSE_KEY,
  STATE_LAST_BUNDLE,
  STATE_LICENSE,
  STATE_PRESETS
} from "./config";
import { buildContextPack, makeGateMessage } from "./core/bundler";
import { IgnoreMatcher } from "./core/ignore";
import { isBinaryPath, looksBinaryText } from "./core/languages";
import {
  applyLicenseVerification,
  createEmptyLicenseState,
  describeLicenseState,
  isLicenseActive,
  normalizeLicenseKey,
  shouldReverify,
  verifyGumroadLicense,
  type LicenseFetcher,
  type LicenseHttpResponse,
  type LicenseRequest,
  type LicenseState
} from "./core/license";
import {
  PROMPT_WRAPPERS,
  PROMPT_WRAPPER_IDS
} from "./core/prompts";
import {
  createPreset,
  parsePresets,
  presetSettings,
  removePreset,
  sanitizeSettings,
  upsertPreset,
  type BundleSettings,
  type PresetProfile
} from "./core/presets";
import { describeTokenSummary, formatCompact } from "./core/tokenizer";
import type {
  BuildOptions,
  BundleResult,
  ContextFileInput,
  OutputFormat,
  PromptWrapperId
} from "./core/types";

interface Runtime {
  context: vscode.ExtensionContext;
  statusBar: vscode.StatusBarItem;
  licenseState: LicenseState;
  lastBadge: string;
}

let runtime: Runtime | null = null;

export interface ContextPackApi {
  getLicenseState(): LicenseState;
  isPro(): boolean;
  refreshStatusBar(): void;
}

/* ------------------------------------------------------------------ */
/* Licensing transport                                                 */
/* ------------------------------------------------------------------ */

export const httpsFetcher: LicenseFetcher = (request: LicenseRequest) =>
  new Promise<LicenseHttpResponse>((resolve, reject) => {
    let settled = false;
    try {
      const url = new URL(request.url);
      const req = https.request(
        {
          protocol: url.protocol,
          hostname: url.hostname,
          port: url.port || 443,
          path: `${url.pathname}${url.search}`,
          method: request.method,
          headers: {
            ...request.headers,
            "Content-Length": Buffer.byteLength(request.body),
            Accept: "application/json",
            "User-Agent": `ContextPack/${PRODUCT_VERSION} (VS Code extension)`
          }
        },
        (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (chunk: string) => {
            body += chunk;
          });
          res.on("end", () => {
            if (settled) return;
            settled = true;
            let json: unknown;
            try {
              json = JSON.parse(body);
            } catch {
              json = undefined;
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
      req.write(request.body);
      req.end();
    } catch (error) {
      if (!settled) {
        settled = true;
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    }
  });

/* ------------------------------------------------------------------ */
/* Settings helpers                                                    */
/* ------------------------------------------------------------------ */

function getConfig(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration("contextpack");
}

function readSettings(): BundleSettings {
  const cfg = getConfig();
  return sanitizeSettings({
    outputFormat: cfg.get<OutputFormat>("outputFormat", "markdown"),
    promptWrapper: cfg.get<PromptWrapperId>("promptWrapper", "none"),
    includeFileTree: cfg.get<boolean>("includeFileTree", true),
    maskSecrets: cfg.get<boolean>("maskSecrets", true),
    respectGitignore: cfg.get<boolean>("respectGitignore", true),
    maxFileSizeKB: cfg.get<number>("maxFileSizeKB", 256),
    excludePatterns: cfg.get<string[]>("excludePatterns", [])
  });
}

async function writeSetting<K extends keyof BundleSettings>(key: K, value: BundleSettings[K]): Promise<void> {
  await getConfig().update(key, value, vscode.ConfigurationTarget.Global);
}

function readTokenModel(): "both" | "claude" | "gpt" {
  const v = getConfig().get<string>("tokenModel", "both");
  return v === "claude" || v === "gpt" ? v : "both";
}

/* ------------------------------------------------------------------ */
/* Status bar                                                          */
/* ------------------------------------------------------------------ */

function isProNow(): boolean {
  return runtime ? isLicenseActive(runtime.licenseState, Date.now()) : false;
}

function refreshStatusBar(): void {
  if (!runtime) return;
  const pro = isProNow();
  const badge = runtime.lastBadge ? ` · ${runtime.lastBadge}` : "";
  runtime.statusBar.text = `$(package) ContextPack${pro ? " Pro" : ""}${badge}`;
  runtime.statusBar.tooltip = `${PRODUCT_NAME} ${PRODUCT_VERSION} — ${describeLicenseState(runtime.licenseState, Date.now())}\nClick for the ContextPack menu. Free: up to ${FREE_MAX_FILES} files per copy.`;
  runtime.statusBar.command = "contextpack.showMenu";
  runtime.statusBar.show();
}

function saveLastBundle(result: BundleResult): void {
  if (!runtime) return;
  if (result.files.length === 0) return;
  runtime.lastBadge = `${result.files.length} file${result.files.length === 1 ? "" : "s"} · ${formatCompact(result.tokens.claude)} tok`;
  void runtime.context.globalState.update(STATE_LAST_BUNDLE, {
    files: result.files.length,
    tokens: result.tokens,
    at: Date.now()
  });
  refreshStatusBar();
}

/* ------------------------------------------------------------------ */
/* License commands                                                    */
/* ------------------------------------------------------------------ */

async function runVerification(key: string, now: number = Date.now()): Promise<LicenseState> {
  if (!runtime) throw new Error("ContextPack is not activated");
  const result = await verifyGumroadLicense(key, httpsFetcher, now);
  const next = applyLicenseVerification(runtime.licenseState, key, result, now);
  runtime.licenseState = next;
  await runtime.context.globalState.update(STATE_LICENSE, next);
  refreshStatusBar();
  return next;
}

async function maybeReverifyInBackground(now: number): Promise<void> {
  if (!runtime) return;
  const state = runtime.licenseState;
  if (!shouldReverify(state, now)) return;
  try {
    await runVerification(state.key, now);
  } catch {
    // Network errors are already covered by the 7-day offline grace cache.
  }
}

async function activateLicenseCommand(): Promise<void> {
  if (!runtime) return;
  const input = await vscode.window.showInputBox({
    title: "ContextPack Pro — Activate License",
    prompt: `Paste the Gumroad license key from your ${PRODUCT_NAME} Pro receipt (${GUMROAD_PRODUCT_URL}).`,
    placeHolder: "XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX",
    ignoreFocusOut: true,
    password: true,
    validateInput: (value) => (value && value.trim().length < 8 ? "That looks too short for a Gumroad license key." : undefined)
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
      "Get Pro — $19",
      "Try Another Key"
    );
    if (choice === "Get Pro — $19") {
      await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
    } else if (choice === "Try Another Key") {
      await vscode.commands.executeCommand("contextpack.activateLicense");
    }
  }
}

async function verifyLicenseCommand(): Promise<void> {
  if (!runtime) return;
  if (!runtime.licenseState.key) {
    await vscode.commands.executeCommand("contextpack.activateLicense");
    return;
  }
  const next = await runVerification(runtime.licenseState.key);
  const now = Date.now();
  if (isLicenseActive(next, now)) {
    void vscode.window.showInformationMessage(
      next.offline
        ? "Gumroad is unreachable right now — Pro stays active during the 7-day offline grace period."
        : `License verified. ${describeLicenseState(next, now)}`
    );
  } else {
    void vscode.window.showWarningMessage(`${PRODUCT_NAME} Pro is not active: ${next.message}`);
  }
}

async function removeLicenseCommand(): Promise<void> {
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

async function promptUpgrade(reasonText?: string): Promise<void> {
  const choice = await vscode.window.showWarningMessage(
    reasonText ?? `${PRODUCT_NAME} Pro ($19 one-time lifetime license) unlocks unlimited files, secret masking, Claude XML / JSON output, presets and prompt wrappers.`,
    "Get Pro — $19",
    "Enter License Key"
  );
  if (choice === "Get Pro — $19") {
    await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
  } else if (choice === "Enter License Key") {
    await vscode.commands.executeCommand("contextpack.activateLicense");
  }
}

async function openUpgradeCommand(): Promise<void> {
  await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
}

function ensurePro(featureLabel: string): boolean {
  if (isProNow()) return true;
  void promptUpgrade(`${featureLabel} is a ${PRODUCT_NAME} Pro feature ($19 one-time lifetime license).`);
  return false;
}

/* ------------------------------------------------------------------ */
/* Pro settings commands                                               */
/* ------------------------------------------------------------------ */

const FORMAT_CHOICES: Array<{ id: OutputFormat; label: string; description: string }> = [
  { id: "markdown", label: "Markdown", description: "File tree + fenced code blocks (Free default)" },
  { id: "claude-xml", label: "Claude XML", description: "<file path=\"...\"> tags — ideal for Claude projects (Pro)" },
  { id: "json", label: "JSON", description: "Structured bundle with per-file token counts (Pro)" }
];

async function selectOutputFormatCommand(): Promise<void> {
  if (!ensurePro("Output format selection (Claude XML / JSON)")) return;
  const current = readSettings().outputFormat;
  const items = FORMAT_CHOICES.map((c) => ({
    label: `${c.id === current ? "$(check) " : "$(blank) "}${c.label}`,
    description: c.description,
    id: c.id
  }));
  const pick = await vscode.window.showQuickPick(items, {
    title: "ContextPack — Output Format",
    placeHolder: "Choose the output format for Copy Context"
  });
  if (!pick) return;
  await writeSetting("outputFormat", pick.id);
  void vscode.window.showInformationMessage(`ContextPack output format set to ${pick.label}.`);
}

async function selectPromptWrapperCommand(): Promise<void> {
  if (!ensurePro("Prompt wrappers (Code Review / Bug Hunt / Refactor)")) return;
  const current = readSettings().promptWrapper;
  const items = PROMPT_WRAPPER_IDS.map((id) => ({
    label: `${id === current ? "$(check) " : "$(blank) "}${PROMPT_WRAPPERS[id].label}`,
    description: PROMPT_WRAPPERS[id].description,
    id
  }));
  const pick = await vscode.window.showQuickPick(items, {
    title: "ContextPack — Prompt Wrapper",
    placeHolder: "Choose a prompt wrapper to prepend to the bundle"
  });
  if (!pick) return;
  await writeSetting("promptWrapper", pick.id);
  void vscode.window.showInformationMessage(`ContextPack prompt wrapper set to "${PROMPT_WRAPPERS[pick.id as PromptWrapperId].label}".`);
}

/* ------------------------------------------------------------------ */
/* Presets                                                             */
/* ------------------------------------------------------------------ */

function getPresets(): PresetProfile[] {
  if (!runtime) return [];
  return parsePresets(runtime.context.globalState.get(STATE_PRESETS));
}

async function savePresets(presets: PresetProfile[]): Promise<void> {
  if (!runtime) return;
  await runtime.context.globalState.update(STATE_PRESETS, presets);
}

async function savePresetCommand(): Promise<void> {
  if (!ensurePro("Preset profiles")) return;
  const existing = getPresets();
  const name = await vscode.window.showInputBox({
    title: "ContextPack — Save Preset",
    prompt: "Name this preset profile (format, prompt wrapper, masking, filters). Saving with an existing name overwrites it.",
    value: `Preset ${existing.length + 1}`,
    ignoreFocusOut: true,
    validateInput: (value) => (value && value.trim() ? undefined : "Enter a preset name.")
  });
  if (!name || !name.trim()) return;
  const preset = createPreset(name, readSettings(), Date.now());
  await savePresets(upsertPreset(existing, preset));
  void vscode.window.showInformationMessage(`Saved ContextPack preset "${preset.name}".`);
}

async function pickPreset(presets: PresetProfile[], title: string, placeHolder: string): Promise<PresetProfile | undefined> {
  if (presets.length === 0) {
    void vscode.window.showInformationMessage("No ContextPack presets saved yet. Run \"ContextPack: Save Current Settings as Preset\" first.");
    return undefined;
  }
  const pick = await vscode.window.showQuickPick(
    presets.map((p) => ({
      label: p.name,
      description: `${p.outputFormat} · ${p.promptWrapper} · ${p.maskSecrets ? "masking on" : "masking off"}`,
      preset: p
    })),
    { title, placeHolder }
  );
  return pick?.preset;
}

async function applyPresetCommand(): Promise<void> {
  if (!ensurePro("Preset profiles")) return;
  const preset = await pickPreset(getPresets(), "ContextPack — Apply Preset", "Pick a preset to load its settings");
  if (!preset) return;
  const settings = presetSettings(preset);
  for (const key of Object.keys(settings) as Array<keyof BundleSettings>) {
    await writeSetting(key, settings[key] as never);
  }
  void vscode.window.showInformationMessage(`Applied ContextPack preset "${preset.name}".`);
}

async function deletePresetCommand(): Promise<void> {
  if (!ensurePro("Preset profiles")) return;
  const presets = getPresets();
  const preset = await pickPreset(presets, "ContextPack — Delete Preset", "Pick a preset to delete");
  if (!preset) return;
  await savePresets(removePreset(presets, preset.name));
  void vscode.window.showInformationMessage(`Deleted ContextPack preset "${preset.name}".`);
}

/* ------------------------------------------------------------------ */
/* File collection                                                     */
/* ------------------------------------------------------------------ */

const textDecoder = new TextDecoder("utf-8", { fatal: false });

function fileTypeIs(type: vscode.FileType, flag: vscode.FileType): boolean {
  return (type & flag) !== 0;
}

function relativePathFor(uri: vscode.Uri): string {
  const folder = vscode.workspace.getWorkspaceFolder(uri);
  if (folder) {
    const rel = path.relative(folder.uri.fsPath, uri.fsPath);
    if (rel === "") return "";
    if (!rel.startsWith("..")) return rel.split(path.sep).join("/");
  }
  return path.basename(uri.fsPath);
}

interface CollectContext {
  matcher: IgnoreMatcher;
  maxFileSizeKB: number;
  files: ContextFileInput[];
}

async function readOneFile(uri: vscode.Uri, relPath: string, ctx: CollectContext): Promise<void> {
  if (isBinaryPath(relPath)) return; // core would skip it too; avoid reading binary bytes
  let stat: vscode.FileStat;
  try {
    stat = await vscode.workspace.fs.stat(uri);
  } catch {
    return;
  }
  if (stat.size / 1024 > ctx.maxFileSizeKB) {
    // Let the core report it as too_large with an accurate byte count.
    ctx.files.push({ path: relPath, content: "", bytes: stat.size });
    return;
  }
  let bytes: Uint8Array;
  try {
    bytes = await vscode.workspace.fs.readFile(uri);
  } catch {
    return;
  }
  const content = textDecoder.decode(bytes);
  if (looksBinaryText(content)) return;
  ctx.files.push({ path: relPath, content, bytes: stat.size || bytes.byteLength });
}

async function walkDirectory(
  dirUri: vscode.Uri,
  relBase: string,
  ctx: CollectContext
): Promise<void> {
  let entries: [string, vscode.FileType][];
  try {
    entries = await vscode.workspace.fs.readDirectory(dirUri);
  } catch {
    return;
  }
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  for (const [name, type] of entries) {
    const childRel = relBase ? `${relBase}/${name}` : name;
    const childUri = vscode.Uri.joinPath(dirUri, name);
    if (fileTypeIs(type, vscode.FileType.SymbolicLink)) continue; // avoid loops / outside-workspace links
    if (fileTypeIs(type, vscode.FileType.Directory)) {
      if (ALWAYS_IGNORED_DIRS.includes(name)) continue;
      if (ctx.matcher.ignoresDirectory(childRel) || ctx.matcher.ignores(childRel)) continue;
      await walkDirectory(childUri, childRel, ctx);
    } else if (fileTypeIs(type, vscode.FileType.File)) {
      await readOneFile(childUri, childRel, ctx);
    }
  }
}

async function loadGitignore(rootUri: vscode.Uri): Promise<string> {
  try {
    const bytes = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(rootUri, ".gitignore"));
    return textDecoder.decode(bytes);
  } catch {
    return "";
  }
}

/* ------------------------------------------------------------------ */
/* Copy flow                                                           */
/* ------------------------------------------------------------------ */

async function collectFromUris(uris: vscode.Uri[], settings: BundleSettings): Promise<{
  inputs: ContextFileInput[];
  gitignore: string;
}> {
  const firstFolder = vscode.workspace.getWorkspaceFolder(uris[0]);
  const rootUri = firstFolder ? firstFolder.uri : vscode.Uri.file(path.dirname(uris[0].fsPath));
  const gitignore = settings.respectGitignore ? await loadGitignore(rootUri) : "";
  const matcher = IgnoreMatcher.fromSources(
    ALWAYS_IGNORED_PATTERNS,
    settings.respectGitignore ? gitignore : "",
    settings.excludePatterns.join("\n")
  );
  const ctx: CollectContext = {
    matcher,
    maxFileSizeKB: settings.maxFileSizeKB,
    files: []
  };

  // De-duplicate URIs and sort deterministically.
  const seen = new Set<string>();
  const ordered = [...uris]
    .filter((u) => u && u.scheme === "file")
    .filter((u) => {
      const k = u.fsPath;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.fsPath.localeCompare(b.fsPath));

  for (const uri of ordered) {
    let stat: vscode.FileStat;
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

function buildOptionsFromSettings(
  settings: BundleSettings,
  overrides: Partial<BuildOptions> & { gitignore?: string }
): Partial<BuildOptions> {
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

function summarizeSkipped(result: BundleResult): string {
  const counts = new Map<string, number>();
  for (const s of result.skipped) counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
  return [...counts.entries()].map(([reason, n]) => `${n} ${reason.replace("_", " ")}`).join(", ");
}

async function copyContextFlow(rawUris: vscode.Uri[]): Promise<BundleResult | undefined> {
  if (!runtime) return undefined;
  const uris = (rawUris ?? []).filter(Boolean);
  if (uris.length === 0) {
    void vscode.window.showWarningMessage("ContextPack: select a file or folder in the Explorer first, then run \"ContextPack: Copy Context\".");
    return undefined;
  }

  const now = Date.now();
  await maybeReverifyInBackground(now);

  const settings = readSettings();
  const pro = isProNow();
  const { inputs, gitignore } = await collectFromUris(uris, settings);

  // Free tier: Pro-only output options fall back to Markdown with no wrapper.
  const format: OutputFormat = pro ? settings.outputFormat : "markdown";
  const promptWrapper: PromptWrapperId = pro ? settings.promptWrapper : "none";

  let result = buildContextPack(
    inputs,
    buildOptionsFromSettings(settings, { gitignore, format, promptWrapper }),
    { pro }
  );

  if (result.gated?.reason === "free_file_limit") {
    const copyFirst = `Copy first ${FREE_MAX_FILES} (Free)`;
    const getPro = "Get Pro — $19";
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
      return undefined;
    } else if (choice === enterKey) {
      await vscode.commands.executeCommand("contextpack.activateLicense");
      return undefined;
    } else {
      return undefined;
    }
  } else if (result.gated) {
    await promptUpgrade(result.gated.message);
    return undefined;
  }

  if (result.files.length === 0) {
    const detail = summarizeSkipped(result);
    void vscode.window.showWarningMessage(
      `ContextPack: nothing to copy — all selected files were skipped${detail ? ` (${detail})` : ""}.`
    );
    return result;
  }

  await vscode.env.clipboard.writeText(result.output);
  saveLastBundle(result);

  const tokenText = describeTokenSummary(result.tokens, readTokenModel());
  const bits = [`${result.files.length} file${result.files.length === 1 ? "" : "s"}`, tokenText];
  if (result.maskingApplied && result.secretsMasked > 0) bits.push(`${result.secretsMasked} secret${result.secretsMasked === 1 ? "" : "s"} masked`);
  if (result.truncatedToFreeLimit) bits.push(`Free limit: first ${FREE_MAX_FILES} files only`);
  void vscode.window.showInformationMessage(`ContextPack copied: ${bits.join(" · ")}.`);

  if (!pro && result.maskingSkippedForFree && result.potentialSecretsUnmasked > 0) {
    const n = result.potentialSecretsUnmasked;
    void vscode.window.showWarningMessage(
      `ContextPack (Free): ${n} potential secret${n === 1 ? "" : "s"} were copied WITHOUT masking (API keys, tokens or .env values). Pro masks them automatically.`,
      "Get Pro — $19",
      "Enter License Key"
    );
  }

  return result;
}

async function copyContextCommand(uri?: vscode.Uri, selectedUris?: vscode.Uri[]): Promise<BundleResult | undefined> {
  const uris = Array.isArray(selectedUris) && selectedUris.length > 0 ? selectedUris : uri ? [uri] : [];
  return copyContextFlow(uris);
}

async function copyActiveFileCommand(): Promise<BundleResult | undefined> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage("ContextPack: open a file in the editor first.");
    return undefined;
  }
  return copyContextFlow([editor.document.uri]);
}

async function copyWorkspaceCommand(): Promise<BundleResult | undefined> {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    void vscode.window.showWarningMessage("ContextPack: open a workspace folder first.");
    return undefined;
  }
  return copyContextFlow(folders.map((f) => f.uri));
}

/* ------------------------------------------------------------------ */
/* Quick menu                                                          */
/* ------------------------------------------------------------------ */

async function showMenuCommand(): Promise<void> {
  const pro = isProNow();
  const items: Array<{ label: string; description?: string; command: string }> = [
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
    { label: "$(key) Activate Pro License…", description: pro ? "Pro is active" : "Free tier", command: "contextpack.activateLicense" },
    { label: "$(sync) Verify License Now", command: "contextpack.verifyLicense" },
    { label: "$(rocket) Get Pro — $19 Lifetime…", command: "contextpack.openUpgrade" }
  ];
  const pick = await vscode.window.showQuickPick(items, {
    title: `ContextPack ${PRODUCT_VERSION} — ${pro ? "Pro" : "Free"}`,
    placeHolder: describeLicenseState(runtime?.licenseState, Date.now())
  });
  if (!pick) return;
  await vscode.commands.executeCommand(pick.command);
}

/* ------------------------------------------------------------------ */
/* Activate / deactivate                                               */
/* ------------------------------------------------------------------ */

export async function activate(context: vscode.ExtensionContext): Promise<ContextPackApi> {
  // Load saved license state (secret key + cached verification state).
  const savedKey = await context.secrets.get(SECRET_LICENSE_KEY);
  const storedState = context.globalState.get<LicenseState>(STATE_LICENSE);
  let licenseState: LicenseState = createEmptyLicenseState();
  if (savedKey) {
    if (storedState && normalizeLicenseKey(storedState.key) === normalizeLicenseKey(savedKey)) {
      licenseState = storedState;
    } else {
      licenseState = { ...createEmptyLicenseState(), key: normalizeLicenseKey(savedKey) };
    }
  }

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  runtime = { context, statusBar, licenseState, lastBadge: "" };

  const register = (id: string, handler: (...args: any[]) => any): void => {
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

  // Re-check a stored license on startup and hourly when due (24h cadence + 7-day offline grace).
  void maybeReverifyInBackground(Date.now());
  const timer = setInterval(() => {
    void maybeReverifyInBackground(Date.now());
  }, 60 * 60 * 1000);
  if (typeof timer === "object" && typeof (timer as { unref?: () => void }).unref === "function") {
    (timer as { unref: () => void }).unref();
  }
  context.subscriptions.push({ dispose: () => clearInterval(timer) });

  return {
    getLicenseState: () => runtime!.licenseState,
    isPro: () => isProNow(),
    refreshStatusBar
  };
}

export function deactivate(): void {
  runtime = null;
}

/** Internal exports for tests. */
export const __testing = {
  makeGateMessage,
  AUTHOR_URL
};
