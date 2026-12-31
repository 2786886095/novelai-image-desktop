import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import clsx from "clsx";
import {
  EMPTY_CUSTOM_SIZE_PRESETS,
  MAX_CUSTOM_SIZE_PRESETS,
  MAX_CUSTOM_SIZE_PRESET_NAME_LENGTH,
  customSizePresetText,
  formatCustomSizePresetLabel,
  removeCustomSizePreset,
  upsertCustomSizePreset,
  type CustomSizePreset,
} from "../custom-size-presets";
import { fitNAIImageSize } from "../nai-dimensions";
import { resolutionSizeAllowed } from "../resolution-tiers";
import { useAppStore } from "../store";
import { Icon } from "./icons";

export interface CustomSizePresetsBarProps {
  width: number;
  height: number;
  language: unknown;
  onSelect: (size: { width: number; height: number }) => void;
  maxDimension?: number;
  /** Optional left-side header node (e.g. `.resolution-actual` readout). */
  leading?: ReactNode;
  /** Render a compact section title on the left when `leading` is omitted. */
  showHeader?: boolean;
  /** Optional controlled presets/persist hooks for standalone tests. */
  presetsOverride?: readonly CustomSizePreset[];
  onPersist?: (next: CustomSizePreset[]) => void | Promise<void>;
}

function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}

function createPresetId(width: number, height: number): string {
  const randomUuid = globalThis.crypto?.randomUUID?.();
  return randomUuid ? `size-${randomUuid}` : `size-${width}x${height}-${Date.now()}`;
}

