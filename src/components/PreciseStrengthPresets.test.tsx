import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RangeInput } from "./RangeInput";
import { Button } from "./ui";
import {
  DEFAULT_PRECISE_STRENGTH_PRESETS,
  PRECISE_STRENGTH_PRESETS_STORAGE_KEY,
  PreciseStrengthPresets,
  formatPreciseStrengthValue,
  loadPreciseStrengthPresets,
  normalizePreciseStrengthPresets,
  normalizePreciseStrengthValue,
  parsePreciseStrengthDraft,
  savePreciseStrengthPresets,
  visiblePreciseStrengthPresets,
  type PreciseStrengthPresetsProps,
} from "./PreciseStrengthPresets";

// As in the other desktop control tests, run the component's handlers in Node
// and pass the resulting controlled props back to the next render.
const hooks = vi.hoisted(() => ({ cursor: 0, state: [] as unknown[] }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useId: () => "strength-field",
  useEffect: () => {},
  useState(initial: unknown) {
    const i = hooks.cursor++;
    if (!(i in hooks.state)) hooks.state[i] = initial;
    return [hooks.state[i], (next: unknown) => { hooks.state[i] = next; }];
  },
}));

beforeEach(() => { hooks.cursor = 0; hooks.state.length = 0; });
afterEach(() => vi.unstubAllGlobals());

type Control = ReactElement<Record<string, any>>;
function controls(node: unknown): Control[] {
  if (Array.isArray(node)) return node.flatMap(controls);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Control;
  return [element, ...controls(element.props.children)];
}

function fixture(initial: Partial<PreciseStrengthPresetsProps> = {}) {
  const onChange = vi.fn((value: number) => { props.value = value; });
  const onPresetsChange = vi.fn((next: number[]) => { props.presets = next; });
  const props: PreciseStrengthPresetsProps = {
    label: "参考强度", value: 1, max: 5, helpText: "仅应用于当前图", language: "zh-CN",
    presets: DEFAULT_PRECISE_STRENGTH_PRESETS, ...initial, onChange, onPresetsChange,
  };
  function render() {
    hooks.cursor = 0;
    const tree = PreciseStrengthPresets(props);
    const nodes = controls(tree);
    const byClass = (name: string) => nodes.filter((node) => node.props.className?.split(" ").includes(name));
    return {
      tree,
      toggle: byClass("precise-strength-toggle-btn")[0].props,
      number: byClass("precise-strength-number")[0].props,
      slider: nodes.find((node) => node.type === RangeInput)!.props,
      draft: nodes.find((node) => node.props.inputMode === "decimal")?.props,
      save: nodes.find((node) => node.type === Button)?.props,
      chips: byClass("precise-strength-chip").map((node) => node.props),
      remove: byClass("precise-strength-chip-remove").map((node) => node.props),
      alert: nodes.find((node) => node.props.role === "alert")?.props.children,
    };
  }
  const type = (value: string) => render().draft!.onChange({ target: { value } });
  return { props, render, type, onChange, onPresetsChange };
}

function key(key: string, isComposing = false) {
  return { key, nativeEvent: { isComposing }, preventDefault: vi.fn(), stopPropagation: vi.fn() };
}

