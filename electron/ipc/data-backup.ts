import { AutomaticBackupRetry } from "./automatic-backup-retry";
import { normalizeEnhanceCfg } from "../../src/nai-enhance";
import { normalizePreciseStrengthPresets } from "../../src/precise-strength";
import { AUTO_BACKUP_STAGE, AUTO_BACKUP_TICKET } from "../../src/types";
import {isDeepStrictEqual as same} from 'node:util';
import {hasActiveImageJobs} from './job-registry';
import {preservedGenerationTime} from "./history-generation-time";
import { app, dialog, shell } from "electron";
import {exportImageSettings, readImageSettingsBackup} from "../../src/compatible-image-backup";
import {SENSITIVE_SETTING_KEYS} from "./credential-vault";
import {imageSettingsStamp} from "./image-settings-events";
import crypto, { randomUUID } from "node:crypto";
import {naiCredentialEndpoint,INVALID_NAI_ENDPOINT} from '../../src/nai-endpoint';
import {exportNaiAccountsBackup,prepareNaiAccountsBackupRestore} from './nai-accounts';
import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { BackupReader, MAX_ASSET_BYTES, MAX_JSON_BYTES, writeBackupZip, type AppendMember } from "./backup-zip";
import {decodePromptTemplateLibraryBackup,exportPromptTemplateLibraryBackup,getPromptTemplateLibrary,mergePromptTemplateLibraryBackup} from "./template-library";
import {DATA_BACKUP_CATEGORIES as CATEGORY_CONTRACT} from "../../src/data-backup-contract";
import {exportPortableProjects, inspectPortableProjects, restorePortableProjects, portableSummaries} from './portable-projects';
import type {
  AppSettings,
  DataBackupCategory,
  DataBackupCategorySummary,
  DataBackupExportRequest,
  DataBackupImportRequest,
  DataBackupImportResult,
  DataBackupInspectResult,
  DataBackupOperationResult,
  DataBackupStatus,
  HistoryGroup,
  HistoryItem,
  PositivePromptPreset,
  PromptChunk,
  ReferencePreset,
  StylePromptPreset,
  StylePromptPreviewImage,
  TextToolHistoryItem,
} from "../../src/types";
import type {
  AgentAttachment,
  AgentConversation,
  AgentMessage,
  AgentToolExecution,
  AgentWorkspaceData,
} from "../../src/agent/types";
import { DEFAULT_AUGMENT_OPTIONS, DEFAULT_I2I_PARAMS, DEFAULT_PARAMS } from "../../src/types";
import {
  defaultSettings,
  credentialIssues,
  readStore,
  writeStore,
  type PersistedData,
} from "./store";
import {
  ARTIST_FAVORITE_COLLECTIONS,
  loadArtistFavoriteLibrary,
  saveArtistFavoriteCollection,
} from "./artist-favorites";
import {
  listReferencePresets,
  saveReferencePreset,
} from "./reference-presets";
import {
  reconcileStylePromptPreviewImages,
  stylePromptPreviewDirectory,
} from "./style-preset-images";
import { toLocalMediaUrl } from "./local-media-protocol";
import { normalizeCharacterCaptions } from "../../src/character-presets";
import { normalizeNegativePromptPresets, type NegativePromptPreset } from "../../src/negative-prompt-library";
import { normalizeCustomSizePresets } from "../../src/custom-size-presets";
import { positivePromptPresetStorageId } from "../../src/positive-prompt-presets";
import {
  agentAttachmentsDirectory,
  mergeImportedAgentWorkspace,
  readAgentWorkspace,
} from "./agent-store";

const FORMAT = "langbai-novelai-studio-backup";
const FORMAT_VERSION = 1;
import {checkCardRecords,QUICK_BACKUP_KEY,QUICK_ENTRY,type CardRecord} from "../../src/quick-card-backup";
const ALL_CATEGORIES: DataBackupCategory[] = [...CATEGORY_CONTRACT];
const API_SETTING_KEYS: Array<keyof AppSettings> = [
  "imageProvider", "compatibleImage", "imageApiKey",
  "apiBaseUrl",
  "imageBaseUrl",
  "allowCustomEndpoint",
  "visionApiUrl",
  "visionApiKey",
  "visionApiModel",
  "visionSystemPrompt",
  "convertApiUrl",
  "convertApiKey",
  "convertApiModel",
  "convertSystemPrompt",
  "tagServerEnabled",
  "tagServerUrl",
  "tagServerApiKey",
  "tagServerType",
  "tagServerCommand",
  "tagServerArgs",
  "tagServerTool",
  "tagServerRelatedTool",
  "tagServerArtistTool",
  "mcpForCapsule",
  "mcpForReverse",
  "mcpForConvert",
  "agentApiProtocol",
  "agentApiBaseUrl",
  "agentApiKey",
  "agentApiModel",
  "savedAgentModels",
  "agentReasoningEffort",
  "agentProviderName",
  "agentContextWindow",
  "agentMaxOutputTokens",
  "agentAutoCompact",
  "agentAutoCompactThreshold",
  "agentVisionEnabled",
  "translateProvider",
  "baiduAppId",
  "baiduSecret",
  "translateAiApiUrl",
  "translateAiApiKey",
  "translateAiModel",
];
const PRESET_SETTING_KEYS: Array<keyof AppSettings> = [
  "promptTemplates",
  "stylePromptPresets",
  "stylePromptPresetGroups",
  "positivePromptPresets",
  "positivePromptPresetGroups",
  "negativePromptPresets",
  "promptChunks",
];
const DEVICE_PATH_KEYS: Array<keyof AppSettings> = ["outputDir", "onlineGalleryDownloadDir", "logDir", "backupDir", "pickerDirectories", "lastSeenReleaseVersion"];

type AssetReference = {
  asset: string;
  sha256: string;
  bytes: number;
  originalName: string;
};

type PortableHistoryItem = Omit<HistoryItem, "filePath" | "fileUrl"> & {
  filePath?: string;
  fileUrl?: string;
  asset?: AssetReference;
};

type PortableTextHistoryItem = TextToolHistoryItem & {
  sourceAsset?: AssetReference;
};

type PortableReferencePreset = Omit<ReferencePreset, "filePath" | "fileUrl"> & {
  asset?: AssetReference;
};

type PortableStylePreview = Omit<StylePromptPreviewImage, "filePath" | "fileUrl"> & {
  asset?: AssetReference;
};

type PortableStylePreset = Omit<StylePromptPreset, "previewImages"> & {
  previewImages: PortableStylePreview[];
};

type PortablePositivePromptPreset = Omit<PositivePromptPreset, "previewImages"> & {
  previewImages: PortableStylePreview[];
};

type PortableAgentAttachment = Omit<AgentAttachment, "filePath" | "fileUrl"> & {
  asset?: AssetReference;
};

type PortableAgentToolExecution = Omit<AgentToolExecution, "generatedImages"> & {
  generatedImages?: PortableAgentAttachment[];
};

type PortableAgentMessage = Omit<AgentMessage, "attachments" | "tools"> & {
  attachments: PortableAgentAttachment[];
  tools: PortableAgentToolExecution[];
};

type PortableAgentConversation = Omit<AgentConversation, "messages" | "draftAttachments"> & {
  messages: PortableAgentMessage[];
  draftAttachments: PortableAgentAttachment[];
};

type PortableAgentWorkspace = Omit<AgentWorkspaceData, "conversations"> & {
  conversations: PortableAgentConversation[];
};

type BackupManifest = {
  format: typeof FORMAT;
  version: typeof FORMAT_VERSION;
  createdAt: string;
  source: {
    platform: string;
    appVersion: string;
  };
  categories: DataBackupCategorySummary[];
};

function sanitizeCategories(categories: unknown): DataBackupCategory[] {
  if (!Array.isArray(categories)) return [...ALL_CATEGORIES];
  const selected = new Set(
    categories.filter((value): value is DataBackupCategory =>
      typeof value === "string" && ALL_CATEGORIES.includes(value as DataBackupCategory)),
  );
  return ALL_CATEGORIES.filter((category) => selected.has(category));
}

function sha256(bytes: Uint8Array) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

async function sha256File(filePath: string): Promise<string | null> {
  try {
    const digest = crypto.createHash("sha256");
    for await (const chunk of createReadStream(filePath)) digest.update(chunk);
    return digest.digest("hex");
  } catch {
    return null;
  }
}

function safeFileName(value: string, fallback = "image") {
  const parsed = path.parse(String(value ?? ""));
  const base = parsed.name
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 150) || fallback;
  const extension = /^\.[a-zA-Z0-9]{1,8}$/.test(parsed.ext) ? parsed.ext.toLowerCase() : ".png";
  return `${base}${extension}`;
}

function safeFolderName(value: string, fallback = "Imported") {
  return String(value ?? "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 80) || fallback;
}

async function uniqueDestination(directory: string, requested: string) {
  const safe = safeFileName(requested);
  const parsed = path.parse(safe);
  let candidate = path.join(directory, safe);
  let index = 1;
  while (true) {
    try {
      await fs.access(candidate);
      candidate = path.join(directory, `${parsed.name} (${index++})${parsed.ext}`);
    } catch {
      return { filePath: candidate, renamed: index > 1 };
    }
  }
}

async function atomicWrite(filePath: string, bytes: Uint8Array) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporary, bytes, { flag: "wx" });
  try {
    await fs.rename(temporary, filePath);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

function cloneJson<T>(value: T): T {
  if (value === undefined || value === null) return value;
  return JSON.parse(JSON.stringify(value)) as T;
}

function pickSettings(settings: AppSettings, keys: Array<keyof AppSettings>) {
  const result: Record<string, unknown> = {};
  for (const key of keys) result[key] = cloneJson(settings[key]);
  return result;
}

function portableConfiguration(settings: AppSettings) {
  const result = cloneJson(settings) as unknown as Record<string, unknown>;
  for (const key of [...API_SETTING_KEYS, ...PRESET_SETTING_KEYS, "pickerDirectories", "lastSeenReleaseVersion", "imageServiceRevision", "imageServiceVersion", "credentialIssues"]) delete result[key];
  return result;
}

async function addAsset(
  append: AppendMember,
  filePath: string | undefined,
  assetByHash: Map<string, AssetReference>,
  includeAssets: boolean,
): Promise<AssetReference | undefined> {
  if (!includeAssets || !filePath) return undefined;
  let bytes: Buffer;
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile() || stat.size <= 0) return undefined;
    if (stat.size > MAX_ASSET_BYTES) throw Error("单个备份资源超过 256 MiB，请检查图库或分开备份。");
    // Snapshot at most one member. Do not let a file growing during a read
    // allocate more than the configured member limit or commit partial bytes.
    const handle = await fs.open(filePath, "r");
    try {
      bytes = Buffer.allocUnsafe(stat.size);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) throw Error("备份时源文件发生变化，请稍后重试。");
        offset += bytesRead;
      }
      if ((await handle.stat()).size !== bytes.length) throw Error("备份时源文件发生变化，请稍后重试。");
    } finally {
      await handle.close();
    }
  } catch (error) {
    // Old history can reference a deleted file. Do not silently drop readable
    // assets on real I/O failures and then rotate away the last good backup.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  const digest = sha256(bytes);
  const existing = assetByHash.get(digest);
  if (existing) return existing;
  const extension = path.extname(filePath).toLowerCase();
  const safeExtension = /^\.[a-z0-9]{1,8}$/.test(extension) ? extension : ".bin";
  const reference: AssetReference = {
    asset: `assets/${digest}${safeExtension}`,
    sha256: digest,
    bytes: bytes.length,
    originalName: safeFileName(path.basename(filePath)),
  };
  // PNG/JPEG/WebP payloads are already compressed. Asking DEFLATE to process
  // hundreds of them again wastes CPU without a meaningful size reduction.
  await append(reference.asset, bytes);
  assetByHash.set(digest, reference);
  return reference;
}

