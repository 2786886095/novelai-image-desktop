// The desktop store, backup import and UI must agree on both rounding and [].
export const DEFAULT_PRECISE_STRENGTH_PRESETS = [2.55] as const;
export const PRECISE_STRENGTH_MIN = 0;
export const PRECISE_STRENGTH_MAX = 5;

export function roundStrengthSteps(steps: number): number {
  // A decimal half-step (e.g. 1.005 * 100) can land just below the midpoint.
  return Math.round(steps + Math.abs(steps) * Number.EPSILON);
}

export function normalizePreciseStrengthValue(raw: unknown): number | null {
  if (typeof raw !== "number" && (typeof raw !== "string" || !raw.trim())) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < PRECISE_STRENGTH_MIN || value > PRECISE_STRENGTH_MAX) return null;
  return roundStrengthSteps(value * 100) / 100;
}

export function normalizePreciseStrengthPresets(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [...DEFAULT_PRECISE_STRENGTH_PRESETS];
  const values = new Set<number>();
  for (const item of raw) {
    const value = normalizePreciseStrengthValue(item);
    if (value !== null) values.add(value);
  }
  return [...values];
}
