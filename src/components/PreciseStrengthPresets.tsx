import { useId, useState } from "react";
import clsx from "clsx";
import { normalizeAppLanguage } from "../i18n";
import { Icon } from "./icons";
import { RangeInput } from "./RangeInput";
import { Button } from "./ui";

import {
  DEFAULT_PRECISE_STRENGTH_PRESETS, PRECISE_STRENGTH_MIN, PRECISE_STRENGTH_MAX,
  normalizePreciseStrengthPresets, normalizePreciseStrengthValue, roundStrengthSteps,
} from "../precise-strength";

export {
  DEFAULT_PRECISE_STRENGTH_PRESETS, PRECISE_STRENGTH_MIN, PRECISE_STRENGTH_MAX,
  normalizePreciseStrengthPresets, normalizePreciseStrengthValue,
};
export const PRECISE_STRENGTH_PRESETS_STORAGE_KEY = "langbai.preciseStrengthPresets";

type DraftError = "range" | "decimals" | "invalid";

export function parsePreciseStrengthDraft(raw: string): { ok: true; value: number } | { ok: false; reason: DraftError } {
  const text = raw.trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return { ok: false, reason: "invalid" };
  const value = normalizePreciseStrengthValue(text);
  if (value === null) return { ok: false, reason: "range" };
  if ((text.split(".")[1]?.length ?? 0) > 2) return { ok: false, reason: "decimals" };
  return { ok: true, value };
}

export function visiblePreciseStrengthPresets(presets: readonly number[], max: number): number[] {
  const limit = Math.min(max, PRECISE_STRENGTH_MAX);
  return presets.filter((value) => value >= PRECISE_STRENGTH_MIN && value <= limit + 1e-9);
}

export function formatPreciseStrengthValue(value: number): string {
  return value.toFixed(2);
}

export function loadPreciseStrengthPresets(settingsValue?: unknown): number[] {
  if (Array.isArray(settingsValue)) return normalizePreciseStrengthPresets(settingsValue);
  try {
    const stored = globalThis.localStorage?.getItem(PRECISE_STRENGTH_PRESETS_STORAGE_KEY);
    return normalizePreciseStrengthPresets(stored ? JSON.parse(stored) : null);
  } catch {
    return [...DEFAULT_PRECISE_STRENGTH_PRESETS];
  }
}