// Quick-card images are regular hash-addressed backup assets, not two inline
// Base64 strings. Older inline-only manifests remain valid on import.
function packQuickCards(zip: JSZip, rows: CardRecord[], assets: Map<string,AssetReference>) {
  const manifest = rows.map(row => {
    if (!row.data.preciseReferences) return row;
    const refs = row.data.preciseReferences.map(({base64,previewUrl,...settings}) => {
      const bytes = Buffer.from(base64,'base64'), hash = sha256(bytes);
      const mime = previewUrl.slice(5, previewUrl.indexOf(';')).toLowerCase();
      let imageAsset = assets.get(hash);
      if (!imageAsset) {
        const ext = mime.slice(6);
        imageAsset = {asset:'assets/'+hash+'.'+ext,sha256:hash,bytes:bytes.length,originalName:'reference.'+ext};
        zip.file(imageAsset.asset,bytes,{compression:'STORE'});
        assets.set(hash,imageAsset);
      }
      return {...settings,mime,imageAsset};
    });
    return {...row,data:{...row.data,preciseReferences:refs}};
  });
  const json = JSON.stringify(manifest);
  if (Buffer.byteLength(json)>16*1024*1024) throw Error('快捷卡清单超出跨端备份上限，请分批导出。');
  return json;
}

async function unpackQuickCards(zip:BackupReader, raw:unknown) {
  if (!Array.isArray(raw) || raw.length>4096) throw Error('无效快捷卡清单');
  let budget = MAX_JSON_BYTES - Buffer.byteLength(JSON.stringify(raw));
  for (const row of raw) {
    const refs = row?.data?.preciseReferences;
    if (!Array.isArray(refs)) continue;
    if (refs.length>32) throw Error('快捷卡参考图过多');
    for (const ref of refs) {
      if (!ref?.imageAsset) continue; // legacy inline
      const {mime,imageAsset} = ref;
      if (!validAssetReference(imageAsset) || !imageAsset.asset.startsWith('assets/'+imageAsset.sha256+'.') ||
          !/^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(mime) || 'base64' in ref || 'previewUrl' in ref)
        throw Error('无效快捷卡资源引用');
      budget -= 8*Math.ceil(imageAsset.bytes/3);
      if (budget < 0) throw Error('快捷卡还原体积过大');
      const entry = await readAsset(zip,imageAsset);
      if (!entry || entry.bytes.length!==imageAsset.bytes) throw Error('快捷卡资源不完整');
      ref.base64=entry.bytes.toString('base64');
      ref.previewUrl='data:'+mime+';base64,'+ref.base64;
      delete ref.imageAsset; delete ref.mime;
    }
  }
  return checkCardRecords(raw);
}

async function portableAgentAttachment(
  attachment: AgentAttachment,
  append: AppendMember,
  assetByHash: Map<string, AssetReference>,
  includeAssets: boolean,
): Promise<PortableAgentAttachment> {
  const { filePath: _filePath, fileUrl: _fileUrl, ...metadata } = cloneJson(attachment);
  return {
    ...metadata,
    asset: attachment.unavailable ? undefined : await addAsset(append, attachment.filePath, assetByHash, includeAssets),
  };
}

async function portableAgentWorkspace(
  workspace: AgentWorkspaceData,
  append: AppendMember,
  assetByHash: Map<string, AssetReference>,
  includeAssets: boolean,
): Promise<PortableAgentWorkspace> {
  async function packAttachments(items: AgentAttachment[]) {
    const result: PortableAgentAttachment[] = [];
    for (const item of items) result.push(await portableAgentAttachment(item, append, assetByHash, includeAssets));
    return result;
  }
  const conversations: PortableAgentConversation[] = [];
  for (const conversation of workspace.conversations) {
    const messages: PortableAgentMessage[] = [];
    for (const message of conversation.messages) {
      const attachments = await packAttachments(message.attachments);
      const tools: PortableAgentToolExecution[] = [];
      for (const tool of message.tools) {
        tools.push({
          ...cloneJson(tool),
          ...(tool.generatedImages?.length
            ? {
                generatedImages: await packAttachments(tool.generatedImages),
              }
            : {}),
        });
      }
      messages.push({ ...cloneJson(message), attachments, tools });
    }
    conversations.push({
      ...cloneJson(conversation),
      // OpenCode session ids are private runtime handles backed by a separate
      // local database. Imported chats intentionally create a fresh session
      // and use the stored transcript as handoff context.
      runtimeSessionId: undefined,
      messages,
      draftAttachments: await packAttachments(conversation.draftAttachments),
      status: "idle",
    });
  }
  return {
    ...cloneJson(workspace),
    conversations,
  };
}

async function portableHistory(
  item: HistoryItem,
  append: AppendMember,
  assetByHash: Map<string, AssetReference>,
  includeAssets: boolean,
): Promise<PortableHistoryItem> {
  const { fileUrl: _fileUrl, ...stored } = cloneJson(item);
  return {
    ...stored,
    filePath: "",
    asset: await addAsset(append, item.filePath, assetByHash, includeAssets),
  };
}

async function portableFavorite(
  favorite: unknown,
  append: AppendMember,
  assetByHash: Map<string, AssetReference>,
  includeAssets: boolean,
) {
  const cloned = cloneJson(favorite) as Record<string, unknown>;
  const image = cloned?.image as HistoryItem | undefined;
  if (image?.filePath) cloned.image = await portableHistory(image, append, assetByHash, includeAssets);
  return cloned;
}

function normalizeArtistFavoriteForDesktop(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  const favorite = cloneJson(value) as Record<string, unknown>;
  const nested = favorite.recipe && typeof favorite.recipe === "object"
    ? favorite.recipe as Record<string, unknown>
    : undefined;
  if (nested) {
    for (const key of [
      "id",
      "pairId",
      "variant",
      "prompt",
      "basePrompt",
      "artistPrompt",
      "artists",
      "auxiliary",
      "mutations",
      "franchiseStyles",
    ]) {
      if (favorite[key] === undefined && nested[key] !== undefined) favorite[key] = nested[key];
    }
  }

  const id = typeof favorite.id === "string" ? favorite.id.trim() : "";
  if (!id) return null;
  const prompt = String(favorite.artistPrompt ?? favorite.prompt ?? "");
  const weights = new Map<string, number>();
  const pattern = /(-?\d+(?:\.\d+)?)\s*::\s*artist\s*:\s*([^,]+?)\s*::/gi;
  for (const match of prompt.matchAll(pattern)) {
    const name = String(match[2] ?? "").trim();
    const weight = Number(match[1]);
    if (name && Number.isFinite(weight)) weights.set(name.toLowerCase().replace(/\s+/g, "_"), weight);
  }
  favorite.artists = (Array.isArray(favorite.artists) ? favorite.artists : [])
    .map((entry) => {
      if (entry && typeof entry === "object") {
        const artist = entry as Record<string, unknown>;
        const name = typeof artist.name === "string" ? artist.name.trim() : "";
        if (!name) return null;
        const rawWeight = Number(artist.weight);
        return {
          name,
          weight: Number.isFinite(rawWeight)
            ? rawWeight
            : weights.get(name.toLowerCase().replace(/\s+/g, "_")) ?? 1,
        };
      }
      const name = String(entry ?? "").trim();
      if (!name) return null;
      return {
        name,
        weight: weights.get(name.toLowerCase().replace(/\s+/g, "_")) ?? 1,
      };
    })
    .filter(Boolean);
  favorite.id = id;
  favorite.pairId = typeof favorite.pairId === "string" && favorite.pairId.trim()
    ? favorite.pairId
    : id;
  favorite.variant = favorite.variant === "mutated" ? "mutated" : "plain";
  favorite.prompt = String(favorite.prompt ?? favorite.basePrompt ?? prompt);
  favorite.basePrompt = String(favorite.basePrompt ?? favorite.prompt);
  favorite.auxiliary = Array.isArray(favorite.auxiliary) ? favorite.auxiliary : [];
  favorite.mutations = Array.isArray(favorite.mutations) ? favorite.mutations : [];
  favorite.franchiseStyles = Array.isArray(favorite.franchiseStyles) ? favorite.franchiseStyles : [];
  favorite.sequence = Number.isFinite(Number(favorite.sequence)) ? Number(favorite.sequence) : 1;
  favorite.status = ["pending", "generating", "done", "failed"].includes(String(favorite.status))
    ? favorite.status
    : "done";
  favorite.generationSeed ??= favorite.seed;
  favorite.liked = true;
  delete favorite.saving;
  return favorite;
}

function summary(category: DataBackupCategory, items = 0, bytes = 0): DataBackupCategorySummary {
  return { category, items, bytes };
}

