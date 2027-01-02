import { DEFAULT_ENHANCE_CFG, normalizeEnhanceCfg } from "./nai-enhance";
export { DEFAULT_ENHANCE_CFG, MIN_ENHANCE_CFG, MAX_ENHANCE_CFG, ENHANCE_CFG_STEP, normalizeEnhanceCfg } from "./nai-enhance";
export const ENHANCE_CFG_STORAGE_KEY = "langbai.enhanceCfg";

export function loadStoredEnhanceCfg(settingsValue?: unknown): number {
  const configured = normalizeEnhanceCfg(settingsValue, NaN);
  if (Number.isFinite(configured)) return configured;
  try {
    return normalizeEnhanceCfg(globalThis.localStorage?.getItem(ENHANCE_CFG_STORAGE_KEY));
  } catch {
    return DEFAULT_ENHANCE_CFG;
  }
}

export function saveStoredEnhanceCfg(value: unknown): number {
  const next = normalizeEnhanceCfg(value);
  try {
    globalThis.localStorage?.setItem(ENHANCE_CFG_STORAGE_KEY, String(next));
  } catch {
    // The caller can still apply the setting when browser storage is unavailable.
  }
  return next;
}

export function enhanceCfgLabels(language: unknown) {
  switch (language) {
    case "zh-TW":
      return { label: "增強 CFG", reset: "恢復 6", hint: "僅用於增強，一般生圖的 CFG 保持不變。" };
    case "en-US":
      return { label: "Enhance CFG", reset: "Reset 6", hint: "Applies to Enhance only; normal generation CFG stays unchanged." };
    case "ja-JP":
      return { label: "拡張 CFG", reset: "6 に戻す", hint: "拡張のみに適用され、通常生成の CFG は変更されません。" };
    case "ko-KR":
      return { label: "강화 CFG", reset: "6으로 복원", hint: "강화에만 적용되며 일반 생성 CFG는 유지됩니다." };
    default:
      return { label: "增强 CFG", reset: "恢复 6", hint: "仅用于增强，普通生图的 CFG 保持不变。" };
  }
}
