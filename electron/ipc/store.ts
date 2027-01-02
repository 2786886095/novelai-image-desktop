import { pendingHistoryFileEdits, sanitizeGroupFolderName } from "./history-file-path";
import {normalizeNegativePromptPresets} from "../../src/negative-prompt-library";
import {normalizeCustomSizePresets} from "../../src/custom-size-presets";
import {DEFAULT_ENHANCE_CFG,normalizeEnhanceCfg} from "../../src/nai-enhance";
import {normalizePreciseStrengthPresets} from "../../src/precise-strength";
import {normalizePickerDirectories} from "./picker-memory";

function normalizeStoredReleaseVersion(value: unknown): string {
  if (typeof value !== "string") return "";
  const cleaned = value.trim().replace(/^[vV]/, "");
  return !cleaned || cleaned.length > 40 || /[\r\n\0]/.test(cleaned) ? "" : cleaned;
}
import {normalizeAutomaticComparison} from "../../src/automatic-comparison";
import {normalizeTypography,DEFAULT_TYPOGRAPHY} from "../../src/typography";
import {normalizeSavedAgentModels,agentEffort} from '../../src/agent/model-selections';
import {normalizeAgentUiPreferences} from '../../src/agent/preferences';
import {normalizeCompletionSound} from "../../src/completion-sound";
import {DEFAULT_OPENAI_IMAGE_EDIT,normalizeOpenAIImageEditSettings} from "../../src/openai-image-edit";
import { isLangbaiRelay } from "./langbai-relay";
import { currentNaiAccount, getNaiAccountSummary, rememberNaiAccountSummary, naiAccountsBusy, configureLegacyNaiBinding, boundLegacyNaiAccount, legacyNaiBindingAllowed, naiAccountRevision } from './nai-accounts-runtime';
import { ensureNaiAccountsLoaded } from './nai-accounts';
import {naiCredentialEndpoint,INVALID_NAI_ENDPOINT} from '../../src/nai-endpoint';
import {normalizeNovelAiSettings,NOVELAI_ONLY_MESSAGE} from '../../src/novelai-only-settings';
import {normalizePromptSkillSettings} from "../../src/prompt-skill-settings";
import { refreshShippedTemplates } from "../../src/data/prompt-template-migration";
import {STYLE_SORTS,styleMetadata} from "../../src/style-library";
import {mergeCharacterPresets} from "../../src/positive-prompt-presets";
import {normalizeCharacterCaptions} from "../../src/character-presets";
import { CredentialVault, SENSITIVE_SETTING_KEYS } from "./credential-vault";
import { assertSafeDataDirectory, PROTECTED_DIRECTORY_KEYS } from "./update-output-protection";
import { migrateInstalledOutputData } from "./output-recovery";
import { app, safeStorage } from "electron";
import crypto from "crypto";
import { imageSettingsStamp, commitImageSettings } from "./image-settings-events";
import fs from "fs";
import path from "path";
import { toLocalMediaUrl } from "./local-media-protocol";
import { findConvertedWebpCounterpart, type ConvertedWebpDirectoryCache } from "./history-converted-webp";
import type { AccountSummary, AppSettings, HistoryGroup, HistoryItem, SettingKey, TextToolHistoryItem } from "../../src/types";
import { SCOPED_REVERSE_SYSTEM_PROMPTS } from "../../src/data/prompt-templates";
import { installedAppDir } from "./app-mode";
import {
  adaptiveAgentCompactThreshold,
  clampCompactThreshold,
  clampContextWindow,
  DEFAULT_AGENT_COMPACT_THRESHOLD,
} from "../../src/agent/context";
import {
  DEFAULT_AGENT_PROVIDER_PRESET,
  normalizeAgentApiBaseUrl,
  normalizeAgentProviderProtocol,
} from "../../src/agent/provider-catalog";
import {
  createDefaultImageTaskPromptPreset,
  createDefaultImageTaskPromptPresets,
  imageTaskPresetIds,
  normalizeImageTaskPromptPresets,
} from "../../src/tavern/image-task-preset";

export interface PersistedData {
  token?: string;
  account?: Omit<AccountSummary, "hasToken">;
  settings: AppSettings;
  history: HistoryItem[];
  historyGroups: HistoryGroup[];
  convertHistory: TextToolHistoryItem[];
  reverseHistory: TextToolHistoryItem[];
}

let cache: PersistedData | null = null;
let cachedHistoryRef: HistoryItem[] | null = null;
let cachedHistoryJson: string | null = null;
let storeWriteVersion = 0;
let asyncWriteInFlight = false;
let asyncWriteChain: Promise<void> = Promise.resolve();
let deferredFlushTimer: ReturnType<typeof setTimeout> | null = null;
let deferredFlushDirty = false;
let deferredFlushRetryCount = 0;
const DEFERRED_STORE_FLUSH_MS = 1500;
const DEFERRED_STORE_FLUSH_MAX_RETRIES = 3;
// Non-credential, high-frequency UI draft/view preferences that commit to memory
// immediately and flush asynchronously off the main thread (with guaranteed sync
// flush on app quit).
const ASYNC_DEFERRED_SETTING_KEYS = new Set<string>([
  "lastGenerationState",
  "enhanceCfg",
  "theme",
  "activeHistoryGroupId",
  "generationGroupId",
  "modelMode",
]);

function serializeHistoryItems(items: HistoryItem[]): string {
  if (cachedHistoryRef === items && cachedHistoryJson !== null) {
    return cachedHistoryJson;
  }
  const json = JSON.stringify(items);
  cachedHistoryRef = items;
  cachedHistoryJson = json;
  return json;
}

function updatePrependHistoryCache(prevItems: HistoryItem[], added: HistoryItem[], nextItems: HistoryItem[]): void {
  if (cachedHistoryRef !== prevItems || cachedHistoryJson === null) {
    cachedHistoryRef = null;
    cachedHistoryJson = null;
    return;
  }
  if (added.length === 0) {
    cachedHistoryRef = nextItems;
    return;
  }
  const addedJson = JSON.stringify(added);
  if (cachedHistoryJson === "[]") {
    cachedHistoryJson = addedJson;
  } else {
    cachedHistoryJson = `${addedJson.slice(0, -1)},${cachedHistoryJson.slice(1)}`;
  }
  cachedHistoryRef = nextItems;
}

function serializeStoreForDisk(data: PersistedData, replacements: ReadonlySet<string> = new Set()): string {
  const encrypted = encryptForDisk(data, replacements);
  const { history, ...rest } = encrypted;
  const restJson = JSON.stringify(rest, null, 2);
  const historyJson = serializeHistoryItems(history);
  if (restJson === "{}") {
    return `{\n  "history": ${historyJson}\n}`;
  }
  return `${restJson.slice(0, -2)},\n  "history": ${historyJson}\n}`;
}

async function atomicWriteFileAsync(file: string, data: string, isStale?: () => boolean): Promise<void> {
  if (isStale?.()) return;
  const tmp = path.join(path.dirname(file), "." + path.basename(file) + ".tmp-" + process.pid + "-" + crypto.randomBytes(8).toString("hex"));
  let owned = false;
  try {
    const fh = await fs.promises.open(tmp, "wx");
    owned = true;
    try {
      await fh.writeFile(data, "utf8");
      await fh.sync();
    } finally {
      await fh.close();
    }
    let rotated = false;
    for (let attempt = 0; ; attempt++) {
      if (isStale?.()) return;
      try {
        // Check staleness, rotate backups, and rename in a single synchronous
        // turn so a concurrent sync writeStore() can never be overwritten or
        // race backup rotation.
        if (!rotated) {
          rotateBackupsSync(file);
          rotated = true;
        }
        fs.renameSync(tmp, file);
        return;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (attempt >= 4 || !["EPERM", "EBUSY", "EACCES"].includes(code ?? "")) throw error;
        await new Promise((resolve) => setTimeout(resolve, 20 * 2 ** attempt));
      }
    }
  } finally {
    if (owned) {
      try { await fs.promises.unlink(tmp); } catch { /* Renamed already, or retain original error. */ }
    }
  }
}

function cancelDeferredStoreFlush() {
  if (deferredFlushTimer) {
    clearTimeout(deferredFlushTimer);
    deferredFlushTimer = null;
  }
  deferredFlushDirty = false;
  deferredFlushRetryCount = 0;
}

function scheduleDeferredStoreFlush(delayMs = DEFERRED_STORE_FLUSH_MS, isRetry = false) {
  deferredFlushDirty = true;
  if (!isRetry) {
    // Advance the mutation version immediately on every new edit so an already
    // in-flight async write for an older snapshot can NEVER clear this newer
    // edit's dirty flag when the older write finishes.
    storeWriteVersion += 1;
    deferredFlushRetryCount = 0;
  }
  if (deferredFlushTimer) clearTimeout(deferredFlushTimer);
  deferredFlushTimer = setTimeout(() => {
    deferredFlushTimer = null;
    if (!deferredFlushDirty || !cache) return;
    const snapshot = cache;
    const version = storeWriteVersion;
    const file = storePath();
    let payload: string;
    try {
      payload = serializeStoreForDisk(snapshot);
    } catch (error) {
      console.warn("[store] deferred serialization failed", error);
      return;
    }
    asyncWriteInFlight = true;
    asyncWriteChain = asyncWriteChain.then(async () => {
      if (version !== storeWriteVersion) return;
      try {
        await fs.promises.mkdir(path.dirname(file), { recursive: true });
        if (version !== storeWriteVersion) return;
        await atomicWriteFileAsync(file, payload, () => version !== storeWriteVersion);
        if (version === storeWriteVersion) {
          deferredFlushDirty = false;
          deferredFlushRetryCount = 0;
        }
      } catch (error) {
        console.warn("[store] deferred async flush failed", error);
        if (version === storeWriteVersion) {
          // Keep dirty flag set so quit-time flushPendingStoreWrites() retries
          // synchronously, and also schedule a bounded backoff retry in case the
          // failure was a transient Windows file lock.
          deferredFlushDirty = true;
          if (deferredFlushRetryCount < DEFERRED_STORE_FLUSH_MAX_RETRIES && !deferredFlushTimer) {
            deferredFlushRetryCount += 1;
            const retryDelay = Math.min(10_000, DEFERRED_STORE_FLUSH_MS * 2 ** (deferredFlushRetryCount - 1));
            scheduleDeferredStoreFlush(retryDelay, true);
          }
        }
      } finally {
        if (version === storeWriteVersion) asyncWriteInFlight = false;
      }
    });
  }, delayMs);
  deferredFlushTimer.unref?.();
}