async function buildArchive(
  append: AppendMember,
  requestedCategories: DataBackupCategory[],
  workspaceData?: Record<string, string>,
  options: { includeAssets?: boolean; beforeImport?:boolean } = {},
): Promise<DataBackupCategorySummary[]> {
  const categories = sanitizeCategories(requestedCategories);
  const selected = new Set(categories);
  // Only stage manifests, bounded inline cards and nested portable projects.
  // File-backed images go directly to the outer writer, once per SHA-256.
  const zip = new JSZip();
  const data = readStore();
  const includeAssets = options.includeAssets !== false;
  const assetByHash = new Map<string, AssetReference>();
  const summaries: DataBackupCategorySummary[] = [];

  if (selected.has("configuration")) {
    const payload = portableConfiguration(data.settings);
    const generationParams = data.settings.lastGenerationState?.params ?? DEFAULT_PARAMS;
    zip.file("data/configuration.json", JSON.stringify(payload));
    zip.file("data/generation-params.json", JSON.stringify(generationParams));
    summaries.push(summary(
      "configuration",
      Object.keys(payload).length + Object.keys(generationParams).length,
    ));
  }

  if (selected.has("apiCredentials")) {
    const payload = {
      novelAiAccounts: exportNaiAccountsBackup(options.beforeImport===true),
      token: data.token ?? "",
      account: data.account ?? null,
      settings: { ...pickSettings(data.settings, API_SETTING_KEYS), ...exportImageSettings({...data.settings, credentialIssues: credentialIssues()}) },
    };
    zip.file("data/api-credentials.json", JSON.stringify(payload));
    summaries.push(summary("apiCredentials", API_SETTING_KEYS.length + (data.token ? 1 : 0)));
  }

  if (selected.has("agentWorkspace")) {
    const workspace = await portableAgentWorkspace(
      readAgentWorkspace(),
      append,
      assetByHash,
      includeAssets,
    );
    zip.file("data/agent-workspace.json", JSON.stringify(workspace));
    const attachments = workspace.conversations.flatMap((conversation) => [
      ...conversation.draftAttachments,
      ...conversation.messages.flatMap((message) => [
        ...message.attachments,
        ...message.tools.flatMap((tool) => tool.generatedImages ?? []),
      ]),
    ]);
    summaries.push(summary(
      "agentWorkspace",
      workspace.conversations.length
        + workspace.characters.length
        + workspace.personas.length
        + workspace.lorebooks.length
        + workspace.samplerPresets.length,
      attachments.reduce((total, attachment) => total + (attachment.asset?.bytes ?? 0), 0),
    ));
  }

  if (selected.has("imageHistory")) {
    const items: PortableHistoryItem[] = [];
    for (const item of data.history) {
      items.push(await portableHistory(item, append, assetByHash, includeAssets));
    }
    zip.file("data/image-history.json", JSON.stringify({ groups: data.historyGroups, items }));
    summaries.push(summary(
      "imageHistory",
      items.length,
      items.reduce((total, item) => total + (item.asset?.bytes ?? 0), 0),
    ));
  }

  if (selected.has("textHistory")) {
    const reverse: PortableTextHistoryItem[] = [];
    for (const item of data.reverseHistory) {
      reverse.push({
        ...cloneJson(item),
        sourceImagePath: item.sourceImagePath ? "" : undefined,
        sourceAsset: await addAsset(append, item.sourceImagePath, assetByHash, includeAssets),
      });
    }
    const payload = { convert: data.convertHistory, reverse };
    zip.file("data/text-history.json", JSON.stringify(payload));
    summaries.push(summary("textHistory", data.convertHistory.length + reverse.length));
  }

  if (selected.has("artistLibrary")) {
    const library = await loadArtistFavoriteLibrary(app.getPath("userData"));
    const collections: Record<string, unknown[]> = {};
    for (const collection of ARTIST_FAVORITE_COLLECTIONS) {
      collections[collection] = [];
      for (const favorite of library.collections[collection]) {
        collections[collection].push(await portableFavorite(favorite, append, assetByHash, includeAssets));
      }
    }
    zip.file("data/artist-library.json", JSON.stringify({ ...library, collections }));
    summaries.push(summary(
      "artistLibrary",
      Object.values(collections).reduce((total, items) => total + items.length, 0),
    ));
  }

  if (selected.has("referencePresets")) {
    const library = await listReferencePresets(app.getPath("userData"));
    const presets: PortableReferencePreset[] = [];
    for (const preset of library.presets) {
      const { filePath: _filePath, fileUrl: _fileUrl, ...stored } = cloneJson(preset);
      presets.push({
        ...stored,
        asset: await addAsset(append, preset.filePath, assetByHash, includeAssets),
      });
    }
    zip.file("data/reference-presets.json", JSON.stringify({ groups: library.groups, presets }));
    summaries.push(summary(
      "referencePresets",
      presets.length,
      presets.reduce((total, preset) => total + (preset.asset?.bytes ?? 0), 0),
    ));
  }

  if (selected.has("promptPresets")) {
    let cardCount=0;const cardJson=workspaceData?.[QUICK_BACKUP_KEY];
    if(cardJson){if(Buffer.byteLength(cardJson)>MAX_JSON_BYTES)throw Error("快捷卡备份过大");const rows=checkCardRecords(JSON.parse(cardJson));const included=options.includeAssets===false?rows.filter(r=>!r.label.sections.includes('precise')):rows;cardCount=included.length;zip.file(QUICK_ENTRY,packQuickCards(zip,included,assetByHash));}
    const styles: PortableStylePreset[] = [];
    for (const preset of data.settings.stylePromptPresets ?? []) {
      const previewImages: PortableStylePreview[] = [];
      for (const preview of preset.previewImages ?? []) {
        const { filePath: _filePath, fileUrl: _fileUrl, ...stored } = cloneJson(preview);
        previewImages.push({
          ...stored,
          asset: await addAsset(append, preview.filePath, assetByHash, includeAssets),
        });
      }
      const { previewImages: _previews, ...storedPreset } = cloneJson(preset);
      styles.push({ ...storedPreset, previewImages });
    }
    const positivePrompts: PortablePositivePromptPreset[] = [];
    for (const preset of data.settings.positivePromptPresets ?? []) {
      const previewImages: PortableStylePreview[] = [];
      for (const preview of preset.previewImages ?? []) {
        const { filePath: _filePath, fileUrl: _fileUrl, ...stored } = cloneJson(preview);
        previewImages.push({
          ...stored,
          asset: await addAsset(append, preview.filePath, assetByHash, includeAssets),
        });
      }
      const { previewImages: _previews, ...storedPreset } = cloneJson(preset);
      positivePrompts.push({ ...storedPreset, previewImages });
    }
    const negativePrompts: NegativePromptPreset[] = Array.isArray(data.settings.negativePromptPresets)
      ? normalizeNegativePromptPresets(data.settings.negativePromptPresets)
      : [];
    const payload = {
      promptTemplates: data.settings.promptTemplates ?? [],
      stylePromptPresetGroups: data.settings.stylePromptPresetGroups ?? [],
      stylePromptPresets: styles,
      positivePromptPresetGroups: data.settings.positivePromptPresetGroups ?? [],
      positivePromptPresets: positivePrompts,
      negativePromptPresets: negativePrompts,
      promptChunks: data.settings.promptChunks ?? [],
    };
    zip.file("data/prompt-presets.json", JSON.stringify(payload));
    const templateLibrary=exportPromptTemplateLibraryBackup();
    if(templateLibrary)zip.file("data/prompt-template-library.json",templateLibrary);
    summaries.push(summary(
      "promptPresets",
      cardCount + payload.promptTemplates.length + styles.length + positivePrompts.length + negativePrompts.length + payload.promptChunks.length,
    ));
  }

  if (selected.has("workspaceData")) {
    const owned = Object.fromEntries(
      Object.entries(workspaceData ?? {}).filter(([key, value]) =>
        key.startsWith("langbai.") && typeof value === "string"),
    );
    zip.file("data/workspace.json", JSON.stringify(owned));
    // Mobile-only preferences are preserved as passive data, never applied to
    // Electron settings. This allows Android -> desktop -> iOS round trips.
    const mobileStatePath = path.join(app.getPath("userData"), "backup-mobile-state.json");
    try {
      const stat = await fs.stat(mobileStatePath);
      if (stat.size > MAX_JSON_BYTES) throw new Error("Mobile workspace is too large");
      const mobileState = JSON.parse(await fs.readFile(mobileStatePath, "utf8"));
      if (mobileState && typeof mobileState === "object" && !Array.isArray(mobileState)) {
        zip.file("data/mobile-state.json", JSON.stringify(mobileState));
      }
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    summaries.push(summary("workspaceData", Object.keys(owned).length));
  }

  if (includeAssets) {
    await exportPortableProjects(app.getPath('userData'), zip, selected);
    summaries.push(...await portableSummaries(zip));
  }
  const manifest: BackupManifest = {
    format: FORMAT,
    version: FORMAT_VERSION,
    createdAt: new Date().toISOString(),
    source: {
      platform: process.platform,
      appVersion: app.getVersion(),
    },
    categories: summaries,
  };
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));
  for (const entry of Object.values(zip.files)) {
    if (!entry.dir) await append(entry.name, await entry.async("nodebuffer"));
  }
  return summaries;
}

function configuredBackupDirectory(settings = readStore().settings) {
  const configured = String(settings.backupDir ?? "").trim();
  return configured ? path.resolve(configured) : path.join(app.getPath("userData"), "backups");
}

function stampForFile(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, "-");
}

async function saveArchive(
  filePath: string,
  categories: DataBackupCategory[],
  workspaceData?: Record<string, string>,
  options: { includeAssets?: boolean; beforeImport?: boolean } = {},
) {
  const summaries = await writeBackupZip(filePath, append => buildArchive(append, categories, workspaceData, options));
  return { ok: true, message: "备份已创建。", path: filePath, categories: summaries } satisfies DataBackupOperationResult;
}

async function createInternalBackup(
  prefix: "auto" | "before-import" | "manual",
  workspaceData?: Record<string, string>,
  categories = ALL_CATEGORIES,
  options: { includeAssets?: boolean } = {},
) {
  const directory = configuredBackupDirectory();
  return saveArchive(
    path.join(directory, prefix + "-" + stampForFile() + ".naisbackup"),
    categories, workspaceData, { ...options, beforeImport: prefix === "before-import" },
  );
}

export async function exportDataBackup(
  request: DataBackupExportRequest,
): Promise<DataBackupOperationResult> {
  const categories = sanitizeCategories(request.categories);
  if (!categories.length) return { ok: false, message: "请至少选择一类数据。" };
  if (request.destination === "automatic") {
    return createInternalBackup("auto", request.workspaceData, categories);
  }
  if (request.destination === "internal") {
    return createInternalBackup("manual", request.workspaceData, categories);
  }
  const result = await dialog.showSaveDialog({
    title: "导出 Langbai Studio 数据",
    defaultPath: path.join(
      app.getPath("documents"),
      `Langbai-Studio-${stampForFile()}.naisbackup`,
    ),
    filters: [{ name: "Langbai Studio 备份", extensions: ["naisbackup"] }],
  });
  if (result.canceled || !result.filePath) {
    return { ok: false, cancelled: true, message: "已取消导出。" };
  }
  try {
    return await saveArchive(result.filePath, categories, request.workspaceData);
  } catch (error: any) {
    return { ok: false, message: `导出失败：${error?.message ?? String(error)}` };
  }
}

async function loadArchive(filePath: string) {
  const stat = await fs.stat(filePath);
  if (!stat.isFile() || stat.size <= 0) throw new Error("备份文件为空。");
  const zip = await BackupReader.open(filePath);
  try {
    const manifest = await readJsonEntry<BackupManifest | null>(zip, "manifest.json", null);
    if (!manifest) throw new Error("缺少备份清单。");
    if (manifest.format !== FORMAT || manifest.version !== FORMAT_VERSION) {
      throw new Error("备份格式或版本不受支持。");
    }
    return { zip, manifest };
  } catch (error) {
    await zip.close();
    throw error;
  }
}

async function readJsonEntry<T>(zip: BackupReader, entryName: string, fallback: T): Promise<T> {
  const entry = zip.file(entryName);
  if (!entry) return fallback;
  const text = await entry.async("string");
  if (Buffer.byteLength(text) > MAX_JSON_BYTES) throw new Error(`${entryName} 过大。`);
  return JSON.parse(text) as T;
}

export async function inspectDataBackup(): Promise<DataBackupInspectResult> {
  const result = await dialog.showOpenDialog({
    title: "选择 Langbai Studio 备份",
    properties: ["openFile"],
    filters: [
      { name: "Langbai Studio 备份", extensions: ["naisbackup", "zip"] },
    ],
  });
  if (result.canceled || !result.filePaths[0]) {
    return { ok: false, cancelled: true, categories: [], message: "已取消导入。" };
  }
  return inspectDataBackupFile(result.filePaths[0]);
}

