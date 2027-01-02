import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ENHANCE_CFG,
  ENHANCE_CFG_STEP,
  ENHANCE_CFG_STORAGE_KEY,
  MAX_ENHANCE_CFG,
  MIN_ENHANCE_CFG,
  enhanceCfgLabels,
  loadStoredEnhanceCfg,
  normalizeEnhanceCfg,
  saveStoredEnhanceCfg,
} from "./enhance-cfg";

afterEach(() => vi.unstubAllGlobals());

describe("Enhance-only CFG", () => {
  it("defaults to 6 and bounds finite numbers and numeric strings to 1–10", () => {
    expect([DEFAULT_ENHANCE_CFG, MIN_ENHANCE_CFG, MAX_ENHANCE_CFG, ENHANCE_CFG_STEP]).toEqual([6, 1, 10, 0.1]);
    expect(normalizeEnhanceCfg(-20)).toBe(1);
    expect(normalizeEnhanceCfg("0")).toBe(1);
    expect(normalizeEnhanceCfg(" 8.5 ")).toBe(8.5);
    expect(normalizeEnhanceCfg(11)).toBe(10);
    expect(normalizeEnhanceCfg("999")).toBe(10);
  });

  it("uses the caller's fallback rather than coercing missing or malformed values to zero", () => {
    for (const raw of [null, undefined, false, true, NaN, Infinity, -Infinity, "", "  ", "6abc", [], [4], {}]) {
      expect(normalizeEnhanceCfg(raw)).toBe(6);
      expect(normalizeEnhanceCfg(raw, 7.4)).toBe(7.4);
    }
  });

  it("rounds half steps up without leaking floating point noise", () => {
    expect(normalizeEnhanceCfg("6.05")).toBe(6.1);
    expect(normalizeEnhanceCfg(6.149)).toBe(6.1);
    expect(normalizeEnhanceCfg(6.1000000000000005)).toBe(6.1);
    for (let n = 10; n <= 100; n++) expect(normalizeEnhanceCfg(n * 0.1)).toBe(n / 10);
  });

  it("persists only the Enhance value and gives valid desktop settings priority over storage", () => {
    const data = new Map([["cfgScale", "10"]]);
    const getItem = vi.fn((key: string) => data.get(key) ?? null);
    vi.stubGlobal("localStorage", { getItem, setItem: (key: string, value: string) => data.set(key, value) });
    expect(loadStoredEnhanceCfg()).toBe(6);
    expect(saveStoredEnhanceCfg("6.09")).toBe(6.1);
    expect(ENHANCE_CFG_STORAGE_KEY).toBe("langbai.enhanceCfg");
    expect(Object.fromEntries(data)).toEqual({ cfgScale: "10", "langbai.enhanceCfg": "6.1" });
    expect(loadStoredEnhanceCfg()).toBe(6.1);
    expect(loadStoredEnhanceCfg(" ")).toBe(6.1);
    expect(loadStoredEnhanceCfg(NaN)).toBe(6.1);
    getItem.mockClear();
    expect(loadStoredEnhanceCfg("7.24")).toBe(7.2);
    expect(getItem).not.toHaveBeenCalled();
    data.set(ENHANCE_CFG_STORAGE_KEY, "not a number");
    expect(loadStoredEnhanceCfg()).toBe(6);
  });

  it("keeps working without storage and when storage reads or writes throw", () => {
    const denied = () => { throw new Error("Storage denied"); };
    for (const storage of [undefined, { getItem: denied, setItem: denied }]) {
      vi.stubGlobal("localStorage", storage);
      expect(loadStoredEnhanceCfg()).toBe(6);
      expect(loadStoredEnhanceCfg(8)).toBe(8);
      expect(saveStoredEnhanceCfg(4.32)).toBe(4.3);
    }
  });

  it.each([
    ["zh-CN", "增强 CFG", "恢复 6", "仅用于增强，普通生图的 CFG 保持不变。"],
    ["zh-TW", "增強 CFG", "恢復 6", "僅用於增強，一般生圖的 CFG 保持不變。"],
    ["en-US", "Enhance CFG", "Reset 6", "Applies to Enhance only; normal generation CFG stays unchanged."],
    ["ja-JP", "拡張 CFG", "6 に戻す", "拡張のみに適用され、通常生成の CFG は変更されません。"],
    ["ko-KR", "강화 CFG", "6으로 복원", "강화에만 적용되며 일반 생성 CFG는 유지됩니다."],
  ])("provides the label, reset and scope hint in %s", (language, label, reset, hint) => {
    expect(enhanceCfgLabels(language)).toEqual({ label, reset, hint });
  });
});