describe("shared strength preset values", () => {
  it("seeds once, rounds stored data to cents and deduplicates in the user's order", () => {
    expect(normalizePreciseStrengthPresets(undefined)).toEqual([2.55]);
    expect(normalizePreciseStrengthPresets(null)).toEqual([2.55]);
    expect(normalizePreciseStrengthPresets([])).toEqual([]);
    expect(normalizePreciseStrengthPresets([2.551, 0, "2.55", " 5 ", 1.005, 2, "2.00", 1.01])).toEqual([2.55, 0, 5, 1.01, 2]);
    for (const value of [null, false, "", " ", "bad", [], {}, NaN, Infinity, -0.001, 5.001]) {
      expect(normalizePreciseStrengthValue(value)).toBeNull();
    }
    expect([2.55, 2, 2.61, 3].map(formatPreciseStrengthValue)).toEqual(["2.55", "2.00", "2.61", "3.00"]);
  });

  it("distinguishes malformed, out-of-range and over-precise drafts without silently rounding typed digits", () => {
    expect(parsePreciseStrengthDraft("  .25 ")).toEqual({ ok: true, value: 0.25 });
    expect(parsePreciseStrengthDraft("0")).toEqual({ ok: true, value: 0 });
    expect(parsePreciseStrengthDraft("5.00")).toEqual({ ok: true, value: 5 });
    for (const raw of [" ", ".", "2e0", "1x", "0x2"]) expect(parsePreciseStrengthDraft(raw)).toEqual({ ok: false, reason: "invalid" });
    expect(parsePreciseStrengthDraft("-0.01")).toEqual({ ok: false, reason: "range" });
    expect(parsePreciseStrengthDraft("5.01")).toEqual({ ok: false, reason: "range" });
    expect(parsePreciseStrengthDraft("2.000")).toEqual({ ok: false, reason: "decimals" });
  });

  it("prefers desktop arrays, preserves [] across restarts and handles corrupt storage", () => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    });
    expect(loadPreciseStrengthPresets()).toEqual([2.55]);
    expect(savePreciseStrengthPresets([3, 2.611, 3, 6])).toEqual([3, 2.61]);
    expect(data.get("langbai.preciseStrengthPresets")).toBe("[3,2.61]");
    expect(loadPreciseStrengthPresets(null)).toEqual([3, 2.61]);
    expect(loadPreciseStrengthPresets([])).toEqual([]);
    expect(loadPreciseStrengthPresets([1, 1, 0])).toEqual([1, 0]);
    savePreciseStrengthPresets([]);
    expect(loadPreciseStrengthPresets()).toEqual([]);
    data.set(PRECISE_STRENGTH_PRESETS_STORAGE_KEY, "{broken");
    expect(loadPreciseStrengthPresets()).toEqual([2.55]);
  });

  it("tolerates missing and denied browser storage", () => {
    const denied = () => { throw new Error("Storage denied"); };
    for (const storage of [undefined, { getItem: denied, setItem: denied }]) {
      vi.stubGlobal("localStorage", storage);
      expect(loadPreciseStrengthPresets()).toEqual([2.55]);
      expect(savePreciseStrengthPresets([2, 2, 0])).toEqual([2, 0]);
    }
  });
});