export function __waitForDeferredStoreFlushForTests(): Promise<void> {
  return asyncWriteChain;
}

export function __hasPendingDeferredStoreFlushForTests(): boolean {
  return deferredFlushDirty || asyncWriteInFlight || deferredFlushTimer !== null;
}

export function flushPendingStoreWrites() {
  if ((!deferredFlushDirty && !asyncWriteInFlight) || !cache) {
    if (!deferredFlushDirty && !asyncWriteInFlight) cancelDeferredStoreFlush();
    return;
  }
  const snapshot = cache;
  // Clear only the pending timer before synchronous write; keep deferredFlushDirty
  // intact until writeStore() actually commits to disk so a failed sync flush
  // never silently drops the dirty state.
  if (deferredFlushTimer) {
    clearTimeout(deferredFlushTimer);
    deferredFlushTimer = null;
  }
  writeStore(snapshot);
}

function isUsageCountOnlyStyleUpdate(
  prev: AppSettings["stylePromptPresets"],
  next: AppSettings["stylePromptPresets"],
): boolean {
  if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) return false;
  let usageChanged = false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (!a || !b) return false;
    if (
      a.id !== b.id ||
      a.name !== b.name ||
      a.prompt !== b.prompt ||
      a.group !== b.group ||
      (a.rating ?? 0) !== (b.rating ?? 0) ||
      a.sortOrder !== b.sortOrder ||
      a.coverImageId !== b.coverImageId ||
      a.createdAt !== b.createdAt
    ) {
      return false;
    }
    const imgsA = a.previewImages ?? [];
    const imgsB = b.previewImages ?? [];
    if (imgsA.length !== imgsB.length) return false;
    for (let j = 0; j < imgsA.length; j += 1) {
      if (imgsA[j]?.id !== imgsB[j]?.id || imgsA[j]?.filePath !== imgsB[j]?.filePath) return false;
    }
    if ((a.usageCount ?? 0) !== (b.usageCount ?? 0)) usageChanged = true;
  }
  return usageChanged;
}
configureLegacyNaiBinding(()=>{const data=readStore();return {token:data.token,apiBaseUrl:data.settings.apiBaseUrl,imageBaseUrl:data.settings.imageBaseUrl,allowCustomEndpoint:data.settings.allowCustomEndpoint};});

function storePath() {
  return path.join(app.getPath("userData"), "novelai-image-desktop.json");
}

// --- At-rest encryption for credentials -------------------------------------
// The NovelAI token and the third-party AI keys are encrypted with Electron's
// safeStorage (OS keychain / DPAPI) before being written to disk. The in-memory
// cache always holds plaintext; only the JSON file holds ciphertext. Existing
// plaintext stores are transparently migrated on the next write.
const credentialVault = new CredentialVault(safeStorage);

const SUPPORTED_LANGUAGES = new Set(["zh-CN", "zh-TW", "en-US", "ja-JP", "ko-KR"]);

function normalizeLanguage(value: unknown): AppSettings["language"] {
  return typeof value === "string" && SUPPORTED_LANGUAGES.has(value) ? (value as AppSettings["language"]) : "zh-CN";
}

function encryptForDisk(data: PersistedData, replacements: ReadonlySet<string> = new Set()): PersistedData {
  const clone: PersistedData = { ...data, settings: { ...data.settings } };
  clone.token = credentialVault.encode("token", clone.token, replacements.has("token")) as string;
  delete clone.settings.credentialIssues;
  delete clone.settings.imageServiceRevision;
  delete clone.settings.imageServiceVersion;
  delete clone.settings.naiAccountId;
  delete clone.settings.naiPointsAccount;
  delete clone.settings.naiAccountRevision;
  const settings = clone.settings as unknown as Record<string, unknown>;
  for (const key of SENSITIVE_SETTING_KEYS) {
    settings[key] = credentialVault.encode(key, settings[key], replacements.has(key));
  }
  return clone;
}

function decryptFromDisk(raw: Partial<PersistedData>): Partial<PersistedData> {
  credentialVault.reset();
  const clone: Partial<PersistedData> = { ...raw };
  if (typeof clone.token === "string") clone.token = credentialVault.decode("token", clone.token) as string;
  if (clone.settings) {
    clone.settings = { ...clone.settings };
    const settings = clone.settings as unknown as Record<string, unknown>;
    for (const key of SENSITIVE_SETTING_KEYS) {
      const current = settings[key];
      if (typeof current === "string") settings[key] = credentialVault.decode(key, current);
    }
  }
  return clone;
}

function emptyModeTemplates(): AppSettings["reversePromptTemplates"] {
  return { tags: "", natural: "", mixed: "" };
}

// Canonical defaults for the AI-reverse templates. Since V5, defaults are
// versioned with the application instead of being shadowed by an old optional
// V4.5 text file in Downloads. User-edited overrides remain supported.
export function getReversePromptTemplateDefaults(): AppSettings["reversePromptTemplates"] {
  return {
    tags: SCOPED_REVERSE_SYSTEM_PROMPTS.tags,
    natural: SCOPED_REVERSE_SYSTEM_PROMPTS.natural,
    mixed: SCOPED_REVERSE_SYSTEM_PROMPTS.mixed,
  };
}

function isEmptyModeTemplates(value: unknown): boolean {
  if (!value || typeof value !== "object") return true;
  const next = value as Partial<AppSettings["reversePromptTemplates"]>;
  return !next.tags?.trim() && !next.natural?.trim() && !next.mixed?.trim();
}

function isLegacyScopedReverseTemplates(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const next = value as Partial<AppSettings["reversePromptTemplates"]>;
  const text = [next.tags, next.natural, next.mixed].filter(Boolean).join("\n");
  return (
    text.includes("You are a NovelAI V4.5 image-to-prompt specialist") &&
    text.includes("The user message will include an explicit reverse scope") &&
    text.includes("Scope rules:")
  );
}

// Generated images are user data, not application files. Keeping them beside an
// installed EXE lets NSIS/electron-updater remove them while replacing the old
// application directory. Always use the OS Pictures folder for every build.
function defaultOutputDir(): string {
  return path.join(app.getPath("pictures"), "Langbai NovelAI Studio");
}

