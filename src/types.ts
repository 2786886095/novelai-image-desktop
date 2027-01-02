import { normalizeMetadataReplay, type MetadataReplay } from "./metadata-replay";
import { version as packageVersion } from "../package.json";
import { fitNAIImageSize } from "./nai-dimensions";

// package.json is the single desktop release-version source. Keeping this
// derived prevents the title bar/about page from showing an old hard-coded
// value after the installer and updater have already moved to a new version.
export const APP_VERSION = packageVersion;
export const APP_NAME = "Langbai NovelAI Studio";
export const PROJECT_REPOSITORY =
  "https://github.com/2786886095/novelai-image-desktop";

export type ReversePromptMode = "tags" | "natural" | "mixed";
export type ReversePromptTemplateVersion = "v4.5" | "v5";
export type PromptSkillVersion = "1.0.0" | "2.0.0" | "3.0.0";
export type ReversePromptScope = "full" | "character" | "object" | "scene";
export type TagServerType = "rest" | "http" | "sse" | "stdio";
export type TranslateProvider = "google" | "baidu" | "ai";

/** Independent system-prompt templates keyed by output mode. Empty = built-in. */
export interface ModePromptTemplates {
  tags: string;
  natural: string;
  mixed: string;
}

export const EMPTY_MODE_TEMPLATES: ModePromptTemplates = {
  tags: "",
  natural: "",
  mixed: "",
};

export type ModelMode = "anime" | "furry";
/** Saved NovelAI generation file format; WebP is always lossless. */
export type ImageOutputFormat = "png" | "webp";

export const NAI_MODELS = [
  {
    label: "NAI Diffusion V5 Full（最新完整模型）",
    value: "nai-diffusion-5-full",
    mode: "anime",
  },
  {
    label: "NAI Diffusion V5 Curated（最新精选模型）",
    value: "nai-diffusion-5-curated",
    mode: "anime",
  },
  {
    label: "NAI Diffusion 4.5 Full（完整模型）",
    value: "nai-diffusion-4-5-full",
    mode: "anime",
  },
  {
    label: "NAI Diffusion 4.5 Curated（精选模型）",
    value: "nai-diffusion-4-5-curated",
    mode: "anime",
  },
  {
    label: "NAI Diffusion 4 Full（完整模型）",
    value: "nai-diffusion-4-full",
    mode: "anime",
  },
  {
    label: "NAI Diffusion 4 Curated（精选模型）",
    value: "nai-diffusion-4-curated",
    mode: "anime",
  },
  {
    label: "NAI Diffusion 3（旧版通用）",
    value: "nai-diffusion-3",
    mode: "anime",
  },
  {
    label: "NAI Diffusion Furry 3（兽人模型）",
    value: "nai-diffusion-furry-3",
    mode: "furry",
  },
] as const;

export type NAIModel = (typeof NAI_MODELS)[number]["value"];

/** Model capability helpers mirrored from NovelAI's current Image frontend. */
export function isNAIV5Model(model: string): boolean {
  return normalizeNAIBaseModel(model).startsWith("nai-diffusion-5-");
}

export function isNAIV4PlusModel(model: string): boolean {
  const normalized = normalizeNAIBaseModel(model);
  return normalized.startsWith("nai-diffusion-4-") || normalized.startsWith("nai-diffusion-5-");
}

/**
 * NovelAI does not publish a separate V4/V4.5/V5 Furry checkpoint.  The
 * official UI exposes those checkpoints in Furry mode and prefixes the prompt
 * with `fur dataset,`; only Furry V3 remains a dedicated model.
 */
export function supportsNAIModelMode(model: string, mode: ModelMode): boolean {
  const normalized = normalizeNAIBaseModel(model);
  if (mode === "anime") return normalized !== "nai-diffusion-furry-3";
  return normalized === "nai-diffusion-furry-3" || isNAIV4PlusModel(normalized);
}

export const MED_PRECISE_MESSAGE = "Med 不支持精准参考。要使用参考图，请切回 High；要用 Med 生成，请移除精准参考图。";

export function supportsNAIPreciseReference(model: string, effort?: NAIEffort): boolean {
  if (isNAIMediumEffort({model, effort})) return false;
  const normalized = normalizeNAIBaseModel(model);
  return normalized.startsWith("nai-diffusion-4-5-") ||
    (isNAIV5Model(model) && !model.endsWith("-inpainting"));
}

export function supportsNAICharacterPrompts(model: string): boolean {
  return isNAIV4PlusModel(model);
}

export function v45VibeModel(model: string) {
  return model.includes("curated") ? "nai-diffusion-4-5-curated" : "nai-diffusion-4-5-full";
}

export function supportsNAIVibeTransfer(model: string): boolean {
  return !isNAIV5Model(model);
}

export function supportsNAINoiseScheduleControl(model: string): boolean {
  return !isNAIV5Model(model);
}

export function supportsNAIVariety(model: string): boolean {
  return !isNAIV5Model(model);
}

export function maxNAICharacterPrompts(model: string): number {
  return isNAIV5Model(model) ? 32 : isNAIV4PlusModel(model) ? 6 : 0;
}

export function normalizeNAIBaseModel(model: string): string {
  return model.endsWith("-inpainting")
    ? model.slice(0, -"-inpainting".length)
    : model;
}

/** Default model selected when switching into each mode. */
export const DEFAULT_MODEL_FOR_MODE: Record<ModelMode, NAIModel> = {
  anime: "nai-diffusion-5-full",
  furry: "nai-diffusion-5-full",
};

export const NAI_SAMPLERS = [
  { label: "Euler Ancestral（欧拉祖先，推荐）", value: "k_euler_ancestral" },
  { label: "Euler（欧拉）", value: "k_euler" },
  { label: "DPM++ 2M（稳定采样）", value: "k_dpmpp_2m" },
  { label: "DPM++ 2M SDE（随机微分）", value: "k_dpmpp_2m_sde" },
  { label: "DPM++ SDE（高质量随机微分）", value: "k_dpmpp_sde" },
  { label: "DPM++ 2S Ancestral（祖先采样）", value: "k_dpmpp_2s_ancestral" },
  { label: "DDIM（快速采样）", value: "ddim_v3" },
] as const;

export type NAISampler = (typeof NAI_SAMPLERS)[number]["value"];

export const NAI_UC_PRESETS = [
  { label: "Heavy（强负面）", value: 0 },
  { label: "Light（轻负面）", value: 1 },
  { label: "Human Focus（人物优先）", value: 2 },
  { label: "None（不使用预设）", value: 3 },
] as const;

export type UcPreset = 0 | 1 | 2 | 3;

export type NAIEffort = "medium" | "high";

export function supportsNAIMediumEffort(model: string): boolean {
  return normalizeNAIBaseModel(model).replace(/-medium$/, "") === "nai-diffusion-5-full";
}
export function isNAIMediumEffort(params: { model: string; effort?: NAIEffort }): boolean {
  return supportsNAIMediumEffort(params.model) && (params.effort === "medium" || params.model.includes("-medium"));
}
/** Request-only projection: never overwrite the user's High settings or batch count. */
export function effectiveNAIEffortParams<T extends { model: string; effort?: NAIEffort; steps: number; sampler: string; cfgRescale: number; negativePrompt: string; ucPreset: number }>(params: T): Omit<T, "model"> & { model: string } {
  if (!isNAIMediumEffort(params)) return { ...params };
  const inpaint = params.model.endsWith("-inpainting");
  return { ...params, model: `nai-diffusion-5-full-medium${inpaint ? "-inpainting" : ""}`, steps: 14, sampler: "k_euler_ancestral", cfgRescale: 0, negativePrompt: "", ucPreset: 0 };
}

export type QualityPreset = "standard" | "light" | "none";
export type ImageToImageSizeMode = "adaptive" | "custom";

export interface GenerateParams {
  /** Preserve authored metadata text, including repeated tags and weight scopes. */
  preservePromptText?: boolean;
  metadataReplay?: MetadataReplay;
  model: NAIModel;
  /** Effort is separate from quality tags; old saves default to High. */
  effort?: NAIEffort;
  stylePrompt: string;
  positivePrompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  cfgRescale: number;
  sampler: NAISampler;
  noiseSchedule: string;
  seed: number;
  /** "fixed" uses the seed number every time; "random" rolls a new seed each run. */
  seedMode: "fixed" | "random";
  ucPreset: UcPreset;
  /** Official quality-tag preset. Light is currently available on V5 only. */
  autoAppendQuotedText?: boolean;
  qualityPreset: QualityPreset;
  /** Legacy compatibility alias written by releases before qualityPreset. */
  qualityToggle: boolean;
  /** V5-only transparent-background/alpha request. */
  transparentBackground: boolean;
  smea: boolean;
  smeaDyn: boolean;
  variety: boolean;
  /** Optional custom file-name prefix; empty = use the global naming template only. */
  fileNamePrefix: string;
}

export const DEFAULT_PARAMS: GenerateParams = {
  model: "nai-diffusion-5-full",
  effort: "high",
  stylePrompt: "",
  positivePrompt: "",
  negativePrompt: "",
  width: 832,
  height: 1216,
  steps: 28,
  cfgScale: 6,
  cfgRescale: 0,
  sampler: "k_euler_ancestral",
  noiseSchedule: "karras",
  seed: 0,
  seedMode: "random",
  ucPreset: 2,
  autoAppendQuotedText: true,
  qualityPreset: "standard",
  qualityToggle: true,
  transparentBackground: false,
  smea: false,
  smeaDyn: false,
  variety: false,
  fileNamePrefix: "",
};

/** NovelAI seeds are unsigned 32-bit values in exported image metadata. */
export const MAX_NAI_SEED = 0xffff_ffff;

/** Preserve the first fixed seed; subsequent images wrap in the full uint32 range. */
export function seedForBatch(seed: number, index: number): number {
  const initial = Math.min(MAX_NAI_SEED, Math.max(0, Number.isFinite(seed) ? Math.round(seed) : 0));
  const offset = Number.isSafeInteger(index) && index > 0 ? index : 0;
  return (initial + offset % (MAX_NAI_SEED + 1)) % (MAX_NAI_SEED + 1);
}

const SUPPORTED_MODEL_VALUES = new Set<string>(NAI_MODELS.map((item) => item.value));
const SUPPORTED_SAMPLER_VALUES = new Set<string>(NAI_SAMPLERS.map((item) => item.value));
const SUPPORTED_NOISE_SCHEDULES = new Set(["native", "karras", "exponential"]);

