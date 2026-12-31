import { fitNAIImageSize, isNAIImageSize, type NAIImageSize } from "./nai-dimensions";

export interface CustomSizePreset {
  id: string;
  name: string;
  width: number;
  height: number;
  createdAt: string;
}

export const MAX_CUSTOM_SIZE_PRESETS = 48;
export const MAX_CUSTOM_SIZE_PRESET_NAME_LENGTH = 40;
export const EMPTY_CUSTOM_SIZE_PRESETS: readonly CustomSizePreset[] = Object.freeze([]);

export function customSizePresetKey(size: Pick<NAIImageSize, "width" | "height">): string {
  return `${size.width}x${size.height}`;
}

export function sanitizeCustomSizePresetName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_CUSTOM_SIZE_PRESET_NAME_LENGTH);
}

export function normalizeCustomSizePresets(raw: unknown): CustomSizePreset[] {
  if (!Array.isArray(raw)) return [];
  const result: CustomSizePreset[] = [];
  const seenSizes = new Set<string>();
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const width = Number(record.width);
    const height = Number(record.height);
    if (!isNAIImageSize({ width, height })) continue;
    const sizeKey = customSizePresetKey({ width, height });
    if (seenSizes.has(sizeKey)) continue;
    if (result.length >= MAX_CUSTOM_SIZE_PRESETS) break;
    const rawId = typeof record.id === "string" ? record.id.trim().slice(0, 80) : "";
    let id = rawId || `size-${sizeKey}`;
    for (let suffix = 1; seenIds.has(id); suffix += 1) {
      id = `size-${sizeKey}-${suffix}`;
    }
    seenIds.add(id);
    seenSizes.add(sizeKey);
    const createdAt =
      typeof record.createdAt === "string" && record.createdAt.trim()
        ? record.createdAt.trim()
        : new Date(0).toISOString();
    result.push({
      id,
      name: sanitizeCustomSizePresetName(record.name),
      width,
      height,
      createdAt,
    });
  }
  return result;
}

export type UpsertCustomSizePresetStatus = "added" | "updated" | "duplicate" | "limit";

export interface UpsertCustomSizePresetResult {
  status: UpsertCustomSizePresetStatus;
  presets: CustomSizePreset[];
  preset?: CustomSizePreset;
}

/**
 * Save a new custom size preset or update an existing preset (matched by editId
 * or by identical canonical dimensions). Dimensions are snapped to NovelAI's
 * 64px grid within the 3 Mi-pixel ceiling so saved presets are always usable.
 */
export function upsertCustomSizePreset(
  existing: readonly CustomSizePreset[],
  input: {
    editId?: string;
    name?: string;
    width: number;
    height: number;
    idFactory?: () => string;
    now?: string;
  },
): UpsertCustomSizePresetResult {
  const list = normalizeCustomSizePresets(existing);
  const fitted = fitNAIImageSize(input.width, input.height);
  const name = sanitizeCustomSizePresetName(input.name);
  const sizeKey = customSizePresetKey(fitted);
  const now = input.now ?? new Date().toISOString();

  if (input.editId) {
    const editIndex = list.findIndex((item) => item.id === input.editId);
    if (editIndex >= 0) {
      const collisionIndex = list.findIndex(
        (item, index) => index !== editIndex && customSizePresetKey(item) === sizeKey,
      );
      if (collisionIndex >= 0) {
        // Merge into the existing preset with the same dimensions instead of duplicating.
        const target = list[collisionIndex];
        const merged: CustomSizePreset = {
          ...target,
          name: name || target.name,
        };
        const next = list
          .filter((_, index) => index !== editIndex)
          .map((item) => (item.id === target.id ? merged : item));
        return { status: "updated", presets: next, preset: merged };
      }
      const updated: CustomSizePreset = {
        ...list[editIndex],
        name,
        width: fitted.width,
        height: fitted.height,
      };
      const next = list.map((item, index) => (index === editIndex ? updated : item));
      return { status: "updated", presets: next, preset: updated };
    }
  }

  const sameSizeIndex = list.findIndex((item) => customSizePresetKey(item) === sizeKey);
  if (sameSizeIndex >= 0) {
    const current = list[sameSizeIndex];
    if (name && name !== current.name) {
      const updated: CustomSizePreset = { ...current, name };
      const next = list.map((item, index) => (index === sameSizeIndex ? updated : item));
      return { status: "updated", presets: next, preset: updated };
    }
    return { status: "duplicate", presets: list, preset: current };
  }

  if (list.length >= MAX_CUSTOM_SIZE_PRESETS) {
    return { status: "limit", presets: list };
  }

  const takenIds = new Set(list.map((item) => item.id));
  let id = (input.idFactory?.() ?? `size-${sizeKey}`).trim();
  if (!id || takenIds.has(id)) {
    id = `size-${sizeKey}`;
    for (let suffix = 1; takenIds.has(id); suffix += 1) {
      id = `size-${sizeKey}-${suffix}`;
    }
  }
  const created: CustomSizePreset = {
    id,
    name,
    width: fitted.width,
    height: fitted.height,
    createdAt: now,
  };
  return { status: "added", presets: [...list, created], preset: created };
}