function modeTemplatesFingerprint(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const next = value as Partial<AppSettings["reversePromptTemplates"]>;
  const canonical = (["tags", "natural", "mixed"] as const)
    .map((mode) => (next[mode] ?? "").replace(/\r\n/g, "\n").trim())
    .join("\n␞\n");
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

const KNOWN_V45_REVERSE_TEMPLATE_FINGERPRINTS = new Set([
  // v1.9.8 built-in scoped reverse templates.
  "4798b1d8367f42e448fb124aab6b841aaefe38b3afd3b71ddd9b0dfe05b4090a",
  // Optional owner template file previously loaded from Downloads.
  "e940f4b2f5eba04688265f68af186567515c75ec05336533ced5245e174c6fbd",
]);

function isKnownV45DefaultReverseTemplates(value: unknown): boolean {
  return KNOWN_V45_REVERSE_TEMPLATE_FINGERPRINTS.has(modeTemplatesFingerprint(value));
}

/** Kept as a public compatibility entry point for older migration fixtures. */
export function migrateLegacyInstalledOutput(data: PersistedData, oldRoot: string, newRoot: string, installerBackupRoot?: string) {
  return migrateInstalledOutputData(data, oldRoot, newRoot, installerBackupRoot);
}

function migrateLegacyInstalledOutputForCurrentApp(data: PersistedData) {
  const install = installedAppDir();
  return migrateInstalledOutputData(data, path.join(install, "outputs"), defaultOutputDir(),
    path.join(app.getPath("pictures"), "Langbai NovelAI Studio Update Backup"), install);
}

export function defaultSettings(): AppSettings {
  return {
    hasOnboarded: false,
    language: "zh-CN",
    outputDir: defaultOutputDir(),
    onlineGalleryDownloadDir: "",
    logDir: "",
    apiBaseUrl: "https://api.novelai.net",
    imageBaseUrl: "https://image.novelai.net",
    imageProvider: "novelai",
    imageApiKey: "",
    openaiImageEdit: { ...DEFAULT_OPENAI_IMAGE_EDIT },
    openaiImageEditApiKey: "",
    inpaintEngine: "novelai",
    compatibleImage: { baseUrl: "", model: "", size: "1024x1024", responseFormat: "auto" },
    harnessAutoUpdatePlugins: true,
    allowCustomEndpoint: true,
    proxyMode: "auto",
    proxyUrl: "",
    proxyForNai: true,
    proxyForMcp: true,
    proxyForAi: true,
    proxyForUpdate: true,
    proxyForTranslate: true,
    updateSource: "github",
    uiTypography: {...DEFAULT_TYPOGRAPHY},
    automaticComparison: normalizeAutomaticComparison(null),
    theme: "light",
    reduceMotion: false,
    closeToTray: null,
    completionSound: normalizeCompletionSound(null),
    autoComplete: true,
    weightHighlight: true,
    promptRandomizer: true,
    superDrop: true,
    streamPreviewEnabled: true,
    mcpServerEnabled: false,
    mcpServerPort: 39280,
    mcpServerToken: "",
    mcpMaxAnlasPerCall: 0,
    showFloatingToolbar: true,
    historyJumpAfterGenerate: true,
    historyRetentionDays: 30,
    loggingEnabled: true,
    keepImageMetadata: true,
    imageOutputFormat: "png",
    copyImageMetadata: false,
    autoBackupEnabled: true,
    autoBackupIntervalHours: 24,
    autoBackupRetentionCount: 7,
    autoBackupIncludeImages: false,
    autoBackupAssetPolicyVersion: 1,
    backupDir: "",
    visionApiUrl: "https://api.openai.com/v1",
    visionApiKey: "",
    visionApiModel: "gpt-4o",
    visionSystemPrompt: "",
    reversePromptMode: "tags" as const,
    reversePromptTemplateVersion: "v5" as const,
    reversePromptSkillVersion: "3.0.0" as const,
    reversePromptTemplatesV2: emptyModeTemplates(),
    reversePromptTemplates: emptyModeTemplates(),
    reversePromptTemplatesV45: emptyModeTemplates(),
    reverseConvertDshEnabled: true,
    reverseConvertDshMode: "focused" as const,
    reverseConvertPromptPresets: createDefaultImageTaskPromptPresets(),
    convertSystemPromptPresetId: createDefaultImageTaskPromptPreset("convert").id,
    reverseSystemPromptPresetId: createDefaultImageTaskPromptPreset("reverse").id,
    reverseConvertPromptPresetId: createDefaultImageTaskPromptPreset().id,
    comicAnalyzePromptTemplates: { tags: "", natural: "", mixed: "" },
    comicAnalyzePromptTemplate: "",
    promptOptimizeTemplate: "",
    promptAssistantTemplate: "",
    promptAssistantMode: "mixed" as const,
    promptAssistantTemplateVersion: "v5" as const,
    promptAssistantSkillVersion: "2.0.0" as const,
    promptOptimizeTemplateV2: "",
    promptAssistantTemplateV2: "",
    convertApiUrl: "https://api.openai.com/v1",
    convertApiKey: "",
    convertApiModel: "gpt-4o-mini",
    convertSystemPrompt: "",
    agentApiProtocol: DEFAULT_AGENT_PROVIDER_PRESET.protocol,
    agentApiBaseUrl: DEFAULT_AGENT_PROVIDER_PRESET.baseUrl,
    agentApiKey: "",
    agentApiModel: DEFAULT_AGENT_PROVIDER_PRESET.model,
    agentProviderName: DEFAULT_AGENT_PROVIDER_PRESET.providerName,
    agentContextWindow: DEFAULT_AGENT_PROVIDER_PRESET.contextWindow,
    agentMaxOutputTokens: DEFAULT_AGENT_PROVIDER_PRESET.maxOutputTokens,
    agentAutoCompact: true,
    agentAutoCompactThreshold: DEFAULT_AGENT_COMPACT_THRESHOLD,
    agentVisionEnabled: true,
    convertMode: "tags" as const,
    convertPromptTemplateVersion: "v5" as const,
    convertPromptSkillVersion: "3.0.0" as const,
    convertPromptTemplatesV2: emptyModeTemplates(),
    convertPromptTemplates: { tags: "", natural: "", mixed: "" },
    convertPromptTemplatesV45: { tags: "", natural: "", mixed: "" },
    tagServerEnabled: false,
    tagServerUrl: "",
    tagServerApiKey: "",
    tagServerType: "rest" as const,
    tagServerCommand: "",
    tagServerArgs: "",
    tagServerTool: "search_tags",
    mcpForCapsule: true,
    mcpForReverse: false,
    mcpForConvert: false,
    translateProvider: "google" as const,
    translateTargetLanguage: "system",
    translateSourceLanguage: "auto",
    translateRealtime: false,
    baiduAppId: "",
    baiduSecret: "",
    translateAiApiUrl: "https://api.openai.com/v1",
    translateAiApiKey: "",
    translateAiModel: "gpt-4o-mini",
    activeHistoryGroupId: "",
    generationGroupId: "",
    modelMode: "anime" as const,
    lockStylePrompt: false,
    lockNegativePrompt: false,
    savedStylePrompt: "",
    savedNegativePrompt: "",
    imageNameTemplate: "{date}_{seq}_{model}",
    promptTemplates: [],
    stylePromptPresets: [],
    stylePromptPresetGroups: ["Default"],
    negativePromptPresets: normalizeNegativePromptPresets(undefined),
    positivePromptPresets: [],
    positivePromptPresetGroups: [],
    promptChunks: [],
    customSizePresets: [],
    enhanceCfg: DEFAULT_ENHANCE_CFG,
    preciseStrengthPresets: normalizePreciseStrengthPresets(undefined),
    characterCardColumns: 2,
    pickerDirectories: {},
    lastSeenReleaseVersion: "",
    lastGenerationState: null,
    persistGenerateParams: true,
    persistI2IParams: true,
    persistInpaintParams: true,
    persistUpscaleParams: true,
    persistDirectorParams: true,
  };
}

function normalize(raw: Partial<PersistedData> | null): PersistedData {
  const defaults = defaultSettings();
  const rawSettings = (raw?.settings ?? {}) as Partial<AppSettings>;
  const settings = normalizeNovelAiSettings({ ...defaults, ...rawSettings });
  for(const key of ['apiBaseUrl','imageBaseUrl'] as const){
    // The defaults initialize a new installation, not an unknown credential binding.
    if(typeof settings[key]!=='string' || (!Object.hasOwn(rawSettings,key) &&
       (raw?.token || credentialVault.issues().includes('token'))))settings[key]='';
  }
  settings.uiTypography=normalizeTypography(rawSettings.uiTypography);
  settings.automaticComparison=normalizeAutomaticComparison(rawSettings.automaticComparison);
  settings.copyImageMetadata = rawSettings.copyImageMetadata === true;
  settings.closeToTray = typeof rawSettings.closeToTray === "boolean" ? rawSettings.closeToTray : null;
  settings.agentApiProtocol = normalizeAgentProviderProtocol(settings.agentApiProtocol);
  settings.agentApiBaseUrl = typeof settings.agentApiBaseUrl === "string"
    ? normalizeAgentApiBaseUrl(settings.agentApiBaseUrl)
    : defaults.agentApiBaseUrl;
  settings.agentApiModel = typeof settings.agentApiModel === "string"
    ? settings.agentApiModel.trim()
    : defaults.agentApiModel;
  settings.agentProviderName = typeof settings.agentProviderName === "string" && settings.agentProviderName.trim()
    ? settings.agentProviderName.trim().slice(0, 80)
    : defaults.agentProviderName;
  settings.savedAgentModels = normalizeSavedAgentModels(settings.savedAgentModels);
  settings.agentReasoningEffort = agentEffort(settings.agentReasoningEffort);
  settings.agentContextWindow = clampContextWindow(settings.agentContextWindow);
  settings.agentMaxOutputTokens = Math.max(512, Math.min(
    settings.agentContextWindow,
    Math.trunc(Number(settings.agentMaxOutputTokens) || defaults.agentMaxOutputTokens),
  ));
  settings.agentUiPreferences = normalizeAgentUiPreferences(settings.agentUiPreferences);
  settings.agentAutoCompact = settings.agentAutoCompact !== false;
  // Preserve the explicitly selected threshold; derive only for older stores.
  settings.agentAutoCompactThreshold = typeof rawSettings.agentAutoCompactThreshold === "number" && Number.isFinite(rawSettings.agentAutoCompactThreshold)
    ? clampCompactThreshold(rawSettings.agentAutoCompactThreshold)
    : adaptiveAgentCompactThreshold(settings.agentContextWindow, settings.agentMaxOutputTokens);
  settings.agentVisionEnabled = settings.agentVisionEnabled !== false;
  // v2.0.2 enabled full-library image archives for every installation. On a
  // large gallery that can consume hundreds of MB and starve both Electron
  // and Flutter shortly after launch. Existing installations are migrated
  // once to the lightweight policy; manually exporting still includes every
  // selected asset, and toggling image auto-backup on persists version 1.
  if (Number(rawSettings.autoBackupAssetPolicyVersion ?? 0) < 1) {
    settings.autoBackupIncludeImages = false;
    settings.autoBackupAssetPolicyVersion = 1;
  }
  settings.language = normalizeLanguage(settings.language);
  settings.reversePromptTemplateVersion = settings.reversePromptTemplateVersion === "v4.5" ? "v4.5" : "v5";
  settings.convertPromptTemplateVersion = settings.convertPromptTemplateVersion === "v4.5" ? "v4.5" : "v5";
  Object.assign(settings, normalizePromptSkillSettings(rawSettings));
  settings.reverseConvertPromptPresets = normalizeImageTaskPromptPresets(
    rawSettings.reverseConvertPromptPresets,
  );
  settings.reverseConvertPromptPresetId = settings.reverseConvertPromptPresets.some(
    (preset) => preset.id === rawSettings.reverseConvertPromptPresetId,
  )
    ? String(rawSettings.reverseConvertPromptPresetId)
    : settings.reverseConvertPromptPresets[0]?.id ?? "";
  Object.assign(settings, imageTaskPresetIds(rawSettings, settings.reverseConvertPromptPresets));
  settings.updateSource = settings.updateSource === "cnb" ? "cnb" : "github";
  settings.stylePromptPresetGroups = Array.from(
    new Set(
      (Array.isArray(settings.stylePromptPresetGroups)
        ? settings.stylePromptPresetGroups
        : ["Default"]
      )
        .filter((group): group is string => typeof group === "string")
        .map((group) => group.trim())
        .filter(Boolean),
    ),
  );
  if (!settings.stylePromptPresetGroups.includes("Default")) {
    settings.stylePromptPresetGroups.unshift("Default");
  }
  settings.stylePromptPresetSort = STYLE_SORTS.includes(settings.stylePromptPresetSort as never) ? settings.stylePromptPresetSort : "default";
  settings.stylePromptPresets = Array.isArray(settings.stylePromptPresets)
    ? settings.stylePromptPresets
        .filter((preset) => preset && typeof preset === "object")
        .map((preset) => {
          const previewImages = Array.isArray(preset.previewImages)
            ? preset.previewImages
                .filter(
                  (image) =>
                    image &&
                    typeof image.id === "string" &&
                    typeof image.name === "string" &&
                    typeof image.filePath === "string" &&
                    fs.existsSync(image.filePath),
                )
                .slice(0, 9)
                .map((image) => ({
                  id: image.id,
                  name: image.name,
                  filePath: image.filePath,
                  fileUrl: toLocalMediaUrl(image.filePath),
                  createdAt:
                    typeof image.createdAt === "string"
                      ? image.createdAt
                      : new Date(0).toISOString(),
                }))
            : [];
          return {
            id: typeof preset.id === "string" ? preset.id : "",
            name: typeof preset.name === "string" ? preset.name : "",
            prompt: typeof preset.prompt === "string" ? preset.prompt : "",
            group:
              typeof preset.group === "string" && preset.group.trim()
                ? preset.group.trim()
                : "Default",
            createdAt:
              typeof preset.createdAt === "string"
                ? preset.createdAt
                : new Date(0).toISOString(),
            previewImages,
            ...styleMetadata(preset),
            coverImageId: previewImages.find(image => image.id === preset.coverImageId)?.id ?? previewImages[0]?.id,
          };
        })
        .filter((preset) => preset.id && preset.name)
    : [];
  settings.negativePromptPresets = normalizeNegativePromptPresets(settings.negativePromptPresets);
  settings.customSizePresets = normalizeCustomSizePresets(settings.customSizePresets);
  settings.enhanceCfg = normalizeEnhanceCfg(rawSettings.enhanceCfg, DEFAULT_ENHANCE_CFG);
  settings.preciseStrengthPresets = normalizePreciseStrengthPresets(rawSettings.preciseStrengthPresets);
  settings.characterCardColumns = rawSettings.characterCardColumns === 1 ? 1 : 2;
  settings.pickerDirectories = normalizePickerDirectories(rawSettings.pickerDirectories);
  settings.lastSeenReleaseVersion = normalizeStoredReleaseVersion(rawSettings.lastSeenReleaseVersion);
  settings.positivePromptPresets = Array.isArray(settings.positivePromptPresets)
    ? settings.positivePromptPresets
        .filter((preset) => preset && typeof preset === "object")
        .map((preset) => {
          const previewImages = Array.isArray(preset.previewImages)
            ? preset.previewImages
                .filter(
                  (image) =>
                    image &&
                    typeof image.id === "string" &&
                    typeof image.name === "string" &&
                    typeof image.filePath === "string" &&
                    fs.existsSync(image.filePath),
                )
                .slice(0, 3)
                .map((image) => ({
                  id: image.id,
                  name: image.name,
                  filePath: image.filePath,
                  fileUrl: toLocalMediaUrl(image.filePath),
                  createdAt:
                    typeof image.createdAt === "string"
                      ? image.createdAt
                      : new Date(0).toISOString(),
                }))
            : [];
          const cleanGroup =
            typeof preset.group === "string"
              ? preset.group.replace(/\s+/g, " ").trim().slice(0, 60)
              : "";
          return {
            id: typeof preset.id === "string" ? preset.id : "",
            name: typeof preset.name === "string" ? preset.name.trim() : "",
            ...(cleanGroup ? { group: cleanGroup } : {}),
            prompt: typeof preset.prompt === "string" ? preset.prompt : "",
            captions: normalizeCharacterCaptions(preset.captions).map(({id: _, ...c}) => c),
            createdAt:
              typeof preset.createdAt === "string"
                ? preset.createdAt
                : new Date(0).toISOString(),
            previewImages,
          };
        })
        .filter((preset) => preset.id && preset.name && (preset.prompt.trim() || preset.captions.length))
    : [];
  settings.positivePromptPresets = mergeCharacterPresets(settings.positivePromptPresets, settings.characterPromptPresets);
  settings.characterPromptPresets = [];
  settings.promptChunks = Array.isArray(settings.promptChunks)
    ? settings.promptChunks
        .filter((chunk) => chunk && typeof chunk === "object")
        .map((chunk) => ({
          id: typeof chunk.id === "string" ? chunk.id : "",
          name: typeof chunk.name === "string" ? chunk.name.trim() : "",
          content: typeof chunk.content === "string" ? chunk.content.trim() : "",
          createdAt: typeof chunk.createdAt === "string" ? chunk.createdAt : new Date(0).toISOString(),
          updatedAt: typeof chunk.updatedAt === "string" ? chunk.updatedAt : new Date(0).toISOString(),
        }))
        .filter((chunk) => chunk.id && chunk.name && chunk.content)
    : [];
  for (const preset of settings.stylePromptPresets) {
    if (!settings.stylePromptPresetGroups.includes(preset.group)) {
      settings.stylePromptPresetGroups.push(preset.group);
    }
  }
  {
    const groups: string[] = [];
    const seen = new Set<string>();
    const addGroup = (raw: unknown) => {
      if (typeof raw !== "string") return;
      const clean = raw.replace(/\s+/g, " ").trim().slice(0, 60);
      if (!clean) return;
      const key = clean.toLocaleLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      groups.push(clean);
    };
    for (const group of Array.isArray(settings.positivePromptPresetGroups) ? settings.positivePromptPresetGroups : []) {
      addGroup(group);
    }
    for (const preset of settings.positivePromptPresets) {
      addGroup(preset.group);
    }
    settings.positivePromptPresetGroups = groups;
  }
  // Keep the configured addresses even if authorization was revoked. Replacing
  // them with defaults here would rebind the saved key before request checks.
  settings.allowCustomEndpoint = rawSettings.allowCustomEndpoint === undefined
    ? defaults.allowCustomEndpoint : rawSettings.allowCustomEndpoint === true;
  if (!rawSettings.proxyMode) {
    const legacyProxy = rawSettings.proxyUrl?.trim() ?? "";
    if (!legacyProxy || legacyProxy.toLowerCase().replace(/\/$/, "") === "http://127.0.0.1:7890") {
      settings.proxyMode = "auto";
      settings.proxyUrl = "";
    } else if (/^socks/i.test(legacyProxy)) {
      settings.proxyMode = "socks";
    } else {
      settings.proxyMode = "custom";
    }
  }
  // Missing-mode legacy defaults are handled above. A persisted proxyMode is
  // an explicit choice, even if its port matches an old shipped preset.
  if (
    isEmptyModeTemplates(rawSettings.reversePromptTemplates) ||
    isLegacyScopedReverseTemplates(rawSettings.reversePromptTemplates) ||
    isKnownV45DefaultReverseTemplates(rawSettings.reversePromptTemplates)
  ) {
    settings.reversePromptTemplates = defaults.reversePromptTemplates;
  }
  // Update only exact shipped defaults, mode by mode. Never overwrite custom prompts.
  settings.reversePromptTemplates=refreshShippedTemplates(settings.reversePromptTemplates,"reverse");
  settings.convertPromptTemplates=refreshShippedTemplates(settings.convertPromptTemplates,"convert");

  if (!settings.comicAnalyzePromptTemplate?.trim()) {
    settings.comicAnalyzePromptTemplate =
      rawSettings.comicAnalyzePromptTemplates?.natural?.trim() ||
      rawSettings.comicAnalyzePromptTemplates?.tags?.trim() ||
      rawSettings.comicAnalyzePromptTemplates?.mixed?.trim() ||
      defaults.comicAnalyzePromptTemplate;
  }
  return {
    token: typeof raw?.token === "string" ? raw.token : undefined,
    account: raw?.account && typeof raw.account === "object" ? raw.account : undefined,
    settings,
    history: Array.isArray(raw?.history) ? raw.history : [],
    historyGroups: Array.isArray(raw?.historyGroups) ? raw.historyGroups : [],
    convertHistory: Array.isArray(raw?.convertHistory) ? raw.convertHistory : [],
    reverseHistory: Array.isArray(raw?.reverseHistory) ? raw.reverseHistory : [],
  };
}

// Write to a temp file in the same directory, fsync it, then rename over the
// target. Rename onto an existing path is atomic on both POSIX and Windows
// (NTFS), so a crash/power-loss can never leave the live store half-written —
// readers either see the old complete file or the new complete file.
export function atomicWriteFileSync(file: string, data: string) {
  const tmp = path.join(path.dirname(file), "." + path.basename(file) + ".tmp-" + process.pid + "-" + crypto.randomBytes(8).toString("hex"));
  let owned = false;
  try {
    const fd = fs.openSync(tmp, "wx");
    owned = true;
    try { fs.writeFileSync(fd, data, "utf8"); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    // Antivirus/indexer sharing locks can briefly reject NTFS replacement.
    // Keep atomic rename: never unlink the live store as a workaround.
    for (let attempt = 0; ; attempt++) {
      try { fs.renameSync(tmp, file); return; }
      catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (attempt >= 4 || !["EPERM", "EBUSY", "EACCES"].includes(code ?? "")) throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * 2 ** attempt);
      }
    }
  } finally {
    if (owned) { try { fs.unlinkSync(tmp); } catch { /* Renamed already, or retain the original error. */ } }
  }
}