function finiteNumber(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Repair generation state restored from older releases or imported metadata. */
export function normalizeGenerateParams(value?: Partial<GenerateParams> | null): GenerateParams {
  const source = value ?? {};
  const importedModel = String(source.model ?? DEFAULT_PARAMS.model);
  const model = importedModel.replace(/-medium(?=-inpainting$|$)/, "");
  const normalizedModel = (SUPPORTED_MODEL_VALUES.has(model)
    ? model
    : DEFAULT_PARAMS.model) as NAIModel;
  const sampler = String(source.sampler ?? DEFAULT_PARAMS.sampler);
  const noiseSchedule = String(source.noiseSchedule ?? DEFAULT_PARAMS.noiseSchedule);
  const steps = Math.round(finiteNumber(source.steps, DEFAULT_PARAMS.steps));
  const cfgScale = finiteNumber(source.cfgScale, DEFAULT_PARAMS.cfgScale);
  const cfgRescale = finiteNumber(source.cfgRescale, DEFAULT_PARAMS.cfgRescale);
  const seed = Math.round(finiteNumber(source.seed, DEFAULT_PARAMS.seed));
  const ucPreset = Math.round(finiteNumber(source.ucPreset, DEFAULT_PARAMS.ucPreset));
  const smea = typeof source.smea === "boolean" ? source.smea : DEFAULT_PARAMS.smea;
  const requestedQualityPreset =
    source.qualityPreset === "standard" ||
    source.qualityPreset === "light" ||
    source.qualityPreset === "none"
      ? source.qualityPreset
      : source.qualityToggle === false
        ? "none"
        : DEFAULT_PARAMS.qualityPreset;
  const qualityPreset: QualityPreset =
    !isNAIV5Model(normalizedModel) && requestedQualityPreset === "light"
      ? "standard"
      : requestedQualityPreset;
  const dimensions = fitNAIImageSize(source.width, source.height, DEFAULT_PARAMS);
  return {
    model: normalizedModel,
    effort: source.effort === "medium" || importedModel.includes("-medium") ? "medium" : "high",
    ...(source.preservePromptText === true ? { preservePromptText: true } : {}),
    ...(normalizeMetadataReplay(source.metadataReplay) ? { metadataReplay: normalizeMetadataReplay(source.metadataReplay) } : {}),
    stylePrompt: typeof source.stylePrompt === "string" ? source.stylePrompt : "",
    positivePrompt: typeof source.positivePrompt === "string" ? source.positivePrompt : "",
    negativePrompt: typeof source.negativePrompt === "string" ? source.negativePrompt : "",
    width: dimensions.width,
    height: dimensions.height,
    steps: Math.min(50, Math.max(1, steps)),
    cfgScale: Math.min(10, Math.max(0, cfgScale)),
    cfgRescale: Math.min(1, Math.max(0, cfgRescale)),
    sampler: (SUPPORTED_SAMPLER_VALUES.has(sampler) ? sampler : DEFAULT_PARAMS.sampler) as NAISampler,
    noiseSchedule: SUPPORTED_NOISE_SCHEDULES.has(noiseSchedule) ? noiseSchedule : DEFAULT_PARAMS.noiseSchedule,
    seed: Math.min(MAX_NAI_SEED, Math.max(0, seed)),
    seedMode: source.seedMode === "fixed" ? "fixed" : "random",
    ucPreset: Math.min(3, Math.max(0, ucPreset)) as UcPreset,
    autoAppendQuotedText: source.autoAppendQuotedText !== false,
    qualityPreset,
    qualityToggle: qualityPreset !== "none",
    transparentBackground:
      isNAIV5Model(normalizedModel) && source.transparentBackground === true,
    smea,
    smeaDyn: smea && (typeof source.smeaDyn === "boolean" ? source.smeaDyn : DEFAULT_PARAMS.smeaDyn),
    variety: typeof source.variety === "boolean" ? source.variety : DEFAULT_PARAMS.variety,
    fileNamePrefix: typeof source.fileNamePrefix === "string" ? source.fileNamePrefix : "",
  };
}

export interface LastGenerationState {
  params: GenerateParams;
  charCaptions?: CharCaption[];
  batchCount: number;
  batchIntervalSeconds?: number;
  i2iParams: I2IParams;
  inpaintModel: NAIInpaintModel;
  inpaintSizeMode?: "original" | "custom";
  inpaintCustomSize?: { width: number; height: number };
  inpaintStrength: number;
  inpaintNoise: number;
  openaiEditPrompt?: string;
  inpaintPositivePrompt: string;
  brushSize: number;
  brushOpacity: number;
  brushColor?: string;
  brushShape?: InpaintBrushShape;
  brushSizeUnit?: "grid8";
  upscaleScale: UpscaleScale;
  directorTool: DirectorTool;
  augmentOptions: AugmentOptions;
}

export type InpaintBrushShape = "round" | "square";

export interface WorkingImage {
  filePath: string;
  fileUrl: string;
  width: number;
  height: number;
}

export interface I2IParams {
  enhanceMagnitude?: number;
  upscaledEnhance?: boolean;
  strength: number;
  noise: number;
  extraNoiseSeed: number;
}

/** One image's batch-redraw (img2img) request, sent per image to the main process. */
export interface BatchRedrawRequest {
  enhanceMagnitude?: number;
  runId?: string;
  imageServiceBinding?: string;
  imageBase64: string; // source image (pure base64)
  params: GenerateParams; // model/size/sampler/steps/seed/cfg + merged positive/negative prompt
  strength: number; // img2img change strength (0–1, default 0.4)
  noise?: number;
  extras?: GenerateExtras; // precise references etc.
  groupName: string; // target history group (created if missing); images saved into it
  fileNamePrefix?: string;
}

export const DEFAULT_I2I_PARAMS: I2IParams = {
  strength: 0.7,
  noise: 0,
  extraNoiseSeed: 0,
};

/** Vibe Transfer / Precise Reference — slim type sent over IPC */
export interface VibeTransferItem {
  name?: string;
  encodings?: import("./vibe-file").VibeEncoding[];
  base64: string; // pure base64 without data-URL prefix
  infoExtracted: number; // 0.0 – 1.0, new Vibe Transfer default 1.0
  strength: number; // 0.0 – 1.0, new Vibe Transfer default 1.0
}

/** Renderer store representation (adds id + preview for display) */
export interface VibeTransferImage extends VibeTransferItem {
  id: string;
  previewUrl: string; // data URL, never sent to main process
}

/** NovelAI V4.5/V5 Precise (Director) Reference — distinct from Vibe Transfer.
 * Sent over IPC; the main process emits director_reference_* fields. */
export const OUTFIT_REFERENCE_TYPES = ["costume", "character_mainoutfit", "character&style_anyoutfit"] as const;
export const PRECISE_REFERENCE_TYPES = ["character", "style", "character&style", ...OUTFIT_REFERENCE_TYPES] as const;
export type PreciseReferenceType = typeof PRECISE_REFERENCE_TYPES[number];

export function preciseReferenceType(value: unknown): PreciseReferenceType {
  return PRECISE_REFERENCE_TYPES.find(type => type === value) ?? "character";
}

export function preciseCaption(type: PreciseReferenceType, v5: boolean) {
  if (v5) return type;
  if (type === "costume") throw new Error("Outfit Reference requires V5.");
  if (type === "character_mainoutfit") return "character";
  if (type === "character&style_anyoutfit") return "character&style";
  return type;
}

/** Official V5 buckets use a 64px grid and at most one megapixel. */
export function v5ReferenceSize(width: number, height: number) {
  const aspect = Math.log(width / height);
  let best = { width: 1024, height: 1024 };
  let distance = Math.abs(aspect);
  for (let long = 1088; long <= 4096; long += 64) {
    const short = Math.floor(1024 * 1024 / long / 64) * 64;
    const candidate = width >= height ? { width: long, height: short } : { width: short, height: long };
    const delta = Math.abs(aspect - Math.log(candidate.width / candidate.height));
    if (delta < distance) { best = candidate; distance = delta; }
  }
  return best;
}
export interface PreciseReferenceItem {
  base64: string; // pure base64 (resized to an official reference resolution in main)
  type: PreciseReferenceType; // -> director_reference_descriptions[].caption.base_caption
  strength: number; // V4.5: 0–1; V5: 0–5
  fidelity: number; // V4.5: secondary = 1 - fidelity; V5: secondary = 0
  /** Legacy persisted compatibility field. NovelAI's Precise Reference UI only
   * exposes Strength and Fidelity; the main process always sends 1.0. */
  informationExtracted?: number;
}

/** Renderer store representation of a precise reference (adds id + preview) */
export interface PreciseReferenceImage extends PreciseReferenceItem {
  id: string;
  previewUrl: string; // data URL, never sent to main process
  srcWidth?: number; // original pixel size (renderer-only, for the size hint)
  srcHeight?: number;
}

/** Character prompt item — slim type sent over IPC */
export interface CharCaptionItem {
  /** Missing in older configurations means enabled. Never sent to NovelAI. */
  enabled?: boolean;
  /** Local display name, omitted from NovelAI requests. */
  name?: string;
  prompt: string;
  /** Per-character undesired content used by NovelAI V4/V4.5/V5. */
  negativePrompt?: string;
  useCoords: boolean;
  x: number; // 0.0 – 1.0
  y: number; // 0.0 – 1.0
}

/** Renderer store representation (adds id) */
export interface CharCaption extends CharCaptionItem {
  id: string;
}

/** Extras passed alongside GenerateParams to the main process */
export interface GenerateExtras {
  /** Local-only identity guard for a manually resumed station request. */
  retryAccountRevision?: string;
  vibeImages: VibeTransferItem[];
  charCaptions: CharCaptionItem[];
  preciseReferences?: PreciseReferenceItem[];
  /** Snapshot of the ordinary generation destination; never sent to NovelAI. */
  historyGroupId?: string;
  /** Official Anime/Furry mode. V4+ Furry mode injects `fur dataset,`. */
  modelMode?: ModelMode;
}

// ── Batch img2img (批量图生图) project — persisted in the store so switching
// tools/tabs never loses work; serialised verbatim by 导出/导入项目. ───────────
export type BatchRedrawStep = "import" | "params" | "prompts" | "generate";
export type BatchRedrawSizeMode = ImageToImageSizeMode | "perImage";
export type BatchRedrawItemStatus =
  "pending" | "generating" | "done" | "failed";

export interface BatchRedrawCandidate {
  /** Stable UI identifier. Generated outputs use their history item ID. */
  id: string;
  historyItemId: string;
  resultUrl: string;
  resultPath: string;
  createdAt?: string;
  actualSeed?: number;
}

export interface BatchRedrawItem {
  id: string;
  name: string;
  base64: string; // pure source base64 (preview is derived from this)
  /** Source dimensions captured at import for adaptive img2img sizing. */
  width: number;
  height: number;
  /** Explicit output size used by the per-image line-matching mode. */
  outputWidth?: number;
  outputHeight?: number;
  prompt: string;
  /** null → use the global change strength */
  strength: number | null;
  /** Per-image advanced parameter overrides (model/size/sampler/steps/cfg…). */
  overrideParams: boolean;
  params: Partial<GenerateParams>;
  status: BatchRedrawItemStatus;
  /** Every successful output is retained; one candidate is chosen for ZIP export. */
  candidates: BatchRedrawCandidate[];
  selectedCandidateId?: string;
  /** Legacy selected-output aliases kept for older UI/project compatibility. */
  resultUrl?: string; // file:// url of the latest img2img output (for display)
  resultPath?: string;
  historyItemId?: string;
  error?: string;
}

export interface BatchRedrawProject {
  groupName: string;
  items: BatchRedrawItem[];
  globalStrength: number;
  /** Defaults to the main generate screen's positive prompt ("locked" style). */
  globalStyle: string;
  /** Defaults to the main generate screen's negative prompt. */
  globalNegative: string;
  /** Full editable params for ALL models — defaults to the main screen params. */
  globalParams: GenerateParams;
  /** One shared number of candidates generated for every source image. */
  candidateCount: number;
  /** Adaptive uses each source image's nearest 64-multiple size. */
  sizeMode: BatchRedrawSizeMode;
  /** Editable one-size-per-line source, persisted with project exports. */
  sizeBulk: string;
  preciseReferences: PreciseReferenceItem[];
  vibeImages: VibeTransferItem[];
  aiMode: ReversePromptMode;
  promptBulk: string;
  step: BatchRedrawStep;
  /** Whether globals were seeded from the main screen at least once. */
  seededFromMain: boolean;
}

export interface BatchExportFile {
  filePath: string;
  /** Optional zip entry base name; the main process sanitizes it and keeps the source extension. */
  name?: string;
}

export function createDefaultBatchRedraw(
  params: GenerateParams = DEFAULT_PARAMS,
): BatchRedrawProject {
  return {
    groupName: "批量图生图",
    items: [],
    globalStrength: 0.4,
    globalStyle: "",
    globalNegative: "",
    globalParams: { ...params, fileNamePrefix: "" },
    candidateCount: 1,
    sizeMode: "adaptive",
    sizeBulk: "",
    preciseReferences: [],
    vibeImages: [],
    aiMode: "tags",
    promptBulk: "",
    step: "import",
    seededFromMain: false,
  };
}

export interface PromptVariants {
  namePrompt: string;
  featurePrompt: string;
}

/** Successful prompt conversion may carry advisory template warnings. */
export interface ConvertPromptResult {
  ok: boolean;
  result?: string;
  variants?: PromptVariants;
  validation?: {total:number;tags:number;natural:number;tagPercent:number};
  warnings?: string[];
  message: string;
}

/** In-flight/just-finished convert or reverse requests. Concurrent, not a
 * serial queue: each job fires its API call immediately on creation and is
 * updated in place when that call resolves. Not persisted across restarts. */
export type TextToolJobStatus = "processing" | "done" | "failed";

export interface TextToolJob {
  id: string;
  templateVersion?: ReversePromptTemplateVersion;
  skillVersion?: PromptSkillVersion;
  label: string;
  mode: ReversePromptMode;
  knownCharacter: boolean;
  status: TextToolJobStatus;
  result?: string;
  variants?: PromptVariants;
  warnings?: string[];
  message?: string;
  addedAt: number;
}

/** Persisted record of a completed convert/reverse result. */
export interface TextToolHistoryItem {
  id: string;
  stale?: boolean;
  templateVersion?: ReversePromptTemplateVersion;
  skillVersion?: PromptSkillVersion;
  mode: ReversePromptMode;
  knownCharacter: boolean;
  input: string;
  /** Reverse only — used to drop the record once the source image is gone,
   * same lazy-cleanup precedent as HistoryItem/pruneMissingHistoryItem. */
  sourceImagePath?: string;
  result: string;
  variants?: PromptVariants;
  warnings?: string[];
  createdAt: string;
}

export type ComicReferenceKind =
  "vibe" | "precise" | "character" | "scene" | "object";
export type ComicPanelStatus =
  "draft" | "converted" | "generating" | "done" | "failed";
export type ComicDesiredPanelCount = "auto" | number;
export type GenerateFailureKind =
  "auth" | "balance" | "reference" | "validation" | "api" | "cancelled" | "storage";

export interface ComicReferenceAsset {
  id: string;
  name: string;
  kind: ComicReferenceKind;
  scope?: ReversePromptScope;
  subjectHint?: string;
  base64: string;
  previewUrl: string;
  reversePrompt: string;
  infoExtracted: number;
  strength: number;
  useForGeneration: boolean;
}

export interface ComicPanelParamsOverride {
  enabled: boolean;
  params: Partial<GenerateParams>;
}

export interface ComicPanel {
  id: string;
  index: number;
  cnPrompt: string;
  contextSummary: string;
  enPrompt: string;
  localNegativePrompt: string;
  negativeMode: "append" | "override";
  paramsOverride: ComicPanelParamsOverride;
  status: ComicPanelStatus;
  historyItemId?: string;
  outputPath?: string;
  outputUrl?: string;
  actualAnlas?: number;
  error?: string;
}

export interface ComicProject {
  id: string;
  title: string;
  historyGroupId?: string;
  rawScript: string;
  mode: ReversePromptMode;
  desiredPanelCount: ComicDesiredPanelCount;
  globalPrompt: string;
  globalCharacterSetting: string;
  continuityBible: string;
  globalStylePrompt: string;
  globalNegativePrompt: string;
  adultBranch: boolean;
  inheritPreviousFrame: boolean;
  autoExportZip: boolean;
  globalParams: GenerateParams;
  references: ComicReferenceAsset[];
  panels: ComicPanel[];
}

export interface ComicConvertPanelInput {
  panelId: string;
  index: number;
  cnPrompt: string;
  previousCnPrompt?: string;
  nextCnPrompt?: string;
  previousPrompts: string[];
  previousSummaries: string[];
  nextSummaries: string[];
}

export interface ComicConvertRequest {
  mode: ReversePromptMode;
  /** Missing axes inherit saved conversion selections; old callers remain valid. */
  templateVersion?: ReversePromptTemplateVersion;
  skillVersion?: PromptSkillVersion;
  globalPrompt: string;
  globalCharacterSetting: string;
  continuityBible: string;
  globalStylePrompt: string;
  referencePrompts: string[];
  adultBranch: boolean;
  panels: ComicConvertPanelInput[];
}

export interface ComicConvertResult {
  ok: boolean;
  message: string;
  panels: Array<{
    panelId: string;
    enPrompt: string;
    contextSummary?: string;
    error?: string;
  }>;
}

export interface ComicConsistencyRequest {
  mode: ReversePromptMode;
  globalPrompt: string;
  globalCharacterSetting: string;
  referencePrompts: string[];
  panels: Array<Pick<ComicPanel, "id" | "index" | "cnPrompt" | "enPrompt">>;
}

export interface ComicConsistencyResult {
  ok: boolean;
  message: string;
  panels: Array<{ panelId: string; enPrompt: string; note?: string }>;
}

export interface ComicGeneratePanelRequest {
  projectId: string;
  projectTitle: string;
  historyGroupId?: string;
  panelId: string;
  panelIndex: number;
  params: GenerateParams;
  globalStylePrompt: string;
  panelPrompt: string;
  globalNegativePrompt: string;
  localNegativePrompt: string;
  negativeMode: "append" | "override";
  references: ComicReferenceAsset[];
  previousImagePath?: string;
  inheritPreviousFrame: boolean;
}

export interface ComicExportZipResult {
  ok: boolean;
  message: string;
  path?: string;
}

/** Tag-only comic workflow (schema v2). It intentionally does not accept the
 * former story splitting, reference reverse, prompt conversion, or per-panel
 * negative-prompt fields. */
export type TagComicPanelStatus = "ready" | "generating" | "done" | "failed";
export type TagComicSizeMode = "uniform" | "perPanel";
export type TagComicReferenceScope = "all" | "include" | "exclude";

export interface TagComicImageSize {
  width: number;
  height: number;
}

export interface TagComicReferenceAsset {
  id: string;
  name: string;
  filePath: string;
  fileUrl: string;
  type: PreciseReferenceType;
  strength: number;
  fidelity: number;
  informationExtracted: number;
  scope: TagComicReferenceScope;
  scopePanelIds: string[];
}

export interface TagComicPanelReference {
  referenceId: string;
  enabled: boolean;
  type: PreciseReferenceType;
  strength: number;
  fidelity: number;
  informationExtracted: number;
}

export interface TagComicReferenceImportRequest {
  projectId: string;
  sourcePath: string;
}

export interface TagComicReferenceImportResult {
  ok: boolean;
  message: string;
  asset?: TagComicReferenceAsset;
}

export interface TagComicCandidate {
  id: string;
  historyItemId: string;
  outputPath: string;
  outputUrl: string;
  createdAt: string;
  actualAnlas?: number;
}

export interface TagComicPanel {
  v5ComicFormat?: 'jp-page'|'single-panel';
  id: string;
  index: number;
  title: string;
  prompt: string;
  imageSize?: TagComicImageSize;
  preciseReferences: TagComicPanelReference[];
  paramsOverride: ComicPanelParamsOverride;
  status: TagComicPanelStatus;
  candidates: TagComicCandidate[];
  selectedCandidateId?: string;
  error?: string;
}

export interface TagComicProject {
  schemaVersion: 2;
  id: string;
  title: string;
  historyGroupId?: string;
  globalStylePrompt: string;
  globalNegativePrompt: string;
  sizeMode: TagComicSizeMode;
  initialGenerationCount: number;
  globalParams: GenerateParams;
  preciseReferences: TagComicReferenceAsset[];
  panels: TagComicPanel[];
}

export interface ComicImageService {
  binding: string;
  provider: "novelai" | "openai-images";
  model?: string;
  size?: string;
}

export interface TagComicGenerateRequest {
  /** Explicit per-panel dimensions; absence uses the saved compatible service size. */
  imageSize?: { width: number; height: number };
  imageServiceBinding?: string;
  runId?: string;
  projectId: string;
  projectTitle: string;
  historyGroupId?: string;
  panelId: string;
  panelIndex: number;
  params: GenerateParams;
  globalStylePrompt: string;
  panelPrompt: string;
  globalNegativePrompt: string;
  preciseReferences: Array<
    TagComicPanelReference & { filePath: string }
  >;
}

export interface TagComicExportZipRequest {
  project: TagComicProject;
}

export interface AiCallLogEntry {
  id: string;
  time: number;
  label: string;
  api: "vision" | "convert" | "translate";
  model: string;
  systemPrompt: string;
  userText: string;
  ok: boolean;
  response: string;
}

export const NAI_INPAINT_MODELS = [
  {
    label: "NAI Diffusion V5 Full Inpaint（推荐）",
    value: "nai-diffusion-5-full-inpainting",
  },
  {
    label: "NAI Diffusion V5 Curated Inpaint",
    value: "nai-diffusion-5-curated-inpainting",
  },
  {
    label: "NAI Diffusion 4.5 Full Inpaint（推荐）",
    value: "nai-diffusion-4-5-full-inpainting",
  },
  {
    label: "NAI Diffusion 4.5 Curated Inpaint",
    value: "nai-diffusion-4-5-curated-inpainting",
  },
  { label: "NAI Diffusion 4 Full Inpaint", value: "nai-diffusion-4-full-inpainting" },
  {
    label: "NAI Diffusion 4 Curated Inpaint",
    value: "nai-diffusion-4-curated-inpainting",
  },
  { label: "NAI Diffusion 3 Inpaint", value: "nai-diffusion-3-inpainting" },
] as const;

export type NAIInpaintModel = (typeof NAI_INPAINT_MODELS)[number]["value"];
export type UpscaleScale = 2 | 4 | "max";
export const MAX_NAI_UPSCALE_INPUT_PIXELS = 3 * 1024 * 1024;
export const MAX_NAI_UPSCALE_OUTPUT_DIMENSION = 4096;
export const MAX_NAI_DIRECTOR_INPUT_PIXELS = 1024 * 1024;

export const DIRECTOR_TOOLS = [
  { label: "移除背景", value: "bg-removal", hasPrompt: false },
  { label: "线稿提取", value: "lineart", hasPrompt: false },
  { label: "草图化", value: "sketch", hasPrompt: false },
  { label: "上色", value: "colorize", hasPrompt: true },
  { label: "表情迁移", value: "emotion", hasPrompt: true },
  { label: "去除杂乱", value: "declutter", hasPrompt: false },
] as const;

export type DirectorTool = (typeof DIRECTOR_TOOLS)[number]["value"];

export const EMOTION_OPTIONS = [
  { label: "中性（Neutral）", value: "neutral" },
  { label: "开心（Happy）", value: "happy" },
  { label: "悲伤（Sad）", value: "sad" },
  { label: "愤怒（Angry）", value: "angry" },
  { label: "惊讶（Surprised）", value: "surprised" },
  { label: "害怕（Scared）", value: "scared" },
  { label: "厌恶（Disgusted）", value: "disgusted" },
  { label: "惊叹（Amazed）", value: "amazed" },
] as const;

export type EmotionValue = (typeof EMOTION_OPTIONS)[number]["value"];

export interface AugmentOptions {
  defry: number;
  colorizePrompt: string;
  emotion: EmotionValue;
  emotionLevel: number;
}

export const DEFAULT_AUGMENT_OPTIONS: AugmentOptions = {
  defry: 0,
  colorizePrompt: "",
  emotion: "happy",
  emotionLevel: 0,
};

export interface TokenStatus {
  valid: boolean;
  message: string;
  tierName?: string;
  tierLevel?: number;
  anlasBalance?: number;
  expiresAt?: string;
  hasActiveSubscription?: boolean;
  opusUsage?: OpusGenerationUsage;
  opusUsageUpdatedAt?: number;
}

export interface OpusGenerationUsage {
  /** Remaining V5 allowance percentage returned by NovelAI `/user/data`. */
  percent: number;
  /** Official flag indicating the free allowance has been exhausted. */
  isNegative: boolean;
  /** Seconds required to refill one percentage point. */
  timeUntilNextPercent: number;
}

export interface AccountSummary {
  /** Managed account identity, never a credential. Reject late results for another account. */
  accountId?: string;
  hasToken: boolean;
  tierName?: string;
  tierLevel?: number;
  anlasBalance?: number;
  expiresAt?: string;
  hasActiveSubscription?: boolean;
  opusUsage?: OpusGenerationUsage;
  opusUsageUpdatedAt?: number;
  // True when this summary is a cached copy returned because a live refresh
  // failed — the balance may be out of date and must be labelled as such.
  stale?: boolean;
}

export type AnlasQuoteFeature =
  "generate" | "i2i" | "inpaint" | "upscale" | "director";
// "official-api" = price returned by NovelAI's /request-price endpoint (authoritative).
// "estimate-formula"/"estimate-fixed" = our local web-frontend formula / fixed rules,
// which are close but NOT guaranteed to match the final charge — must be shown as estimates.
export type AnlasQuoteSource =
  "relay-api" | "official-api" | "estimate-formula" | "estimate-fixed" | "unavailable";
export type AnlasQuoteUnavailableReason =
  | "missing-token"
  | "missing-image"
  | "missing-params"
  | "image-too-large";

export interface AnlasQuoteRequest {
  feature: AnlasQuoteFeature;
  params?: GenerateParams;
  extras?: GenerateExtras;
  batchCount?: number;
  i2iParams?: I2IParams;
  inpaintModel?: NAIInpaintModel;
  inpaintStrength?: number;
  inpaintNoise?: number;
  maskBase64?: string | null;
  upscaleScale?: UpscaleScale;
  directorTool?: DirectorTool;
  image?: Pick<WorkingImage, "width" | "height"> | null;
  account?: AccountSummary;
  /** Vibe refs already covered by the active run / earlier queued jobs (encoded once). */
  alreadyQueuedVibes?: number;
  /** Optional queued job / run ownership ids so pinned vibe cache entries are released strictly by owner. */
  queueJobId?: string;
  runId?: string;
}

export interface AnlasQuoteResult {
  /** Independent relay tariffs are unknown; amount is only a conservative local budget estimate. */
  billingContext?: "independent-relay" | "langbai-points";
  perRequestPoints?: number;
  /** Official frontend formula without subscription discounts, NOT a relay invoice. */
  referenceAmount?: number;
  /** Account snapshot that actually produced the quote; never a credential. */
  accountId?: string;
  ok: boolean;
  amount?: number;
  source?: AnlasQuoteSource;
  reason?: AnlasQuoteUnavailableReason;
  balance?: number;
  insufficient?: boolean;
  message: string;
  details?: string[];
}

export interface HistoryItem {
  /** Local generation completion, never the official server epoch or filesystem mtime. */
  generatedAt?: string;
  generatedAtSource?: "local-completion";
  generatedImageSha256?: string;
  /** Compatible-provider request receipt. No URL or credential is persisted here. */
  generationProvider?: "openai-images";
  compatibleRequest?: Record<string, unknown>;
  id: string;
  filePath: string;
  fileUrl: string;
  date: string;
  createdAt: string;
  groupId?: string;
  params: GenerateParams;
  charCaptions?: CharCaptionItem[];
  actualSeed: number;
  model: string;
  width: number;
  height: number;
  feature?: string;
  comicProjectId?: string;
  comicPanelNo?: number;
}

export interface HistoryGroup {
  id: string;
  name: string;
  createdAt: string;
}

export interface GenerateResult {
  ok: boolean;
  message: string;
  items: HistoryItem[];
  actualSeed?: number;
  failureKind?: GenerateFailureKind;
  statusCode?: number;
  insufficientBalance?: boolean;
  remainingBalance?: number;
  requiredPoints?: number;
  /** Endpoint requires review before another independent queue item is sent. */
  routeReview?: boolean;
  /** Only for verified pre-submission rejections from the first-party relay. */
  retryAfterSeconds?: number;
}

export interface GenerationPreviewEvent {
  requestId: string;
  progress: number;
  currentStep?: number;
  totalSteps?: number;
  sampleIndex: number;
  imageDataUrl: string;
}

export interface SingleImageResult {
  ok: boolean;
  message: string;
  item?: HistoryItem;
  failureKind?: GenerateFailureKind;
  statusCode?: number;
  insufficientBalance?: boolean;
  remainingBalance?: number;
  requiredPoints?: number;
}

export type PickerMemorySlot = "preciseReference" | "metadataRestore";

export type PickerDirectoryMap = Partial<Record<PickerMemorySlot, string>>;

export interface MemoryImagePickerOptions {
  slot: PickerMemorySlot;
  title?: string;
  extensions?: string[];
}

export type CharacterCardColumns = 1 | 2;

export interface PickedMemoryImageResult {
  ok: boolean;
  canceled?: boolean;
  fileName?: string;
  mimeType?: string;
  bytes?: Uint8Array;
  lastModified?: number;
  filePath?: string;
  message?: string;
}

export interface LoadImageResult {
  ok: boolean;
  image?: WorkingImage;
  metadata?: {
    imported: ImportedParams;
    characterCaptions: CharCaptionItem[];
  };
  message?: string;
}

export interface MetadataSnapshotPayload {
  name: string;
  type: string;
  lastModified: number;
  base64: string;
}

export interface MetadataSnapshotResult {
  ok: boolean;
  snapshot?: MetadataSnapshotPayload;
  message?: string;
}

export type DataBackupCategory =
  | "tavernAgent"
  | "styleLab"
  | "configuration"
  | "apiCredentials"
  | "agentWorkspace"
  | "artistLibrary"
  | "textHistory"
  | "referencePresets"
  | "imageHistory"
  | "promptPresets"
  | "workspaceData";

export interface DataBackupExportRequest {
  categories: DataBackupCategory[];
  /** App-owned localStorage values. The main process cannot read Chromium's
   * storage directly, so the renderer supplies this portable workspace layer. */
  workspaceData?: Record<string, string>;
  destination?: "dialog" | "automatic" | "internal";
}

export interface DataBackupCategorySummary {
  category: DataBackupCategory;
  items: number;
  bytes: number;
}

export interface DataBackupInspectResult {
  ok: boolean;
  cancelled?: boolean;
  message?: string;
  path?: string;
  formatVersion?: number;
  createdAt?: string;
  sourcePlatform?: string;
  appVersion?: string;
  categories: DataBackupCategorySummary[];
  requiresConfigurationConfirmation?: boolean;
}

export interface DataBackupImportRequest {
  path: string;
  categories: DataBackupCategory[];
  /** Must be true whenever configuration or API credentials are selected.
   * The settings screen only sets it after the dedicated second confirmation. */
  confirmConfigurationOverwrite: boolean;
  currentWorkspaceData?: Record<string, string>;
}

export interface DataBackupRecovery {
  kind: "agent" | "detective";
  id: string;
  path: string;
  status: "restored" | "staged" | "available";
}
export interface DataBackupImportResult {
  quickCards?: import("./quick-card-backup").CardRecord[];
  ok: boolean;
  message: string;
  imported: number;
  skipped: number;
  renamed: number;
  /** Non-destructive renderer storage additions. Existing conflicting keys are
   * intentionally returned but never silently overwritten by the main process. */
  workspaceData?: Record<string, string>;
  rescueBackupPath?: string;
  /** Complete native recovery folders; existing active workspaces are preserved. */
  recoveryPaths?: string[];
  recoveries?: DataBackupRecovery[];
}

// Private control fields on the existing string-map IPC, never portable workspace keys.
export const AUTO_BACKUP_STAGE = "studio:automatic-backup-stage";
export const AUTO_BACKUP_TICKET = "studio:automatic-backup-ticket";

export interface AutomaticBackupRetryInfo {
  reason: "failed" | "interrupted" | "storage";
  firstAttemptAt: number;
  failedAt: number;
  nextRetryAt: number;
  failures: number;
}

export interface DataBackupOperationResult {
  ok: boolean;
  cancelled?: boolean;
  message: string;
  path?: string;
  categories?: DataBackupCategorySummary[];
  automaticPreparation?: { ticket: string; includeImages: boolean };
  automaticRetry?: AutomaticBackupRetryInfo;
  automaticSkipped?: boolean;
}

export interface DataBackupStatus {
  directory: string;
  automaticEnabled: boolean;
  intervalHours: number;
  retentionCount: number;
  latestPath?: string;
  latestCreatedAt?: string;
  backupCount: number;
  totalBytes: number;
  due: boolean;
  automaticRunning?: boolean;
  automaticRetry?: AutomaticBackupRetryInfo;
}

export type ResourceDatabaseId = "tagCatalog" | "cooccurrence";

export interface ResourceDatabaseStatus {
  id: ResourceDatabaseId;
  label: string;
  description: string;
  installed: boolean;
  valid: boolean;
  version: string;
  count: number;
  sizeBytes: number;
  downloadBytes: number;
  databaseBytes: number;
  downloading: boolean;
  resumableBytes: number;
  hasPrevious: boolean;
  replacementRequiresConfirmation: boolean;
  sourceName: string;
  sourceUrl: string;
  license: string;
  message?: string;
}

export interface ResourceCacheStats {
  memoryEntries: number;
  memoryHits: number;
  memoryMisses: number;
  memoryHitRate: number;
}

export interface ResourceDatabaseOverview {
  dataDirectory: string;
  resources: ResourceDatabaseStatus[];
  cache: ResourceCacheStats;
}

export type ResourceDatabaseProgressPhase =
  | "downloading"
  | "paused"
  | "verifying"
  | "extracting"
  | "installing"
  | "complete"
  | "error";

export interface ResourceDatabaseProgressEvent {
  id: ResourceDatabaseId;
  phase: ResourceDatabaseProgressPhase;
  receivedBytes: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSecond: number;
  message: string;
}

export interface ResourceDatabaseDownloadResult {
  ok: boolean;
  paused?: boolean;
  requiresConfirmation?: boolean;
  message: string;
}

export interface PromptTemplate {
  id: string;
  name: string;
  prefix: string;
  suffix: string;
  negativePrompt: string;
}

export interface StylePromptPreset {
  coverImageId?: string;
  rating?: number;
  usageCount?: number;
  sortOrder?: number;
  id: string;
  name: string;
  prompt: string;
  /** Stable user-created folder name. Legacy presets are migrated to Default. */
  group: string;
  createdAt: string;
  previewImages?: StylePromptPreviewImage[];
}

/** A reusable positive-prompt preset. Reference images are visual notes only:
 * applying the preset replaces the positive prompt text and never injects an
 * image into generation, i2i, vibe transfer, or precise reference inputs. */
export interface PositivePromptPreset {
  /** Optional complete character configuration, stored in the same preset library. */
  captions?: CharCaptionItem[];
  id: string;
  name: string;
  /** Optional folder/collection name (e.g. a character name) used to stack and group presets. */
  group?: string;
  prompt: string;
  createdAt: string;
  previewImages?: StylePromptPreviewImage[];
}

/** A reusable text fragment inserted into the prompt being edited. Unlike a
 * positive prompt preset it never replaces the complete positive prompt and
 * carries no preview images or generation state. */
export interface PromptChunk {
  id: string;
  name: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export type ReferencePresetKind = "vibe" | "precise";

/** Durable, named reference image stored under the app's userData directory.
 * The JSON shape intentionally matches the mobile .nairp manifest so archives
 * can move between desktop, Android and iOS without conversion. */
export interface ReferencePreset {
  id: string;
  name: string;
  group: string;
  kind: ReferencePresetKind;
  filePath: string;
  fileUrl: string;
  createdAt: string;
  infoExtracted: number;
  strength: number;
  preciseType: PreciseReferenceType;
  fidelity: number;
  informationExtracted: number;
  width: number;
  height: number;
  /** Stable remote catalog id, when downloaded from the online character library. */
  sourceId?: string;
  /** Localized catalog metadata keeps downloaded preset labels language-aware offline. */
  sourceNames?: Partial<Record<AppLanguage, string>>;
  sourceGameNames?: Partial<Record<AppLanguage, string>>;
  sourceGameId?: string;
  sourceCategory?: string;
}

export interface ReferencePresetLibrary {
  groups: string[];
  presets: ReferencePreset[];
}

export interface ReferencePresetSaveRequest {
  name: string;
  group?: string;
  kind: ReferencePresetKind;
  base64: string;
  extension?: string;
  infoExtracted?: number;
  strength?: number;
  preciseType?: PreciseReferenceType;
  fidelity?: number;
  informationExtracted?: number;
  width?: number;
  height?: number;
  sourceId?: string;
  sourceNames?: Partial<Record<AppLanguage, string>>;
  sourceGameNames?: Partial<Record<AppLanguage, string>>;
  sourceGameId?: string;
  sourceCategory?: string;
}

export interface ReferencePresetExportRequest {
  presetId?: string;
  group?: string;
}

export interface ReferencePresetOperationResult {
  ok: boolean;
  message?: string;
  library?: ReferencePresetLibrary;
  preset?: ReferencePreset;
  base64?: string;
  path?: string;
  count?: number;
}

export interface StylePromptPreviewImage {
  id: string;
  name: string;
  filePath: string;
  fileUrl: string;
  createdAt: string;
}

/** A single tag suggestion from the NAI suggest-tags endpoint */
export interface TagSuggestion {
  tag: string;
  count: number;
  /** 0=general, 1=artist, 3=copyright, 4=character, 5=meta */
  category: number;
  /** Label from the selected dictionary, if available. */
  description?: string;
  localizedDescription?: boolean;
}

/** Lazy catalogs used by the random artist-string style picker. Danbooru has
 * no dedicated visual-style category, so the visual scopes are an explicit,
 * conservative taxonomy over general tags. `style` means canonical
 * `_(style)` tags and `copyright` means every category-3 source tag. */
export type ArtistStyleCatalogScope =
  | "all"
  | "quality"
  | "render3d"
  | "medium"
  | "lighting"
  | "color"
  | "texture"
  | "stylization"
  | "style"
  | "copyright";

export interface ArtistStyleCatalogResult {
  items: TagSuggestion[];
  total: number;
  source: "catalog" | "bilingual" | "none";
}

export interface ArtistStylePreviewResult {
  tag: string;
  imageUrl: string;
  sourceUrl: string;
  postUrl: string;
  width: number;
  height: number;
}

export interface ArtistStylePreviewPage {
  tag: string;
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  items: ArtistStylePreviewResult[];
}

export type AppLanguage = "zh-CN" | "zh-TW" | "en-US" | "ja-JP" | "ko-KR";

export interface OutputMigrationNotice {
  id: string; status: "recovered" | "failed"; sourcePaths: string[]; targetPath: string; copiedFiles: number; error?: string;
}

export interface CompatibleImageSettings {
  baseUrl: string;
  model: string;
  size: string;
  responseFormat: "auto" | "b64_json" | "url";
  extensions?: Record<string, unknown>;
}

export interface OpenAIInpaintRequest {
  sourceFilePath?: string;
  /** Natural-language edit instruction. */
  prompt: string;
  maskBase64: string;
  region?: import("./focused-inpaint").InpaintRegion;
  /** Composite only the masked area back onto the source (default true). */
  pasteBack?: boolean;
  settingsOverride?: Partial<import("./openai-image-edit").OpenAIImageEditSettings>;
}

export interface CompatibleGenerationRequest {
  /** Renderer snapshot binding; trusted Agent callers use their separate provider binding. */
  expectedImageServiceRevision?: string;
  prompt: string;
  n: number;
  historyGroupId?: string;
  fileNamePrefix?: string;
}

export interface McpServerStatus { running: boolean; port: number; url: string; error: string }

export interface AppSettings {
  /** Runtime-only account identity and process-keyed credential/endpoint revision; no secret. */
  naiAccountId?: string;
  /** Public mode flag only; the account credential remains in the account vault. */
  naiRelayImageAccount?: boolean;
  naiPointsAccount?: boolean;
  naiAccountRevision?: string;
  /** Applies to ordinary text-to-image only; other NovelAI tools retain their own provider. */
  imageProvider?: "novelai" | "openai-images";
  compatibleImage?: CompatibleImageSettings;
  imageApiKey?: string;
  /** OpenAI Images edits (inpainting) — official API or a compatible relay. */
  openaiImageEdit?: import("./openai-image-edit").OpenAIImageEditSettings;
  openaiImageEditApiKey?: string;
  /** Engine used by the inpaint panel. */
  inpaintEngine?: "novelai" | "openai";
  /** Process-local revision: never persisted or included in provider requests. */
  imageServiceRevision?: string;
  imageServiceVersion?: number;
  /** Runtime-only fields whose original ciphertext is retained for recovery. */
  credentialIssues?: string[];
  outputMigrationNotice?: OutputMigrationNotice | null;
  /** Retain recovery sources until the user has moved them out of the replaceable app directory. */
  protectedOutputPaths?: string[];
  hasOnboarded: boolean;
  language: AppLanguage;
  outputDir: string;
  /** Online-gallery download root. Empty means the first download asks once. */
  onlineGalleryDownloadDir: string;
  /** Folder for the app.log error log. Empty = default <userData>/logs. */
  logDir: string;
  apiBaseUrl: string;
  imageBaseUrl: string;
  // Allow sending the NovelAI Bearer token to the configured relay endpoint.
  // Default true for new settings; preserve explicitly saved false values.
  // Disabling access never reroutes an existing credential to another origin.
  allowCustomEndpoint: boolean;
  harnessAutoUpdatePlugins?: boolean;
  proxyMode: "auto" | "http" | "direct" | "socks" | "custom";
  // Manual proxy override. Empty in auto/direct modes. Accepts
  // http://host:port or socks5://host:port.
  proxyUrl: string;
  // Per-category proxy opt-out (all default true = everything goes through proxy).
  proxyForNai: boolean;
  proxyForMcp: boolean;
  proxyForAi: boolean;
  proxyForUpdate: boolean;
  proxyForTranslate: boolean;
  /** Preferred app update/download source: GitHub or CNB.cool China mirror. */
  updateSource: "github" | "cnb";
  completionSound?: { enabled: boolean; volume: number; dataUrl: string; name: string };
  uiTypography?: import("./typography").UiTypography;
  automaticComparison?: import("./automatic-comparison").AutomaticComparison;
  theme: "light" | "dark" | "system";
  /** Explicit accessibility preference. It is intentionally independent from
   * Windows' generic animation-effects flag so performance tuning does not
   * silently disable every product transition. */
  reduceMotion: boolean;
  /** Windows only; false or missing preserves the normal close-and-quit behavior. */
  /** null asks on close; true hides to the tray; false quits. */
  closeToTray?: boolean | null;
  autoComplete: boolean;
  weightHighlight: boolean;
  promptRandomizer: boolean;
  superDrop: boolean;
  /** Show intermediate NovelAI generation frames. Defaults on; unsupported
   * endpoints safely keep using the normal ZIP response. */
  streamPreviewEnabled: boolean;
  /** Fork: local MCP server (127.0.0.1 only) for external agents. Default off. */
  mcpServerEnabled?: boolean;
  mcpServerPort?: number;
  /** Bearer token required by the MCP server. Encrypted at rest. */
  mcpServerToken?: string;
  /** Highest estimated Anlas cost a single MCP tool call may spend. 0 = only free operations. */
  mcpMaxAnlasPerCall?: number;
  showFloatingToolbar: boolean;
  historyJumpAfterGenerate: boolean;
  historyRetentionDays: number;
  /** Write app.log (errors + call info). Default on. */
  loggingEnabled: boolean;
  /** Keep the generation metadata (prompt / seed / params, embedded in the saved
   * PNG) on disk. Default on. Turn off to save clean images with the embedded
   * info stripped — useful before sharing. */
  keepImageMetadata: boolean;
  /** File format for saved NovelAI generations. "webp" is lossless (pixel-exact,
   * alpha kept); with metadata on it carries NovelAI's WebP EXIF layout. Older
   * settings without this field keep saving PNG. */
  imageOutputFormat?: ImageOutputFormat;
  /** Preserve original PNG bytes on desktop image copy. Explicit opt-in;
   * omitted in older settings/clients means OFF, independent of disk saving. */
  copyImageMetadata?: boolean;
  /** Local portable archive schedule. Manual exports still select every
   * category by default. Automatic archives stay metadata-only unless the
   * user explicitly opts into copying the potentially very large image set. */
  autoBackupEnabled: boolean;
  autoBackupIntervalHours: number;
  autoBackupRetentionCount: number;
  autoBackupIncludeImages: boolean;
  /** Internal one-time migration marker for the lightweight auto-backup
   * policy. Optional so archives/settings from older clients remain valid. */
  autoBackupAssetPolicyVersion?: number;
  /** Empty = <userData>/backups. */
  backupDir: string;
  // Vision / Reverse-prompt
  visionApiUrl: string;
  visionApiKey: string;
  visionApiModel: string;
  visionSystemPrompt: string;
  reversePromptMode: ReversePromptMode;
  /** Built-in reverse template generation selected on the reverse page. */
  reversePromptTemplateVersion: ReversePromptTemplateVersion;
  // Per-version reverse-prompt system templates (empty = built-in default).
  reversePromptTemplates: ModePromptTemplates;
  reversePromptTemplatesV45: ModePromptTemplates;
  reversePromptSkillVersion?: PromptSkillVersion;
  reversePromptTemplatesV2?: ModePromptTemplates;
  /** Template-library revision only; bodies are stored separately. */
  templateLibraryRevision?: string;
  /** Built-in DSH Infinite Gen 3 adapter, scoped to Tavern image, reverse, and convert only. */
  reverseConvertDshEnabled: boolean;
  reverseConvertDshMode: "focused" | "strict";
  /** User-manageable SillyTavern JSON presets shared by AI reverse and prompt conversion. */
  reverseConvertPromptPresets: import("./tavern/image-task-preset").ImageTaskPromptPreset[];
  reverseConvertPromptPresetId: string;
  /** Independent selections; old shared selection is retained for compatibility. */
  convertSystemPromptPresetId?: string;
  reverseSystemPromptPresetId?: string;
  // Legacy per-mode comic storyboard templates. Kept for migration only.
  comicAnalyzePromptTemplates: ModePromptTemplates;
  // Current single storyboard analysis template used by the comic generator.
  /** Retained only for importing legacy backups; no splitting endpoint. */
  comicAnalyzePromptTemplate: string;
  promptOptimizeTemplate: string;
  promptAssistantTemplate: string;
  /** Independent editor mode; absent legacy settings default to mixed. */
  promptAssistantMode?: ReversePromptMode;
  promptAssistantTemplateVersion?: ReversePromptTemplateVersion;
  promptAssistantSkillVersion?: PromptSkillVersion;
  promptOptimizeTemplateV2?: string;
  promptAssistantTemplateV2?: string;
  // Text-only prompt conversion API, intentionally separated from vision reverse-prompt.
  convertApiUrl: string;
  convertApiKey: string;
  convertApiModel: string;
  convertSystemPrompt: string;
  // Character Tavern model provider. Desktop and mobile both connect directly
  // to the selected provider using the protocol below.
  agentApiProtocol: import("./agent/types").AgentProviderProtocol;
  agentApiBaseUrl: string;
  agentApiKey: string;
  agentApiModel: string;
  savedAgentModels?: import("./agent/model-selections").SavedAgentModel[];
  agentReasoningEffort?: import("./agent/types").AgentReasoningEffort;
  agentProviderName: string;
  agentContextWindow: number;
  agentMaxOutputTokens: number;
  agentUiPreferences?: import("./agent/preferences").AgentUiPreferences;
  agentAutoCompact: boolean;
  agentAutoCompactThreshold: number;
  agentVisionEnabled: boolean;
  // Convert output type + per-mode conversion system templates.
  /** Agent defaults to mixed independently of the workbench tab selection. */
  agentPromptTemplateMode?: ReversePromptMode;
  convertMode: ReversePromptMode;
  convertPromptTemplateVersion: ReversePromptTemplateVersion;
  convertPromptTemplates: ModePromptTemplates;
  convertPromptTemplatesV45: ModePromptTemplates;
  convertPromptSkillVersion?: PromptSkillVersion;
  convertPromptTemplatesV2?: ModePromptTemplates;
  // Optional Danbooru / MCP-compatible tag search service.
  tagServerEnabled: boolean;
  tagServerUrl: string;
  tagServerApiKey: string;
  // Transport for the tag service. "rest" = plain HTTP endpoints; "http" =
  // Streamable HTTP MCP (DanbooruSearchOnline); "sse" = legacy HTTP+SSE MCP;
  // "stdio" = spawn a local MCP server process.
  tagServerType: TagServerType;
  // For stdio MCP: the command + args to launch the server.
  tagServerCommand: string;
  tagServerArgs: string;
  // MCP tool name to call for tag search (DanbooruSearchOnline: search_tags).
  tagServerTool: string;
  tagServerRelatedTool?: string;
  tagServerArtistTool?: string;
  // Which features consume the tag/MCP service. The capsule defaults on once the
  // service is configured; reverse / convert are opt-in.
  mcpForCapsule: boolean;
  mcpForReverse: boolean;
  mcpForConvert: boolean;
  // Translation
  translateProvider: TranslateProvider;
  translateTargetLanguage?: string; // system follows the current app language
  translateSourceLanguage?: string; // auto detects until explicitly selected
  translateRealtime?: boolean; // opt-in, old/manual behavior remains default
  baiduAppId: string;
  baiduSecret: string;
  translateAiApiUrl: string;
  translateAiApiKey: string;
  translateAiModel: string;
  activeHistoryGroupId: string;
  // Persisted save destination for ordinary generation, independent from the
  // history panel's current filter (`activeHistoryGroupId`).
  generationGroupId: string;
  // Anime vs Furry model family (official site offers both; anime is default).
  modelMode: ModelMode;
  // Saved/locked style + negative prompts. When locked, they persist across
  // sessions and are protected from reset / template overwrites.
  lockStylePrompt: boolean;
  lockNegativePrompt: boolean;
  savedStylePrompt: string;
  savedNegativePrompt: string;
  // Filename template for saved images. Tokens: {date} {time} {seq} {seed} {model} {ext}
  imageNameTemplate: string;
  // Prompt templates
  promptTemplates: PromptTemplate[];
  // Named style-prompt presets available from the generation panel.
  stylePromptPresets: StylePromptPreset[];
  stylePromptPresetSort?: string;
  characterPromptPresets?: import('./character-presets').CharacterPromptPreset[];
  // Stored separately so empty user-created groups survive restarts.
  stylePromptPresetGroups: string[];
  // Positive-only reusable prompt presets shared by Generate and compatible
  // artist-string tools. Optional images are view-only notes (maximum three).
  negativePromptPresets: import("./negative-prompt-library").NegativePromptPreset[];
  positivePromptPresets: PositivePromptPreset[];
  // Stored separately so empty user-created positive-preset folders survive restarts.
  positivePromptPresetGroups?: string[];
  // Small reusable phrases inserted into any positive/character prompt. These
  // are intentionally stored separately from whole-prompt presets.
  promptChunks: PromptChunk[];
  // User-saved custom image size presets (64px-aligned NovelAI dimensions).
  customSizePresets?: import("./custom-size-presets").CustomSizePreset[];
  // Dedicated CFG scale for Enhance mode (1-10, step 0.1, default 6).
  enhanceCfg?: number;
  // Shared quick-pick strength values for Precise Reference (0-5, default [2.55]).
  preciseStrengthPresets?: number[];
  // Character Prompt modal card layout preference (default 2 columns).
  characterCardColumns?: CharacterCardColumns;
  // Independent remembered directories for designated image pickers only.
  pickerDirectories?: PickerDirectoryMap;
  // Last app version whose "What's New" dialog the user acknowledged on this device.
  lastSeenReleaseVersion?: string;
  lastGenerationState: LastGenerationState | null;
  // Per-tool opt-out for restoring lastGenerationState across restarts.
  // All default true (today's behavior); turning one off means that tool
  // falls back to hardcoded defaults on next launch instead of restoring
  // what was last used there.
  persistGenerateParams: boolean;
  persistI2IParams: boolean;
  persistInpaintParams: boolean;
  persistUpscaleParams: boolean;
  persistDirectorParams: boolean;
}

export type SettingKey = keyof AppSettings;

export interface UpdateInfo {
  /** true when a newer release is available on GitHub or CNB.cool */
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion?: string;
  releaseUrl?: string;
  /** Which verified update source answered this check ("github" or "cnb"). */
  source?: "github" | "cnb";
  /** populated when the check itself failed (network / rate limit) */
  error?: string;
}

/**
 * Windows downloads a verified NSIS installer from the user's preferred source
 * and automatically retries the other mirror. Other desktop platforms use
 * UpdateInfo.releaseUrl manually.
 */
export type UpdateProgressEvent =
  | { kind: "checking" }
  | { kind: "available"; version: string }
  | { kind: "not-available" }
  | { kind: "progress"; percent: number }
  | { kind: "downloaded"; version: string }
  | { kind: "error"; message: string };

export interface AiModelListResult {
  ok: boolean;
  message: string;
  models: string[];
}

/** Compatible generation parameters extracted from embedded image metadata. */
export interface ImportedParams {
  preservePromptText?: boolean;
  metadataReplay?: MetadataReplay;
  positivePrompt?: string;
  negativePrompt?: string;
  stylePrompt?: string;
  model?: NAIModel;
  effort?: NAIEffort;
  steps?: number;
  cfgScale?: number;
  cfgRescale?: number;
  sampler?: NAISampler;
  noiseSchedule?: string;
  seed?: number;
  seedMode?: "fixed" | "random";
  width?: number;
  height?: number;
  smea?: boolean;
  smeaDyn?: boolean;
  ucPreset?: UcPreset;
  qualityToggle?: boolean;
  qualityPreset?: QualityPreset;
  transparentBackground?: boolean;
  variety?: boolean;
}

export type CopyImageMetadataResult = { status: "copied" | "unsupported" | "failed" };

export interface NaiDesktopApi {
  artistLookupRead(kind: "identity", input: string): Promise<import("./artist-lookup").ArtistHit[]>;
  artistLookupRead(kind: "preview", input: string): Promise<import("./artist-lookup").ArtistPreview[]>;
  /** Fixed public official parser assets only; never image bytes or account credentials. */
  fetchOfficialMetadataAsset?: (assetId: string) => Promise<Uint8Array>;
  cancelOfficialMetadataAssetDownloads?: () => Promise<void>;
  listUiFonts: () => Promise<import("./typography").UiFont[]>;
  importUiFont: () => Promise<import("./typography").UiFont | null>;
  readUiFont: (id: string) => Promise<string>;
  removeUiFont: (id: string) => Promise<void>;
  favoritesStatus: (src:string) => Promise<import('./favorites-types').ImageFavorite|null>;
  favoritesList: (options?: {resolveGeneratedAt?: boolean}) => Promise<import('./favorites-types').ImageFavoriteLibrary>;
  favoritesAdd: (src:string) => Promise<{item:import('./favorites-types').ImageFavorite;duplicate:boolean}>;
  favoritesRename: (id:string,name:string) => Promise<import('./favorites-types').ImageFavorite>;
  favoritesRemove: (id:string) => Promise<{removed:boolean;filesRetained:boolean}>;
  favoritesChooseDirectory: () => Promise<string|null>;
  onImageCopyNotice?: (callback:(message:string)=>void) => ()=>void;
  onImageParametersRequested?: (callback:(filePath:string)=>void) => ()=>void;
  /** Fork: local MCP server. */
  mcpStatus: () => Promise<McpServerStatus>;
  mcpRegenerateToken: () => Promise<McpServerStatus>;
  onMcpHistoryCatalogChanged?: (notify:()=>void)=>()=>void;
  onMcpStyleCatalogChanged?: (notify:()=>void)=>()=>void;
  onMcpWorkbenchReference?: (apply:(command:import('./mcp-workbench-references').WorkbenchCommand)=>unknown)=>()=>void;
  onMcpEvent: (callback:(event:{kind:'history'|'history-groups';date?:string;count:number})=>void) => ()=>void;
  onFavoritesChanged: (callback:(notice:{message:string})=>void) => ()=>void;
  onStudioAgentRequest?: (callback:(request:import('./studio-agent-contract').StudioAgentRequest)=>void) => ()=>void;
  replyStudioAgent: (id:string,reply:import('./studio-agent-contract').StudioAgentReply) => Promise<void>;
  commitStudioSetting: (id:string,key:SettingKey,expected:AppSettings[SettingKey],value:AppSettings[SettingKey]) => Promise<void>;
  harnessSetAutoPluginUpdates: (enabled:boolean) => Promise<import("./harness-types").HarnessPluginAutoState>;
  harnessCheckPluginUpdates: () => Promise<import("./harness-types").HarnessPluginAutoState>;
  harnessSnapshot: () => Promise<import("./harness-types").HarnessSnapshot>;
  harnessStart: () => Promise<import("./harness-types").HarnessSnapshot>;
  harnessStop: () => Promise<import("./harness-types").HarnessSnapshot>;
  harnessPlanDownload: (kind: 'component' | 'official', reinstall?: boolean) => Promise<{token:string;version:string;bytes:number;official?:boolean;pluginUpdates?:import("./harness-types").HarnessPluginChoice[];current?:boolean;blocked?:boolean;message?:string}>;
  harnessUninstall: (confirmed: boolean) => Promise<import("./harness-types").HarnessSnapshot>;
  harnessPrepareUpdate: (kind: 'component' | 'official', token: string, disablePlugins?: string[]) => Promise<import("./harness-types").HarnessUpdateProposal>;
  harnessApplyPreparedUpdate: (token: string) => Promise<import("./harness-types").HarnessSnapshot>;
  harnessCheckUpdates: () => Promise<import("./harness-types").HarnessSnapshot>;
  harnessUpdate: () => Promise<import("./harness-types").HarnessSnapshot>;
  harnessOpenBackups: () => Promise<void>;
  harnessRestoreBackup: () => Promise<import("./harness-types").HarnessSnapshot>;
  platform: NodeJS.Platform;
  searchMultilingualTags: (query: string, limit?: number) => Promise<TagSuggestion[]>;
  lookupMultilingualTags: (tags: readonly string[]) => Promise<TagSuggestion[]>;
  multilingualTagStatus: () => Promise<import("../shared/multilingual-tag-pack-contract").TagPackStatus>;
  browseMultilingualTags: (group:string,query:string,page:number,sort?:import("../shared/multilingual-tag-pack-contract").TagPackSort) => Promise<import("../shared/multilingual-tag-pack-contract").TagPackPage>;
  relatedMultilingualTags: (tags:string[],limit?:number) => Promise<TagSuggestion[]>;
  installMultilingualTagPack: (language: import("../shared/multilingual-tag-pack-contract").TagPackLanguage, source:"use"|"file"|"download") => Promise<import("../shared/multilingual-tag-pack-contract").TagPackStatus>;
  getResourceDatabaseOverview: () => Promise<ResourceDatabaseOverview>;
  downloadResourceDatabase: (id: ResourceDatabaseId, confirmReplace?: boolean) => Promise<ResourceDatabaseDownloadResult>;
  pauseResourceDatabaseDownload: (id: ResourceDatabaseId) => Promise<{ ok: boolean; message: string }>;
  restorePreviousResourceDatabase: (id: ResourceDatabaseId, confirmed?: boolean) => Promise<ResourceDatabaseDownloadResult>;
  openResourceDatabaseDirectory: () => Promise<{ ok: boolean; message?: string }>;
  clearResourceQueryCache: () => Promise<{ ok: boolean }>;
  relatedResourceTags: (tags: string[], limit?: number) => Promise<TagSuggestion[]>;
  onResourceDatabaseProgress: (callback: (event: ResourceDatabaseProgressEvent) => void) => () => void;
  listPortableRecoveries: () => Promise<DataBackupRecovery[]>;
  openPortableRecovery: (kind: "agent" | "detective", id: string) => Promise<void>;
  activatePortableRecovery: (kind: "agent" | "detective", id: string) => Promise<{preserved: string}>;
  exportDataBackup: (request: DataBackupExportRequest) => Promise<DataBackupOperationResult>;
  inspectDataBackup: () => Promise<DataBackupInspectResult>;
  importDataBackup: (request: DataBackupImportRequest) => Promise<DataBackupImportResult>;
  getDataBackupStatus: () => Promise<DataBackupStatus>;
  runAutomaticBackup: (workspaceData?: Record<string, string>) => Promise<DataBackupOperationResult>;
  selectBackupDirectory: () => Promise<string | null>;
  openBackupDirectory: () => Promise<{ ok: boolean; message?: string }>;
  getAgentWorkspace: () => Promise<import("./agent/types").AgentWorkspaceData>;
  saveTavernWorkspace: (workspace: import("./agent/types").AgentWorkspaceData) => Promise<import("./agent/types").AgentWorkspaceMutationResult>;
  setStudioConversationOptions: (conversationId:string,patch:Partial<import('./agent/workspace-controls').StudioConversationOptions>)=>Promise<import('./agent/types').AgentWorkspaceMutationResult>;
  importStudioResources: (kind:'presets'|'worldbooks'|'characters')=>Promise<import('./agent/types').AgentWorkspaceMutationResult & {cancelled?:boolean}>;
  createAgentConversation: (title?: string) => Promise<import("./agent/types").AgentWorkspaceMutationResult>;
  selectAgentConversation: (conversationId: string) => Promise<import("./agent/types").AgentWorkspaceMutationResult>;
  renameAgentConversation: (conversationId: string, title: string) => Promise<import("./agent/types").AgentWorkspaceMutationResult>;
  setAgentConversationArchived: (conversationId: string, archived: boolean) => Promise<import("./agent/types").AgentWorkspaceMutationResult>;
  deleteAgentConversation: (conversationId: string) => Promise<import("./agent/types").AgentWorkspaceMutationResult>;
  importAgentFileData: (conversationId:string, files:Array<{name:string;bytes:Uint8Array}>) => Promise<import("./agent/types").AgentImportFilesResult>;
  importAgentFiles: (conversationId: string, sourcePaths?: string[]) => Promise<import("./agent/types").AgentImportFilesResult>;
  deleteAgentAttachment: (conversationId: string, attachmentId: string) => Promise<import("./agent/types").AgentWorkspaceMutationResult>;
  onImageSaveFeedback: (callback: (notices: import("./image-save-feedback").ImageSaveNotice[]) => void) => () => void;
  dismissImageSaveFeedback: (id: number) => void;
  exportAgentAttachment: (conversationId: string, messageId: string, attachmentId: string) => Promise<{ ok: boolean; cancelled?: boolean; message: string; filePath?: string }>;
  sendAgentMessage: (request: import("./agent/types").AgentSendRequest) => Promise<{ ok: boolean; message?: string }>;
  generateTavernImage: (request: import("./agent/types").TavernImageRequest) => Promise<{ ok: boolean; message?: string }>;
  importTavernCards: (sourcePaths?: string[]) => Promise<import("./agent/types").TavernCardImportResult>;
  exportTavernCard: (request: import("./agent/types").TavernCardExportRequest) => Promise<{ ok: boolean; cancelled?: boolean; message: string; filePath?: string }>;
  importTavernVisualAsset: (kind: "avatar" | "background", sourcePath?: string) => Promise<{ ok: boolean; cancelled?: boolean; message?: string; dataUrl?: string; fileName?: string }>;
  abortAgentMessage: (conversationId: string) => Promise<{ ok: boolean; message?: string }>;
  compactAgentConversation: (conversationId: string) => Promise<{ ok: boolean; message?: string }>;
  getAgentPendingQuestions?:()=>Promise<import("./agent/types").AgentQuestionRequest[]>;
  respondAgentQuestion?:(response:import("./agent/types").AgentQuestionResponse)=>Promise<{ok:boolean;message?:string}>;
  respondAgentPermission: (
    permissionId: string,
    response: "once" | "always" | "reject",
  ) => Promise<{ ok: boolean; message?: string }>;
  upsertAgentSkill: (skill: Partial<import("./agent/types").AgentSkill> & Pick<import("./agent/types").AgentSkill, "name" | "instructions">) => Promise<import("./agent/types").AgentWorkspaceMutationResult>;
  deleteAgentSkill: (skillId: string) => Promise<import("./agent/types").AgentWorkspaceMutationResult>;
  upsertAgentMemory: (memory: Partial<import("./agent/types").AgentMemory> & Pick<import("./agent/types").AgentMemory, "title" | "content" | "scope">) => Promise<import("./agent/types").AgentWorkspaceMutationResult>;
  deleteAgentMemory: (memoryId: string) => Promise<import("./agent/types").AgentWorkspaceMutationResult>;
  getAgentRuntimeStatus: () => Promise<import("./agent/types").AgentRuntimeStatus>;
  getAgentPendingPermissions: () => Promise<import("./agent/types").AgentPermissionRequest[]>;
  restartAgentRuntime: () => Promise<import("./agent/types").AgentRuntimeStatus>;
  discoverAgentModels: (probe: import("./agent/types").AgentProviderProbe) => Promise<import("./agent/types").AgentModelDiscoveryResult>;
  getAgentWorkspaceLocation: () => Promise<import("./agent/types").AgentWorkspaceLocation>;
  openAgentWorkspaceDirectory: () => Promise<{ ok: boolean; message?: string }>;
  onAgentEvent: (callback: (event: import("./agent/types").AgentEvent) => void) => () => void;
  promptCodexCache: () => Promise<
    import("./prompt-codex").PromptCodexSnapshot | null
  >;
  promptCodexBundled: () => Promise<
    import("./prompt-codex").PromptCodexSnapshot
  >;
  promptCodexUpdate: () => Promise<
    import("./prompt-codex").PromptCodexSnapshot
  >;
  importStylePromptPresetImages: (
    presetId: string,
    availableSlots: number,
    dialogTitle?: string,
  ) => Promise<StylePromptPreviewImage[]>;
  importStylePromptPresetImagePaths: (
    sourcePaths: string[],
    presetId: string,
    availableSlots: number,
  ) => Promise<StylePromptPreviewImage[]>;
  reconcileStylePromptPresetImages: (
    presetId: string,
    knownImages: StylePromptPreviewImage[],
  ) => Promise<StylePromptPreviewImage[]>;
  deleteStylePromptPresetImage: (
    presetId: string,
    imageId: string,
  ) => Promise<{ ok: boolean }>;
  deleteStylePromptPresetImages: (
    presetId: string,
  ) => Promise<{ ok: boolean }>;
  listReferencePresets: () => Promise<ReferencePresetLibrary>;
  saveReferencePreset: (
    request: ReferencePresetSaveRequest,
  ) => Promise<ReferencePresetOperationResult>;
  readReferencePreset: (
    presetId: string,
  ) => Promise<ReferencePresetOperationResult>;
  deleteReferencePreset: (
    presetId: string,
  ) => Promise<ReferencePresetOperationResult>;
  createReferencePresetGroup: (
    name: string,
  ) => Promise<ReferencePresetOperationResult>;
  deleteReferencePresetGroup: (
    name: string,
  ) => Promise<ReferencePresetOperationResult>;
  moveReferencePresetToGroup: (
    presetId: string,
    group: string,
  ) => Promise<ReferencePresetOperationResult>;
  importReferencePresets: () => Promise<ReferencePresetOperationResult>;
  exportReferencePresets: (
    request?: ReferencePresetExportRequest,
  ) => Promise<ReferencePresetOperationResult>;
  downloadReferenceCatalogAsset: (request: {
    id: string;
    urls: string[];
  }) => Promise<{ ok: boolean; base64?: string; bytes?: number; message?: string }>;
  onReferenceCatalogDownloadProgress: (callback: (event: {
    id: string;
    loaded: number;
    total: number;
  }) => void) => () => void;
  artistDetectiveStatus: () => Promise<import("./artist-detective-contract").DetectiveSnapshot>;
  artistDetectiveDownloadStatus: () => Promise<import("../electron/ipc/detective-download").DetectiveDownloadStatus>;
  artistDetectiveDownloadStart: () => Promise<import("../electron/ipc/detective-download").DetectiveDownloadStatus>;
  artistDetectiveDownloadVariant: (variant: "full" | "light") => Promise<import("../electron/ipc/detective-download").DetectiveDownloadStatus>;
  artistDetectiveDownloadCancel: () => Promise<import("../electron/ipc/detective-download").DetectiveDownloadStatus>;
  artistDetectiveDownloadDirectory: () => Promise<import("../electron/ipc/detective-download").DetectiveDownloadStatus>;
  artistDetectiveConfigure: (kind: "python" | "assets") => Promise<import("./artist-detective-contract").DetectiveSnapshot>;
  artistDetectiveStart: (request: import("./artist-detective-contract").DetectiveRunRequest) => Promise<import("./artist-detective-contract").DetectiveSnapshot>;
  artistDetectiveResume: (request: import("./artist-detective-contract").DetectiveResumeRequest) => Promise<import("./artist-detective-contract").DetectiveSnapshot>;
  artistDetectiveStop: () => Promise<import("./artist-detective-contract").DetectiveSnapshot>;
  artistDetectiveOpenResults: () => Promise<void>;
  artistDetectiveOutputDirectory: (action:"pick"|"reset") => Promise<import("./artist-detective-contract").DetectiveSnapshot>;
  artistDetectiveOpenSavedImages: () => Promise<void>;
  artistDetectiveVerifyRuntime: () => Promise<import("./artist-detective-contract").DetectiveSnapshot>;
  artistDetectiveSelectModel: (variant:'full'|'light') => Promise<import("./artist-detective-contract").DetectiveSnapshot>;
  artistDetectiveClearResults: (request:{directory:string;deleteImages:boolean}) => Promise<import("./artist-detective-contract").DetectiveSnapshot>;
  artistLabPickTarget: (sourcePath?: string) => Promise<{
    filePath: string;
    fileUrl: string;
    name: string;
    width: number;
    height: number;
  } | null>;
  artistLabSearchArtists: (
    query?: string,
    limit?: number,
  ) => Promise<import("./artist-lab").ArtistTagRecord[]>;
  artistLabPopularArtists: (
    limit?: number,
    force?: boolean,
  ) => Promise<import("./artist-lab").ArtistTagRecord[]>;
  artistLabPopularArtistPool: (
    limit?: number,
    force?: boolean,
  ) => Promise<import("./artist-lab").ArtistPoolSnapshot>;
  artistLabAllArtists: (requestId: string) => Promise<import("./artist-lab").ArtistPoolSnapshot>;
  artistLabCatalogSelect: (count:number,mode:import("./artist-lab").ArtistCatalogMode,seed:number) => Promise<import("./artist-lab").ArtistCatalogSelection>;
  artistLabCatalogUpdate: (id:string) => Promise<import("./artist-lab").ArtistCatalogInfo>;
  artistLabCatalogCancel: (id:string) => Promise<boolean>;
  artistLabSelectedArtists: (requestId: string, count: number) => Promise<import("./artist-lab").ArtistPoolSnapshot>;
  artistLabArtistTotal: (force?: boolean) => Promise<import("./artist-lab").ArtistPoolTotal>;
  artistLabCancelArtistSync: (requestId: string) => Promise<boolean>;
  onArtistPoolSyncProgress: (callback: (progress: import("./artist-lab").ArtistPoolSyncProgress) => void) => () => void;
  artistLabArtistRanking: (
    page?: number,
    pageSize?: number,
    query?: string,
    force?: boolean,
  ) => Promise<import("./artist-lab").ArtistRankingSnapshot>;
  artistLabScoreImages: (
    mode: import("./artist-lab").ArtistLabModelMode,
    targetPath: string,
    candidatePath: string,
  ) => Promise<import("./artist-lab").ArtistLabImageScore>;
  artistLabModelStatus: (
    mode: import("./artist-lab").ArtistLabModelMode,
  ) => Promise<import("./artist-lab").ArtistLabModelStatus>;
  artistLabDiscoverSimilar: (
    mode: import("./artist-lab").ArtistLabModelMode,
    targetPath: string,
    offset?: number,
    scanCount?: number,
    shortlist?: number,
    force?: boolean,
  ) => Promise<import("./artist-lab").ArtistDiscoveryResult>;
  artistLabClearModels: () => Promise<
    import("./artist-lab").ArtistLabModelStatus
  >;
  artistLabStylePreview: (tag: string) => Promise<ArtistStylePreviewResult | null>;
  artistLabStylePreviewPage: (
    tag: string,
    page?: number,
    pageSize?: number,
  ) => Promise<ArtistStylePreviewPage>;
  /** Native read-only access to AITag's public gallery data (renderer-safe IPC proxy). */
  aitagConfig: () => Promise<unknown>;
  aitagSearch: (
    request: import("./aitag").AitagSearchRequest,
  ) => Promise<unknown>;
  aitagSearchFresh: (
    request: import("./aitag").AitagSearchRequest,
  ) => Promise<unknown>;
  aitagSnapshot: () => Promise<{ config: unknown; search: unknown } | null>;
  aitagWork: (id: number) => Promise<unknown>;
  aitagPrewarm: (
    retentionDays?: number,
  ) => Promise<{ works: number; images: number }>;
  aitagClearDataCache: () => Promise<void>;
  aitagCacheImage: (url: string, retentionDays?: number, force?: boolean) => Promise<string>;
  aitagCacheStats: () => Promise<{ bytes: number; files: number }>;
  aitagClearCache: () => Promise<{ bytes: number; files: number }>;
  readNaxGallery:(collection:string,page:number)=>Promise<import("./nax-gallery").NaxAlbumPage>;
  onlineGallerySearch: (
    request: import("./online-gallery").OnlineGallerySearchRequest,
  ) => Promise<import("./online-gallery").OnlineGalleryPage>;
  onlineGalleryDetail: (
    request: import("./online-gallery").OnlineGalleryDetailRequest,
  ) => Promise<import("./online-gallery").OnlineGalleryDetail>;
  downloadOnlineGalleryImages: (
    request: import("./online-gallery").OnlineGalleryDownloadRequest,
  ) => Promise<import("./online-gallery").OnlineGalleryDownloadResult>;
  selectOnlineGalleryDownloadDir: () => Promise<string | null>;
  onlineGalleryClearDataCache: () => Promise<void>;
  onlineGalleryCacheImage: (
    source: import("./online-gallery").OnlineGallerySourceId,
    url: string,
    retentionDays?: number,
    force?: boolean,
  ) => Promise<string>;
  hasToken: () => Promise<AccountSummary>;
  accountCached: () => Promise<AccountSummary>;
  verifyToken: (token: string) => Promise<TokenStatus>;
  clearToken: () => Promise<{ ok: boolean }>;
  quoteAnlas: (request: AnlasQuoteRequest) => Promise<AnlasQuoteResult>;
  releaseVibePins?: (filter?: { ownerId?: string; runId?: string }) => Promise<void>;
  generate: (
    params: GenerateParams,
    extras: GenerateExtras,
    previewRequestId?: string,
  ) => Promise<GenerateResult>;
  generateCompatible: (request: CompatibleGenerationRequest) => Promise<GenerateResult>;
  saveCompatibleImageSettings: (config: CompatibleImageSettings, apiKey: string, provider: "novelai" | "openai-images", expectedRevision: string) => Promise<{ ok: boolean; message: string; code?: string; revision?: string }>;
  setCompatibleImageProvider: (provider: "novelai", expectedRevision: string) => Promise<{ ok: boolean; message: string; code?: string; revision?: string }>;
  onImageServiceChanged: (callback: (notice: { revision: string; version: number }) => void) => () => void;
  onGenerationPreview: (
    callback: (event: GenerationPreviewEvent) => void,
  ) => () => void;
  generateArtistLab: (
    params: GenerateParams,
    extras: GenerateExtras,
    mode: "target" | "random",
  ) => Promise<GenerateResult>;
  artistLabPromoteFavorite: (item: HistoryItem) => Promise<HistoryItem>;
  artistLabListPromotedFavorites: () => Promise<HistoryItem[]>;
  artistLabLoadFavoriteLibrary: () => Promise<{
    version: 1;
    updatedAt: string;
    collections: Record<
      "random" | "v5-repair" | "artist-string-draw",
      unknown[]
    >;
  }>;
  artistLabSaveFavoriteCollection: (
    collection: "random" | "v5-repair" | "artist-string-draw",
    favorites: unknown[],
  ) => Promise<{ ok: boolean }>;
  artistLabDeleteTemporary: (filePath: string) => Promise<{ ok: boolean }>;
  artistLabClearTemporary: () => Promise<{ ok: boolean }>;
  generateI2I: (
    params: GenerateParams,
    i2i: I2IParams,
    extras: GenerateExtras,
    sourcePath?: string,
  ) => Promise<GenerateResult>;
  redrawImage: (request: BatchRedrawRequest) => Promise<GenerateResult>;
  batchRedrawPrepare: (requests: BatchRedrawRequest[]) => Promise<ComicImageService>;
  batchRedrawCancel: (runId: string) => Promise<{ok:boolean;requested:boolean}>;
  inpaint: (
    params: GenerateParams,
    inpaintModel: NAIInpaintModel,
    maskBase64: string,
    strength: number,
    noise: number,
    region?: import("./focused-inpaint").InpaintRegion,
    extras?: GenerateExtras,
    sourceFilePath?:string,
  ) => Promise<GenerateResult>;
  openaiInpaint: (request: OpenAIInpaintRequest) => Promise<GenerateResult>;
  upscaleImage: (scale: UpscaleScale, model: string, sourceFilePath?:string) => Promise<SingleImageResult>;
  augmentImage: (
    tool: DirectorTool,
    options: AugmentOptions, sourceFilePath?:string,
  ) => Promise<GenerateResult>;
  cancel: () => Promise<{ ok: boolean }>;
  readAgentClipboardFiles: () => Promise<Array<{name:string;bytes:Uint8Array}>>;
  readClipboardImageFiles: () => Promise<Array<{name:string;bytes:Uint8Array}>>;
  /** ON-only desktop copy. Non-copied results require ordinary copy + notice. */
  copyImageWithMetadata?: (srcURL: string) => Promise<CopyImageMetadataResult>;
  /** Pure bounded PNG sanitizer. Missing/rejected bridges must fail closed. */
  preparePngForClipboard?: (bytes: Uint8Array) => Promise<Uint8Array>;
  savePastedImageFiles: (images: Array<{name:string;bytes:Uint8Array}>) => Promise<string[]>;
  loadImage: () => Promise<LoadImageResult>;
  loadImageFromPath: (filePath: string) => Promise<LoadImageResult>;
  pickImageWithMemory?: (options: MemoryImagePickerOptions) => Promise<PickedMemoryImageResult>;
  saveMetadataSnapshot: (payload: MetadataSnapshotPayload) => Promise<MetadataSnapshotResult>;
  saveMetadataSnapshotFromPath: (filePath: string) => Promise<MetadataSnapshotResult>;
  readMetadataSnapshotFromPath: (filePath: string) => Promise<MetadataSnapshotResult>;
  loadMetadataSnapshot: () => Promise<MetadataSnapshotResult>;
  getPathForFile: (file: File) => string;
  clearWorkbenchImage: () => Promise<{ ok: boolean }>;
  getHistory: (date?: string, groupId?: string, forceReconcile?: boolean) => Promise<HistoryItem[]>;
  getHistoryDates: () => Promise<string[]>;
  getHistoryGroups: () => Promise<HistoryGroup[]>;
  createHistoryGroup: (name: string) => Promise<HistoryGroup[]>;
  renameHistoryGroup: (id: string, name: string) => Promise<HistoryGroup[]>;
  deleteHistoryGroup: (id: string) => Promise<HistoryGroup[]>;
  exportHistoryGroup: (
    groupId: string,
  ) => Promise<{ ok: boolean; message: string; path?: string }>;
  exportFiles: (
    files: BatchExportFile[],
    defaultName?: string,
  ) => Promise<{ ok: boolean; message: string; path?: string }>;
  setHistoryGroup: (id: string | string[], groupId?: string) => Promise<{ ok: boolean; message?: string }>;
  deleteHistory: (id: string | string[]) => Promise<{ ok: boolean; message?: string; deletedIds?: string[]; failed?: Array<{id:string; message:string}> }>;
  pruneMissingHistoryItem: (id: string) => Promise<boolean>;
  recoverMissingHistoryItem?: (id: string) => Promise<{
    status: "present" | "relinked" | "removed" | "unavailable";
    item?: HistoryItem;
  }>;
  restoreConvertedWebpHistory?: () => Promise<{
    restored: number; skipped: number; unavailable: number; backupsRead: number;
    backupErrors: number; checked: number; limited: boolean; items: HistoryItem[];
  }>;
  renameHistoryItem: (
    id: string,
    name: string,
  ) => Promise<{ ok: boolean; message?: string; item?: HistoryItem }>;
  openInExplorer: (targetPath: string) => Promise<{ ok: boolean }>;
  /** Native OS drag-out of a saved image file (drag to desktop / Explorer / other apps). */
  startImageDrag: (filePath: string) => void;
  selectOutputDir: () => Promise<string | null>;
  getSetting: <K extends SettingKey>(key: K) => Promise<AppSettings[K]>;
  setSetting: <K extends SettingKey>(
    key: K,
    value: AppSettings[K],
  ) => Promise<AppSettings[K]>;
  getSettings: () => Promise<AppSettings>;
  isFirstRun: () => Promise<boolean>;
  completeSetup: () => Promise<{ ok: boolean }>;
  reversePrompt: (
    imageBase64: string,
    mode: ReversePromptMode,
    scope?: ReversePromptScope,
    hint?: string,
    knownCharacter?: boolean,
    templateVersion?: ReversePromptTemplateVersion,
    skillVersion?: PromptSkillVersion,
  ) => Promise<{
    ok: boolean;
    prompt?: string;
    variants?: PromptVariants;
    warnings?: string[];
    message: string;
  }>;
  convertPrompt: (
    text: string,
    mode: ReversePromptMode,
    knownCharacter?: boolean,
    templateVersion?: ReversePromptTemplateVersion,
    assistant?: import("./prompt-assistant").PromptEditRequest,
    skillVersion?: PromptSkillVersion,
  ) => Promise<ConvertPromptResult>;
  comicPrompt: (request: import("./comic/comic-prompt").ComicPromptRequest) => Promise<import("./comic/comic-prompt").ComicPromptResult>;
  cancelComicPrompt: (requestId: string) => Promise<boolean>;
  templateLibraryGet: () => Promise<import("../shared/template-library").TemplateLibraryState>;
  templateLibraryMutate: (request: import("../shared/template-library").TemplateLibraryMutation) => Promise<import("../shared/template-library").TemplateLibraryResult>;
  getConvertHistory: () => Promise<TextToolHistoryItem[]>;
  addConvertHistoryItem: (
    item: TextToolHistoryItem,
  ) => Promise<{ ok: boolean }>;
  deleteConvertHistoryItem: (id: string) => Promise<{ ok: boolean }>;
  clearConvertHistory: () => Promise<{ ok: boolean }>;
  getReverseHistory: () => Promise<TextToolHistoryItem[]>;
  addReverseHistoryItem: (
    item: TextToolHistoryItem,
  ) => Promise<{ ok: boolean }>;
  deleteReverseHistoryItem: (id: string) => Promise<{ ok: boolean }>;
  clearReverseHistory: () => Promise<{ ok: boolean }>;
  pruneMissingReverseHistoryItem: (id: string) => Promise<boolean>;
  comicConvertPanels: (
    request: ComicConvertRequest,
  ) => Promise<ComicConvertResult>;
  comicCheckConsistency: (
    request: ComicConsistencyRequest,
  ) => Promise<ComicConsistencyResult>;
  comicReverseAsset: (
    imageBase64: string,
    mode: ReversePromptMode,
    scope?: ReversePromptScope,
    hint?: string,
    knownCharacter?: boolean,
    templateVersion?: ReversePromptTemplateVersion,
    skillVersion?: PromptSkillVersion,
  ) => Promise<{
    ok: boolean;
    prompt?: string;
    variants?: PromptVariants;
    message: string;
  }>;
  comicGeneratePanel: (
    request: ComicGeneratePanelRequest,
  ) => Promise<GenerateResult>;
  tagComicPrepareImageService: (requests: TagComicGenerateRequest[]) => Promise<ComicImageService>;
  tagComicGenerateCandidate: (
    request: TagComicGenerateRequest,
  ) => Promise<GenerateResult>;
  tagComicCancelGeneration: (runId: string) => Promise<{ ok: boolean; requested: boolean }>;
  tagComicImportReference: (
    request: TagComicReferenceImportRequest,
  ) => Promise<TagComicReferenceImportResult>;
  tagComicDeleteReference: (
    projectId: string,
    referenceId: string,
  ) => Promise<{ ok: boolean }>;
  tagComicExportSelectedZip: (
    request: TagComicExportZipRequest,
  ) => Promise<ComicExportZipResult>;
  getAiCallLog: () => Promise<AiCallLogEntry[]>;
  clearAiCallLog: () => Promise<{ ok: boolean }>;
  getReverseTemplateDefaults: () => Promise<ModePromptTemplates>;
  listAiModels: (kind: "reverse" | "convert" | "translate") => Promise<AiModelListResult>;
  listMcpTools: () => Promise<import("./mcp-tools").McpDiscoveredTool[]>;
  testTagServer: (
    query: string,
  ) => Promise<{ ok: boolean; message: string; tags: TagSuggestion[] }>;
  suggestTags: (model: string, prompt: string) => Promise<TagSuggestion[]>;
  searchTagServer: (query: string, limit?: number) => Promise<TagSuggestion[]>;
  danbooruStatus: () => Promise<{
    downloaded: boolean;
    sizeBytes: number;
    count: number;
    catalogDownloaded: boolean;
    bilingualDownloaded: boolean;
    bilingualCount: number;
  }>;
  downloadDanbooru: () => Promise<{
    ok: boolean;
    message: string;
    count?: number;
  }>;
  danbooruBrowse: (
    category: number,
    offset: number,
    limit: number,
  ) => Promise<TagSuggestion[]>;
  danbooruSearch: (query: string, limit: number) => Promise<TagSuggestion[]>;
  artistStyleCatalog: (
    scope: ArtistStyleCatalogScope,
    query: string,
    offset: number,
    limit: number,
  ) => Promise<ArtistStyleCatalogResult>;
  translate: (
    text: string,
    target?: string,
    sourceLanguage?: string,
  ) => Promise<{ ok: boolean; text?: string; error?: string; sourceLanguage?: string }>;
  checkUpdate: () => Promise<UpdateInfo>;
  isPortable: () => Promise<boolean>;
  downloadUpdate: () => Promise<{ ok: boolean; message: string; source?: "github" | "cnb" }>;
  installUpdate: () => Promise<void>;
  onUpdateEvent: (callback: (event: UpdateProgressEvent) => void) => () => void;
  onNavigateBack?: (callback: () => void) => () => void;
  minimize: () => Promise<void>;
  maximize: () => Promise<void>;
  close: () => Promise<void>;
  onCloseChoiceRequest: (callback: (requestId: number, language: AppLanguage) => void) => () => void;
  acknowledgeCloseChoice: (requestId: number) => Promise<boolean>;
  sendCloseChoice: (requestId: number, action: "tray" | "quit" | "cancel", remember: boolean) => void;
  onCloseTrayUnavailable: (callback: (message: string) => void) => () => void;
  openExternal: (url: string) => Promise<void>;
  getLogInfo: () => Promise<{
    path: string;
    dir: string;
    exists: boolean;
    sizeBytes: number;
  }>;
  selectLogDir: () => Promise<string | null>;
  openLogFile: () => Promise<{ ok: boolean; message?: string }>;
  openLogDir: () => Promise<{ ok: boolean; message?: string }>;
  readLog: () => Promise<string>;
}
