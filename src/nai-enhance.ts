// NovelAI Enhance Magnitude presets. Ordinary img2img uses its own controls.
export const DEFAULT_ENHANCE_CFG = 6;
export const MIN_ENHANCE_CFG = 1;
export const MAX_ENHANCE_CFG = 10;
export const ENHANCE_CFG_STEP = 0.1;

export function normalizeEnhanceCfg(value: unknown, fallback = DEFAULT_ENHANCE_CFG): number {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const bounded = Math.min(MAX_ENHANCE_CFG, Math.max(MIN_ENHANCE_CFG, parsed));
  return Math.round(bounded * 10) / 10;
}

export const NAI_ENHANCE_PRESETS = [
  { strength: 0.2, noise: 0 },
  { strength: 0.4, noise: 0 },
  { strength: 0.5, noise: 0 },
  { strength: 0.6, noise: 0 },
  { strength: 0.7, noise: 0.1 },
] as const;

export function naiEnhancePreset(level: unknown) {
  if (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > NAI_ENHANCE_PRESETS.length) {
    throw new RangeError("Enhance magnitude must be an integer from 1 to 5");
  }
  return NAI_ENHANCE_PRESETS[level - 1];
}