/** Trusted local caller; model-facing access must resolve an app-owned backup ID first. */
export async function inspectDataBackupFile(filePath: string): Promise<DataBackupInspectResult> {
  let archive: Awaited<ReturnType<typeof loadArchive>> | undefined;
  try {
    archive = await loadArchive(filePath);
    const { manifest, zip } = archive;
    // Discover native payload even in old archives whose manifest hid it under legacy categories.
    const native=await portableSummaries(zip);
    const categories=(Array.isArray(manifest.categories)?manifest.categories:[])
      .filter(item=>ALL_CATEGORIES.includes(item.category)&&!['tavernAgent','styleLab'].includes(item.category));
    categories.push(...native);
    return {
      ok: true,
      path: filePath,
      formatVersion: manifest.version,
      createdAt: manifest.createdAt,
      sourcePlatform: manifest.source?.platform,
      appVersion: manifest.source?.appVersion,
      categories,
      requiresConfigurationConfirmation: categories.some((item) =>
        item.category === "configuration" || item.category === "apiCredentials"),
    };
  } catch (error: any) {
    return { ok: false, categories: [], message: `无法读取备份：${error?.message ?? String(error)}` };
  } finally {
    await archive?.zip.close();
  }
}

function validAssetReference(value: unknown): value is AssetReference {
  if (!value || typeof value !== "object") return false;
  const ref = value as Partial<AssetReference>;
  return typeof ref.asset === "string"
    && /^assets\/[a-f0-9]{64}\.[a-z0-9]{1,8}$/.test(ref.asset)
    && !ref.asset.includes("..")
    && typeof ref.sha256 === "string"
    && /^[a-f0-9]{64}$/.test(ref.sha256)
    && Number.isFinite(ref.bytes)
    && Number(ref.bytes) > 0
    && Number(ref.bytes) <= MAX_ASSET_BYTES;
}

async function readAsset(zip: BackupReader, value: unknown) {
  if (!validAssetReference(value)) return null;
  const entry = zip.file(value.asset);
  if (!entry) return null;
  const bytes = await entry.async("nodebuffer");
  if (!bytes.length || bytes.length > MAX_ASSET_BYTES || sha256(bytes) !== value.sha256) {
    throw new Error(`资源校验失败：${value.originalName || value.asset}`);
  }
  return { bytes, reference: value };
}

async function restoreAgentAttachment(
  zip: BackupReader,
  raw: PortableAgentAttachment,
  restoredByHash: Map<string, { filePath: string; fileUrl: string }>,
  counters: { count: number; skipped: number; renamed: number },
): Promise<AgentAttachment | null> {
  const asset = await readAsset(zip, raw.asset);
  if (!asset) {
    counters.skipped += 1;
    return null;
  }
  let restored = restoredByHash.get(asset.reference.sha256);
  if (!restored) {
    const directory = path.join(agentAttachmentsDirectory(), "restored");
    await fs.mkdir(directory, { recursive: true });
    const extension = /^\.[a-z0-9]{1,8}$/i.test(path.extname(asset.reference.originalName))
      ? path.extname(asset.reference.originalName).toLowerCase()
      : ".bin";
    let filePath = path.join(directory, `${asset.reference.sha256}${extension}`);
    const existingHash = await sha256File(filePath);
    if (existingHash !== asset.reference.sha256) {
      if (existingHash) {
        const destination = await uniqueDestination(directory, `${asset.reference.sha256}${extension}`);
        filePath = destination.filePath;
        if (destination.renamed) counters.renamed += 1;
      } else {
        await fs.rm(filePath, { force: true }).catch(() => undefined);
      }
      await atomicWrite(filePath, asset.bytes);
      counters.count += 1;
    }
    restored = {
      filePath,
      fileUrl: toLocalMediaUrl(filePath),
    };
    restoredByHash.set(asset.reference.sha256, restored);
  }
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : randomUUID(),
    name: safeFileName(raw.name || asset.reference.originalName, "attachment"),
    mime: typeof raw.mime === "string" ? raw.mime : "application/octet-stream",
    size: asset.bytes.length,
    kind: ["image", "document", "text", "other"].includes(String(raw.kind))
      ? raw.kind
      : "other",
    filePath: restored.filePath,
    fileUrl: restored.fileUrl,
    ...(Number.isFinite(Number(raw.width)) ? { width: Math.max(1, Math.trunc(Number(raw.width))) } : {}),
    ...(Number.isFinite(Number(raw.height)) ? { height: Math.max(1, Math.trunc(Number(raw.height))) } : {}),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
  };
}

async function restoreAgentWorkspace(
  zip: BackupReader,
  raw: PortableAgentWorkspace,
  counters: { count: number; skipped: number; renamed: number },
) {
  const restoredByHash = new Map<string, { filePath: string; fileUrl: string }>();
  async function restoreAttachments(items: PortableAgentAttachment[]) {
    const result: AgentAttachment[] = [];
    for (const item of items) {
      const attachment = await restoreAgentAttachment(zip, item, restoredByHash, counters);
      if (attachment) result.push(attachment);
    }
    return result;
  }
  const conversations: AgentConversation[] = [];
  for (const portableConversation of Array.isArray(raw?.conversations) ? raw.conversations : []) {
    if (!portableConversation || typeof portableConversation.id !== "string") continue;
    const messages: AgentMessage[] = [];
    for (const portableMessage of Array.isArray(portableConversation.messages) ? portableConversation.messages : []) {
      if (!portableMessage || typeof portableMessage.id !== "string") continue;
      const attachments = await restoreAttachments(portableMessage.attachments ?? []);
      const tools: AgentToolExecution[] = [];
      for (const portableTool of Array.isArray(portableMessage.tools) ? portableMessage.tools : []) {
        const generatedImages = await restoreAttachments(portableTool.generatedImages ?? []);
        const { generatedImages: _portableImages, ...tool } = cloneJson(portableTool);
        tools.push({
          ...tool,
          ...(generatedImages.length ? { generatedImages } : {}),
        } as AgentToolExecution);
      }
      const { attachments: _portableAttachments, tools: _portableTools, ...message } = cloneJson(portableMessage);
      messages.push({ ...message, attachments, tools } as AgentMessage);
    }
    const draftAttachments = await restoreAttachments(portableConversation.draftAttachments ?? []);
    const {
      messages: _portableMessages,
      draftAttachments: _portableDrafts,
      runtimeSessionId: _runtimeSessionId,
      ...conversation
    } = cloneJson(portableConversation);
    conversations.push({
      ...conversation,
      messages,
      draftAttachments,
      status: "idle",
    } as AgentConversation);
  }
  const incoming: AgentWorkspaceData = {
    ...cloneJson(raw),
    conversations,
    skills: Array.isArray(raw?.skills) ? cloneJson(raw.skills) : [],
    memories: Array.isArray(raw?.memories) ? cloneJson(raw.memories) : [],
  } as AgentWorkspaceData;
  const merged = mergeImportedAgentWorkspace(incoming);
  counters.count += merged.imported;
  counters.skipped += merged.skipped;
  counters.renamed += merged.renamed;
}

async function historyHashIndex(items: HistoryItem[]) {
  const index = new Map<string, HistoryItem[]>();
  for (const item of items) {
    const digest = await sha256File(item.filePath);
    if (digest) index.set(digest, [...(index.get(digest) ?? []), item]);
  }
  return index;
}

function mergeGroups(existing: HistoryGroup[], incoming: HistoryGroup[]) {
  const groups = [...existing];
  const byId = new Map(groups.map((group) => [group.id, group]));
  const byName = new Map(groups.map((group) => [group.name.trim().toLocaleLowerCase(), group]));
  const idMap = new Map<string, string>();
  for (const raw of incoming) {
    if (!raw || typeof raw.name !== "string" || !raw.name.trim()) continue;
    const name = raw.name.trim().slice(0, 120);
    const matched = byName.get(name.toLocaleLowerCase());
    if (matched) {
      idMap.set(raw.id, matched.id);
      continue;
    }
    let id = typeof raw.id === "string" && raw.id && !byId.has(raw.id) ? raw.id : randomUUID();
    if (byId.has(id)) id = randomUUID();
    const group: HistoryGroup = {
      id,
      name,
      createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
    };
    groups.push(group);
    byId.set(id, group);
    byName.set(name.toLocaleLowerCase(), group);
    idMap.set(raw.id, id);
  }
  return { groups, idMap };
}

function dateFolder(value: unknown) {
  const date = String(value ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date
    : new Date().toISOString().slice(0, 10);
}

function safeHistoryShape(raw: PortableHistoryItem): Omit<HistoryItem, "id" | "filePath" | "fileUrl" | "groupId"> {
  return {
    ...preservedGenerationTime(raw),
    date: dateFolder(raw.date),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
    params: raw.params && typeof raw.params === "object" ? raw.params : cloneJson(DEFAULT_PARAMS),
    actualSeed: Number.isFinite(Number(raw.actualSeed)) ? Number(raw.actualSeed) : 0,
    model: String(raw.model ?? "unknown"),
    width: Math.max(0, Math.trunc(Number(raw.width) || 0)),
    height: Math.max(0, Math.trunc(Number(raw.height) || 0)),
    feature: typeof raw.feature === "string" ? raw.feature : undefined,
    comicProjectId: typeof raw.comicProjectId === "string" ? raw.comicProjectId : undefined,
    comicPanelNo: Number.isFinite(Number(raw.comicPanelNo)) ? Number(raw.comicPanelNo) : undefined,
  };
}

function canonicalHistoryValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalHistoryValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, canonicalHistoryValue(item)]));
  }
  return value;
}

function sameHistoryRecord(item: HistoryItem, raw: PortableHistoryItem, groupId?: string) {
  // Asset de-duplication must not discard distinct generation metadata. Local
  // IDs and paths may change during import and are not a record's identity.
  const existing = { ...safeHistoryShape(item), groupId };
  const incoming = { ...safeHistoryShape(raw), groupId };
  if (item.groupId !== groupId) return false;
  // Old archives omitted these fields. Ignore only absent values, not supplied
  // timestamps, so a second import does not acquire a new "now" identity.
  if (typeof raw.createdAt !== "string") {
    delete (existing as Partial<typeof existing>).createdAt;
    delete (incoming as Partial<typeof incoming>).createdAt;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(raw.date ?? ""))) {
    delete (existing as Partial<typeof existing>).date;
    delete (incoming as Partial<typeof incoming>).date;
  }
  return JSON.stringify(canonicalHistoryValue(existing)) === JSON.stringify(canonicalHistoryValue(incoming));
}