// Keep the last two known-good snapshots BEFORE overwriting `file`, so even a
// logically-bad write still has a recovery path beyond "reset to defaults."
// Best-effort: backup rotation must never block an actual save.
export function rotateBackupsSync(file: string) {
  try {
    const bak1 = `${file}.bak`;
    const bak2 = `${file}.bak2`;
    // Rotation used to copy the complete JSON store twice for every history
    // mutation.  On a large library that blocked Electron's main thread long
    // enough for a single delete to feel frozen.  Renaming the previous
    // snapshot and hard-linking the current immutable file preserves the same
    // two recovery generations while reducing the common path to metadata-only
    // filesystem operations.  Filesystems without hard-link support retain the
    // old copy fallback.
    if (fs.existsSync(bak2)) fs.unlinkSync(bak2);
    if (fs.existsSync(bak1)) fs.renameSync(bak1, bak2);
    if (fs.existsSync(file)) {
      try {
        fs.linkSync(file, bak1);
      } catch {
        fs.copyFileSync(file, bak1);
      }
    }
  } catch {
    // best-effort
  }
}

// Reads `file`, parsing with `parse`. If that fails (missing, corrupt, torn
// write), tries `${file}.bak` then `${file}.bak2` in turn before giving up.
// A successful backup recovery is written back to `file` (atomically) so
// future reads/writes build on it instead of leaving it stranded as a backup.
export function readWithBackupRecoverySync<T>(
  file: string,
  parse: (raw: string) => T,
  serialize: (value: T) => string,
): { value: T; recoveredFrom: string | null } | null {
  for (const candidate of [file, `${file}.bak`, `${file}.bak2`]) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const value = parse(fs.readFileSync(candidate, "utf8"));
      if (candidate !== file) {
        try {
          atomicWriteFileSync(file, serialize(value));
        } catch {
          // recovered in memory even if writing the repair back out fails
        }
      }
      return { value, recoveredFrom: candidate === file ? null : candidate };
    } catch {
      continue;
    }
  }
  return null;
}