export function savePreciseStrengthPresets(presets: readonly number[]): number[] {
  const next = normalizePreciseStrengthPresets(presets);
  try {
    globalThis.localStorage?.setItem(PRECISE_STRENGTH_PRESETS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Keep the in-memory list usable when the browser blocks storage.
  }
  return next;
}

const labels = {
  "zh-CN": {
    open: "管理强度快捷值", close: "关闭快捷值管理", input: "新强度快捷值", save: "保存", remove: "删除快捷值",
    hint: "范围 0–5，最多两位小数", v5: "大于 1 的快捷值仅在 V5 显示。",
    invalid: "请输入数字。", range: "强度必须在 0–5 之间。", decimals: "最多保留两位小数。", duplicate: "已保存这个快捷值。",
  },
  "zh-TW": {
    open: "管理強度快捷值", close: "關閉快捷值管理", input: "新增強度快捷值", save: "儲存", remove: "刪除快捷值",
    hint: "範圍 0–5，最多兩位小數", v5: "大於 1 的快捷值僅在 V5 顯示。",
    invalid: "請輸入數字。", range: "強度必須在 0–5 之間。", decimals: "最多保留兩位小數。", duplicate: "已儲存這個快捷值。",
  },
  "en-US": {
    open: "Manage strength presets", close: "Close preset manager", input: "New strength preset", save: "Save", remove: "Remove preset",
    hint: "Range 0–5, up to two decimal places", v5: "Presets above 1 are only shown in V5.",
    invalid: "Enter a number.", range: "Strength must be between 0 and 5.", decimals: "Use at most two decimal places.", duplicate: "This preset is already saved.",
  },
  "ja-JP": {
    open: "強度プリセットを管理", close: "プリセット管理を閉じる", input: "新しい強度プリセット", save: "保存", remove: "プリセットを削除",
    hint: "範囲 0–5、小数点以下 2 桁まで", v5: "1 を超える値は V5 でのみ表示されます。",
    invalid: "数値を入力してください。", range: "強度は 0～5 の範囲で指定してください。", decimals: "小数点以下は 2 桁までです。", duplicate: "この値は保存済みです。",
  },
  "ko-KR": {
    open: "강도 프리셋 관리", close: "프리셋 관리 닫기", input: "새 강도 프리셋", save: "저장", remove: "프리셋 삭제",
    hint: "범위 0–5, 소수점 이하 두 자리까지", v5: "1을 초과하는 값은 V5에서만 표시됩니다.",
    invalid: "숫자를 입력하세요.", range: "강도는 0에서 5 사이여야 합니다.", decimals: "소수점 이하 두 자리까지만 입력하세요.", duplicate: "이미 저장된 값입니다.",
  },
};

export interface PreciseStrengthPresetsProps {
  label: string;
  value: number;
  min?: number;
  max: number;
  step?: number;
  helpText: string;
  language: unknown;
  presets: readonly number[];
  onChange: (value: number) => void;
  onPresetsChange: (next: number[]) => void;
}

export function PreciseStrengthPresets({
  label, value, min = PRECISE_STRENGTH_MIN, max, step = 0.01, helpText, language, presets, onChange, onPresetsChange,
}: PreciseStrengthPresetsProps) {
  const text = labels[normalizeAppLanguage(language)];
  const id = useId();
  // Keep the V5 strength intact until this particular reference is edited.
  // Tag a draft with the range it belongs to so a model switch cannot commit it.
  const displayValue = Math.min(max, Math.max(min, value));
  const [draft, setNumberDraft] = useState<{ value: number; min: number; max: number; step: number; text: string } | null>(null);
  const numberDraft = draft && draft.value === value && draft.min === min && draft.max === max && draft.step === step
    ? draft.text : null;
  if (draft && numberDraft === null) setNumberDraft(null);
  const [presetDraft, setPresetDraft] = useState<string | null>(null);
  const [error, setError] = useState<DraftError | "duplicate" | null>(null);
  const open = presetDraft !== null;
  const toggleLabel = open ? text.close : text.open;
  const visible = visiblePreciseStrengthPresets(presets, max);

  function commitNumber() {
    setNumberDraft(null);
    if (!numberDraft?.trim()) return;
    const parsed = Number(numberDraft);
    if (!Number.isFinite(parsed)) return;
    const bounded = Math.min(max, Math.max(min, parsed));
    const snapped = min + roundStrengthSteps((bounded - min) / step) * step;
    const next = Math.min(max, Math.max(min, Number(snapped.toFixed(10))));
    if (next !== value) onChange(next);
  }

  function savePreset() {
    if (presetDraft === null) return;
    const parsed = parsePreciseStrengthDraft(presetDraft);
    if (!parsed.ok) return setError(parsed.reason);
    if (presets.includes(parsed.value)) return setError("duplicate");
    onPresetsChange([...presets, parsed.value]);
    setPresetDraft("");
    setError(null);
  }

  return (
    <div className="precise-strength-control">
      <div className="precise-strength-head">
        <label htmlFor={id}>{label}</label>
        <div className="precise-strength-input-group">
          <input
            id={id} className="precise-strength-number" type="number" min={min} max={max} step={step}
            value={numberDraft ?? displayValue}
            onChange={(event) => setNumberDraft({ value, min, max, step, text: event.target.value })}
            onBlur={commitNumber}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
              event.preventDefault();
              event.stopPropagation();
              if (event.key === "Enter") commitNumber();
              else setNumberDraft(null);
            }}
          />
          <button
            type="button" className={clsx("precise-strength-toggle-btn", open && "is-open")}
            aria-expanded={open} aria-label={toggleLabel} title={toggleLabel}
            aria-controls={open ? `${id}-manager` : undefined}
            onClick={() => {
              setPresetDraft(open ? null : formatPreciseStrengthValue(displayValue));
              setError(null);
            }}
          >
            <Icon name={open ? "close" : "plus"} />
          </button>
        </div>
      </div>
      <RangeInput
        aria-label={label} value={displayValue} min={min} max={max} step={step}
        onChange={(event) => { setNumberDraft(null); onChange(Number(event.target.value)); }}
      />
      {open && (
        <div className="precise-strength-manager" id={`${id}-manager`}>
          <div className="precise-strength-manager-row">
            <input
              type="text" inputMode="decimal" autoFocus value={presetDraft} aria-label={text.input}
              aria-invalid={!!error} aria-describedby={`${id}-hint`}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => { setPresetDraft(event.target.value); setError(null); }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                event.stopPropagation();
                savePreset();
              }}
            />
            <Button type="button" variant="primary" size="sm" onClick={savePreset}>{text.save}</Button>
          </div>
          <p id={`${id}-hint`} className="precise-strength-manager-hint">
            {text.hint}{max === 1 && ` · ${text.v5}`}
          </p>
          {error && <p role="alert" className="precise-strength-manager-error">{text[error]}</p>}
        </div>
      )}
      {visible.length > 0 && (
        <div className="precise-strength-chips">
          {visible.map((preset) => {
            const active = Math.abs(displayValue - preset) < 0.005;
            const formatted = formatPreciseStrengthValue(preset);
            return (
              <span key={preset} className={clsx("precise-strength-chip-wrap", active && "is-active")}>
                <button
                  type="button" className={clsx("precise-strength-chip", active && "is-active")}
                  aria-pressed={active} onClick={() => { setNumberDraft(null); onChange(preset); }}
                >{formatted}</button>
                {open && (
                  <button
                    type="button" className="precise-strength-chip-remove" aria-label={`${text.remove} ${formatted}`}
                    onClick={() => {
                      onPresetsChange(presets.filter((item) => item !== preset));
                      if (error === "duplicate") setError(null);
                    }}
                  >×</button>
                )}
              </span>
            );
          })}
        </div>
      )}
      <p className="precise-strength-help">{helpText}</p>
    </div>
  );
}