describe("PreciseStrengthPresets", () => {
  it("renders the labeled input and shared slider, then applies only the selected chip", () => {
    const f = fixture();
    const initial = f.render();
    const html = renderToStaticMarkup(initial.tree);
    expect(html).toContain('for="strength-field"');
    expect(html).toContain('type="range"');
    expect(html).toContain("仅应用于当前图");
    expect(html).not.toContain("precise-strength-manager");
    expect(initial.toggle["aria-expanded"]).toBe(false);
    expect(initial.remove).toHaveLength(0);
    expect(initial.chips[0]["aria-pressed"]).toBe(false);
    initial.chips[0].onClick();
    expect(f.onChange).toHaveBeenCalledExactlyOnceWith(2.55);
    expect(f.onPresetsChange).not.toHaveBeenCalled();
    expect(f.render().chips[0]["aria-pressed"]).toBe(true);
    f.props.value = 2.554;
    expect(f.render().chips[0].className).toContain("is-active");
  });

  it("commits the strength field on Enter or blur, clamps and snaps, and supports the slider", () => {
    const f = fixture({ min: 0.1, max: 1, step: 0.05, value: 0.5 });
    f.render().number.onChange({ target: { value: "0.63" } });
    expect(f.onChange).not.toHaveBeenCalled();
    f.render().number.onKeyDown(key("Enter"));
    expect(f.props.value).toBe(0.65);
    f.render().number.onChange({ target: { value: "9" } });
    f.render().number.onBlur();
    expect(f.props.value).toBe(1);
    f.render().number.onChange({ target: { value: "-1" } });
    f.render().number.onBlur();
    expect(f.props.value).toBe(0.1);
    expect(f.render().slider).toMatchObject({ min: 0.1, max: 1, step: 0.05 });
    f.render().slider.onChange({ target: { value: "0.75" } });
    expect(f.props.value).toBe(0.75);
    expect(f.onPresetsChange).not.toHaveBeenCalled();
  });

  it("keeps the last strength on empty blur or Escape and does not double-commit Enter followed by blur", () => {
    const f = fixture({ value: 2.55 });
    expect(f.render().number).toMatchObject({ min: 0, max: 5, step: 0.01 });
    f.render().number.onChange({ target: { value: "" } });
    f.render().number.onBlur();
    expect(f.render().number.value).toBe(2.55);
    f.render().number.onChange({ target: { value: "1.25" } });
    f.render().number.onKeyDown(key("Escape"));
    f.render().number.onBlur();
    expect(f.onChange).not.toHaveBeenCalled();
    f.render().number.onChange({ target: { value: "1.005" } });
    f.render().number.onKeyDown(key("Enter"));
    f.render().number.onBlur();
    expect(f.onChange).toHaveBeenCalledExactlyOnceWith(1.01);
  });

  it("adds by button and Enter, ignores composing Enter and rejects duplicates without applying a value", () => {
    const f = fixture();
    f.render().toggle.onClick();
    expect(f.render().toggle["aria-expanded"]).toBe(true);
    f.type("2");
    f.render().save!.onClick();
    expect(f.render().draft!.value).toBe("");
    f.type("2.61");
    f.render().draft!.onKeyDown(key("Enter", true));
    expect(f.onPresetsChange).toHaveBeenCalledOnce();
    const enter = key("Enter");
    f.render().draft!.onKeyDown(enter);
    expect(enter.preventDefault).toHaveBeenCalledOnce();
    expect(f.render().chips.map((chip) => chip.children)).toEqual(["2.55", "2.00", "2.61"]);
    f.type("2.00");
    f.render().save!.onClick();
    expect(f.render().alert).toContain("已保存");
    expect(f.onPresetsChange).toHaveBeenCalledTimes(2);
    expect(f.onChange).not.toHaveBeenCalled();
    f.render().toggle.onClick();
    expect(f.render().draft).toBeUndefined();
  });

  it("shows a validation message and keeps the draft when the input cannot be saved", () => {
    const f = fixture();
    f.render().toggle.onClick();
    for (const [raw, message] of [["5.01", "0–5"], ["-1", "0–5"], ["2.555", "两位小数"], ["", "数字"]]) {
      f.type(raw);
      f.render().save!.onClick();
      expect(f.render().alert).toContain(message);
      expect(f.render().draft!.value).toBe(raw);
      expect(f.render().draft!["aria-invalid"]).toBe(true);
    }
    expect(f.onPresetsChange).not.toHaveBeenCalled();
    expect(f.onChange).not.toHaveBeenCalled();
  });

  it("removes even the last active chip without changing the image strength", () => {
    const f = fixture({ value: 2.55 });
    f.render().toggle.onClick();
    const remove = f.render().remove[0];
    expect(remove.type).toBe("button");
    expect(remove["aria-label"]).toContain("2.55");
    remove.onClick();
    expect(f.onPresetsChange).toHaveBeenCalledExactlyOnceWith([]);
    expect(f.onChange).not.toHaveBeenCalled();
    expect(f.render().number.value).toBe(2.55);
    expect(f.render().chips).toEqual([]);
  });

  it("clamps a V5 value only for display on V4.5 and accepts new values through all three controls", () => {
    const f = fixture({ value: 2.55, presets: [2.55, 0.8, 1] });
    f.render().number.onChange({ target: { value: "4.25" } });
    f.props.max = 1;
    expect(f.render().number.value).toBe(1);
    expect(f.render().slider.value).toBe(1);
    f.render().number.onBlur();
    expect(f.onChange).not.toHaveBeenCalled();
    f.props.max = 5;
    expect(f.render().number.value).toBe(2.55);
    f.props.max = 1;
    expect(f.render().chips.map(c => c.children)).toEqual(["0.80", "1.00"]);
    f.render().chips[0].onClick();
    expect(f.props.value).toBe(0.8);
    f.props.value = 2.55;
    f.render().slider.onChange({ target: { value: "0.37" } });
    expect(f.props.value).toBe(0.37);
    f.props.value = 2.55;
    f.render().number.onChange({ target: { value: "1" } });
    f.render().number.onKeyDown(key("Enter"));
    expect(f.onChange.mock.calls).toEqual([[0.8], [0.37], [1]]);
    expect(f.onPresetsChange).not.toHaveBeenCalled();
  });

  it("filters V4.5 without discarding hidden values when adding, removing, or returning to V5", () => {
    const list = Object.freeze([2.55, 0, 1, 3]);
    expect(visiblePreciseStrengthPresets([1 + 1e-10, 1.01], 1)).toEqual([1 + 1e-10]);
    const f = fixture({ max: 1, presets: list });
    f.render().toggle.onClick();
    expect(f.render().chips.map((chip) => chip.children)).toEqual(["0.00", "1.00"]);
    expect(renderToStaticMarkup(f.render().tree)).toContain("V5");
    f.type("4.5");
    f.render().save!.onClick();
    expect(f.render().chips).toHaveLength(2);
    f.render().remove[0].onClick();
    expect(f.props.presets).toEqual([2.55, 1, 3, 4.5]);
    expect(list).toEqual([2.55, 0, 1, 3]);
    f.props.max = 5;
    expect(f.render().chips.map((chip) => chip.children)).toEqual(["2.55", "1.00", "3.00", "4.50"]);
    expect(f.onChange).not.toHaveBeenCalled();
  });

  it.each([
    ["zh-CN", "范围 0–5，最多两位小数"], ["zh-TW", "範圍 0–5，最多兩位小數"],
    ["en-US", "Range 0–5"], ["ja-JP", "範囲 0–5"], ["ko-KR", "범위 0–5"],
  ])("localizes the manager hint for %s", (language, hint) => {
    const f = fixture({ language });
    f.render().toggle.onClick();
    expect(renderToStaticMarkup(f.render().tree)).toContain(hint);
  });
});