export function readStore(): PersistedData {
  if (cache) return cache;

  const file = storePath();
  const recovered = readWithBackupRecoverySync<PersistedData>(
    file,
    (raw) => normalize(decryptFromDisk(JSON.parse(raw) as Partial<PersistedData>)),
    (value) => serializeStoreForDisk(value),
  );
  if (recovered) {
    if (recovered.recoveredFrom) {
      console.warn(`[store] primary store was unreadable; recovered from ${path.basename(recovered.recoveredFrom)}.`);
    }
    const migration = migrateLegacyInstalledOutputForCurrentApp(recovered.value);
    cache = migration.data;
    if (migration.changed) writeStore(cache);
    return cache;
  }

  // Neither the primary file nor either backup was readable. If the primary
  // file exists it's corrupt (not just missing) — back it up before resetting
  // to defaults so it isn't silently lost.
  try {
    if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.corrupt-${Date.now()}`);
  } catch {
    // ignore backup failure
  }
  cache = normalize(null);
  writeStore(cache);
  return cache;
}

export function credentialIssues() { return credentialVault.issues(); }

export function writeStore(next: PersistedData, replaceCredentials: readonly string[] = []) {
  next={...next,settings:normalizeNovelAiSettings(next.settings)};
  // Includes bulk Agent/configuration/backup writes. Never reinterpret a retained
  // legacy key (including unavailable ciphertext) as a key for a new origin.
  if(cache){
    const retained=!!(cache.token && cache.token===next.token) ||
      (!replaceCredentials.includes("token") && credentialVault.issues().includes("token"));
    for(const key of ["apiBaseUrl","imageBaseUrl"] as const){
      if(cache.settings[key]===next.settings[key])continue; // Keep unrelated writes possible while quarantined.
      const dest=naiCredentialEndpoint(next.settings[key]);
      if(!dest)throw Error(INVALID_NAI_ENDPOINT);
      if(retained && naiCredentialEndpoint(cache.settings[key])?.origin!==dest.origin)
        throw Error("无法确认与旧凭据同一来源。请从账户管理添加新地址和凭据，或先明确清除旧凭据。");
    }
  }
  const file = storePath();
  // Supersede any queued/in-flight async write so it can never overwrite this
  // synchronous commit. Only clear dirty / in-flight flags after disk commit succeeds.
  storeWriteVersion += 1;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  rotateBackupsSync(file);
  atomicWriteFileSync(file, serializeStoreForDisk(next, new Set(replaceCredentials)));
  asyncWriteInFlight = false;
  for (const key of replaceCredentials) credentialVault.forget(key);
  cancelDeferredStoreFlush();
  lazyRecoveryIndexCache.clear();
  lazyRecoveryConvertedCache.clear();
  cache = next; // commit cache only after persistence succeeds
  commitImageSettings(next.settings);
}

export function getSettings(): AppSettings {
  ensureNaiAccountsLoaded();
  const settings = { ...normalizeNovelAiSettings(readStore().settings) };
  const selected=currentNaiAccount();
  const legacy=boundLegacyNaiAccount();
  if(legacy) { const {token:_token,...endpoints}=legacy; Object.assign(settings,endpoints); }
  if(selected) Object.assign(settings,{apiBaseUrl:selected.apiBaseUrl,imageBaseUrl:selected.imageBaseUrl,allowCustomEndpoint:selected.legacyConfiguration?.allowCustomEndpoint??(selected.method==='relay')});
  if(selected?.relayProtocol==='openai-images'){
    settings.imageProvider='openai-images';
    settings.compatibleImage={baseUrl:selected.apiBaseUrl,model:selected.relayModel!,size:'auto',responseFormat:'auto'};
    settings.imageApiKey=''; // Selected relay credentials are never exposed via settings IPC.
    settings.naiRelayImageAccount=true;
  } else if(selected?.method==='relay'&&selected.relayProtocol) {
    settings.imageProvider='novelai';
  }
  const stamp = imageSettingsStamp(readStore().settings);
  return { ...settings, naiPointsAccount:isLangbaiRelay(selected), naiAccountId:selected?.id, naiAccountRevision:naiAccountRevision(), credentialIssues: credentialVault.issues(), imageServiceRevision: selected?.relayProtocol?stamp.revision+':'+naiAccountRevision():stamp.revision, imageServiceVersion: stamp.version };
}

export function getSetting<K extends SettingKey>(key: K): AppSettings[K] {
  return getSettings()[key];
}

export function setSetting<K extends SettingKey>(key: K, value: AppSettings[K]): AppSettings[K] {
  if (String(key) === "allowCustomEndpointFallback") throw Error("该设置已移除。");
  if (key === "allowCustomEndpoint" && typeof value !== "boolean") throw Error("自定义接口授权必须是布尔值。");
  if (key === "mcpServerEnabled" && typeof value !== "boolean") throw new Error("Invalid MCP enabled setting");
  if (key === "mcpServerPort" && (typeof value !== "number" || !Number.isInteger(value) || value < 1024 || value > 65535)) throw new Error("Invalid MCP port");
  if (key === "mcpMaxAnlasPerCall" && (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100000)) throw new Error("Invalid MCP Anlas limit");
  if (key === "copyImageMetadata" && typeof value !== "boolean") throw new Error("Invalid image metadata copy setting");
  if (key === "closeToTray" && value !== null && typeof value !== "boolean") throw new Error("Invalid close-to-tray setting");
  if (key === "imageOutputFormat" && value !== "png" && value !== "webp") throw new Error("Invalid image output format");
  if(['apiBaseUrl','imageBaseUrl','allowCustomEndpoint'].includes(key) && (currentNaiAccount() || naiAccountsBusy())) throw Error('账户接口由所选账户绑定；操作期间不能修改。');
  if(key==='imageProvider'&&value!=='novelai'&&value!=='openai-images')throw Error(NOVELAI_ONLY_MESSAGE);
  if (key === "outputDir" && (typeof value !== "string" || !value.trim())) throw new Error("请选择图片保存目录，保存位置不可留空。");
  if ((PROTECTED_DIRECTORY_KEYS as readonly string[]).includes(key) && typeof value === "string") {
    assertSafeDataDirectory(value, installedAppDir());
  }
  const prevData = readStore();
  const data = { ...prevData }; // Failed persistence must not mutate the live settings cache.
  const replaceCredential = (SENSITIVE_SETTING_KEYS as readonly string[]).includes(key);
  data.settings = {
    ...data.settings,
    [key]: key === "updateSource" ? (value === "cnb" ? "cnb" : "github")
      : key === "enhanceCfg" ? normalizeEnhanceCfg(value)
      : key === "preciseStrengthPresets" ? normalizePreciseStrengthPresets(value)
      : key === "characterCardColumns" ? (value === 1 ? 1 : 2)
      : key === "pickerDirectories" ? normalizePickerDirectories(value)
      : key === "lastSeenReleaseVersion" ? normalizeStoredReleaseVersion(value)
      : key === "negativePromptPresets" ? normalizeNegativePromptPresets(value)
      : key === "customSizePresets" ? normalizeCustomSizePresets(value)
      : key === "automaticComparison" ? normalizeAutomaticComparison(value)
      : key === "uiTypography" ? normalizeTypography(value)
      : key === "agentUiPreferences" ? normalizeAgentUiPreferences(value)
      : key === "language" ? normalizeLanguage(value)
      : key === "completionSound" ? normalizeCompletionSound(value)
      : key === "openaiImageEdit" ? normalizeOpenAIImageEditSettings(value)
      : key === "inpaintEngine" ? (value === "openai" ? "openai" : "novelai") : value,
  };
  // High-frequency draft updates (every keystroke / slider tick / style switch)
  // and usageCount-only telemetry updates commit immediately to the in-memory
  // cache and coalesce disk fsync writes on a short debounce + app quit flush,
  // avoiding synchronous multi-MB JSON + fsyncSync stalls on the main thread.
  const deferFlush =
    !replaceCredential &&
    (ASYNC_DEFERRED_SETTING_KEYS.has(key) ||
      (key === "stylePromptPresets" &&
        isUsageCountOnlyStyleUpdate(prevData.settings.stylePromptPresets, data.settings.stylePromptPresets)));
  if (deferFlush) {
    cache = { ...data, settings: normalizeNovelAiSettings(data.settings) };
    scheduleDeferredStoreFlush();
    return cache.settings[key];
  }
  writeStore(data, replaceCredential ? [key] : []);
  return data.settings[key];
}

/** Commit endpoint, model and its independent credential together, never field-by-field. */
export function setCompatibleImageSettings(config: NonNullable<AppSettings["compatibleImage"]>, apiKey: string, provider: NonNullable<AppSettings["imageProvider"]>) {
  if(provider!=='novelai'&&provider!=='openai-images')throw Error(NOVELAI_ONLY_MESSAGE);
  const data = { ...readStore() };
  data.settings = { ...data.settings, compatibleImage: config, imageApiKey: apiKey, imageProvider: provider };
  writeStore(data, ["imageApiKey"]);
}

export function completeSetup() {
  setSetting("hasOnboarded", true);
  if (!getSettings().lastSeenReleaseVersion) {
    const current = normalizeStoredReleaseVersion(app.getVersion?.());
    if (current) setSetting("lastSeenReleaseVersion", current);
  }
}

export function getToken() {
  ensureNaiAccountsLoaded();
  const selected=currentNaiAccount(); if(selected) return selected.token;
  const legacy=boundLegacyNaiAccount();
  if(!legacy && !legacyNaiBindingAllowed())return undefined;
  const data=legacy??readStore().settings;
  if(!naiCredentialEndpoint(data.apiBaseUrl)||!naiCredentialEndpoint(data.imageBaseUrl))return undefined;
  return legacy?legacy.token:readStore().token;
}

export function setToken(token: string) {
  if(currentNaiAccount()) throw Error('请通过账户管理新增 Token；不会覆盖已选账户。');
  const data = { ...readStore(), token };
  if(token.trim() && (!naiCredentialEndpoint(data.settings.apiBaseUrl)||!naiCredentialEndpoint(data.settings.imageBaseUrl)))throw Error(INVALID_NAI_ENDPOINT);
  writeStore(data, ["token"]);
}

export function clearToken() {
  if(currentNaiAccount() || naiAccountsBusy()) throw Error('请先在账户管理切回原账户，且等待操作完成。');
  const data = { ...readStore() };
  delete data.token;
  delete data.account;
  writeStore(data, ["token"]);
}

export function getAccountSummary(): AccountSummary {
  ensureNaiAccountsLoaded();
  if(currentNaiAccount()) return getNaiAccountSummary();
  if(!legacyNaiBindingAllowed())return {hasToken:false};
  const data = readStore();
  return { hasToken: Boolean(data.token), ...(data.account ?? {}) };
}

export function setAccountSummary(account: Omit<AccountSummary, "hasToken">) {
  const selected=currentNaiAccount();
  if(selected){rememberNaiAccountSummary(selected,account);return;}
  if(!legacyNaiBindingAllowed()) return;
  const data = readStore();
  // V5 Opus allowance is live telemetry. Persisting its minute-by-minute value
  // would rewrite and fsync the entire history store on every poll. Keep only
  // stable account fields on disk; the live response is returned directly to
  // the renderer and refreshed again after startup.
  const { opusUsage: _usage, opusUsageUpdatedAt: _usageAt, ...stableAccount } = account;
  if (JSON.stringify(data.account ?? {}) === JSON.stringify(stableAccount)) return;
  data.account = stableAccount;
  writeStore(data);
}

export function addHistory(items: HistoryItem[]) {
  const data = readStore();
  // The selected history group is a view filter, not a save destination.
  // Callers that own a destination (for example a comic project) set groupId
  // explicitly on their history items.
  const prevHistory = data.history;
  const nextHistory = [...items, ...prevHistory];
  updatePrependHistoryCache(prevHistory, items, nextHistory);
  writeStore({ ...data, history: nextHistory });
}

function textToolHistoryKey(kind: "convert" | "reverse"): "convertHistory" | "reverseHistory" {
  return kind === "convert" ? "convertHistory" : "reverseHistory";
}

export function getTextToolHistory(kind: "convert" | "reverse"): TextToolHistoryItem[] {
  return readStore()[textToolHistoryKey(kind)];
}

export function addTextToolHistoryItem(kind: "convert" | "reverse", item: TextToolHistoryItem) {
  const data = readStore();
  const key = textToolHistoryKey(kind);
  data[key] = [item, ...data[key]];
  writeStore(data);
}

export function removeTextToolHistoryItem(kind: "convert" | "reverse", id: string) {
  const data = readStore();
  const key = textToolHistoryKey(kind);
  data[key] = data[key].filter((item) => item.id !== id);
  writeStore(data);
}

export function clearTextToolHistory(kind: "convert" | "reverse") {
  const data = readStore();
  data[textToolHistoryKey(kind)] = [];
  writeStore(data);
}

/** Reverse-only: drop a history record once its source image is gone. Unlike
 * pruneMissingHistoryItem, there's no "moved file" search — the source image
 * is an arbitrary user-picked path outside our managed output folders. */
export function pruneMissingReverseHistoryItem(id: string): boolean {
  const data = readStore();
  const item = data.reverseHistory.find((h) => h.id === id);
  if (!item || !item.sourceImagePath) return false;
  if (fileExists(item.sourceImagePath)) return false;
  data.reverseHistory = data.reverseHistory.filter((h) => h.id !== id);
  writeStore(data);
  return true;
}

export function fileExists(filePath: string): boolean {
  try {
    return fs.existsSync(filePath);
  } catch {
    return false;
  }
}

export type DirectoryEntryCache = Map<string, Set<string> | null>;

function normalizeDirectoryEntryName(name: string): string {
  return process.platform === "win32" ? name.toLowerCase() : name;
}

// History images normally share date/group folders. Reading each parent once
// avoids one synchronous exists/stat call per row while preserving the old
// existsSync fallback for exceptional unreadable directories.
export function fileExistsWithDirectoryCache(
  filePath: string,
  directoryCache: DirectoryEntryCache,
): boolean {
  const directory = path.dirname(filePath);
  const cacheKey = process.platform === "win32"
    ? path.resolve(directory).toLowerCase()
    : path.resolve(directory);
  if (!directoryCache.has(cacheKey)) {
    try {
      const names = fs.readdirSync(directory).map(normalizeDirectoryEntryName);
      directoryCache.set(cacheKey, new Set(names));
    } catch {
      directoryCache.set(cacheKey, null);
    }
  }
  const entries = directoryCache.get(cacheKey);
  return entries
    ? entries.has(normalizeDirectoryEntryName(path.basename(filePath)))
    : fileExists(filePath);
}

function isInside(parent: string, child: string): boolean {
  try {
    const rel = path.relative(path.resolve(parent), path.resolve(child));
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
  } catch {
    return false;
  }
}

function inferGroupIdFromPath(filePath: string, data: PersistedData): string | undefined {
  const outputDir = data.settings.outputDir?.trim();
  if (!outputDir || !isInside(outputDir, filePath)) return undefined;
  const relParts = path.relative(outputDir, filePath).split(path.sep).filter(Boolean);
  if (relParts.length < 3 || !/^\d{4}-\d{2}-\d{2}$/.test(relParts[0])) return undefined;

  const folderName = relParts[1];
  const folderKey = folderName.toLowerCase();
  const existing = data.historyGroups.find((group) => {
    const nameKey = group.name.trim().toLowerCase();
    const safeKey = sanitizeGroupFolderName(group.name).toLowerCase();
    return nameKey === folderKey || safeKey === folderKey;
  });
  if (existing) return existing.id;

  const created: HistoryGroup = {
    id: crypto.randomUUID(),
    name: folderName.replace(/_/g, " ").trim() || folderName,
    createdAt: new Date().toISOString(),
  };
  data.historyGroups = [...data.historyGroups, created];
  return created.id;
}

interface FileNameIndex {
  index: Map<string, string[]>;
  // True when the scan hit the 60k cap before finishing this root — a "not
  // found" result against a truncated index is NOT proof the file is gone,
  // just that we stopped looking before reaching it.
  truncated: boolean;
}

function buildFileNameIndex(root: string): FileNameIndex {
  const index = new Map<string, string[]>();
  if (!root || !fileExists(root)) return { index, truncated: false };
  const stack = [root];
  let scanned = 0;
  const maxScan = 60_000;
  let truncated = false;
  while (stack.length > 0) {
    if (scanned >= maxScan) {
      truncated = true;
      break;
    }
    const dir = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      // An unreadable subtree is not a completed search; do not prune records
      // merely because their files were hidden by an access or disk error.
      truncated = true;
      continue;
    }
    scanned += entries.length;
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        const key = entry.name.toLowerCase();
        const list = index.get(key);
        if (list) list.push(full);
        else index.set(key, [full]);
      }
    }
  }
  return { index, truncated };
}

// `inconclusive` covers every reason "not found" doesn't prove the file is
// gone: an unreachable root (e.g. an unplugged drive) or a scan that hit the
// file cap before finishing. Callers must not delete a record on an
// inconclusive result — only on a search that genuinely completed empty.
export function findMovedHistoryFile(
  item: HistoryItem,
  data: PersistedData,
  indexCache: Map<string, FileNameIndex>,
): { path: string | null; inconclusive: boolean } {
  if (!item.filePath) return { path: null, inconclusive: false };
  const fileName = path.basename(item.filePath).toLowerCase();
  const roots = [
    data.settings.outputDir && item.date ? path.join(data.settings.outputDir, item.date) : "",
    data.settings.outputDir,
  ].filter(Boolean);
  const uniqueRoots = Array.from(new Set(roots.map((root) => path.resolve(root))));
  let inconclusive = false;
  for (const root of uniqueRoots) {
    if (!fileExists(root)) {
      // Could mean "genuinely doesn't exist" or "drive/share is offline right
      // now" — we can't tell the two apart, so don't let this root's absence
      // count as evidence the file is gone.
      // A deleted date subfolder is normal once its final image is removed.
      // The subsequent complete output-root scan can still prove absence.
      if (root === path.resolve(data.settings.outputDir || root)) inconclusive = true;
      continue;
    }
    let entry = indexCache.get(root);
    if (!entry) {
      entry = buildFileNameIndex(root);
      indexCache.set(root, entry);
    }
    if (entry.truncated) inconclusive = true;
    const candidates = entry.index.get(fileName)?.filter((p) => fileExists(p)) ?? [];
    if (candidates.length > 0) {
      // Same basename can exist in more than one group (a user can rename two
      // different images to the same name). Prefer whichever candidate's own
      // folder maps to the group this record already belongs to, instead of
      // picking whatever the directory scan happened to visit first.
      const sameGroup = item.groupId
        ? candidates.find((p) => inferGroupIdFromPath(p, data) === item.groupId)
        : undefined;
      return { path: sameGroup ?? candidates[0], inconclusive: false };
    }
  }
  return { path: null, inconclusive };
}

// History is permanent now: records are never deleted because they are old.
// Instead the index mirrors real files. If an image was moved inside the output
// directory (for example from one group folder to another), the record follows
// that file and keeps its original createdAt/date. If it cannot be found, only
// the stale record is removed — and only when the search that failed to find
// it actually completed (see findMovedHistoryFile's `inconclusive`), so an
// offline drive or a huge library can't wipe the whole index in one pass.
let lastHistoryReconcileAt = 0;
const HISTORY_RECONCILE_INTERVAL_MS = 5 * 60_000;

export type MissingHistoryRecoveryResult = {
  status: "present" | "relinked" | "removed" | "unavailable";
  item?: HistoryItem;
};

function resolveMissingHistoryFile(
  item: HistoryItem,
  data: PersistedData,
  indexCache: Map<string, FileNameIndex>,
  convertedCache: ConvertedWebpDirectoryCache,
): MissingHistoryRecoveryResult {
  // A local conversion is stronger evidence than a same-basename image in an
  // unrelated group. Bad/ambiguous local evidence must not trigger that guess.
  const converted = findConvertedWebpCounterpart(item, convertedCache);
  if (converted.status === "match") {
    // This is only a container/extension change in the original folder. A
    // deliberate metadata-only group assignment must not be inferred away.
    return { status: "relinked", item: { ...item, filePath: converted.path, fileUrl: toLocalMediaUrl(converted.path, item.id) } };
  }
  if (converted.status === "unavailable") return { status: "unavailable", item };
  // No local counterpart: retain the established full-basename move behavior.
  const moved = findMovedHistoryFile(item, data, indexCache);
  if (moved.path) {
    return { status: "relinked", item: {
      ...item, filePath: moved.path, fileUrl: toLocalMediaUrl(moved.path, item.id),
      groupId: inferGroupIdFromPath(moved.path, data),
    } };
  }
  return moved.inconclusive
    ? { status: "unavailable", item }
    : { status: "removed" };
}

function reconcileHistoryFiles(force = false): void {
  const now = Date.now();
  // Renderer refreshes dates, groups and rows together. Without coalescing,
  // each read independently stats/scans the entire library three times.
  if (!force && now - lastHistoryReconcileAt < HISTORY_RECONCILE_INTERVAL_MS) return;
  lastHistoryReconcileAt = now;
  const data = readStore();
  if (data.history.length === 0) return;
  // If the output directory itself can't be reached at all, every item would
  // look "missing" for the same reason — skip reconciliation entirely rather
  // than risk mass-deleting a perfectly intact history because a removable/
  // network drive happens to be disconnected right now.
  const outputDir = data.settings.outputDir?.trim();
  if (outputDir && !fileExists(outputDir)) return;
  const indexCache = new Map<string, FileNameIndex>();
  const convertedCache: ConvertedWebpDirectoryCache = new Map();
  const directoryCache: DirectoryEntryCache = new Map();
  let changed = false;
  const next: HistoryItem[] = [];

  for (const item of data.history) {
    if (!item.filePath) {
      next.push(item);
      continue;
    }

    if (fileExistsWithDirectoryCache(item.filePath, directoryCache)) {
      // Group edits are metadata-only; the image stays in its original folder.
      // A present file must retain its saved assignment (including ungrouped),
      // otherwise refresh/restart undoes moves, renames and group deletion.
      // Infer a folder group only below when recovering an actually moved file.
      next.push(item);
      continue;
    }

    const recovered = resolveMissingHistoryFile(item, data, indexCache, convertedCache);
    if (recovered.status !== "relinked") {
      if (recovered.status === "unavailable") {
        next.push(item); // keep it — the search wasn't conclusive
      } else {
        changed = true; // genuinely not found anywhere reachable
      }
      continue;
    }

    next.push(recovered.item!);
    changed = true;
  }

  if (changed) {
    writeStore({ ...data, history: next });
  }
}

// Remove a single history record when its image file is gone from disk (called
// when the renderer fails to load a thumbnail/preview mid-session). Never
// deletes a file — only drops the record, and only after confirming the file is
// actually missing, so a transient decode error for a present file can't erase
// it. Returns true if a record was removed.
export function pruneMissingHistoryItem(id: string): boolean {
  const data = readStore();
  const item = data.history.find((h) => h.id === id);
  if (!item || !item.filePath) return false;
  return recoverMissingHistoryItem(id).status === "removed";
}

const LAZY_RECOVERY_INDEX_TTL_MS = 20_000;
let lazyRecoveryIndexCreatedAt = 0;
let lazyRecoveryOutputDir = "";
const lazyRecoveryIndexCache = new Map<string, FileNameIndex>();
const lazyRecoveryConvertedCache: ConvertedWebpDirectoryCache = new Map();

/** Detailed lazy-load recovery; a renderer can update only a changed URL. */
export function recoverMissingHistoryItem(id: string): MissingHistoryRecoveryResult {
  const data = readStore(), item = data.history.find(row => row.id === id);
  if (!item) return { status: "removed" };
  if (!item.filePath) return { status: "unavailable", item };
  if (fileExists(item.filePath)) return { status: "present", item: { ...item, fileUrl: toLocalMediaUrl(item.filePath, item.id) } };
  const now = Date.now();
  const outputDir = data.settings.outputDir ?? "";
  if (now - lazyRecoveryIndexCreatedAt > LAZY_RECOVERY_INDEX_TTL_MS || lazyRecoveryOutputDir !== outputDir) {
    lazyRecoveryIndexCache.clear();
    lazyRecoveryConvertedCache.clear();
    lazyRecoveryIndexCreatedAt = now;
    lazyRecoveryOutputDir = outputDir;
  }
  const usedCache = lazyRecoveryIndexCache.size > 0 || lazyRecoveryConvertedCache.size > 0;
  let result = resolveMissingHistoryFile(item, data, lazyRecoveryIndexCache, lazyRecoveryConvertedCache);
  // Stale caches may accelerate positive hits, but must NEVER authorize an
  // irreversible history removal: re-verify once with completely fresh scans
  // before committing a "removed" decision.
  if (result.status === "removed" && usedCache) {
    lazyRecoveryIndexCache.clear();
    lazyRecoveryConvertedCache.clear();
    lazyRecoveryIndexCreatedAt = Date.now();
    lazyRecoveryOutputDir = outputDir;
    if (fileExists(item.filePath)) {
      return { status: "present", item: { ...item, fileUrl: toLocalMediaUrl(item.filePath, item.id) } };
    }
    result = resolveMissingHistoryFile(item, data, lazyRecoveryIndexCache, lazyRecoveryConvertedCache);
  }
  if (result.status === "relinked") writeStore({ ...data, history: data.history.map(row => row.id === id ? result.item! : row) });
  else if (result.status === "removed") writeStore({ ...data, history: data.history.filter(row => row.id !== id) });
  return result;
}

export interface ConvertedWebpHistoryRestoreResult {
  restored: number;
  skipped: number;
  unavailable: number;
  backupsRead: number;
  backupErrors: number;
  checked: number;
  limited: boolean;
  items: HistoryItem[];
}

/**
 * Explicit index-only rescue from retained own-store snapshots. Never called
 * from startup/ordinary refresh: it must not resurrect intentionally removed
 * records without a user's recovery action. Settings/credentials and image
 * files are never restored from these snapshots.
 */
export function restoreConvertedWebpHistory(): ConvertedWebpHistoryRestoreResult {
  const result: ConvertedWebpHistoryRestoreResult = { restored: 0, skipped: 0, unavailable: 0, backupsRead: 0, backupErrors: 0, checked: 0, limited: false, items: [] };
  const data = readStore(), snapshots: unknown[][] = [];
  const maxBackupBytes = 64 * 1024 * 1024, maxRows = 20_000, maxRestore = 1_000;
  // Collect both arrays before a single write can rotate .bak or .bak2.
  for (const suffix of [".bak", ".bak2"]) {
    const file = storePath() + suffix;
    let fd: number | undefined;
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxBackupBytes) { result.backupErrors++; continue; }
      // Keep the size bound effective even if a file grows while being read.
      // Reject a replaced/symlinked/changing snapshot instead of merging it.
      const signature = (value: fs.Stats) => [value.dev, value.ino, value.size, value.mtimeMs, value.ctimeMs].join(":");
      const original = signature(stat);
      fd = fs.openSync(file, "r");
      if (signature(fs.fstatSync(fd)) !== original) throw new Error("History backup changed before read");
      const bytes = Buffer.alloc(stat.size);
      for (let offset = 0; offset < bytes.length;) {
        const read = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
        if (!read) throw new Error("History backup ended during read");
        offset += read;
      }
      const after = fs.lstatSync(file);
      if (!after.isFile() || after.isSymbolicLink() || signature(after) !== original || signature(fs.fstatSync(fd)) !== original) throw new Error("History backup changed during read");
      const raw = JSON.parse(bytes.toString("utf8")) as { history?: unknown };
      if (!raw || !Array.isArray(raw.history)) { result.backupErrors++; continue; }
      snapshots.push(raw.history); result.backupsRead++;
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") result.backupErrors++; }
    finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* only a read-only snapshot */ } } }
  }
  const ids = new Set(data.history.map(row => row.id));
  const key = (file: string) => process.platform === "win32" ? path.resolve(file).toLowerCase() : path.resolve(file);
  const paths = new Set(data.history.filter(row => typeof row.filePath === "string" && row.filePath).map(row => key(row.filePath)));
  const seen = new Set<string>(), convertedCache: ConvertedWebpDirectoryCache = new Map();
  outer: for (const rows of snapshots) for (const raw of rows) {
    if (result.checked >= maxRows || result.items.length >= maxRestore) { result.limited = true; break outer; }
    result.checked++;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) { result.skipped++; continue; }
    const row = raw as HistoryItem;
    if (typeof row.id !== "string" || !row.id || row.id.length > 256 || typeof row.filePath !== "string" || !path.isAbsolute(row.filePath) ||
        ![".png", ".jpg", ".jpeg"].includes(path.extname(row.filePath).toLowerCase()) || typeof row.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
      typeof row.createdAt !== "string" || !Number.isFinite(Date.parse(row.createdAt)) || typeof row.model !== "string" ||
      !row.params || typeof row.params !== "object" || Array.isArray(row.params)) { result.skipped++; continue; }
    if (ids.has(row.id) || seen.has(row.id) || paths.has(key(row.filePath))) { result.skipped++; continue; }
    // Newer snapshot wins even if its counterpart is not currently usable.
    seen.add(row.id);
    if (fileExists(row.filePath)) { result.skipped++; continue; }
    const converted = findConvertedWebpCounterpart(row, convertedCache);
    if (converted.status === "unavailable") { result.unavailable++; continue; }
    if (converted.status !== "match" || paths.has(key(converted.path))) { result.skipped++; continue; }
    const item = { ...row, filePath: converted.path, fileUrl: toLocalMediaUrl(converted.path, row.id) };
    result.items.push(item); ids.add(row.id); paths.add(key(row.filePath)); paths.add(key(converted.path));
  }
  if (result.items.length) {
    writeStore({ ...data, history: [...data.history, ...result.items] });
    result.restored = result.items.length;
    lastHistoryReconcileAt = 0;
  }
  return result;
}

export function getHistory(date?: string, groupId?: string, forceReconcile = false): HistoryItem[] {
  reconcileHistoryFiles(forceReconcile);
  const history = readStore().history;
  return history
    .filter((item) => {
      if (date && item.date !== date) return false;
      if (!groupId) return true;
      if (groupId === "__ungrouped") return !item.groupId;
      return item.groupId === groupId;
    })
    // Older releases persisted file:// URLs. Rebuild the renderer URL from the
    // authoritative path so existing libraries recover without migration or
    // touching the image files on disk.
    .map((item) => item.filePath
      ? { ...item, fileUrl: toLocalMediaUrl(item.filePath, item.id) }
      : item);
}

export function getHistoryDates(): string[] {
  reconcileHistoryFiles();
  return Array.from(new Set(readStore().history.map((item) => item.date))).sort().reverse();
}

/** Identity-only snapshot: no filesystem reconciliation or per-image stat calls. */
/** Generation-time snapshot: no reconciliation/stat or credential fields exposed. */
export function getFavoriteHistoryReferences(): Array<Pick<HistoryItem, "id"|"filePath"|"generatedAt"|"generatedAtSource"|"generatedImageSha256">> {
  return readStore().history.map(({id,filePath,generatedAt,generatedAtSource,generatedImageSha256}) =>
    ({id,filePath,generatedAt,generatedAtSource,generatedImageSha256}));
}

export function getHistoryReferenceItems(): Array<Pick<HistoryItem, "id" | "filePath">> {
  return readStore().history.map(({ id, filePath }) => ({ id, filePath }));
}

export function removeHistory(id: string): HistoryItem | null {
  const data = readStore();
  const found = data.history.find((item) => item.id === id) ?? null;
  data.history = data.history.filter((item) => item.id !== id);
  writeStore(data);
  return found;
}

/** One disk commit for a user-approved batch, preserving unselected rows. */
export function removeHistoryItems(ids: readonly string[]): void {
  const data = readStore(), selected = new Set(ids);
  writeStore({ ...data, history: data.history.filter(item => !selected.has(item.id)) });
}

export function updateHistoryItem(id: string, patch: Partial<HistoryItem>): HistoryItem | null {
  const data = {...readStore()};
  let updated: HistoryItem | null = null;
  data.history = data.history.map((item) => {
    if (item.id !== id) return item;
    updated = { ...item, ...patch };
    return updated;
  });
  if (updated) writeStore(data);
  return updated;
}

export function getHistoryGroups(): HistoryGroup[] {
  reconcileHistoryFiles();
  return readStore().historyGroups;
}

export function ensureHistoryGroup(name: string, preferredId?: string): HistoryGroup {
  const normalizedName = name.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "未命名漫画项目";
  const data = readStore();
  const preferred = preferredId ? data.historyGroups.find((group) => group.id === preferredId) : undefined;
  if (preferred) {
    if (preferred.name !== normalizedName) {
      const updated = { ...preferred, name: normalizedName };
      data.historyGroups = data.historyGroups.map((group) => (group.id === preferred.id ? updated : group));
      writeStore(data);
      return updated;
    }
    return preferred;
  }
  const existing = data.historyGroups.find((group) => group.name.toLowerCase() === normalizedName.toLowerCase());
  if (existing) return existing;
  const created = { id: crypto.randomUUID(), name: normalizedName, createdAt: new Date().toISOString() };
  data.historyGroups = [...data.historyGroups, created];
  writeStore(data);
  return created;
}

export function createHistoryGroup(name: string): HistoryGroup[] {
  const trimmed = name.trim();
  const data = readStore();
  if (!trimmed) return data.historyGroups;
  const exists = data.historyGroups.some((group) => group.name.toLowerCase() === trimmed.toLowerCase());
  if (!exists) {
    data.historyGroups = [
      ...data.historyGroups,
      { id: crypto.randomUUID(), name: trimmed, createdAt: new Date().toISOString() },
    ];
    writeStore(data);
  }
  return data.historyGroups;
}

export function renameHistoryGroup(id: string, name: string): HistoryGroup[] {
  const trimmed = name.trim();
  const data = readStore();
  if (trimmed) {
    data.historyGroups = data.historyGroups.map((group) =>
      group.id === id ? { ...group, name: trimmed } : group,
    );
    writeStore(data);
  }
  return data.historyGroups;
}

export function deleteHistoryGroup(id: string): HistoryGroup[] {
  const data = readStore();
  data.historyGroups = data.historyGroups.filter((group) => group.id !== id);
  // Items in the deleted group fall back to ungrouped (images are kept).
  data.history = data.history.map((item) => (item.groupId === id ? { ...item, groupId: undefined } : item));
  if (data.settings.activeHistoryGroupId === id) {
    data.settings = { ...data.settings, activeHistoryGroupId: "" };
  }
  if (data.settings.generationGroupId === id) {
    data.settings = { ...data.settings, generationGroupId: "" };
  }
  writeStore(data);
  return data.historyGroups;
}

type HistoryDiskMove = { id: string; filePath: string; from: string | null; to: string | null };
type GroupMoveResult = { ok: true } | { ok: false; message: string };
const staleGroupMove = (): GroupMoveResult => ({ ok: false, message: "所选作品或目标分组已变化，请刷新后重试。" });

/** UI, Agent and MCP share one main-process disk/index transaction. */
function moveHistoryFiles(data: PersistedData, moves: ReadonlyArray<HistoryDiskMove>): GroupMoveResult {
  const selected = new Map(moves.map(move => [move.id, move]));
  if (moves.some(move => pendingHistoryFileEdits.has(move.id))) {
    return { ok: false, message: "所选图片正在被重命名或删除，请稍后重试。" };
  }
  const groups = new Map(data.historyGroups.map(group => [group.id, group]));
  const byPath = new Map<string, HistoryItem[]>();
  const pathKey = (value: string) => normalizeDirectoryEntryName(path.resolve(value));
  for (const row of data.history) if (row.filePath) {
    const key = pathKey(row.filePath);
    const items = byPath.get(key);
    if (items) items.push(row); else byPath.set(key, [row]);
  }
  const plans = new Map<string, { source: string; folder: string; target?: string; removed?: boolean }>();
  const createdDirectories: string[] = [];
  try {
    const output = data.settings.outputDir;
    if (!output || !path.isAbsolute(output)) throw new Error("图片保存目录不可用。");
    const root = fs.realpathSync.native(output);
    // Walk each segment instead of allowing an intermediate symlink/junction.
    const checkedDirectories = new Set<string>([pathKey(root)]);
    function directory(relative: string, create: boolean) {
      let dir = root;
      for (const part of relative.split(path.sep).filter(Boolean)) {
        dir = path.join(dir, part);
        if (checkedDirectories.has(pathKey(dir))) continue;
        if (create && !fs.existsSync(dir)) {
          try { fs.mkdirSync(dir); createdDirectories.push(dir); }
          catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
        }
        const entry = fs.lstatSync(dir);
        if (!entry.isDirectory() || entry.isSymbolicLink() || pathKey(fs.realpathSync.native(dir)) !== pathKey(dir)) {
          throw new Error("图片分组不能通过链接目录移动。");
        }
        checkedDirectories.add(pathKey(dir));
      }
      return dir;
    }
    const rows = new Map(data.history.filter(row => selected.has(row.id)).map(row => [row.id, row]));
    if (rows.size !== selected.size || moves.length !== selected.size) return staleGroupMove();
    for (const move of moves) {
      const row = rows.get(move.id)!;
      if (row.filePath !== move.filePath || (row.groupId ?? null) !== move.from || (move.to && !groups.has(move.to))) return staleGroupMove();
    }
    for (const move of moves) {
      const row = rows.get(move.id)!;
      const group = move.to ? groups.get(move.to) : undefined;
      const folderName = group ? sanitizeGroupFolderName(group.name) : "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) throw new Error("图片缺少有效的历史日期。");
      const relative = path.relative(output, row.filePath);
      if (!relative || path.isAbsolute(relative) || relative === ".." || relative.startsWith(".." + path.sep)) {
        throw new Error("图片不在当前保存目录内，未移动。请先确认旧图片所在的保存目录。");
      }
      const source = path.join(directory(path.dirname(relative) === "." ? "" : path.dirname(relative), false), path.basename(relative));
      const entry = fs.lstatSync(source);
      if (!entry.isFile() || entry.isSymbolicLink()) throw new Error("图片不是可移动的普通文件。");
      const folder = path.join(root, row.date, folderName);
      if (pathKey(path.dirname(source)) === pathKey(folder)) continue;
      const key = pathKey(row.filePath);
      const aliases = byPath.get(key) ?? [];
      if (aliases.some(alias => selected.get(alias.id)?.to !== move.to || alias.date !== row.date)) {
        throw new Error("这张文件还被其他记录使用，请把关联记录一起移到同一分组。");
      }
      plans.set(key, { source, folder });
    }
    // A hard link stages the original bytes without copying on NTFS/APFS/ext4.
    // For other filesystems, exclusive copying retains the no-overwrite guarantee.
    function stage(source: string, target: string) {
      try { fs.linkSync(source, target); }
      catch (error) {
        if (!["EXDEV", "ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EPERM"].includes(String((error as NodeJS.ErrnoException).code))) throw error;
        fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
      }
    }
    for (const plan of plans.values()) {
      const dir = directory(path.relative(root, plan.folder), true);
      const ext = path.extname(plan.source), base = path.basename(plan.source, ext);
      for (let seq = 0; seq < 10_000; seq++) {
        const target = path.join(dir, base + (seq ? "_" + seq : "") + ext);
        try { stage(plan.source, target); plan.target = target; break; }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
      }
      if (!plan.target) throw new Error("目标分组中同名文件过多。");
    }
    for (const plan of plans.values()) { fs.unlinkSync(plan.source); plan.removed = true; }
    if (plans.size || moves.some(move => move.from !== move.to)) {
      writeStore({ ...data, history: data.history.map(item => {
        const move = selected.get(item.id);
        if (!move) return item;
        const target = plans.get(pathKey(item.filePath))?.target;
        const filePath = target ? path.join(output, path.relative(root, target)) : undefined;
        return { ...item, groupId: move.to ?? undefined,
          ...(filePath ? { filePath, fileUrl: toLocalMediaUrl(filePath, item.id) } : {}) };
      }) });
    }
    return { ok: true };
  } catch (error) {
    const recovery: string[] = [];
    for (const plan of [...plans.values()].reverse()) {
      if (!plan.target) continue;
      try {
        if (plan.removed) {
          try { fs.linkSync(plan.target, plan.source); }
          catch (linkError) {
            if ((linkError as NodeJS.ErrnoException).code === "EEXIST") throw linkError;
            fs.copyFileSync(plan.target, plan.source, fs.constants.COPYFILE_EXCL);
          }
        }
        fs.unlinkSync(plan.target);
      } catch { recovery.push(plan.target); }
    }
    for (const dir of createdDirectories.reverse()) try { fs.rmdirSync(dir); } catch { /* nonempty or inaccessible */ }
    if (recovery.length) return { ok: false, message: "移动未完成；未能回滚的文件副本保留在：" + recovery.slice(0, 5).join("、") };
    const code = (error as NodeJS.ErrnoException).code;
    return { ok: false, message: "没有移动图片：" + (code ? code : error instanceof Error ? error.message : String(error)) };
  }
}

/** Apply an MCP batch only if the preview's identities still match. */
export function applyMcpHistoryMoves(moves: ReadonlyArray<HistoryDiskMove>): boolean {
  if (!moves.length) return true;
  if (moves.length > 200) return false;
  const result = moveHistoryFiles(readStore(), moves);
  if (!result.ok) throw new Error(result.message);
  return true;
}

export function setHistoryGroup(id: string | string[], groupId?: string): GroupMoveResult {
  const data = readStore();
  const to = groupId && groupId !== "__ungrouped" ? groupId : null;
  const ids = Array.isArray(id) ? id : [id];
  const available = new Map(data.history.map(item => [item.id, item]));
  if (!ids.length || ids.length > 50_000 || (to && !data.historyGroups.some(group => group.id === to))
    || ids.some(value => typeof value !== "string" || !available.has(value))) return staleGroupMove();
  return moveHistoryFiles(data, [...new Set(ids)].map(value => {
    const row = available.get(value)!;
    return { id: row.id, filePath: row.filePath, from: row.groupId ?? null, to };
  }));
}