export function CustomSizePresetsBar({
  width,
  height,
  language,
  onSelect,
  maxDimension,
  leading,
  showHeader = false,
  presetsOverride,
  onPersist,
}: CustomSizePresetsBarProps) {
  const storePresets = useAppStore(
    (state) => state.settings?.customSizePresets ?? EMPTY_CUSTOM_SIZE_PRESETS,
  );
  const refreshSettings = useAppStore((state) => state.refreshSettings);
  const setToast = useAppStore((state) => state.setToast);

  const presets = presetsOverride ?? storePresets;
  const text = customSizePresetText(language);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [widthDraft, setWidthDraft] = useState("");
  const [heightDraft, setHeightDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const matchingPreset = presets.find((item) => item.width === width && item.height === height);

  useEffect(() => {
    if (!editorOpen) return;
    const frame = requestAnimationFrame(() => nameInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [editorOpen, editingId]);

  const persistPresets = async (next: CustomSizePreset[]) => {
    if (onPersist) {
      await onPersist(next);
      return;
    }
    if (!window.naiDesktop?.setSetting) {
      throw new Error("Settings bridge unavailable");
    }
    await window.naiDesktop.setSetting("customSizePresets", next);
    await refreshSettings();
  };

  const openSaveEditor = () => {
    if (editorOpen && editingId === null) {
      setEditorOpen(false);
      return;
    }
    const fitted = fitNAIImageSize(width, height);
    setEditingId(null);
    setNameDraft(matchingPreset?.name ?? "");
    setWidthDraft(String(fitted.width));
    setHeightDraft(String(fitted.height));
    setEditorOpen(true);
  };

  const openEditEditor = (preset: CustomSizePreset) => {
    setEditingId(preset.id);
    setNameDraft(preset.name);
    setWidthDraft(String(preset.width));
    setHeightDraft(String(preset.height));
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingId(null);
  };

  const parsedWidth = Number(widthDraft);
  const parsedHeight = Number(heightDraft);
  const previewSize = fitNAIImageSize(
    Number.isFinite(parsedWidth) && parsedWidth > 0 ? parsedWidth : width,
    Number.isFinite(parsedHeight) && parsedHeight > 0 ? parsedHeight : height,
  );
  const previewNeedsSnap =
    parsedWidth !== previewSize.width || parsedHeight !== previewSize.height;
  const previewExceedsToolLimit =
    maxDimension !== undefined && !resolutionSizeAllowed(previewSize, maxDimension);

  const handleSave = async () => {
    if (saving) return;
    const result = upsertCustomSizePreset(presets, {
      editId: editingId ?? undefined,
      name: nameDraft,
      width: previewSize.width,
      height: previewSize.height,
      idFactory: () => createPresetId(previewSize.width, previewSize.height),
    });

    if (result.status === "limit") {
      setToast(formatMessage(text.limitToast, { max: MAX_CUSTOM_SIZE_PRESETS }));
      return;
    }
    if (result.status === "duplicate") {
      const label = result.preset ? formatCustomSizePresetLabel(result.preset) : `${previewSize.width}×${previewSize.height}`;
      setToast(formatMessage(text.duplicateToast, { label }));
      closeEditor();
      return;
    }

    setSaving(true);
    try {
      await persistPresets(result.presets);
      const label = result.preset ? formatCustomSizePresetLabel(result.preset) : `${previewSize.width}×${previewSize.height}`;
      setToast(
        formatMessage(
          result.status === "updated" ? text.updatedToast : text.savedToast,
          { label },
        ),
      );
      closeEditor();
    } catch {
      setToast(text.saveFailedToast);
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (preset: CustomSizePreset) => {
    if (saving) return;
    setSaving(true);
    try {
      const next = removeCustomSizePreset(presets, preset.id);
      await persistPresets(next);
      if (editingId === preset.id) closeEditor();
      setToast(
        formatMessage(text.removedToast, {
          label: formatCustomSizePresetLabel(preset),
        }),
      );
    } catch {
      setToast(text.saveFailedToast);
    } finally {
      setSaving(false);
    }
  };

  const handleEditorKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeEditor();
    } else if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      void handleSave();
    }
  };

  return (
    <div className="custom-size-presets-block" data-testid="custom-size-presets">
      <div className="resolution-actual-row">
        {leading ?? (
          showHeader ? (
            <span className="resolution-presets-heading">
              {text.sectionTitle}
              {presets.length > 0 ? ` (${presets.length})` : ""}
            </span>
          ) : (
            <span />
          )
        )}
        <button
          type="button"
          className={clsx(
            "resolution-preset-trigger",
            editorOpen && editingId === null && "is-open",
          )}
          data-testid="custom-size-save-trigger"
          aria-expanded={editorOpen}
          title={text.addPreset}
          onClick={openSaveEditor}
        >
          <Icon name={matchingPreset ? "draw" : "plus"} />
          <span>{matchingPreset ? text.editCurrent : text.saveCurrent}</span>
        </button>
      </div>

      {presets.length > 0 && (
        <div
          className="resolution-custom-presets"
          role="list"
          aria-label={text.sectionTitle}
        >
          {presets.map((preset) => {
            const active = preset.width === width && preset.height === height;
            const allowed = resolutionSizeAllowed(preset, maxDimension);
            const label = formatCustomSizePresetLabel(preset);
            const mp = ((preset.width * preset.height) / 1_000_000).toFixed(3);
            const title = allowed
              ? `${label} · ${mp} MP`
              : `${label} · ${formatMessage(text.exceedsMaxHint, { max: maxDimension ?? 0 })}`;
            return (
              <span
                key={preset.id}
                role="listitem"
                className={clsx(
                  "resolution-preset-chip",
                  active && "is-active",
                  !allowed && "is-disabled",
                )}
                data-custom-size-id={preset.id}
              >
                <button
                  type="button"
                  className="resolution-preset-apply"
                  disabled={!allowed}
                  aria-pressed={active}
                  title={title}
                  onClick={() => {
                    if (allowed) onSelect({ width: preset.width, height: preset.height });
                  }}
                >
                  {preset.name && (
                    <span className="resolution-preset-name">{preset.name}</span>
                  )}
                  <span className="resolution-preset-dims">
                    {preset.width}×{preset.height}
                  </span>
                </button>
                <button
                  type="button"
                  className="resolution-preset-action"
                  aria-label={`${text.edit} ${label}`}
                  title={text.edit}
                  disabled={saving}
                  onClick={() => openEditEditor(preset)}
                >
                  <Icon name="draw" />
                </button>
                <button
                  type="button"
                  className="resolution-preset-action is-delete"
                  aria-label={`${text.remove} ${label}`}
                  title={text.remove}
                  disabled={saving}
                  onClick={() => void handleRemove(preset)}
                >
                  <Icon name="close" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {editorOpen && (
        <div
          className="resolution-preset-editor"
          role="region"
          aria-label={editingId ? text.editPresetTitle : text.addPreset}
          onKeyDown={handleEditorKeyDown}
        >
          <div className="resolution-preset-editor-name">
            <input
              ref={nameInputRef}
              type="text"
              data-testid="custom-size-name-input"
              maxLength={MAX_CUSTOM_SIZE_PRESET_NAME_LENGTH}
              aria-label={text.nameLabel}
              placeholder={text.namePlaceholder}
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
            />
          </div>
          <div className="resolution-preset-editor-row">
            <label>
              <span>{text.widthLabel}</span>
              <input
                type="number"
                data-testid="custom-size-width-input"
                min={64}
                step={64}
                value={widthDraft}
                onChange={(event) => setWidthDraft(event.target.value)}
              />
            </label>
            <span className="resolution-preset-times" aria-hidden="true">×</span>
            <label>
              <span>{text.heightLabel}</span>
              <input
                type="number"
                data-testid="custom-size-height-input"
                min={64}
                step={64}
                value={heightDraft}
                onChange={(event) => setHeightDraft(event.target.value)}
              />
            </label>
            <div className="resolution-preset-editor-actions">
              <button
                type="button"
                className="resolution-preset-save-btn"
                data-testid="custom-size-confirm-save"
                disabled={saving}
                onClick={() => void handleSave()}
              >
                <Icon name="check" />
                <span>{text.save}</span>
              </button>
              <button
                type="button"
                className="resolution-preset-cancel-btn"
                disabled={saving}
                onClick={closeEditor}
              >
                {text.cancel}
              </button>
            </div>
          </div>
          {(previewNeedsSnap || previewExceedsToolLimit) && (
            <div className="resolution-preset-editor-hint">
              {previewNeedsSnap && (
                <span>
                  {text.alignedPreview} {previewSize.width}×{previewSize.height}
                </span>
              )}
              {previewExceedsToolLimit && (
                <span className="is-warning">
                  {formatMessage(text.exceedsMaxHint, { max: maxDimension ?? 0 })}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
