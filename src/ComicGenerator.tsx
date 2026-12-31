import {toolWorkspaceText} from "./tool-workspace-text";
import {FilePicker} from './components/FilePicker';
import {selectBatchTasks} from './batch/generation-queue';
import {BatchSizeImportError,parseBatchSizeImport} from './batch/size-import';
import {getBatchGenerationQueue,getBatchProjectStore} from './batch/use-batch-generation';
import {RangeInput} from './components/RangeInput';
import {BatchRedrawPreview} from './components/BatchRedrawPreview';
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { Button, CommittedNumberInput, NumberInput, Toggle, SelectMenuCompat } from "./components/ui";
import { confirmAction } from "./components/confirm";
import { Icon } from "./components/icons";
import { QualityPresetControl } from "./components/QualityPresetControl";
import { CustomSizePresetsBar } from "./components/CustomSizePresetsBar";
import {
  desktopUiFormat,
  desktopUiText,
  localizedDesktopOptionLabel,
} from "./i18n";
import { useAppStore } from "./store";
import {InlineReversePromptSkillControls, callSelectedInlineReverse, reversePromptSelectionIdentity} from './components/InlineReversePromptSkillControls';
import {
  batchRedrawCandidates,
  normalizeBatchRedrawCandidateCount,
  retainBatchRedrawCandidates,
  resetBatchRedrawItemForParameterRevision,
  selectBatchRedrawCandidate,
  selectedBatchRedrawCandidate,
} from "./batch-redraw-queue";
import ReferencePresetManager, {
  referencePresetTextFor,
  type ReferencePresetApplyPayload,
} from "./ReferencePresetManager";
import {
  createDefaultBatchRedraw,
  normalizeGenerateParams,
  NAI_MODELS,
  NAI_SAMPLERS,
  NAI_UC_PRESETS,
  isNAIV4PlusModel,
  isNAIV5Model,
  v45VibeModel,
  OUTFIT_REFERENCE_TYPES,
  supportsNAINoiseScheduleControl,
  supportsNAIVariety,
  type BatchExportFile,
  type BatchRedrawItem,
  type BatchRedrawProject,
  type GenerateParams,
  type NAIModel,
  type NAISampler,
  type PreciseReferenceItem,
  type ReferencePreset,
  type ReversePromptMode,
  type UcPreset,
  type VibeTransferItem,
} from "./types";
import {
  adaptiveNAIImageSize,
  isNAIImageSize,
  maxNAIDimensionFor,
  NAI_DIMENSION_STEP,
  NAI_MIN_DIMENSION,
  snapNAIDimensionWithinArea,
} from "./nai-dimensions";

const REDRAW_STEPS = [
  {
    key: "import",
    labelKey: "batch.step.import",
    hintKey: "batch.step.importHint",
  },
  {
    key: "params",
    labelKey: "batch.step.params",
    hintKey: "batch.step.paramsHint",
  },
  {
    key: "prompts",
    labelKey: "batch.step.prompts",
    hintKey: "batch.step.promptsHint",
  },
  {
    key: "generate",
    labelKey: "batch.step.generate",
    hintKey: "batch.step.generateHint",
  },
] as const;

function uid() {
  return (
    crypto.randomUUID?.() ??
    `${Date.now()}-${Math.random().toString(16).slice(2)}`
  );
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve(result.includes(",") ? result.split(",")[1] : result);
    };
    reader.readAsDataURL(file);
  });
}

function readBrowserImageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Unable to read image dimensions: ${file.name}`));
    };
    image.src = url;
  });
}

const dataUrlCache = new Map<string, string>();

function dataUrlFromBase64(base64: string) {
  if (base64.startsWith("data:")) return base64;
  const cached = dataUrlCache.get(base64);
  if (cached) return cached;
  const url = `data:image/png;base64,${base64}`;
  if (dataUrlCache.size > 300) dataUrlCache.clear();
  dataUrlCache.set(base64, url);
  return url;
}

// ── 批量图生图 (batch img2img) ────────────────────────────────────────────────
// The whole project lives in the store (state.batchRedraw) so switching tools or
// tabs never loses imported images / prompts / params / references. 导出/导入项目
// give durable file-based save-restore (localStorage would overflow on many imgs).

const LEGACY_BATCH_GROUP_NAME = "批量图生图";

function useBatchLocale() {
  const language = useAppStore((state) => state.settings?.language);
  return {
    language,
    t: (key: string) => desktopUiText(language, key),
    f: (key: string, values: Record<string, unknown>) =>
      desktopUiFormat(language, key, values),
  };
}

function localizedBatchGroupName(name: string, t: (key: string) => string) {
  const trimmed = name.trim();
  return trimmed === LEGACY_BATCH_GROUP_NAME
    ? t("batch.projectDefaultName")
    : trimmed;
}

// normalizeBatchItem's only caller is importProject (a raw file picker read),
// so this is untrusted input by construction. SECURITY: never trust
// resultPath/resultUrl/historyItemId/a "done" status from an imported file —
// those describe THIS machine's own prior output, and accepting them from an
// imported JSON would let a crafted project claim an arbitrary local path is
// a finished result (later readable via ZIP export). Every imported item
// starts fresh at "pending" with no result reference.
function normalizeBatchItem(
  raw: Partial<BatchRedrawItem>,
  index: number,
): BatchRedrawItem {
  const rawParams = raw.params ?? {};
  const migratedParams: Partial<GenerateParams> = {
    ...rawParams,
    ...(rawParams.qualityPreset == null && typeof rawParams.qualityToggle === "boolean"
      ? { qualityPreset: rawParams.qualityToggle ? "standard" : "none" }
      : {}),
  };
  return {
    id: raw.id ?? uid(),
    name: String(raw.name ?? `image_${index + 1}`),
    base64: String(raw.base64 ?? ""),
    width: Number.isFinite(Number(raw.width)) ? Math.max(1, Number(raw.width)) : 0,
    height: Number.isFinite(Number(raw.height)) ? Math.max(1, Number(raw.height)) : 0,
    outputWidth: Number.isFinite(Number(raw.outputWidth))
      ? Math.max(NAI_MIN_DIMENSION, Number(raw.outputWidth))
      : undefined,
    outputHeight: Number.isFinite(Number(raw.outputHeight))
      ? Math.max(NAI_MIN_DIMENSION, Number(raw.outputHeight))
      : undefined,
    prompt: String(raw.prompt ?? ""),
    strength: raw.strength == null ? null : Number(raw.strength),
    overrideParams: Boolean(raw.overrideParams),
    params: migratedParams,
    status: "pending",
    candidates: [],
    selectedCandidateId: undefined,
    resultUrl: undefined,
    resultPath: undefined,
    historyItemId: undefined,
  };
}

function normalizeBatchProject(
  parsed: unknown,
  fallback: BatchRedrawProject,
): BatchRedrawProject {
  if (!parsed || typeof parsed !== "object") return fallback;
  const p = parsed as Partial<BatchRedrawProject>;
  return {
    ...fallback,
    ...p,
    globalParams: normalizeGenerateParams({
      ...fallback.globalParams,
      ...(p.globalParams ?? {}),
      ...(
        p.globalParams?.qualityPreset == null &&
        typeof p.globalParams?.qualityToggle === "boolean"
          ? { qualityPreset: p.globalParams.qualityToggle ? "standard" : "none" }
          : {}
      ),
    }),
    sizeMode: p.sizeMode === "custom" || p.sizeMode === "perImage"
      ? p.sizeMode
      : "adaptive",
    sizeBulk: typeof p.sizeBulk === "string" ? p.sizeBulk : "",
    candidateCount: normalizeBatchRedrawCandidateCount(p.candidateCount),
    items: Array.isArray(p.items)
      ? p.items
          .map((it, i) => normalizeBatchItem(it, i))
          .filter((it) => it.base64)
      : [],
    preciseReferences: Array.isArray(p.preciseReferences)
      ? p.preciseReferences
      : [],
    vibeImages: Array.isArray(p.vibeImages) ? p.vibeImages : [],
    seededFromMain: true,
  };
}

function BatchStatusBadge({ status }: { status: BatchRedrawItem["status"] }) {
  const { t } = useBatchLocale();
  if (status === "done")
    return <span className="redraw-badge done">{t("batch.status.done")}</span>;
  if (status === "generating")
    return (
      <span className="redraw-badge run">{t("batch.status.generating")}</span>
    );
  if (status === "failed")
    return (
      <span className="redraw-badge fail">{t("batch.status.failed")}</span>
    );
  return null;
}

function BatchCandidateStrip({
  item,
  onSelect,
  onPreview,
}: {
  item: BatchRedrawItem;
  onSelect: (candidateId: string) => void;
  onPreview: (url: string) => void;
}) {
  const { t, f } = useBatchLocale();
  const candidates = batchRedrawCandidates(item);
  const selected = selectedBatchRedrawCandidate(item);
  if (candidates.length < 2) return null;
  return (
    <div className="redraw-candidate-strip">
      <div className="redraw-candidate-strip-head">
        <strong>{t("batch.results.candidates")}</strong>
        <span>
          {f("batch.results.selectedCandidate", {
            current: Math.max(
              1,
              candidates.findIndex((candidate) => candidate.id === selected?.id) +
                1,
            ),
            total: candidates.length,
          })}
        </span>
      </div>
      <div className="redraw-candidate-track">
        {candidates.map((candidate, index) => (
          <button
            type="button"
            key={candidate.id}
            className={clsx(candidate.id === selected?.id && "active")}
            aria-pressed={candidate.id === selected?.id}
            title={f("batch.results.chooseCandidate", { index: index + 1 })}
            onClick={() => onSelect(candidate.id)}
            onDoubleClick={() => onPreview(candidate.resultUrl)}
          >
            <img
              src={candidate.resultUrl}
              alt={f("batch.results.candidateAlt", { index: index + 1 })}
              loading="lazy"
              decoding="async"
            />
            <b>{index + 1}</b>
            {candidate.id === selected?.id ? <Icon name="check" /> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

function selectedBatchOutputSize(
  project: BatchRedrawProject,
  item: BatchRedrawItem,
) {
  const params = item.overrideParams
    ? { ...project.globalParams, ...item.params }
    : project.globalParams;
  if (project.sizeMode === "adaptive") {
    return adaptiveNAIImageSize(item.width, item.height, params);
  }
  const explicitSize = {
    width: item.outputWidth ?? 0,
    height: item.outputHeight ?? 0,
  };
  return project.sizeMode === "perImage" && isNAIImageSize(explicitSize)
    ? explicitSize
    : { width: params.width, height: params.height };
}

// Reusable parameter editor — drives both the global params and per-image overrides.
function BatchParamFields({
  value,
  onPatch,
}: {
  value: GenerateParams;
  onPatch: (patch: Partial<GenerateParams>) => void;
}) {
  const { language, t } = useBatchLocale();
  const SIZE_PRESETS = [
    { label: t("batch.size.portrait"), w: 832, h: 1216 },
    { label: t("batch.size.square"), w: 1024, h: 1024 },
    { label: t("batch.size.landscape"), w: 1216, h: 832 },
    { label: t("batch.size.tall"), w: 1024, h: 1536 },
    { label: t("batch.size.wide"), w: 1536, h: 1024 },
    { label: t("batch.size.largeSquare"), w: 1472, h: 1472 },
  ];
  return (
    <div className="batch-params">
      <div className="batch-size-presets">
        {SIZE_PRESETS.map((s) => (
          <button
            type="button"
            key={s.label}
            className={clsx(
              "batch-chip",
              value.width === s.w && value.height === s.h && "active",
            )}
            onClick={() => onPatch({ width: s.w, height: s.h })}
          >
            {s.label}
          </button>
        ))}
      </div>
      <CustomSizePresetsBar
        width={value.width}
        height={value.height}
        language={language}
        showHeader
        onSelect={({ width, height }) => onPatch({ width, height })}
      />
      <div className="comic-panel-param-controls">
        <label className="comic-field">
          <span>{t("batch.param.model")}</span>
          <SelectMenuCompat
            value={value.model}
            onChange={(e) => {
              const model = e.target.value as NAIModel;
              onPatch({
                model,
                ...(isNAIV5Model(model)
                  ? {}
                  : {
                      qualityPreset: value.qualityPreset === "light" ? "standard" : value.qualityPreset,
                      transparentBackground: false,
                    }),
              });
            }}
          >
            {NAI_MODELS.map((m) => (
              <option key={m.value} value={m.value}>
                {localizedDesktopOptionLabel(language, m.value, m.label)}
              </option>
            ))}
          </SelectMenuCompat>
        </label>
        <label className="comic-field">
          <span>{t("batch.param.sampler")}</span>
          <SelectMenuCompat
            value={value.sampler}
            onChange={(e) => onPatch({ sampler: e.target.value as NAISampler })}
          >
            {NAI_SAMPLERS.map((s) => (
              <option key={s.value} value={s.value}>
                {localizedDesktopOptionLabel(language, s.value, s.label)}
              </option>
            ))}
          </SelectMenuCompat>
        </label>
        <CommittedNumberInput
          label={t("batch.param.width")}
          value={value.width}
          min={NAI_MIN_DIMENSION}
          max={maxNAIDimensionFor(value.height)}
          step={NAI_DIMENSION_STEP}
          normalize={(next) =>
            snapNAIDimensionWithinArea(next, value.height, value.width)
          }
          onCommit={(width) => onPatch({ width })}
        />
        <CommittedNumberInput
          label={t("batch.param.height")}
          value={value.height}
          min={NAI_MIN_DIMENSION}
          max={maxNAIDimensionFor(value.width)}
          step={NAI_DIMENSION_STEP}
          normalize={(next) =>
            snapNAIDimensionWithinArea(next, value.width, value.height)
          }
          onCommit={(height) => onPatch({ height })}
        />
        <NumberInput
          label={t("batch.param.steps")}
          value={value.steps}
          min={1}
          max={50}
          onChange={(v) => onPatch({ steps: v })}
        />
        <NumberInput
          label={t("batch.param.cfg")}
          value={value.cfgScale}
          min={1}
          max={10}
          step={0.1}
          onChange={(v) => onPatch({ cfgScale: v })}
        />
        <NumberInput
          label="CFG Rescale"
          value={value.cfgRescale}
          min={0}
          max={1}
          step={0.01}
          onChange={(v) => onPatch({ cfgRescale: v })}
        />
        {supportsNAINoiseScheduleControl(value.model) && <label className="comic-field">
          <span>{t("batch.param.noiseSchedule")}</span>
          <SelectMenuCompat
            value={value.noiseSchedule}
            onChange={(e) => onPatch({ noiseSchedule: e.target.value })}
          >
            <option value="native">
              {localizedDesktopOptionLabel(language, "native", "Native")}
            </option>
            <option value="karras">
              {localizedDesktopOptionLabel(language, "karras", "Karras")}
            </option>
            <option value="exponential">
              {localizedDesktopOptionLabel(
                language,
                "exponential",
                "Exponential",
              )}
            </option>
          </SelectMenuCompat>
        </label>}
        <NumberInput
          label={t("batch.param.seed")}
          value={value.seed}
          min={0}
          max={4294967295}
          onChange={(v) =>
            onPatch({ seed: v, seedMode: v > 0 ? "fixed" : "random" })
          }
        />
        <label className="comic-field">
          <span>{t("batch.param.ucPreset")}</span>
          <SelectMenuCompat
            value={value.ucPreset}
            onChange={(e) =>
              onPatch({ ucPreset: Number(e.target.value) as UcPreset })
            }
          >
            {NAI_UC_PRESETS.map((p) => (
              <option key={p.value} value={p.value}>
                {localizedDesktopOptionLabel(language, p.value, p.label)}
              </option>
            ))}
          </SelectMenuCompat>
        </label>
      </div>
      <small className="dimension-input-hint">{t("size.commitHint")}</small>
      <div className="comic-panel-param-toggles">
        <QualityPresetControl
          className="batch-quality-control"
          language={language}
          model={value.model}
          value={value.qualityPreset}
          transparentBackground={value.transparentBackground} autoAppendQuotedText={value.autoAppendQuotedText !== false} onQuotedTextChange={(autoAppendQuotedText) => onPatch({ autoAppendQuotedText })}
          onChange={(qualityPreset) =>
            onPatch({ qualityPreset, qualityToggle: qualityPreset !== "none" })
          }
          onTransparentChange={(transparentBackground) =>
            onPatch({ transparentBackground })
          }
        />
        {supportsNAIVariety(value.model) && <Toggle
          checked={value.variety}
          onChange={(v) => onPatch({ variety: v })}
          label="Variety+"
          description={t("batch.param.varietyDesc")}
        />}
        {!isNAIV4PlusModel(value.model) && <>
          <Toggle
            checked={value.smea}
            onChange={(v) => onPatch({ smea: v })}
            label="SMEA"
            description={t("batch.param.smeaDesc")}
          />
          <Toggle
            checked={value.smeaDyn}
            onChange={(v) => onPatch({ smeaDyn: v })}
            label="SMEA Dyn"
            description={t("batch.param.smeaDynDesc")}
          />
        </>}
      </div>
    </div>
  );
}

function BatchPrecisePicker({
  v5, refs,
  onChange,
  onOpenPresets,
}: {
  v5: boolean;
  refs: PreciseReferenceItem[];
  onChange: (next: PreciseReferenceItem[]) => void;
  onOpenPresets: () => void;
}) {
  const { t } = useBatchLocale();
  const language = useAppStore((state) => state.settings?.language);
  const presetText = referencePresetTextFor(language);
  async function add(files: FileList | null) {
    if (!files) return;
    const next = [...refs];
    for (const f of Array.from(files)) {
      if (!f.type.startsWith("image/")) continue;
      next.push({
        base64: await toBase64(f),
        type: "character",
        strength: 1,
        fidelity: 1,
        informationExtracted: 1,
      });
    }
    onChange(next);
  }
  return (
    <div className="batch-ref-block">
      <div className="batch-ref-head">
        <span>{t("batch.ref.preciseTitle")}</span>
        <div className="batch-ref-head-actions">
          <Button variant="secondary" onClick={onOpenPresets}>{presetText.open}</Button>
          <FilePicker compact buttonLabel={t("batch.ref.add")}
            multiple
            accept="image/*"
            onChange={(e) => {
                void add(e.target.files);
                e.target.value = "";
              }}
          />
        </div>
      </div>
      {refs.length === 0 ? (
        <p className="settings-hint" style={{ margin: 0 }}>
          {t("batch.ref.preciseEmpty")}
        </p>
      ) : (
        <div className="batch-ref-list">
          {refs.map((r, i) => (
            <div className="batch-ref-row" key={i}>
              <img src={dataUrlFromBase64(r.base64)} alt={`precise-${i}`} />
              <SelectMenuCompat
                value={r.type}
                onChange={(e) =>
                  onChange(
                    refs.map((x, j) =>
                      j === i
                        ? {
                            ...x,
                            type: e.target
                              .value as PreciseReferenceItem["type"],
                          }
                        : x,
                    ),
                  )
                }
              >
                <option value="character">
                  {t("reference.type.character")}
                </option>
                <option value="style">{t("batch.ref.style")}</option>
                <option value="character&style">
                  {t("batch.ref.characterStyle")}
                </option>
                {OUTFIT_REFERENCE_TYPES.filter(type => v5 || type === r.type).map(type =>
                  <option key={type} value={type}>{t(`reference.type.${type}`)}</option>)}
              </SelectMenuCompat>
              <CommittedNumberInput label={t("batch.ref.strength")} value={r.strength} min={0} max={v5 ? 5 : 1} step={0.05} normalize={(value) => Math.max(0, Math.min(v5 ? 5 : 1, value))} onCommit={(value) => onChange(refs.map((x, j) => j === i ? { ...x, strength: value } : x))} />
              {!v5 && <CommittedNumberInput label={t("batch.ref.fidelity")} value={r.fidelity} min={0} max={1} step={0.05} normalize={(value) => Math.max(0, Math.min(1, value))} onCommit={(value) => onChange(refs.map((x, j) => j === i ? { ...x, fidelity: value } : x))} />}
              <button
                className="vibe-remove"
                onClick={() => onChange(refs.filter((_, j) => j !== i))}
              >
                <Icon name="close" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BatchVibePicker({
  switchModel,
  vibes,
  onChange,
  onOpenPresets,
}: {
  switchModel?: () => void;
  vibes: VibeTransferItem[];
  onChange: (next: VibeTransferItem[]) => void;
  onOpenPresets: () => void;
}) {
  const { t } = useBatchLocale();
  const language = useAppStore((state) => state.settings?.language);
  const presetText = referencePresetTextFor(language);
  async function add(files: FileList | null) {
    if (!files) return;
    const next = [...vibes];
    for (const f of Array.from(files)) {
      if (!f.type.startsWith("image/")) continue;
      next.push({ base64: await toBase64(f), infoExtracted: 1, strength: 1 });
    }
    onChange(next);
  }
  return (
    <div className="batch-ref-block">
      <div className="batch-ref-head">
        <span>{t("batch.ref.vibeTitle")}</span>
        <div className="batch-ref-head-actions">
          {switchModel && <Button variant="secondary" onClick={switchModel}>{t("reference.switchVibeModel")}</Button>}
          <Button variant="secondary" onClick={onOpenPresets}>{presetText.open}</Button>
          <FilePicker compact buttonLabel={t("batch.ref.add")}
            multiple
            accept="image/*"
            onChange={(e) => {
                void add(e.target.files);
                e.target.value = "";
              }}
          />
        </div>
      </div>
      {vibes.length === 0 ? (
        <p className="settings-hint" style={{ margin: 0 }}>
          {t("batch.ref.vibeEmpty")}
        </p>
      ) : (
        <div className="batch-ref-list">
          {vibes.map((v, i) => (
            <div className="batch-ref-row" key={i}>
              <img src={dataUrlFromBase64(v.base64)} alt={`vibe-${i}`} />
              <CommittedNumberInput label={t("batch.ref.info")} value={v.infoExtracted} min={0} max={1} step={0.05} normalize={(value) => Math.max(0, Math.min(1, value))} onCommit={(value) => onChange(vibes.map((x, j) => j === i ? { ...x, infoExtracted: value } : x))} />
              <CommittedNumberInput label={t("batch.ref.strength")} value={v.strength} min={0} max={1} step={0.05} normalize={(value) => Math.max(0, Math.min(1, value))} onCommit={(value) => onChange(vibes.map((x, j) => j === i ? { ...x, strength: value } : x))} />
              <button
                className="vibe-remove"
                onClick={() => onChange(vibes.filter((_, j) => j !== i))}
              >
                <Icon name="close" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function BatchRedraw({ onBack }: { onBack?: () => void }) {
  const project = useAppStore((state) => state.batchRedraw);
  const setBatchRedraw = useAppStore((state) => state.setBatchRedraw);
  const resetBatchRedraw = useAppStore((state) => state.resetBatchRedraw);
  const running = useAppStore((state) => state.batchRunning);
  const cancelling = useAppStore((state) => state.batchCancelRequested);
  const progress = useAppStore((state) => state.batchProgress);
  const setToast = useAppStore((state) => state.setToast);
  const refreshHistory = useAppStore((state) => state.refreshHistory);
  const { t, f, language } = useBatchLocale();

  const [aiFilling, setAiFilling] = useState(false);
  const [showReferencePresets, setShowReferencePresets] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [resultFilter, setResultFilter] = useState<
    "all" | "done" | "failed" | "pending"
  >("all");
  const { items, globalStrength, step } = project;
  const candidateCount = normalizeBatchRedrawCandidateCount(
    project.candidateCount,
  );
  const globalParams = project.globalParams;
  const readyCount = items.filter((it) => it.prompt.trim()).length;
  const doneCount = items.filter((it) => it.status === "done").length;
  const exportableCount = items.filter(
    (it) => Boolean(selectedBatchRedrawCandidate(it)?.resultPath),
  ).length;
  const failedCount = items.filter((it) => it.status === "failed").length;
  const failedReady = items.filter(
    (it) => it.status === "failed" && it.prompt.trim(),
  ).length;
  const generatingCount = items.filter(
    (it) => it.status === "generating",
  ).length;
  const pendingReady = items.filter(
    (it) => it.status !== "done" && it.prompt.trim(),
  ).length;
  const pendingCount = items.filter(
    (it) => it.status !== "done" && it.status !== "failed",
  ).length;
  const displayGroupName = localizedBatchGroupName(project.groupName, t);
  const progressDone = progress?.done ?? doneCount;
  const progressTotal = progress?.total ?? readyCount;
  const progressPercent =
    progressTotal > 0
      ? Math.min(100, Math.round((progressDone / progressTotal) * 100))
      : 0;
  const visibleGenerationItems = useMemo(
    () =>
      items
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => {
          if (resultFilter === "done") return item.status === "done";
          if (resultFilter === "failed") return item.status === "failed";
          if (resultFilter === "pending")
            return item.status !== "done" && item.status !== "failed";
          return true;
        }),
    [items, resultFilter],
  );
  // Master-detail editing in the prompts step (like the comic generator): the
  // left sidebar selects an image, the editor on the right edits that one.
  // Falls back to the first image when nothing (or a removed item) is selected.
  const activeItem =
    items.find((it) => it.id === activeItemId) ?? items[0] ?? null;
  const activeItemIndex = activeItem
    ? items.findIndex((it) => it.id === activeItem.id)
    : -1;
  const activeCandidate = activeItem
    ? selectedBatchRedrawCandidate(activeItem)
    : undefined;
  const batchStatusLabel = (it: BatchRedrawItem) =>
    it.status === "done"
      ? t("batch.status.done")
      : it.status === "generating"
        ? t("batch.status.generating")
        : it.status === "failed"
          ? t("batch.status.failed")
          : it.prompt.trim()
            ? t("batch.status.prompted")
            : t("batch.status.pending");

  // Migrate an already-open pre-candidate project in place. Imported JSON is
  // normalized separately and never trusts local output paths.
  useEffect(() => {
    setBatchRedraw((prev) => ({
      ...prev,
      candidateCount: normalizeBatchRedrawCandidateCount(prev.candidateCount),
      items: prev.items.map((item) => {
        const candidates = batchRedrawCandidates(item);
        const selected = selectedBatchRedrawCandidate(item);
        return {
          ...item,
          candidates,
          selectedCandidateId: selected?.id,
          resultUrl: selected?.resultUrl,
          resultPath: selected?.resultPath,
          historyItemId: selected?.historyItemId,
        };
      }),
    }));
  }, [setBatchRedraw]);

  // Seed global style / negative / params from the main 生成 screen the first time
  // the tool is opened with an empty project ("默认为生成中锁定的，可自行修改").
  useEffect(() => {
    if (project.seededFromMain || project.items.length > 0) return;
    const mainParams = useAppStore.getState().params;
    setBatchRedraw((prev) => ({
      ...prev,
      globalParams: { ...mainParams, fileNamePrefix: "" },
      globalStyle: mainParams.stylePrompt,
      globalNegative: mainParams.negativePrompt,
      seededFromMain: true,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function patch(p: Partial<BatchRedrawProject>) {
    setBatchRedraw((prev) => ({ ...prev, ...p }));
  }
  function setStep(next: BatchRedrawProject["step"]) {
    patch({ step: next });
  }
  function patchItem(id: string, p: Partial<BatchRedrawItem>) {
    setBatchRedraw((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id ? { ...it, ...p } : it)),
    }));
  }
  function chooseCandidate(itemId: string, candidateId: string) {
    setBatchRedraw((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId
          ? selectBatchRedrawCandidate(item, candidateId)
          : item,
      ),
    }));
  }
  function formatSizeImportError(error: unknown) {
    if (!(error instanceof BatchSizeImportError)) {
      return error instanceof Error ? error.message : String(error);
    }
    if (error.code === "count") {
      return f("batch.sizeMode.perImageCount", {
        expected: error.expected ?? items.length,
        actual: error.actual ?? 0,
      });
    }
    if (error.code === "blank") {
      return f("batch.sizeMode.perImageBlank", { line: error.line ?? 0 });
    }
    if (error.code === "format") {
      return f("batch.sizeMode.perImageFormat", { line: error.line ?? 0 });
    }
    if (error.code === "unsupported") {
      return f("batch.sizeMode.perImageUnsupported", { line: error.line ?? 0 });
    }
    return t("batch.sizeMode.perImageEmpty");
  }
  function createPerImageSizeTemplate() {
    if (items.length === 0) {
      setToast(t("batch.toast.needImages"));
      return;
    }
    const sizeBulk = items.map((item) => {
      const explicit = {
        width: item.outputWidth ?? 0,
        height: item.outputHeight ?? 0,
      };
      const paramsForItem = item.overrideParams
        ? { ...project.globalParams, ...item.params }
        : project.globalParams;
      const size = isNAIImageSize(explicit)
        ? explicit
        : adaptiveNAIImageSize(item.width, item.height, paramsForItem);
      return `${size.width}×${size.height}`;
    }).join("\n");
    patch({ sizeMode: "perImage", sizeBulk });
  }
  function applyPerImageSizes(): boolean {
    if (items.length === 0) {
      setToast(t("batch.toast.needImages"));
      return false;
    }
    try {
      const sizes = parseBatchSizeImport(project.sizeBulk ?? "", items.length);
      setBatchRedraw((prev) => ({
        ...prev,
        sizeMode: "perImage",
        items: prev.items.map((item, index) => ({
          ...item,
          outputWidth: sizes[index].width,
          outputHeight: sizes[index].height,
        })),
      }));
      setToast(f("batch.sizeMode.perImageApplied", { count: sizes.length }));
      return true;
    } catch (error) {
      setToast(formatSizeImportError(error));
      return false;
    }
  }
  function syncFromMain() {
    const mainParams = useAppStore.getState().params;
    patch({
      globalParams: { ...mainParams, fileNamePrefix: "" },
      globalStyle: mainParams.stylePrompt,
      globalNegative: mainParams.negativePrompt,
      seededFromMain: true,
    });
    setToast(t("batch.toast.synced"));
  }

  async function applyReferencePreset(
    preset: ReferencePreset,
    payload: ReferencePresetApplyPayload,
  ) {
    if (preset.kind === "vibe") {
      patch({
        vibeImages: [
          ...project.vibeImages,
          {
            base64: payload.base64,
            infoExtracted: preset.infoExtracted,
            strength: preset.strength,
          },
        ],
      });
    } else {
      patch({
        preciseReferences: [
          ...project.preciseReferences,
          {
            base64: payload.base64,
            type: preset.preciseType,
            strength: preset.strength,
            fidelity: preset.fidelity,
            informationExtracted: 1,
          },
        ],
      });
    }
  }

  async function importImages(files: FileList | null) {
    if (!files || files.length === 0) return;
    const arr = Array.from(files).filter((f) => f.type.startsWith("image/"));
    arr.sort((a, b) =>
      a.name.localeCompare(b.name, "zh-CN", { numeric: true }),
    );
    const next: BatchRedrawItem[] = [];
    for (const f of arr) {
      const dimensions = await readBrowserImageSize(f);
      next.push({
        id: uid(),
        name: f.name.replace(/\.[^.]+$/, ""),
        base64: await toBase64(f),
        width: dimensions.width,
        height: dimensions.height,
        prompt: "",
        strength: null,
        overrideParams: false,
        params: {},
        status: "pending",
        candidates: [],
      });
    }
    setBatchRedraw((prev) => ({ ...prev, items: [...prev.items, ...next] }));
    setToast(f("batch.toast.importedImages", { count: next.length }));
  }

  function assignPromptLines(lines: string[]): number {
    const clean = lines.map((l) => l.trim()).filter(Boolean);
    let n = 0;
    setBatchRedraw((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => {
        if (clean[i] == null) return it;
        n += 1;
        return { ...it, prompt: clean[i] };
      }),
    }));
    return Math.min(clean.length, items.length);
  }

  async function importPromptsFile(file: File | null) {
    if (!file) return;
    const text = await file.text();
    const n = assignPromptLines(text.split(/\r?\n/));
    setToast(f("batch.toast.importedPrompts", { count: n }));
  }

  function importBulkPrompts() {
    if (!project.promptBulk.trim()) {
      setToast(t("batch.toast.needPromptBulk"));
      return;
    }
    if (items.length === 0) {
      setToast(t("batch.toast.needImages"));
      return;
    }
    const n = assignPromptLines(project.promptBulk.split(/\r?\n/));
    setToast(f("batch.toast.importedPrompts", { count: n }));
  }

  async function aiFill() {
    if (aiFilling || running) return;
    const targets = useAppStore
      .getState()
      .batchRedraw.items.filter((it) => !it.prompt.trim());
    if (targets.length === 0) {
      setToast(t("batch.toast.allPrompted"));
      return;
    }
    setAiFilling(true);
    useAppStore.setState({ batchCancelRequested: false });
    const mode = useAppStore.getState().batchRedraw.aiMode;
    const context=reversePromptSelectionIdentity(useAppStore.getState().settings);
    let failure='';
    try {
      for (const it of targets) {
        if (useAppStore.getState().batchCancelRequested) break;
        if(context!==reversePromptSelectionIdentity(useAppStore.getState().settings)||useAppStore.getState().batchRedraw.aiMode!==mode)throw Error('反推版本、模型或模式已改变，队列已停止，请重新反推。');
        const res = await callSelectedInlineReverse(it.base64,mode);
        if(context!==reversePromptSelectionIdentity(useAppStore.getState().settings)||useAppStore.getState().batchRedraw.aiMode!==mode)throw Error('反推版本、模型或模式已改变，旧结果未应用。');
        const current=useAppStore.getState().batchRedraw.items.find(item=>item.id===it.id);
        if (res.ok && res.prompt && current?.base64===it.base64 && current.prompt===it.prompt)
          patchItem(it.id, { prompt: res.prompt.trim() });
        else if(!res.ok)failure=res.message;
      }
      if(failure)throw Error(failure);
      setToast(t("batch.toast.aiDone"));
    } catch (error) {
      setToast(
        f("batch.toast.aiFailed", {
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    } finally {
      setAiFilling(false);
    }
  }

  // Run img2img serially over the given items. The complete request for every
  // target is captured when Generate is pressed: edits made during the queue
  // apply to the next run, while an individual retry always starts from the
  // freshly saved parameters. A retry never deletes the prior output from
  // persistent History.
  async function runTargets(targets: BatchRedrawItem[]) {
    // Read the live store flag, not the captured `running` closure: a fast
    // double-click would otherwise start a second concurrent run, and because
    // each redrawImage call aborts the previous in-flight request, the two runs
    // cancel each other → every panel "fails". The store flag is set
    // synchronously below before the first await, so this guard is race-free.
    if (useAppStore.getState().batchRunning) return;
    let proj = useAppStore.getState().batchRedraw;
    if (!proj.groupName.trim()) {
      setToast(t("batch.toast.needGroup"));
      setStep("import");
      return;
    }
    if (proj.sizeMode === "perImage") {
      try {
        const sizes = parseBatchSizeImport(proj.sizeBulk ?? "", proj.items.length);
        proj = {
          ...proj,
          items: proj.items.map((item, index) => ({
            ...item,
            outputWidth: sizes[index].width,
            outputHeight: sizes[index].height,
          })),
        };
        const snapshot = proj;
        setBatchRedraw(() => snapshot);
      } catch (error) {
        setToast(formatSizeImportError(error));
        setStep("params");
        return;
      }
    }
    const runGroupName = localizedBatchGroupName(proj.groupName, t);
    const ids=targets.map(target=>target.id).filter(id=>proj.items.some(item=>item.id===id&&item.prompt.trim()));
    if(!ids.length){setToast(t("batch.toast.noReady"));return;}
    try{
      const store=getBatchProjectStore();store.update(p=>({...p,groupName:runGroupName}));
      const current=store.read(),queue=getBatchGenerationQueue();
      const receipt=queue.launch(selectBatchTasks(current.project,'all',ids),{expectedRevision:current.revision});
      const result=await queue.wait(receipt.id);
      setToast(result.phase==='cancelled'?f("batch.toast.stopped",{done:result.images}):result.phase==='failed'?f("batch.toast.failed",{done:result.images,failed:Math.max(1,result.total-result.done),message:result.error??''}):f("batch.toast.allDone",{done:result.images,name:runGroupName}));
    }catch(error){setToast(error instanceof Error?error.message:String(error));}
  }

  function stop() {useAppStore.getState().requestBatchCancel();void getBatchGenerationQueue().stop().catch(error=>setToast(String(error)));}

  async function clearGeneratedResults() {
    if (running) return;
    const snapshot = useAppStore.getState().batchRedraw.items;
    const generated = snapshot.filter(
      (item) =>
        batchRedrawCandidates(item).length > 0 || item.status === "failed",
    );
    if (generated.length === 0) return;
    if (!(await confirmAction(t("batch.results.clearConfirm")))) return;

    const failedIds = new Set<string>();
    for (const historyId of new Set(
      generated
        .flatMap((item) => batchRedrawCandidates(item))
        .map((candidate) => candidate.historyItemId)
        .filter(Boolean),
    )) {
      try {
        await window.naiDesktop.deleteHistory(historyId);
      } catch {
        failedIds.add(historyId);
      }
    }

    setBatchRedraw((prev) => ({
      ...prev,
      step: failedIds.size === 0 ? "params" : prev.step,
      items: prev.items.map((item) => {
        const retained = retainBatchRedrawCandidates(item, failedIds);
        return batchRedrawCandidates(retained).length > 0
          ? { ...retained, status: "done", error: undefined }
          : resetBatchRedrawItemForParameterRevision(item);
      }),
    }));
    setResultFilter("all");
    setLightbox(null);
    await refreshHistory();
    setToast(
      failedIds.size === 0
        ? t("batch.toast.resultsCleared")
        : f("batch.toast.resultsClearFailed", { count: failedIds.size }),
    );
  }

  async function exportZip() {
    const name = localizedBatchGroupName(project.groupName, t);
    if (!name) {
      setToast(t("batch.toast.needGroup"));
      return;
    }
    const doneFiles: BatchExportFile[] = useAppStore
      .getState()
      .batchRedraw.items.map((item, index) => ({
        item,
        index,
        selected: selectedBatchRedrawCandidate(item),
      }))
      .filter(
        (entry): entry is typeof entry & { selected: NonNullable<typeof entry.selected> } =>
          Boolean(entry.selected?.resultPath),
      )
      .map(({ item, index, selected }) => ({
        filePath: selected.resultPath,
        name: `${String(index + 1).padStart(3, "0")}_${item.name}`,
      }));
    if (doneFiles.length === 0) {
      setToast(t("batch.toast.needGenerated"));
      return;
    }
    const res = await window.naiDesktop.exportFiles(
      doneFiles,
      f("batch.exportDefault", { name }),
    );
    setToast(
      res.ok
        ? f("batch.toast.zipDone", {
            path: res.path ?? t("batch.toast.zipDoneFallback"),
          })
        : res.message,
    );
  }

  function exportProject() {
    const data = JSON.stringify(useAppStore.getState().batchRedraw, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${displayGroupName || t("batch.projectDefaultName")}.batch.json`;
    a.click();
    URL.revokeObjectURL(url);
    setToast(t("batch.toast.projectExported"));
  }

  async function importProject(file: File | null) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const next = normalizeBatchProject(
        parsed,
        createDefaultBatchRedraw(useAppStore.getState().params),
      );
      setBatchRedraw(() => next);
      setToast(f("batch.toast.projectImported", { count: next.items.length }));
    } catch (error) {
      setToast(
        f("batch.toast.importFailed", {
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  function clearProject() {
    if (running) return;
    resetBatchRedraw();
    setToast(t("batch.toast.cleared"));
  }

  return (
    <main className="comic-generator redraw-wizard">
      <div className="comic-page-title redraw-page-title">
        <div>
          <span className="eyebrow">{t("batch.titleEyebrow")}</span>
          <strong>{displayGroupName || t("batch.unnamedTask")}</strong>
        </div>
        <div
          className="redraw-page-metrics"
          aria-label={t("batch.titleEyebrow")}
        >
          <span>
            <b>{items.length}</b>
            {t("batch.metric.images")}
          </span>
          <span>
            <b>{readyCount}</b>
            {t("batch.metric.prompted")}
          </span>
          <span>
            <b>{doneCount}</b>
            {t("batch.metric.generated")}
          </span>
          <span>
            <b>{globalStrength.toFixed(2)}</b>
            {t("batch.metric.strength")}
          </span>
        </div>
      </div>

      <div className="tool-redraw-overview" role="status">
        <strong>{toolWorkspaceText(language).step} {REDRAW_STEPS.findIndex(meta=>meta.key===step)+1} / {REDRAW_STEPS.length}</strong>
        <span>{t(REDRAW_STEPS.find(meta=>meta.key===step)?.hintKey ?? REDRAW_STEPS[0].hintKey)}</span>
      </div>
      <nav className="comic-steps" aria-label={t("batch.titleEyebrow")}>
        {REDRAW_STEPS.map((meta, index) => (
          <button
            type="button"
            key={meta.key}
            className={clsx("comic-step-btn", step === meta.key && "active")}
            onClick={() => setStep(meta.key)}
            disabled={running && meta.key !== "generate"}
            aria-current={step === meta.key ? "step" : undefined}
            title={`${t(meta.labelKey)} · ${t(meta.hintKey)}`}
          >
            <b>{index + 1}</b>
            <span>{t(meta.labelKey)}</span>
            <small>{t(meta.hintKey)}</small>
          </button>
        ))}
      </nav>

      <div className="comic-step-actions redraw-header-actions">
        {onBack ? (
          <Button onClick={onBack} variant="ghost">
            {t("batch.back")}
          </Button>
        ) : null}
        <Button
          variant="secondary"
          onClick={exportProject}
          disabled={items.length === 0}
        >
          {t("batch.import.exportProject")}
        </Button>
        <FilePicker compact className="redraw-file-btn" buttonLabel={t("batch.import.importProject")}
          accept=".json,application/json"
          onChange={(e) => {
              void importProject(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
        />
        <Button
          variant="ghost"
          onClick={clearProject}
          disabled={running || items.length === 0}
        >
          {t("batch.import.clear")}
        </Button>
      </div>

      {step === "import" && (
        <section className="redraw-card redraw-import-stage">
          <label className="field">
            <span>{t("batch.import.groupName")}</span>
            <input
              value={displayGroupName}
              onChange={(e) => patch({ groupName: e.target.value })}
              placeholder={t("batch.import.groupPlaceholder")}
            />
          </label>
          <div className="redraw-import-hero">
            <label className="redraw-dropzone">
              <span><Icon name="plus" /></span>
              <strong>{t("batch.import.imagesTitle")}</strong>
              <small>{t("batch.import.imagesDesc")}</small>
              <input
                type="file"
                hidden
                multiple
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  void importImages(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <div className="redraw-import-side">
              <strong>{t("batch.import.projectTitle")}</strong>
              <small>{t("batch.import.projectDesc")}</small>
              <div className="redraw-actions">
                <Button
                  variant="secondary"
                  onClick={exportProject}
                  disabled={items.length === 0}
                >
                  {t("batch.import.exportProject")}
                </Button>
                <FilePicker compact className="redraw-file-btn" buttonLabel={t("batch.import.importProject")}
                  accept=".json,application/json"
                  onChange={(e) => {
                      void importProject(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                />
                <Button
                  variant="ghost"
                  onClick={clearProject}
                  disabled={running || items.length === 0}
                >
                  {t("batch.import.clear")}
                </Button>
              </div>
            </div>
          </div>
          <p className="settings-hint" style={{ margin: 0 }}>
            {t("batch.import.hint")}
          </p>
          <div className="redraw-grid">
            {items.length === 0 && (
              <div className="redraw-empty-state">
                <b>{t("batch.import.emptyTitle")}</b>
                <span>{t("batch.import.emptyHint")}</span>
              </div>
            )}
            {items.map((it, idx) => (
              <div className="redraw-thumb-card" key={it.id}>
                <img
                  src={dataUrlFromBase64(it.base64)}
                  alt={it.name}
                  loading="lazy"
                  decoding="async"
                  title={t("batch.import.thumbTitle")}
                  onDoubleClick={() =>
                    setLightbox(dataUrlFromBase64(it.base64))
                  }
                />
                <span className="redraw-thumb-name" title={it.name}>
                  #{idx + 1} {it.name}
                </span>
                <small className="redraw-thumb-size">
                  {it.width}×{it.height} → {selectedBatchOutputSize(project, it).width}×{selectedBatchOutputSize(project, it).height}
                </small>
                <button
                  className="vibe-remove"
                  title={t("batch.import.remove")}
                  onClick={() =>
                    setBatchRedraw((prev) => ({
                      ...prev,
                      items: prev.items.filter((p) => p.id !== it.id),
                    }))
                  }
                >
                  <Icon name="close" />
                </button>
              </div>
            ))}
          </div>
          <div className="redraw-step-footer">
            <span>
              {items.length > 0
                ? f("batch.import.footerReady", { count: items.length })
                : t("batch.import.footerEmpty")}
            </span>
            <div className="redraw-step-footer-actions">
              <Button
                variant="primary"
                onClick={() => setStep("params")}
                disabled={items.length === 0}
              >
                {t("batch.next.params")}
              </Button>
            </div>
          </div>
        </section>
      )}

      {step === "params" && (
        <section className="redraw-card redraw-globals redraw-params-stage">
          <div className="redraw-globals-head">
            <strong>{t("batch.params.title")}</strong>
            <Button variant="ghost" onClick={syncFromMain}>
              {t("batch.params.sync")}
            </Button>
          </div>
          <label className="field">
            <span>
              {f("batch.params.strength", { value: globalStrength.toFixed(2) })}
            </span>
            <RangeInput

              min={0.1}
              max={0.99}
              step={0.01}
              value={globalStrength}
              onChange={(e) =>
                patch({ globalStrength: Number(e.target.value) })
              }
            />
          </label>
          <div className="redraw-candidate-count-card">
            <div>
              <strong>{t("batch.params.candidateCount")}</strong>
              <small>{t("batch.params.candidateCountHint")}</small>
            </div>
            <CommittedNumberInput label={t("batch.params.candidateCountUnit")} value={candidateCount} min={1} max={8} step={1} disabled={running} normalize={(value) => normalizeBatchRedrawCandidateCount(value)} onCommit={(value) => patch({ candidateCount: value })} />
            <div className="redraw-candidate-count-presets">
              {[1, 2, 3, 4].map((count) => (
                <button
                  type="button"
                  key={count}
                  className={clsx(candidateCount === count && "active")}
                  disabled={running}
                  onClick={() => patch({ candidateCount: count })}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>
          <div className="redraw-global-prompts">
            <label className="field">
              <span>{t("batch.params.style")}</span>
              <textarea
                className="redraw-global-text"
                value={project.globalStyle}
                onChange={(e) => patch({ globalStyle: e.target.value })}
                placeholder={t("batch.params.stylePlaceholder")}
              />
            </label>
            <label className="field">
              <span>{t("batch.params.negative")}</span>
              <textarea
                className="redraw-global-text"
                value={project.globalNegative}
                onChange={(e) => patch({ globalNegative: e.target.value })}
                placeholder={t("batch.params.negativePlaceholder")}
              />
            </label>
          </div>
          <div className="batch-size-mode-card">
            <strong>{t("batch.sizeMode.title")}</strong>
            <div className="i2i-size-mode" role="group" aria-label={t("batch.sizeMode.title")}>
              <button
                type="button"
                className={clsx(project.sizeMode === "adaptive" && "active")}
                onClick={() => patch({ sizeMode: "adaptive" })}
              >
                {t("batch.sizeMode.adaptive")}
              </button>
              <button
                type="button"
                className={clsx(project.sizeMode === "custom" && "active")}
                onClick={() => patch({ sizeMode: "custom" })}
              >
                {t("batch.sizeMode.custom")}
              </button>
              <button
                type="button"
                className={clsx(project.sizeMode === "perImage" && "active")}
                onClick={() => {
                  if (project.sizeBulk?.trim()) patch({ sizeMode: "perImage" });
                  else createPerImageSizeTemplate();
                }}
              >
                {t("batch.sizeMode.perImage")}
              </button>
            </div>
            <small>
              {project.sizeMode === "adaptive"
                ? t("batch.sizeMode.adaptiveDesc")
                : project.sizeMode === "custom"
                  ? f("batch.sizeMode.customDesc", { size: `${globalParams.width}×${globalParams.height}` })
                  : t("batch.sizeMode.perImageDesc")}
            </small>
            {project.sizeMode === "perImage" && <div className="batch-per-image-size-editor">
              <label className="field">
                <span>{t("batch.sizeMode.perImageInput")}</span>
                <textarea
                  value={project.sizeBulk ?? ""}
                  rows={Math.min(10, Math.max(4, items.length))}
                  placeholder={t("batch.sizeMode.perImagePlaceholder")}
                  spellCheck={false}
                  onChange={(event) => patch({ sizeBulk: event.target.value })}
                />
              </label>
              <div>
                <Button type="button" variant="ghost" onClick={createPerImageSizeTemplate}>
                  <Icon name="template" />{t("batch.sizeMode.perImageTemplate")}
                </Button>
                <Button type="button" variant="secondary" onClick={applyPerImageSizes}>
                  <Icon name="check" />{t("batch.sizeMode.perImageApply")}
                </Button>
              </div>
            </div>}
          </div>
          <BatchParamFields
            value={globalParams}
            onPatch={(p) => patch({ globalParams: { ...globalParams, ...p } })}
          />
          <BatchPrecisePicker
            v5={isNAIV5Model(globalParams.model)}
            refs={project.preciseReferences}
            onChange={(next) => patch({ preciseReferences: next })}
            onOpenPresets={() => setShowReferencePresets(true)}
          />
          <BatchVibePicker
            switchModel={isNAIV5Model(globalParams.model) ? () => patch({
              globalParams: { ...globalParams, model: v45VibeModel(globalParams.model) },
            }) : undefined}
            vibes={project.vibeImages}
            onChange={(next) => patch({ vibeImages: next })}
            onOpenPresets={() => setShowReferencePresets(true)}
          />
          <div className="redraw-step-footer">
            <span>{t("batch.params.footer")}</span>
            <div className="redraw-step-footer-actions">
              <Button variant="ghost" onClick={() => setStep("import")}>
                {t("batch.prev.import")}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  if (project.sizeMode !== "perImage" || applyPerImageSizes()) {
                    setStep("prompts");
                  }
                }}
                disabled={items.length === 0}
              >
                {t("batch.next.prompts")}
              </Button>
            </div>
          </div>
        </section>
      )}

      {step === "prompts" && (
        <section className="redraw-card redraw-prompts-stage">
          <label className="field">
            <span>{t("batch.prompts.bulkLabel")}</span>
            <textarea
              className="redraw-bulk"
              value={project.promptBulk}
              placeholder={t("batch.prompts.bulkPlaceholder")}
              onChange={(e) => patch({ promptBulk: e.target.value })}
            />
          </label>
          <div className="redraw-actions">
            <Button
              variant="primary"
              onClick={importBulkPrompts}
              disabled={running || items.length === 0}
            >
              {t("batch.prompts.importText")}
            </Button>
            <FilePicker compact className="redraw-file-btn" buttonLabel={t("batch.prompts.importTxt")}
              accept=".txt,text/plain"
              onChange={(e) => {
                  void importPromptsFile(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
            />
            <InlineReversePromptSkillControls disabled={aiFilling||running}/>
            <span className="redraw-ai-mode">
              {t("batch.prompts.reverseMode")}
              <SelectMenuCompat
                value={project.aiMode}
                disabled={aiFilling||running}
                onChange={(e) =>
                  patch({ aiMode: e.target.value as ReversePromptMode })
                }
              >
                <option value="tags">{t("mode.tags")}</option>
                <option value="natural">{t("mode.natural")}</option>
                <option value="mixed">{t("mode.mixed")}</option>
              </SelectMenuCompat>
            </span>
            <Button
              variant="secondary"
              onClick={() => void aiFill()}
              disabled={aiFilling || running || items.length === 0}
            >
              {aiFilling
                ? t("batch.prompts.aiRunning")
                : t("batch.prompts.aiFill")}
            </Button>
          </div>
          <p className="settings-hint" style={{ margin: 0 }}>
            {t("batch.prompts.hint")}
          </p>
          {items.length === 0 ? (
            <p className="vibe-empty">{t("batch.prompts.importFirst")}</p>
          ) : activeItem ? (
            <div className="comic-panel-workspace">
              <aside className="comic-panel-sidebar">
                {items.map((it, idx) => (
                  <button
                    key={it.id}
                    type="button"
                    className={clsx(
                      "comic-panel-nav-item",
                      activeItem.id === it.id && "active",
                      it.status === "done" && "selected",
                    )}
                    onClick={() => setActiveItemId(it.id)}
                    title={it.name}
                  >
                    <span>#{idx + 1}</span>
                    <small>{batchStatusLabel(it)}</small>
                  </button>
                ))}
              </aside>
              <article className="comic-panel-editor">
                <header>
                  <strong>
                    #{activeItemIndex + 1} · {activeItem.name}
                  </strong>
                  <span className={clsx("comic-status", activeItem.status)}>
                    {batchStatusLabel(activeItem)}
                  </span>
                  <div className="comic-actions">
                    <Button
                      variant="primary"
                      onClick={() => void runTargets([activeItem])}
                      disabled={running || !activeItem.prompt.trim()}
                    >
                      {activeItem.status === "done"
                        ? t("batch.prompts.regenerate")
                        : activeItem.status === "failed"
                          ? t("batch.prompts.retry")
                          : t("batch.prompts.generateOne")}
                    </Button>
                  </div>
                </header>
                <div className="batch-item-size-summary">
                  {t("batch.sizeMode.current")}: {activeItem.width}×{activeItem.height} → {selectedBatchOutputSize(project, activeItem).width}×{selectedBatchOutputSize(project, activeItem).height}
                </div>
                <div className="comic-panel-editor-body">
                  {activeItem.error ? (
                    <div className="comic-panel-error">{activeItem.error}</div>
                  ) : null}
                  <div
                    className="comic-panel-result"
                    title={t("batch.import.thumbTitle")}
                    onDoubleClick={() =>
                      setLightbox(
                        activeCandidate?.resultUrl ||
                          dataUrlFromBase64(activeItem.base64),
                      )
                    }
                  >
                    <img
                      src={
                        activeCandidate?.resultUrl ||
                        dataUrlFromBase64(activeItem.base64)
                      }
                      alt={activeItem.name}
                      loading="lazy"
                      decoding="async"
                      draggable={Boolean(activeCandidate?.resultUrl)}
                      title={
                        activeCandidate?.resultUrl
                          ? t("batch.prompts.dragOutput")
                          : t("batch.import.thumbTitle")
                      }
                      onDragStart={(e) => {
                        if (!activeCandidate?.resultUrl) return;
                        e.preventDefault();
                        window.naiDesktop.startImageDrag(activeCandidate.resultUrl);
                      }}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          dataUrlFromBase64(activeItem.base64);
                      }}
                    />
                    <div>
                      <strong>
                        {activeCandidate?.resultUrl
                          ? t("batch.prompts.currentOutput")
                          : t("batch.prompts.sourceImage")}
                      </strong>
                      <span>
                        {activeCandidate?.resultUrl
                          ? t("batch.prompts.outputHint")
                          : t("batch.prompts.sourceHint")}
                      </span>
                    </div>
                  </div>
                  {batchRedrawCandidates(activeItem).length > 1 ? (
                    <BatchCandidateStrip
                      item={activeItem}
                      onSelect={(candidateId) =>
                        chooseCandidate(activeItem.id, candidateId)
                      }
                      onPreview={setLightbox}
                    />
                  ) : null}
                  <label className="comic-field">
                    <span>{t("batch.prompts.itemPrompt")}</span>
                    <textarea
                      style={{ minHeight: 120 }}
                      value={activeItem.prompt}
                      placeholder={t("batch.prompts.itemPromptPlaceholder")}
                      onChange={(e) =>
                        patchItem(activeItem.id, { prompt: e.target.value })
                      }
                    />
                  </label>
                  <div className="comic-panel-negative-row">
                    <CommittedNumberInput label={f("batch.prompts.itemStrength", { value: globalStrength.toFixed(2) })} value={activeItem.strength ?? globalStrength} min={0.1} max={0.99} step={0.01} normalize={(value) => Math.max(0.1, Math.min(0.99, value))} onCommit={(value) => patchItem(activeItem.id, { strength: value })} />
                    <div className="comic-field">
                      <span>{t("batch.prompts.advanced")}</span>
                      <label className="redraw-override-toggle">
                        <input
                          type="checkbox"
                          checked={activeItem.overrideParams}
                          onChange={(e) =>
                            patchItem(activeItem.id, {
                              overrideParams: e.target.checked,
                              params:
                                e.target.checked &&
                                Object.keys(activeItem.params).length === 0
                                  ? { ...globalParams }
                                  : activeItem.params,
                            })
                          }
                        />
                        {t("batch.prompts.override")}
                      </label>
                    </div>
                  </div>
                  {activeItem.overrideParams && (
                    <BatchParamFields
                      value={{ ...globalParams, ...activeItem.params }}
                      onPatch={(p) =>
                        patchItem(activeItem.id, {
                          params: { ...activeItem.params, ...p },
                        })
                      }
                    />
                  )}
                </div>
              </article>
            </div>
          ) : null}
          <div className="redraw-step-footer">
            <span>
              {readyCount > 0
                ? f("batch.prompts.footerReady", {
                    ready: readyCount,
                    total: items.length,
                  })
                : t("batch.prompts.footerEmpty")}
            </span>
            <div className="redraw-step-footer-actions">
              <Button variant="ghost" onClick={() => setStep("params")}>
                {t("batch.prev.params")}
              </Button>
              <Button
                variant="primary"
                onClick={() => setStep("generate")}
                disabled={readyCount === 0}
              >
                {t("batch.next.generate")}
              </Button>
            </div>
          </div>
        </section>
      )}

      {step === "generate" && (
        <section className="redraw-card redraw-results-stage">
          <header className="redraw-results-toolbar">
            <div className="redraw-results-overview">
              <div className="redraw-results-title-row">
                <div>
                  <span className="eyebrow">{t("batch.results.eyebrow")}</span>
                  <strong>{t("batch.results.title")}</strong>
                  <small>
                    {f("batch.results.group", {
                      name: displayGroupName || t("batch.results.unnamed"),
                    })}
                  </small>
                </div>
                <b>
                  {progressDone}
                  <i>/</i>
                  {progressTotal}
                </b>
              </div>
              <div
                className="redraw-results-progress"
                aria-label={f("batch.results.progress", {
                  percent: progressPercent,
                })}
              >
                <i style={{ width: `${progressPercent}%` }} />
              </div>
              <div className="redraw-results-stats">
                <span className="done">
                  {t("batch.results.done")} <b>{doneCount}</b>
                </span>
                <span className="running">
                  {t("batch.results.running")} <b>{generatingCount}</b>
                </span>
                <span className="failed">
                  {t("batch.results.failed")} <b>{failedCount}</b>
                </span>
                <span>
                  {t("batch.results.pending")}{" "}
                  <b>
                    {Math.max(
                      0,
                      readyCount - doneCount - failedCount - generatingCount,
                    )}
                  </b>
                </span>
                <span className="candidates">
                  {t("batch.results.perSourceCandidates")} <b>{candidateCount}</b>
                </span>
              </div>
            </div>
            <div className="redraw-results-actions">
              <label className="redraw-results-count-control">
                <span>{t("batch.params.candidateCount")}</span>
                <SelectMenuCompat
                  value={candidateCount}
                  disabled={running}
                  onChange={(event) =>
                    patch({
                      candidateCount: normalizeBatchRedrawCandidateCount(
                        event.target.value,
                      ),
                    })
                  }
                >
                  {Array.from({ length: 8 }, (_, index) => index + 1).map(
                    (count) => (
                      <option key={count} value={count}>
                        {count}
                      </option>
                    ),
                  )}
                </SelectMenuCompat>
              </label>
              {running ? (
                <Button variant="danger" onClick={stop} disabled={cancelling}>
                  <Icon name="close" />
                  <span>{t("batch.results.stop")}</span>
                </Button>
              ) : (
                <>
                  <Button
                    variant="primary"
                    onClick={() => void runTargets(items)}
                    disabled={readyCount === 0}
                  >
                    <Icon name="play" />
                    <span>{f("batch.results.start", { count: readyCount })}</span>
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      void runTargets(
                        items.filter((it) => it.status !== "done"),
                      )
                    }
                    disabled={pendingReady === 0}
                  >
                    {f("batch.results.continue", { count: pendingReady })}
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() =>
                      void runTargets(
                        useAppStore
                          .getState()
                          .batchRedraw.items.filter(
                            (it) => it.status === "failed" && it.prompt.trim(),
                          ),
                      )
                    }
                    disabled={failedReady === 0}
                  >
                    {f("batch.results.retryFailed", { count: failedReady })}
                  </Button>
                </>
              )}
              <Button
                variant="ghost"
                onClick={() => setStep("params")}
                disabled={running}
              >
                {t("batch.results.editParams")}
              </Button>
              <Button
                variant="ghost"
                onClick={() => setStep("prompts")}
                disabled={running}
              >
                {t("batch.results.editPrompts")}
              </Button>
              <Button
                variant="danger"
                onClick={() => void clearGeneratedResults()}
                disabled={running || doneCount + failedCount === 0}
              >
                {t("batch.results.clearGenerated")}
              </Button>
              <Button
                variant="secondary"
                onClick={() => void exportZip()}
                disabled={running || exportableCount === 0}
              >
                {f("batch.results.zip", { count: exportableCount })}
              </Button>
            </div>
          </header>

          <div
            className="redraw-result-filters"
            role="tablist"
            aria-label={t("batch.results.filterAria")}
          >
            {(
              [
                ["all", t("batch.results.all"), items.length],
                ["done", t("batch.results.completed"), doneCount],
                ["failed", t("batch.results.failed"), failedCount],
                ["pending", t("batch.results.pending"), pendingCount],
              ] as const
            ).map(([key, label, count]) => (
              <button
                type="button"
                role="tab"
                aria-selected={resultFilter === key}
                className={clsx(resultFilter === key && "active", key)}
                key={key}
                onClick={() => setResultFilter(key)}
              >
                {label}
                <b>{count}</b>
              </button>
            ))}
            <span>{t("batch.results.tip")}</span>
          </div>

          <div className="redraw-results-scroll" tabIndex={0} role="region" aria-label={t("batch.results.filterAria")}>
            {items.length === 0 ? (
              <div className="redraw-results-empty">
                <b>{t("batch.results.emptyTitle")}</b>
                <span>{t("batch.results.emptyHint")}</span>
              </div>
            ) : visibleGenerationItems.length === 0 ? (
              <div className="redraw-results-empty">
                <b>{t("batch.results.filteredEmpty")}</b>
                <button type="button" onClick={() => setResultFilter("all")}>
                  {t("batch.results.viewAll")}
                </button>
              </div>
            ) : (
              <div className="redraw-results-grid">
                {visibleGenerationItems.map(({ item: it, index: idx }) => (
                  <article
                    className={clsx(
                      "redraw-result-card",
                      `status-${it.status}`,
                    )}
                    key={it.id}
                    aria-busy={it.status === "generating"}
                  >
                    <button
                      type="button"
                      className="redraw-result-preview"
                      title={t("batch.results.previewTitle")}
                      onClick={() =>
                        setLightbox(
                          it.resultUrl || dataUrlFromBase64(it.base64),
                        )
                      }
                    >
                      <img
                        src={it.resultUrl || dataUrlFromBase64(it.base64)}
                        alt={it.name}
                        loading="lazy"
                        decoding="async"
                        draggable={Boolean(it.resultUrl)}
                        onDragStart={(e) => {
                          if (!it.resultUrl) return;
                          e.preventDefault();
                          window.naiDesktop.startImageDrag(it.resultUrl);
                        }}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src =
                            dataUrlFromBase64(it.base64);
                        }}
                      />
                      <span className="redraw-result-index">#{idx + 1}</span>
                      <span className="redraw-result-origin">
                        {it.resultUrl
                          ? t("batch.results.output")
                          : t("batch.results.source")}
                      </span>
                      {batchRedrawCandidates(it).length > 1 ? (
                        <span className="redraw-result-candidate-count">
                          {f("batch.results.candidateBadge", {
                            count: batchRedrawCandidates(it).length,
                          })}
                        </span>
                      ) : null}
                      <BatchStatusBadge status={it.status} />
                      {it.status === "generating" && (
                        <i className="redraw-result-shimmer" />
                      )}
                    </button>
                    <BatchCandidateStrip
                      item={it}
                      onSelect={(candidateId) =>
                        chooseCandidate(it.id, candidateId)
                      }
                      onPreview={setLightbox}
                    />
                    <div className="redraw-result-body">
                      <div className="redraw-result-name">
                        <strong title={it.name}>{it.name}</strong>
                        <span>
                          {f("batch.results.cardStrength", {
                            value: (it.strength ?? globalStrength).toFixed(2),
                          })}
                        </span>
                      </div>
                      {it.error ? (
                        <p className="redraw-card-error" title={it.error}>
                          {it.error}
                        </p>
                      ) : (
                        <p className="redraw-card-prompt" title={it.prompt}>
                          {it.prompt || t("batch.results.noPrompt")}
                        </p>
                      )}
                      <div className="redraw-result-card-actions">
                        <Button
                          variant={
                            it.status === "failed" ? "danger" : "secondary"
                          }
                          onClick={() => void runTargets([it])}
                          disabled={running || !it.prompt.trim()}
                        >
                          {it.status === "done"
                            ? t("batch.prompts.regenerate")
                            : it.status === "failed"
                              ? t("batch.prompts.retry")
                              : t("batch.prompts.generateOne")}
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() =>
                            setLightbox(
                              it.resultUrl || dataUrlFromBase64(it.base64),
                            )
                          }
                        >
                          {t("batch.results.zoom")}
                        </Button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {lightbox && <BatchRedrawPreview
        items={project.items} url={lightbox} onUrl={setLightbox}
        onSelect={chooseCandidate} onClose={() => setLightbox(null)}
      />}
      {showReferencePresets && (
        <ReferencePresetManager
          modal
          onBack={() => setShowReferencePresets(false)}
          onApplied={() => setShowReferencePresets(false)}
          onApplyPreset={applyReferencePreset}
        />
      )}
    </main>
  );
}