async function restoreHistoryItem(
  zip: BackupReader,
  raw: PortableHistoryItem,
  state: {
    store: PersistedData;
    outputDir: string;
    groupIdMap: Map<string, string>;
    historyByHash: Map<string, HistoryItem[]>;
    historyBySourceId: Map<string, HistoryItem>;
    importedIds: Set<string>;
    imported: { count: number; skipped: number; renamed: number };
  },
) {
  const asset = await readAsset(zip, raw.asset);
  if (!asset) {
    state.imported.skipped += 1;
    return null;
  }
  const groupId = raw.groupId ? state.groupIdMap.get(raw.groupId) : undefined;
  const matchingAssets = state.historyByHash.get(asset.reference.sha256) ?? [];
  const duplicate = matchingAssets.find((item) => sameHistoryRecord(item, raw, groupId));
  if (duplicate) {
    state.imported.skipped += 1;
    if (typeof raw.id === "string") state.historyBySourceId.set(raw.id, duplicate);
    return duplicate;
  }
  const group = groupId ? state.store.historyGroups.find((item) => item.id === groupId) : undefined;
  const folder = group
    ? path.join(state.outputDir, dateFolder(raw.date), safeFolderName(group.name, "group"))
    : path.join(state.outputDir, dateFolder(raw.date));
  await fs.mkdir(folder, { recursive: true });
  const destination = await uniqueDestination(folder, asset.reference.originalName);
  await atomicWrite(destination.filePath, asset.bytes);
  if (destination.renamed) state.imported.renamed += 1;
  let id = typeof raw.id === "string" && raw.id && !state.importedIds.has(raw.id)
    ? raw.id
    : randomUUID();
  if (state.importedIds.has(id)) id = randomUUID();
  state.importedIds.add(id);
  const item: HistoryItem = {
    id,
    filePath: destination.filePath,
    fileUrl: toLocalMediaUrl(destination.filePath),
    groupId,
    ...safeHistoryShape(raw),
  };
  state.store.history.push(item);
  state.historyByHash.set(asset.reference.sha256, [...matchingAssets, item]);
  if (typeof raw.id === "string") state.historyBySourceId.set(raw.id, item);
  state.imported.count += 1;
  return item;
}

function uniqueLabel(existing: Set<string>, requested: string) {
  const base = String(requested ?? "").trim().slice(0, 120) || "Imported";
  let candidate = base;
  let index = 1;
  while (existing.has(candidate.toLocaleLowerCase())) candidate = `${base} (${index++})`;
  existing.add(candidate.toLocaleLowerCase());
  return { value: candidate, renamed: candidate !== base };
}

function uniqueBoundedLabel(existing: Set<string>, requested: string, maxLength: number) {
  const base = String(requested ?? "").trim().slice(0, maxLength) || "Imported";
  let candidate = base;
  let index = 1;
  while (existing.has(candidate.toLocaleLowerCase())) {
    const suffix = ` (${index++})`;
    candidate = `${base.slice(0, Math.max(1, maxLength - suffix.length)).trimEnd() || "Imported"}${suffix}`;
  }
  existing.add(candidate.toLocaleLowerCase());
  return { value: candidate, renamed: candidate !== base };
}

function textHistoryIdentity(item: TextToolHistoryItem) {
  return [item.createdAt, item.mode, item.input, item.result].join("\u241f");
}

async function restoreTextHistory(
  zip: BackupReader,
  payload: { convert?: TextToolHistoryItem[]; reverse?: PortableTextHistoryItem[] },
  store: PersistedData,
  outputDir: string,
  counters: { count: number; skipped: number; renamed: number },
) {
  const merge = (existing: TextToolHistoryItem[], incoming: TextToolHistoryItem[]) => {
    const identities = new Set(existing.map(textHistoryIdentity));
    const ids = new Set(existing.map((item) => item.id));
    for (const raw of incoming) {
      if (!raw || typeof raw.input !== "string" || typeof raw.result !== "string") continue;
      if (identities.has(textHistoryIdentity(raw))) {
        counters.skipped += 1;
        continue;
      }
      const item = cloneJson(raw);
      if (!item.id || ids.has(item.id)) item.id = randomUUID();
      ids.add(item.id);
      identities.add(textHistoryIdentity(item));
      existing.push(item);
      counters.count += 1;
    }
  };
  merge(store.convertHistory, Array.isArray(payload.convert) ? payload.convert : []);
  const restoredReverse: TextToolHistoryItem[] = [];
  for (const raw of Array.isArray(payload.reverse) ? payload.reverse : []) {
    const item = cloneJson(raw) as PortableTextHistoryItem;
    delete item.sourceAsset;
    if (raw.sourceAsset) {
      const asset = await readAsset(zip, raw.sourceAsset);
      if (asset) {
        const directory = path.join(outputDir, "Imported sources");
        await fs.mkdir(directory, { recursive: true });
        const destination = await uniqueDestination(directory, asset.reference.originalName);
        await atomicWrite(destination.filePath, asset.bytes);
        item.sourceImagePath = destination.filePath;
        if (destination.renamed) counters.renamed += 1;
      }
    }
    restoredReverse.push(item);
  }
  merge(store.reverseHistory, restoredReverse);
}

async function restoreArtistLibrary(
  zip: BackupReader,
  payload: { collections?: Record<string, unknown[]> },
  storeState: Parameters<typeof restoreHistoryItem>[2],
  counters: { count: number; skipped: number; renamed: number },
) {
  const existing = await loadArtistFavoriteLibrary(app.getPath("userData"));
  for (const collection of ARTIST_FAVORITE_COLLECTIONS) {
    const current = [...existing.collections[collection]] as Array<Record<string, unknown>>;
    const ids = new Set(current.map((item) => String(item?.id ?? "")).filter(Boolean));
    for (const rawValue of payload.collections?.[collection] ?? []) {
      const favorite = normalizeArtistFavoriteForDesktop(rawValue);
      const incomingId = favorite?.id as string | undefined;
      if (!favorite || !incomingId || ids.has(incomingId)) {
        counters.skipped += 1;
        continue;
      }
      const image = favorite.image as PortableHistoryItem | undefined;
      if (image?.asset) favorite.image = await restoreHistoryItem(zip, image, storeState) ?? undefined;
      current.push(favorite);
      ids.add(incomingId);
      counters.count += 1;
    }
    await saveArtistFavoriteCollection(app.getPath("userData"), collection, current);
  }
}

async function restoreReferencePresets(
  zip: BackupReader,
  payload: { groups?: string[]; presets?: PortableReferencePreset[] },
  counters: { count: number; skipped: number; renamed: number },
) {
  const existing = await listReferencePresets(app.getPath("userData"));
  const hashes = new Set<string>();
  for (const preset of existing.presets) {
    const digest = await sha256File(preset.filePath);
    if (digest) hashes.add(digest);
  }
  const names = new Set(existing.presets.map((preset) => preset.name.toLocaleLowerCase()));
  for (const raw of Array.isArray(payload.presets) ? payload.presets : []) {
    const asset = await readAsset(zip, raw.asset);
    if (!asset || hashes.has(asset.reference.sha256)) {
      counters.skipped += 1;
      continue;
    }
    const name = uniqueLabel(names, raw.name);
    if (name.renamed) counters.renamed += 1;
    const result = await saveReferencePreset({
      name: name.value,
      group: typeof raw.group === "string" ? raw.group : "",
      kind: raw.kind === "precise" ? "precise" : "vibe",
      base64: asset.bytes.toString("base64"),
      extension: path.extname(asset.reference.originalName),
      infoExtracted: raw.infoExtracted,
      strength: raw.strength,
      preciseType: raw.preciseType,
      fidelity: raw.fidelity,
      informationExtracted: raw.informationExtracted,
      width: raw.width,
      height: raw.height,
      sourceId: raw.sourceId,
      sourceNames: raw.sourceNames,
      sourceGameNames: raw.sourceGameNames,
      sourceGameId: raw.sourceGameId,
      sourceCategory: raw.sourceCategory,
    }, app.getPath("userData"));
    if (result.ok) {
      hashes.add(asset.reference.sha256);
      counters.count += 1;
    } else {
      counters.skipped += 1;
    }
  }
}

async function restoreStylePreviews(
  zip: BackupReader,
  presetId: string,
  existing: StylePromptPreviewImage[],
  incoming: PortableStylePreview[],
  counters: { count: number; skipped: number; renamed: number },
) {
  const previews = reconcileStylePromptPreviewImages(presetId, existing, app.getPath("userData"));
  const hashes = new Set<string>();
  for (const preview of previews) {
    const digest = await sha256File(preview.filePath);
    if (digest) hashes.add(digest);
  }
  const directory = stylePromptPreviewDirectory(presetId, app.getPath("userData"));
  await fs.mkdir(directory, { recursive: true });
  for (const raw of incoming) {
    if (previews.length >= 3) break;
    const asset = await readAsset(zip, raw.asset);
    if (!asset || hashes.has(asset.reference.sha256)) {
      counters.skipped += 1;
      continue;
    }
    const extension = path.extname(asset.reference.originalName).toLowerCase() || ".png";
    const id = randomUUID();
    const filePath = path.join(directory, `${id}${extension}`);
    await atomicWrite(filePath, asset.bytes);
    previews.push({
      id,
      name: safeFileName(raw.name || asset.reference.originalName),
      filePath,
      fileUrl: toLocalMediaUrl(filePath),
      createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
    });
    hashes.add(asset.reference.sha256);
    counters.count += 1;
  }
  return reconcileStylePromptPreviewImages(presetId, previews, app.getPath("userData"));
}

// Preset identity includes ordered character captions, not just the base prompt.
// A deterministic collision ID also makes repeated restores idempotent after renaming.
function backupPositiveCaptions(value: unknown) {
  return normalizeCharacterCaptions(value).map(({ id: _id, ...caption }) => caption);
}
function positiveCaptionIdentity(value: unknown): string {
  const coordinate = (number: number) => {
    const bytes = Buffer.alloc(8);
    bytes.writeDoubleBE(number === 0 ? 0 : number);
    return bytes.toString("hex");
  };
  return JSON.stringify(backupPositiveCaptions(value).map((caption) => [
    caption.enabled !== false, caption.name ?? "", caption.prompt,
    caption.negativePrompt ?? "", caption.useCoords,
    coordinate(caption.x), coordinate(caption.y),
  ]));
}