export function removeCustomSizePreset(
  existing: readonly CustomSizePreset[],
  id: string,
): CustomSizePreset[] {
  return normalizeCustomSizePresets(existing).filter((item) => item.id !== id);
}

export function formatCustomSizePresetLabel(
  preset: Pick<CustomSizePreset, "name" | "width" | "height">,
): string {
  const dims = `${preset.width}×${preset.height}`;
  return preset.name ? `${preset.name} · ${dims}` : dims;
}

export interface CustomSizePresetText {
  sectionTitle: string;
  saveCurrent: string;
  editCurrent: string;
  addPreset: string;
  editPresetTitle: string;
  nameLabel: string;
  namePlaceholder: string;
  widthLabel: string;
  heightLabel: string;
  alignedPreview: string;
  save: string;
  cancel: string;
  edit: string;
  remove: string;
  exceedsMaxHint: string;
  savedToast: string;
  updatedToast: string;
  duplicateToast: string;
  removedToast: string;
  limitToast: string;
  saveFailedToast: string;
}

const CUSTOM_SIZE_PRESET_TEXT: Record<string, CustomSizePresetText> = {
  "zh-CN": {
    sectionTitle: "自定义尺寸预设",
    saveCurrent: "存为预设",
    editCurrent: "编辑预设",
    addPreset: "新增尺寸预设",
    editPresetTitle: "编辑尺寸预设",
    nameLabel: "预设名称（可选）",
    namePlaceholder: "如：竖版封面、手机壁纸（留空直接显示像素）",
    widthLabel: "宽",
    heightLabel: "高",
    alignedPreview: "保存后将按 64px 对齐为",
    save: "保存",
    cancel: "取消",
    edit: "编辑尺寸预设",
    remove: "删除尺寸预设",
    exceedsMaxHint: "当前工具单边上限 {max}px，暂不可用",
    savedToast: "已保存自定义尺寸预设：{label}",
    updatedToast: "已更新自定义尺寸预设：{label}",
    duplicateToast: "该尺寸已在预设中：{label}",
    removedToast: "已删除尺寸预设：{label}",
    limitToast: "最多可保存 {max} 个自定义尺寸预设",
    saveFailedToast: "保存尺寸预设失败",
  },
  "zh-TW": {
    sectionTitle: "自訂尺寸預設",
    saveCurrent: "存為預設",
    editCurrent: "編輯預設",
    addPreset: "新增尺寸預設",
    editPresetTitle: "編輯尺寸預設",
    nameLabel: "預設名稱（選填）",
    namePlaceholder: "如：直式封面、手機桌布（留空直接顯示像素）",
    widthLabel: "寬",
    heightLabel: "高",
    alignedPreview: "儲存後將對齊 64px 為",
    save: "儲存",
    cancel: "取消",
    edit: "編輯尺寸預設",
    remove: "刪除尺寸預設",
    exceedsMaxHint: "目前工具單邊上限 {max}px，暫不可用",
    savedToast: "已儲存自訂尺寸預設：{label}",
    updatedToast: "已更新自訂尺寸預設：{label}",
    duplicateToast: "該尺寸已在預設中：{label}",
    removedToast: "已刪除尺寸預設：{label}",
    limitToast: "最多可儲存 {max} 個自訂尺寸預設",
    saveFailedToast: "儲存尺寸預設失敗",
  },
  "en-US": {
    sectionTitle: "Saved custom sizes",
    saveCurrent: "Save size",
    editCurrent: "Edit size",
    addPreset: "Save custom size",
    editPresetTitle: "Edit size preset",
    nameLabel: "Label (optional)",
    namePlaceholder: "e.g. Portrait cover, Wallpaper (leave blank for pixels)",
    widthLabel: "Width",
    heightLabel: "Height",
    alignedPreview: "Snapped to 64px grid:",
    save: "Save",
    cancel: "Cancel",
    edit: "Edit size preset",
    remove: "Delete size preset",
    exceedsMaxHint: "Exceeds {max}px limit for this tool",
    savedToast: "Saved custom size: {label}",
    updatedToast: "Updated custom size: {label}",
    duplicateToast: "Size already saved: {label}",
    removedToast: "Deleted size preset: {label}",
    limitToast: "You can save up to {max} custom size presets",
    saveFailedToast: "Failed to save custom size preset",
  },
  "ja-JP": {
    sectionTitle: "カスタムサイズプリセット",
    saveCurrent: "サイズ保存",
    editCurrent: "プリセット編集",
    addPreset: "カスタムサイズを保存",
    editPresetTitle: "サイズプリセットを編集",
    nameLabel: "名前（任意）",
    namePlaceholder: "例：縦カバー、壁紙（空欄なら解像度を表示）",
    widthLabel: "幅",
    heightLabel: "高さ",
    alignedPreview: "64px 単位で保存：",
    save: "保存",
    cancel: "キャンセル",
    edit: "サイズプリセットを編集",
    remove: "サイズプリセットを削除",
    exceedsMaxHint: "このツールの上限 {max}px を超えています",
    savedToast: "カスタムサイズを保存しました：{label}",
    updatedToast: "カスタムサイズを更新しました：{label}",
    duplicateToast: "このサイズは保存済みです：{label}",
    removedToast: "サイズプリセットを削除しました：{label}",
    limitToast: "カスタムサイズは最大 {max} 件まで保存できます",
    saveFailedToast: "サイズプリセットの保存に失敗しました",
  },
  "ko-KR": {
    sectionTitle: "사용자 지정 크기 프리셋",
    saveCurrent: "크기 저장",
    editCurrent: "프리셋 편집",
    addPreset: "사용자 지정 크기 저장",
    editPresetTitle: "크기 프리셋 편집",
    nameLabel: "이름 (선택)",
    namePlaceholder: "예: 세로 표지, 배경화면 (비워두면 픽셀 표시)",
    widthLabel: "너비",
    heightLabel: "높이",
    alignedPreview: "64px 단위로 저장:",
    save: "저장",
    cancel: "취소",
    edit: "크기 프리셋 편집",
    remove: "크기 프리셋 삭제",
    exceedsMaxHint: "이 도구의 최대 한도({max}px)를 초과했습니다",
    savedToast: "사용자 지정 크기를 저장했습니다: {label}",
    updatedToast: "사용자 지정 크기를 업데이트했습니다: {label}",
    duplicateToast: "이미 저장된 크기입니다: {label}",
    removedToast: "크기 프리셋을 삭제했습니다: {label}",
    limitToast: "사용자 지정 크기는 최대 {max}개까지 저장할 수 있습니다",
    saveFailedToast: "크기 프리셋 저장에 실패했습니다",
  },
};

export function customSizePresetText(language: unknown): CustomSizePresetText {
  const key = typeof language === "string" ? language : "zh-CN";
  return CUSTOM_SIZE_PRESET_TEXT[key] ?? CUSTOM_SIZE_PRESET_TEXT["en-US"];
}