async function restorePromptPresets(
  zip: BackupReader,
  payload: {
    promptTemplates?: AppSettings["promptTemplates"];
    stylePromptPresetGroups?: string[];
    stylePromptPresets?: PortableStylePreset[];
    positivePromptPresetGroups?: string[];
    positivePromptPresets?: PortablePositivePromptPreset[];
    negativePromptPresets?: NegativePromptPreset[];
    promptChunks?: PromptChunk[];
  },
  store: PersistedData,
  counters: { count: number; skipped: number; renamed: number },
  legacyNegativePromptPresets?: unknown,
) {
  const promptTemplates = [...(store.settings.promptTemplates ?? [])];
  const promptIdentity = new Set(promptTemplates.map((item) =>
    [item.name, item.prefix, item.suffix, item.negativePrompt].join("\u241f")));
  const promptNames = new Set(promptTemplates.map((item) => item.name.toLocaleLowerCase()));
  const promptIds = new Set(promptTemplates.map((item) => item.id));
  for (const raw of payload.promptTemplates ?? []) {
    const identity = [raw.name, raw.prefix, raw.suffix, raw.negativePrompt].join("\u241f");
    const existingBySourceId = raw.id
      ? promptTemplates.find((item) =>
          item.id === raw.id
          && item.prefix === raw.prefix
          && item.suffix === raw.suffix
          && item.negativePrompt === raw.negativePrompt)
      : undefined;
    if (promptIdentity.has(identity) || existingBySourceId) {
      counters.skipped += 1;
      continue;
    }
    const name = uniqueLabel(promptNames, raw.name);
    if (name.renamed) counters.renamed += 1;
    const id = raw.id && !promptIds.has(raw.id) ? raw.id : randomUUID();
    promptIds.add(id);
    promptIdentity.add(identity);
    promptTemplates.push({ ...cloneJson(raw), id, name: name.value });
    counters.count += 1;
  }

  const styles = [...(store.settings.stylePromptPresets ?? [])];
  const styleNames = new Set(styles.map((item) => item.name.toLocaleLowerCase()));
  const styleIds = new Set(styles.map((item) => item.id));
  for (const raw of payload.stylePromptPresets ?? []) {
    if (!raw || typeof raw.name !== "string" || typeof raw.prompt !== "string") continue;
    let target = styles.find((item) =>
      item.prompt === raw.prompt
      && (item.name === raw.name || (Boolean(raw.id) && item.id === raw.id)));
    if (!target) {
      const name = uniqueLabel(styleNames, raw.name);
      if (name.renamed) counters.renamed += 1;
      const id = raw.id && !styleIds.has(raw.id) ? raw.id : randomUUID();
      styleIds.add(id);
      target = {
        id,
        name: name.value,
        prompt: raw.prompt,
        group: String(raw.group || "Default"),
        createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
        previewImages: [],
      };
      styles.push(target);
      counters.count += 1;
    }
    target.previewImages = await restoreStylePreviews(
      zip,
      target.id,
      target.previewImages ?? [],
      Array.isArray(raw.previewImages) ? raw.previewImages : [],
      counters,
    );
  }
  store.settings.promptTemplates = promptTemplates;
  store.settings.stylePromptPresets = styles;
  store.settings.stylePromptPresetGroups = Array.from(new Set([
    "Default",
    ...(store.settings.stylePromptPresetGroups ?? []),
    ...(payload.stylePromptPresetGroups ?? []).filter((value) => typeof value === "string" && value.trim()),
    ...styles.map((item) => item.group).filter(Boolean),
  ]));

  const positivePrompts = [...(store.settings.positivePromptPresets ?? [])];
  const positiveNames = new Set(positivePrompts.map((item) => item.name.toLocaleLowerCase()));
  const positiveIds = new Set(positivePrompts.map((item) => item.id));
  for (const raw of payload.positivePromptPresets ?? []) {
    if (!raw || typeof raw.name !== "string" || typeof raw.prompt !== "string" || !raw.prompt.trim()) {
      continue;
    }
    const captions = backupPositiveCaptions(raw.captions);
    const captionIdentity = positiveCaptionIdentity(captions);
    const sourceId = typeof raw.id === "string" ? raw.id : "";
    const collisionId = "backup-positive-" + crypto.createHash("sha256").update(
      JSON.stringify([sourceId, raw.name, raw.prompt, JSON.parse(captionIdentity)]),
    ).digest("hex").slice(0,40);
    let target = positivePrompts.find((item) =>
      item.prompt === raw.prompt
      && positiveCaptionIdentity(item.captions) === captionIdentity
      && (item.name === raw.name || (sourceId && item.id === sourceId)
        || item.id === collisionId || item.id.startsWith(collisionId + "-")));
    const incomingGroup =
      typeof raw.group === "string"
        ? raw.group.replace(/\s+/g, " ").trim().slice(0, 60)
        : "";
    if (!target) {
      const name = uniqueLabel(positiveNames, raw.name);
      if (name.renamed) counters.renamed += 1;
      let id = sourceId && !positiveIds.has(sourceId) ? sourceId : collisionId;
      for (let suffix = 1; positiveIds.has(id); suffix += 1) id = `${collisionId}-${suffix}`;
      positiveIds.add(id);
      target = {
        id,
        name: name.value,
        ...(incomingGroup ? { group: incomingGroup } : {}),
        prompt: raw.prompt,
        captions,
        createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
        previewImages: [],
      };
      positivePrompts.push(target);
      counters.count += 1;
    } else if (!target.group && incomingGroup) {
      target.group = incomingGroup;
    }
    target.previewImages = await restoreStylePreviews(
      zip,
      positivePromptPresetStorageId(target.id),
      target.previewImages ?? [],
      Array.isArray(raw.previewImages) ? raw.previewImages : [],
      counters,
    );
  }
  store.settings.positivePromptPresets = positivePrompts;
  {
    const mergedGroups: string[] = [];
    const seenGroups = new Set<string>();
    const addGroup = (raw: unknown) => {
      if (typeof raw !== "string") return;
      const clean = raw.replace(/\s+/g, " ").trim().slice(0, 60);
      if (!clean) return;
      const key = clean.toLocaleLowerCase();
      if (seenGroups.has(key)) return;
      seenGroups.add(key);
      mergedGroups.push(clean);
    };
    for (const value of store.settings.positivePromptPresetGroups ?? []) addGroup(value);
    for (const value of payload.positivePromptPresetGroups ?? []) addGroup(value);
    for (const item of positivePrompts) addGroup(item.group);
    store.settings.positivePromptPresetGroups = mergedGroups;
  }

  const incomingNegatives = Array.isArray(payload.negativePromptPresets)
    ? payload.negativePromptPresets
    : Array.isArray(legacyNegativePromptPresets)
      ? legacyNegativePromptPresets
      : null;
  if (incomingNegatives !== null) {
    const negatives = Array.isArray(store.settings.negativePromptPresets)
      ? store.settings.negativePromptPresets.map((item) => ({ ...item }))
      : [];
    const negativeNames = new Set(negatives.map((item) => item.name.toLocaleLowerCase()));
    const negativeIds = new Set(negatives.map((item) => item.id));
    for (const entry of incomingNegatives) {
      if (!entry || typeof entry !== "object") continue;
      const raw = entry as Record<string, unknown>;
      if (
        typeof raw.name !== "string"
        || !raw.name.trim()
        || typeof raw.prompt !== "string"
        || !raw.prompt.trim()
        || raw.prompt.length > 100000
      ) {
        continue;
      }
      const rawName = raw.name.trim().slice(0, 100);
      const rawPrompt = raw.prompt;
      const sourceId = typeof raw.id === "string" && raw.id.length <= 100 ? raw.id : "";
      if (negatives.some((item) =>
        item.prompt === rawPrompt
        && (item.name === rawName || (Boolean(sourceId) && item.id === sourceId))
      )) {
        counters.skipped += 1;
        continue;
      }
      if (negatives.length >= 2000) {
        counters.skipped += 1;
        continue;
      }
      const name = uniqueBoundedLabel(negativeNames, rawName, 100);
      if (name.renamed) counters.renamed += 1;
      const id = sourceId && !negativeIds.has(sourceId) ? sourceId : randomUUID();
      negativeIds.add(id);
      negatives.push({
        id,
        name: name.value,
        prompt: rawPrompt,
        createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
      });
      counters.count += 1;
    }
    store.settings.negativePromptPresets = negatives;
  }

  const promptChunks = [...(store.settings.promptChunks ?? [])];
  const promptChunkNames = new Set(promptChunks.map((item) => item.name.toLocaleLowerCase()));
  const promptChunkIds = new Set(promptChunks.map((item) => item.id));
  for (const raw of payload.promptChunks ?? []) {
    if (!raw || typeof raw.name !== "string" || typeof raw.content !== "string" || !raw.content.trim()) continue;
    if (promptChunks.some((item) => item.name === raw.name && item.content === raw.content)) {
      counters.skipped += 1;
      continue;
    }
    const name = uniqueLabel(promptChunkNames, raw.name.trim() || raw.content.trim().slice(0, 18));
    if (name.renamed) counters.renamed += 1;
    const id = raw.id && !promptChunkIds.has(raw.id) ? raw.id : randomUUID();
    promptChunkIds.add(id);
    promptChunks.push({
      id,
      name: name.value,
      content: raw.content.trim(),
      createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
    });
    counters.count += 1;
  }
  store.settings.promptChunks = promptChunks;
}


// Rebase the imported snapshot synchronously at commit. Concurrent local edits win.
export function preserveConcurrentChanges(base:ReturnType<typeof readStore>,planned:ReturnType<typeof readStore>,live:ReturnType<typeof readStore>){
 for(const key of ['history','historyGroups','reverseHistory','convertHistory'] as const){
   const merge=<T extends {id:string}>(a:T[],b:T[],c:T[])=>{
     const old=new Map(a.map(x=>[x.id,x])),now=new Map(c.map(x=>[x.id,x]));
     const added=c.filter(x=>!old.has(x.id)),addedIds=new Set(added.map(x=>x.id));
     return [...added,...b.filter(x=>!addedIds.has(x.id)&&(!old.has(x.id)||now.has(x.id))).map(x=>now.has(x.id)&&!same(now.get(x.id),old.get(x.id))?now.get(x.id)!:x)];
   };
   const combined=merge<{id:string}>(base[key],planned[key],live[key]);Object.assign(planned,{[key]:combined});
 }
 for(const k of new Set([...Object.keys(base.settings),...Object.keys(live.settings)])){
   const key=k as keyof typeof live.settings;if(same(base.settings[key],live.settings[key]))continue;
   if(Object.hasOwn(live.settings,k))Object.assign(planned.settings,{[k]:live.settings[key]});else delete planned.settings[key];
 }
 for(const k of ['token','account'] as const)if(!same(base[k],live[k]))Object.assign(planned,{[k]:live[k]});
}
let activeRestore=false;
export async function importDataBackup(request:DataBackupImportRequest):Promise<DataBackupImportResult>{
 if(activeRestore)return {ok:false,message:'另一个恢复操作正在进行。',imported:0,skipped:0,renamed:0};
 activeRestore=true;try{return await performDataBackupImport(request)}finally{activeRestore=false}
}
async function performDataBackupImport(
  request: DataBackupImportRequest,
): Promise<DataBackupImportResult> {
  if(hasActiveImageJobs())return {ok:false,message:'请等图像任务结束后再恢复备份。',imported:0,skipped:0,renamed:0};
  const categories = sanitizeCategories(request.categories);
  const requiresConfirmation = categories.includes("configuration") || categories.includes("apiCredentials");
  if (requiresConfirmation && request.confirmConfigurationOverwrite !== true) {
    return {
      ok: false,
      message: "配置与 API 数据需要第二次确认后才能覆盖。",
      imported: 0,
      skipped: 0,
      renamed: 0,
    };
  }
  if (!categories.length) {
    return { ok: false, message: "请至少选择一类数据。", imported: 0, skipped: 0, renamed: 0 };
  }

  const imageRevision = imageSettingsStamp(readStore().settings).revision;
  let archive: Awaited<ReturnType<typeof loadArchive>>;
  try {
    archive = await loadArchive(request.path);
  } catch (error: any) {
    return { ok: false, message: `无法读取备份：${error?.message ?? String(error)}`, imported: 0, skipped: 0, renamed: 0 };
  }
  try {
    return await restoreArchive(request, categories, archive, imageRevision);
  } finally {
    await archive.zip.close();
  }
}

async function restoreArchive(
  request: DataBackupImportRequest,
  categories: DataBackupCategory[],
  archive: Awaited<ReturnType<typeof loadArchive>>,
  imageRevision: string,
): Promise<DataBackupImportResult> {
  let imageBackup: ReturnType<typeof readImageSettingsBackup> = null;
  let accountRestore: Awaited<ReturnType<typeof prepareNaiAccountsBackupRestore>> | undefined;
  let portable: Awaited<ReturnType<typeof inspectPortableProjects>>;
  let quickCards:CardRecord[]|undefined;
  let templateBackup:Buffer|null=null,templateRevision:string|undefined;
  try {
    if(categories.includes('configuration')){const cfg=await readJsonEntry(archive.zip,'data/configuration.json',null);if(!cfg||typeof cfg!=='object'||Array.isArray(cfg))throw Error('备份缺少有效的应用配置，未执行覆盖。');}
    for(const member of Object.values(archive.zip.files)){
      if(member.dir)continue;
      if(member.name.startsWith('data/')&&member.name.endsWith('.json'))await readJsonEntry(archive.zip,member.name,null);
    }
    portable = await inspectPortableProjects(archive.zip, new Set(categories));
    if(categories.includes("promptPresets")){
      if(archive.zip.file(QUICK_ENTRY))quickCards=await unpackQuickCards(archive.zip,await readJsonEntry(archive.zip,QUICK_ENTRY,[]));
      const entry=archive.zip.file("data/prompt-template-library.json");
      if(entry){templateBackup=await entry.async("nodebuffer");decodePromptTemplateLibraryBackup(templateBackup);const current=getPromptTemplateLibrary();if(current.readOnly)throw Error('当前模板库损坏，原始字节保留，禁止覆盖。');templateRevision=current.revision;}
    }
    if (categories.includes("apiCredentials")) {
      const payload = await readJsonEntry<{ token?:unknown;settings?: Record<string, unknown>;novelAiAccounts?:unknown } | null>(archive.zip, "data/api-credentials.json", null);
      if (!payload || !payload.settings || typeof payload.settings !== 'object' || Array.isArray(payload.settings)) throw new Error('备份缺少有效的 API 配置。');
      // A standalone backup key cannot inherit whichever provider is active on this installation.
      if(payload.novelAiAccounts===undefined && typeof payload.token==='string' && payload.token.trim() &&
          (!naiCredentialEndpoint(payload.settings.apiBaseUrl)||!naiCredentialEndpoint(payload.settings.imageBaseUrl)))throw Error(INVALID_NAI_ENDPOINT);
      imageBackup = readImageSettingsBackup(payload.settings);
      if(payload.novelAiAccounts!==undefined)accountRestore=await prepareNaiAccountsBackupRestore(payload.novelAiAccounts);
    }
  } catch (error: any) {
    return { ok: false, message: `无法读取备份：${error?.message ?? String(error)}`, imported: 0, skipped: 0, renamed: 0 };
  }

  // Import is never allowed to be the first destructive operation. A complete
  // rescue archive is committed first; if it cannot be created, nothing else
  // is touched and the user keeps their current data exactly as-is.
  let rescue: DataBackupOperationResult;
  try {
    rescue = await createInternalBackup("before-import", request.currentWorkspaceData, ALL_CATEGORIES.filter(k=>(k!=="styleLab"&&k!=="tavernAgent")||categories.includes(k)));
  } catch (error: any) {
    return {
      ok: false,
      message: `导入前安全备份失败，已停止导入：${error?.message ?? String(error)}`,
      imported: 0,
      skipped: 0,
      renamed: 0,
    };
  }

  const selected = new Set(categories);
  const replaceCredentials: string[] = [];
  const counters = { count: 0, skipped: 0, renamed: 0 };
  try {
    const current = cloneJson(readStore());
    const next = cloneJson(current);
    const outputDir = current.settings.outputDir;
    const portableHistoryPayload = await readJsonEntry<{
      groups?: HistoryGroup[];
      items?: PortableHistoryItem[];
    }>(archive.zip, "data/image-history.json", {});
    const artistPayload = await readJsonEntry<{ collections?: Record<string, unknown[]> }>(
      archive.zip,
      "data/artist-library.json",
      {},
    );

    const incomingGroups = selected.has("imageHistory")
      ? portableHistoryPayload.groups ?? []
      : [];
    // Artist favorites carry their own HistoryItem and group id. Add missing
    // groups only when the full image-history category supplied group names;
    // artist-only restores safely fall back to the ungrouped date folder.
    const mergedGroups = mergeGroups(next.historyGroups, incomingGroups);
    next.historyGroups = mergedGroups.groups;
    const storeState = {
      store: next,
      outputDir,
      groupIdMap: mergedGroups.idMap,
      historyByHash: await historyHashIndex(next.history),
      historyBySourceId: new Map<string, HistoryItem>(),
      importedIds: new Set(next.history.map((item) => item.id)),
      imported: counters,
    };

    if (selected.has("imageHistory")) {
      for (const item of portableHistoryPayload.items ?? []) {
        await restoreHistoryItem(archive.zip, item, storeState);
      }
    }

    if (selected.has("textHistory")) {
      const payload = await readJsonEntry<{
        convert?: TextToolHistoryItem[];
        reverse?: PortableTextHistoryItem[];
      }>(archive.zip, "data/text-history.json", {});
      await restoreTextHistory(archive.zip, payload, next, outputDir, counters);
    }

    if (selected.has("artistLibrary")) {
      await restoreArtistLibrary(archive.zip, artistPayload, storeState, counters);
    }

    if (selected.has("referencePresets")) {
      const payload = await readJsonEntry<{
        groups?: string[];
        presets?: PortableReferencePreset[];
      }>(archive.zip, "data/reference-presets.json", {});
      await restoreReferencePresets(archive.zip, payload, counters);
    }

    if (selected.has("promptPresets")) {
      const payload = await readJsonEntry<{
        promptTemplates?: AppSettings["promptTemplates"];
        stylePromptPresetGroups?: string[];
        stylePromptPresets?: PortableStylePreset[];
        positivePromptPresetGroups?: string[];
        positivePromptPresets?: PortablePositivePromptPreset[];
        negativePromptPresets?: NegativePromptPreset[];
        promptChunks?: PromptChunk[];
      }>(archive.zip, "data/prompt-presets.json", {});
      let legacyNegativePromptPresets: unknown;
      if (payload.negativePromptPresets === undefined) {
        const legacyConfig = await readJsonEntry<Record<string, unknown> | null>(
          archive.zip,
          "data/configuration.json",
          null,
        );
        if (legacyConfig && typeof legacyConfig === "object" && !Array.isArray(legacyConfig)) {
          legacyNegativePromptPresets = legacyConfig.negativePromptPresets;
        }
      }
      await restorePromptPresets(archive.zip, payload, next, counters, legacyNegativePromptPresets);
    }

    if (selected.has("configuration")) {
      const incoming = await readJsonEntry<Record<string, unknown> | null>(
        archive.zip,
        "data/configuration.json",
        null,
      );
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        throw new Error("备份缺少有效的应用配置，未执行覆盖。");
      }
      const devicePaths = pickSettings(current.settings, DEVICE_PATH_KEYS);
      const preservedPresets = pickSettings(next.settings, PRESET_SETTING_KEYS);
      const preservedApis = pickSettings(next.settings, API_SETTING_KEYS);
      next.settings = {
        ...defaultSettings(),
        ...incoming,
        customSizePresets: normalizeCustomSizePresets(incoming.customSizePresets),
        enhanceCfg: normalizeEnhanceCfg(incoming.enhanceCfg),
        preciseStrengthPresets: normalizePreciseStrengthPresets(incoming.preciseStrengthPresets),
        characterCardColumns: incoming.characterCardColumns === 1 ? 1 : 2,
        ...devicePaths,
        ...preservedPresets,
        ...preservedApis,
      } as AppSettings;
      const incomingParams = await readJsonEntry<Record<string, unknown> | null>(
        archive.zip,
        "data/generation-params.json",
        null,
      ) ?? (
        await readJsonEntry<{ params?: Record<string, unknown> }>(
          archive.zip,
          "data/mobile-configuration.json",
          {},
        )
      ).params;
      if (incomingParams && typeof incomingParams === "object" && !Array.isArray(incomingParams)) {
        const previous = next.settings.lastGenerationState
          ?? current.settings.lastGenerationState
          ?? {
            params: cloneJson(DEFAULT_PARAMS),
            batchCount: 1,
            i2iParams: cloneJson(DEFAULT_I2I_PARAMS),
            inpaintModel: "nai-diffusion-5-full-inpainting" as const,
            inpaintStrength: 1,
            inpaintNoise: 0,
            inpaintPositivePrompt: "",
            brushSize: 4,
            brushOpacity: 0.55,
            brushColor: "#ffffff",
            brushShape: "round" as const,
            brushSizeUnit: "grid8" as const,
            upscaleScale: 4 as const,
            directorTool: "bg-removal" as const,
            augmentOptions: cloneJson(DEFAULT_AUGMENT_OPTIONS),
          };
        next.settings.lastGenerationState = {
          ...previous,
          params: {
            ...cloneJson(DEFAULT_PARAMS),
            ...cloneJson(incomingParams),
          },
        };
        counters.count += Object.keys(incomingParams).length;
      }
      counters.count += Object.keys(incoming).length;
    }

    if (selected.has("apiCredentials")) {
      const incoming = await readJsonEntry<{
        token?: string;
        account?: PersistedData["account"];
        settings?: Partial<AppSettings>;
      } | null>(archive.zip, "data/api-credentials.json", null);
      if (!incoming || typeof incoming !== "object") {
        throw new Error("备份缺少有效的 API 与敏感数据，未执行覆盖。");
      }
      for (const key of API_SETTING_KEYS) {
        // The verified vault supplies its own route. Keep the independent legacy credential and its route together.
        if (accountRestore && ["apiBaseUrl","imageBaseUrl","allowCustomEndpoint"].includes(key)) continue;
        if (["imageProvider", "compatibleImage", "imageApiKey"].includes(key)) continue;
        if (incoming.settings && key in incoming.settings) {
          (next.settings as unknown as Record<string, unknown>)[key] = cloneJson(incoming.settings[key]);
          if ((SENSITIVE_SETTING_KEYS as readonly string[]).includes(key)) replaceCredentials.push(key);
          counters.count += 1;
        }
      }
      if (imageBackup) replaceCredentials.push("imageApiKey");
      if (!accountRestore && typeof incoming.token === "string" && incoming.token.trim()) {
        next.token = incoming.token;next.settings.allowCustomEndpoint=incoming.settings?.allowCustomEndpoint===true;
        replaceCredentials.push("token");
      }
      if (incoming.account && typeof incoming.account === "object") next.account = incoming.account;
    }

    if (selected.has("agentWorkspace")) {
      const incoming = await readJsonEntry<PortableAgentWorkspace | null>(
        archive.zip,
        "data/agent-workspace.json",
        null,
      );
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        throw new Error("备份缺少有效的 Agent 工作区数据。");
      }
      await restoreAgentWorkspace(archive.zip, incoming, counters);
    }

    next.history.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    next.convertHistory.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    next.reverseHistory.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    if (selected.has("workspaceData")) {
      const mobile = await readJsonEntry<Record<string, unknown> | null>(archive.zip, "data/mobile-state.json", null);
      if (mobile && typeof mobile === "object" && !Array.isArray(mobile)) {
        const mobilePath = path.join(app.getPath("userData"), "backup-mobile-state.json");
        let current: Record<string, unknown> = {};
        try { current = JSON.parse(await fs.readFile(mobilePath, "utf8")); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        // Existing values win; this file is only an archive bridge.
        await atomicWrite(mobilePath, Buffer.from(JSON.stringify({...mobile, ...current})));
      }
    }
    const recoveries = await restorePortableProjects(app.getPath('userData'), portable!);
    // Keep the compare-and-write synchronous after the final asynchronous restore.
    const latestImageSettings = readStore().settings;
    if (imageBackup && imageSettingsStamp(latestImageSettings).revision !== imageRevision) throw new Error('导入期间图片服务配置已变化，未覆盖新的配置；请重新读取后导入。');
    if (imageBackup) Object.assign(next.settings, imageBackup);
    else for (const key of ["imageProvider", "compatibleImage", "imageApiKey"] as const) {
      if (Object.prototype.hasOwnProperty.call(latestImageSettings, key)) (next.settings as unknown as Record<string, unknown>)[key] = cloneJson(latestImageSettings[key]);
      else delete next.settings[key];
    }
    delete next.settings.imageServiceRevision;
    delete next.settings.imageServiceVersion;
    if(templateBackup&&templateRevision!==undefined){
      const result=mergePromptTemplateLibraryBackup(templateBackup,templateRevision);if(!result.ok)throw Error(result.message);
      counters.count+=result.addedIds?.length??0;next.settings.templateLibraryRevision=result.state.revision;
    }
    preserveConcurrentChanges(current,next,readStore());
    if(accountRestore){const beforeWrite=readStore();accountRestore(()=>writeStore(next,replaceCredentials),()=>writeStore(beforeWrite,replaceCredentials));}
    else writeStore(next, replaceCredentials);

    const workspaceData = selected.has("workspaceData")
      ? await readJsonEntry<Record<string, string>>(archive.zip, "data/workspace.json", {})
      : undefined;
    return {
      ok: true,
      message: `导入完成：新增 ${counters.count} 项，跳过 ${counters.skipped} 项，重命名 ${counters.renamed} 项。`,
      imported: counters.count,
      skipped: counters.skipped,
      renamed: counters.renamed,
      workspaceData,
      ...(quickCards?{quickCards}:{}),
      rescueBackupPath: rescue.path,
      recoveryPaths: recoveries.map(item=>item.path),
      recoveries,
    };
  } catch (error: any) {
    return {
      ok: false,
      message: `导入中止，部分文件可能已写入。请勿重复导入；可使用导入前救援备份恢复：${error?.message ?? String(error)}`,
      imported: counters.count,
      skipped: counters.skipped,
      renamed: counters.renamed,
      rescueBackupPath: rescue.path,
    };
  }
}

async function automaticBackupFiles(directory: string) {
  const entries = await fs.readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const files = await Promise.all(entries
    .filter((entry) => entry.isFile() && entry.name.startsWith("auto-") && entry.name.endsWith(".naisbackup"))
    .map(async (entry) => {
      const filePath = path.join(directory, entry.name);
      const stat = await fs.stat(filePath);
      return { path: filePath, createdAt: stat.mtime, bytes: stat.size };
    }));
  return files.filter(file => file.bytes > 0).sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
}


function automaticPolicy() {
  const settings = readStore().settings;
  const directory = configuredBackupDirectory(settings);
  const intervalHours = Math.max(1, Math.min(24 * 30, Math.trunc(Number(settings.autoBackupIntervalHours) || 24)));
  const retentionCount = Math.max(1, Math.min(100, Math.trunc(Number(settings.autoBackupRetentionCount) || 7)));
  const includeImages = settings.autoBackupIncludeImages === true;
  const automaticEnabled = settings.autoBackupEnabled === true;
  const key = automaticEnabled ? crypto.createHash("sha256").update(JSON.stringify([
    directory, includeImages, settings.outputDir, intervalHours, retentionCount,
  ])).digest("hex") : "";
  return { key, includeImages, directory, intervalHours, retentionCount, automaticEnabled };
}

type AutomaticPolicy = ReturnType<typeof automaticPolicy>;
type Reservation = { ticket: string; policy: AutomaticPolicy; status: DataBackupStatus; expires: number; writing: boolean };
let activeBackup: Reservation | undefined;
let recentArchive: { key: string; path: string } | undefined;
let retryState: AutomaticBackupRetry | undefined;
let scheduleTail = Promise.resolve();

function backupRetry() {
  return retryState ??= new AutomaticBackupRetry(path.join(app.getPath("userData"), "automatic-backup-retry-v1.json"));
}

// Serialize the due check and reservation across renderers and direct IPC calls.
// A long archive write must not block status queries or manual exports.
function schedule<T>(action: () => Promise<T>) {
  const result = scheduleTail.then(action);
  scheduleTail = result.then(() => undefined, () => undefined);
  return result;
}

async function automaticStatus(policy: AutomaticPolicy, polling = false): Promise<DataBackupStatus> {
  const { directory, intervalHours, retentionCount, automaticEnabled, key } = policy;
  const status: DataBackupStatus = {
    directory, automaticEnabled, intervalHours, retentionCount, backupCount: 0, totalBytes: 0, due: false,
  };
  const retry = backupRetry();
  if (activeBackup) {
    if (activeBackup.writing || (activeBackup.policy.key === key && Date.now() < activeBackup.expires)) {
      const current = activeBackup.policy.key === key ? activeBackup.status : status;
      return { ...current, due: false, automaticRunning: true, automaticRetry: undefined };
    }
    // A renderer can disappear while collecting the workspace.
    await retry.fail("interrupted");
    activeBackup = undefined;
  }
  if (recentArchive?.key !== key) recentArchive = undefined;
  const saved = await retry.forPolicy(key);
  // Disabling the scheduler must not hide prior archives in Settings.
  if (!automaticEnabled && polling) return status;
  if (saved && Date.now() < saved.retry.nextRetryAt) {
    return { ...status, ...saved.inventory, automaticRetry: saved.retry };
  }
  const interval = intervalHours * 3_600_000;
  // Only scheduled polls can take this shortcut. A manual status refresh
  // still reports the complete inventory. Deleting the last archive invalidates it.
  if (polling && !saved && recentArchive) {
    const latest = await fs.stat(recentArchive.path).catch(() => undefined);
    if (latest?.isFile() && latest.size > 0 && Date.now() - latest.mtimeMs < interval) return status;
  }
  try {
    const files = await automaticBackupFiles(directory);
    const latest = files[0];
    const dueAt = latest ? latest.createdAt.getTime() + interval : 0;
    const due = automaticEnabled && Date.now() >= dueAt;
    recentArchive = automaticEnabled && !due && latest ? { key, path: latest.path } : undefined;
    return {
      ...status,
      latestPath: latest?.path,
      latestCreatedAt: latest?.createdAt.toISOString(),
      backupCount: files.length,
      totalBytes: files.reduce((total, file) => total + file.bytes, 0),
      due,
      automaticRetry: saved && { ...saved.retry, nextRetryAt: Math.max(saved.retry.nextRetryAt, dueAt) },
    };
  } catch (error) {
    // An unreadable directory is not an empty directory.
    if (!automaticEnabled) throw error;
    await retry.record(key, saved?.inventory ?? status, "failed");
    return { ...status, ...saved?.inventory, automaticRetry: retry.retry };
  }
}

export function getDataBackupStatus(): Promise<DataBackupStatus> {
  return schedule(() => automaticStatus(automaticPolicy()));
}

function automaticFailure(automaticRetry = backupRetry().retry): DataBackupOperationResult {
  return { ok: false, message: "自动备份未完成。", automaticRetry };
}

async function reserveBackup(data?: Record<string, string>): Promise<Reservation | DataBackupOperationResult> {
  const policy = automaticPolicy();
  const stage = data?.[AUTO_BACKUP_STAGE];
  const skipped = { ok: true, automaticSkipped: true, message: "本次未执行自动备份。" };
  if (stage === "commit" || stage === "failed") {
    const active = activeBackup;
    if (!active || active.writing || active.ticket !== data?.[AUTO_BACKUP_TICKET]) return skipped;
    if (active.policy.key !== policy.key) {
      await backupRetry().clear();
      activeBackup = undefined;
      return skipped;
    }
    if (stage === "failed" || Date.now() >= active.expires) {
      await backupRetry().fail(stage === "failed" ? "failed" : "interrupted");
      activeBackup = undefined;
      return automaticFailure();
    }
    active.writing = true;
    return active;
  }

  if (stage !== undefined && stage !== "prepare") return skipped;
  const status = await automaticStatus(policy, true);
  if (!status.due) {
    return status.automaticRetry ? automaticFailure(status.automaticRetry) : skipped;
  }
  const retry = backupRetry();
  if (!await retry.record(policy.key, status, "running")) return automaticFailure();
  if (policy.key !== automaticPolicy().key) {
    await retry.clear();
    return skipped;
  }
  const ticket = randomUUID();
  activeBackup = { policy, status, ticket, expires: Date.now() + 15 * 60_000, writing: stage !== "prepare" };
  if (stage === "prepare") {
    return { ok: true, message: "", automaticPreparation: { ticket, includeImages: policy.includeImages } };
  }
  return activeBackup;
}

export async function runAutomaticBackup(
  workspaceData?: Record<string, string>,
): Promise<DataBackupOperationResult> {
  const reservation = await schedule(() => reserveBackup(workspaceData));
  if ("ok" in reservation) return reservation;
  const { policy } = reservation;
  try {
    const result: DataBackupOperationResult = await createInternalBackup("auto", workspaceData, ALL_CATEGORIES, {
      includeAssets: policy.includeImages,
    });
    if (!result.ok || result.cancelled || !result.path || path.dirname(result.path) !== policy.directory) {
      throw Error("Automatic backup did not complete");
    }
    const files = await automaticBackupFiles(policy.directory);
    if (!files.some(file => file.path === result.path)) throw Error("Missing automatic backup");
    recentArchive = { key: policy.key, path: result.path };
    // Never evict a good archive after a failed write, a policy change or a
    // clock skew that would put the just-created file in the deletion set.
    const rotate = files[0].path === result.path && automaticPolicy().key === policy.key;
    if (!await backupRetry().clear()) {
      await backupRetry().fail("storage");
      return automaticFailure();
    }
    if (rotate) {
      for (const obsolete of files.slice(policy.retentionCount)) {
        await fs.rm(obsolete.path, { force: true }).catch(() => undefined);
      }
    }
    return result;
  } catch {
    await backupRetry().fail("failed");
    return automaticFailure();
  } finally {
    activeBackup = undefined;
  }
}

export async function selectBackupDirectory() {
  const result = await dialog.showOpenDialog({
    title: "选择自动备份目录",
    properties: ["openDirectory", "createDirectory"],
    defaultPath: configuredBackupDirectory(),
  });
  return result.canceled || !result.filePaths[0] ? null : result.filePaths[0];
}

export async function openBackupDirectory() {
  const directory = configuredBackupDirectory();
  await fs.mkdir(directory, { recursive: true });
  const message = await shell.openPath(directory);
  return message ? { ok: false, message } : { ok: true };
}

export { ALL_CATEGORIES as DATA_BACKUP_CATEGORIES };
