import { type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CharCaptionsModal, EnhancePanel, PromptAndParams, VibeTransferModal } from "./App";
import MetadataInspector from "./MetadataInspector";
import { PreciseStrengthPresets } from "./components/PreciseStrengthPresets";
import { StylePromptHorizontalInput } from "./components/StylePromptHorizontalInput";
import { CharacterEnabledToggle } from "./components/CharacterEditing";
import { RangeInput } from "./components/RangeInput";
import { SliderInput } from "./components/ui";
import { useAppStore } from "./store";
import { DEFAULT_PARAMS, type AppSettings } from "./types";

// Node-only component harness. Invoke the actual parent components and their
// callbacks, retaining hook state on re-render while leaving child JSX inert.
const hooks = vi.hoisted(() => ({
  cursor: 0, slots: [] as unknown[],
  next(init: () => unknown) {
    const i = this.cursor++;
    if (!(i in this.slots)) this.slots[i] = init();
    return i;
  },
  reset() { this.slots.length = this.cursor = 0; },
}));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useState(initial: unknown) {
    const i = hooks.next(() => typeof initial === "function" ? initial() : initial);
    return [hooks.slots[i], (value: unknown) => {
      hooks.slots[i] = typeof value === "function" ? value(hooks.slots[i]) : value;
    }];
  },
  useRef: (initial: unknown) => hooks.slots[hooks.next(() => ({ current: initial }))],
  useCallback: (fn: unknown) => fn,
  useMemo: (fn: () => unknown) => fn(),
  useReducer: (_reducer: unknown, initial: unknown) => [initial, () => {}],
  useId: () => "fixture-" + hooks.next(() => null),
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
  useEffect: () => {},
  useLayoutEffect: () => {},
}));
vi.mock("./store", async original => {
  const api = await original<typeof import("./store")>();
  const store = api.useAppStore;
  return { ...api, useAppStore: Object.assign((select: (s: unknown) => unknown) => select(store.getState()), store) };
});
vi.mock("./metadata-recovery", async original => ({
  ...await original<typeof import("./metadata-recovery")>(),
  loadMetadataRecoveryMode: () => "offline",
  readImageMetadataForRecovery: async () => ({ Software: "NovelAI", Description: "sample" }),
}));

type Element = ReactElement<Record<string, any>>;
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const item = node as Element;
  return [item, ...elements(item.props.children)];
}
function render(create: () => unknown) {
  hooks.cursor = 0;
  const tree = elements(create());
  return {
    tree,
    byClass: (name: string) => tree.filter(n => n.props.className?.split(" ").includes(name)),
    byType: (type: unknown) => tree.filter(n => n.type === type),
  };
}
const image = { filePath: "fixture/source.png", fileUrl: "local-media://fixture/source.png", width: 384, height: 512 };
const desktop = { setSetting: vi.fn().mockResolvedValue(undefined), pickImageWithMemory: vi.fn() };
const noop = () => {};
const tick = () => new Promise<void>(resolve => setImmediate(resolve));

beforeEach(() => {
  hooks.reset();
  vi.clearAllMocks();
  const preferences = new Map<string, string>();
  const localStorage = { getItem: (k: string) => preferences.get(k) ?? null, setItem: (k: string, v: string) => preferences.set(k, v) };
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("window", { naiDesktop: desktop, localStorage, location: { search: "" } });
  useAppStore.setState(useAppStore.getInitialState(), true);
  useAppStore.setState({
    params: { ...DEFAULT_PARAMS, model: "nai-diffusion-5-full", effort: "high", cfgScale: 10, positivePrompt: "test", stylePrompt: "night" },
    workbenchImage: image, i2iOriginalImage: image, enhanceCfg: 6, activeTab: "generate",
    settings: { language: "zh-CN", characterCardColumns: 2, preciseStrengthPresets: [2.55] } as AppSettings,
  });
});
afterEach(() => vi.unstubAllGlobals());

function enhance() {
  const { tree, byClass, byType } = render(() => EnhancePanel({ openSettings: noop }));
  return {
    tree, input: byClass("enhance-cfg-input")[0].props, slider: byType(RangeInput)[0].props,
    scales: byClass("scale-buttons")[0].props.children as Element[],
    reset: byClass("enhance-cfg-reset")[0].props, hint: byClass("enhance-cfg-hint")[0].props,
    run: tree.find(n => n.props.onRun)!.props,
    quote: tree.find(n => n.props.feature === "i2i")!.props,
  };
}
describe("EnhancePanel submission", () => {
  it.each([
    [0, 384, 512, false], [1, 768, 1024, false], [2, 384, 512, true],
  ] as const)("commits an unblurred draft before dispatch at scale index %s", async (index, width, height, upscaledEnhance) => {
    const captured: number[] = [];
    const submit = vi.fn(async () => { captured.push(useAppStore.getState().enhanceCfg); });
    useAppStore.setState({ generateI2I: submit });
    const initial = enhance();
    expect(initial.input).toMatchObject({ value: "6", min: 1, max: 10, step: 0.1 });
    expect(initial.slider).toMatchObject({ value: 6, min: 1, max: 10, step: 0.1 });
    expect(initial.reset.children).toBe("恢复 6");
    expect(initial.hint.children).toContain("普通生图");
    const indexOf = (props: unknown) => initial.tree.findIndex(n => n.props === props);
    expect(indexOf(initial.input)).toBeGreaterThan(initial.tree.findIndex(n => n.type === SliderInput));
    expect(indexOf(initial.input)).toBeLessThan(indexOf(initial.scales[0].props));
    initial.scales[index].props.onClick();
    enhance().input.onChange({ target: { value: "7.2" } });
    const ready = enhance();
    expect(ready.quote).toMatchObject({ cfgScaleOverride: 7.2, sizeOverride: { width, height }, i2iOverride: { upscaledEnhance } });
    expect(ready.slider.value).toBe(7.2);
    expect(useAppStore.getState().enhanceCfg).toBe(6);
    ready.run.onRun(); // No synthetic Enter or blur.
    expect(captured).toEqual([7.2]);
    expect(submit).toHaveBeenCalledWith(2, { size: { width, height }, upscaledEnhance });
    expect(desktop.setSetting).toHaveBeenCalledExactlyOnceWith("enhanceCfg", 7.2);
    await tick();
    expect(useAppStore.getState().params.cfgScale).toBe(10);
    expect(enhance().input.value).toBe("7.2");
  });

  it("supports Enter, Escape, reset and slider, and rechecks 2× oversize even on direct activation", () => {
    const submit = vi.fn();
    useAppStore.setState({ generateI2I: submit });
    const key = (key: string) => ({ key, nativeEvent: {}, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    enhance().input.onChange({ target: { value: "7.26" } });
    enhance().input.onKeyDown(key("Enter"));
    enhance().input.onBlur();
    expect(desktop.setSetting).toHaveBeenCalledExactlyOnceWith("enhanceCfg", 7.3);
    enhance().input.onChange({ target: { value: "9" } });
    enhance().input.onKeyDown(key("Escape"));
    expect(enhance().input.value).toBe("7.3");
    enhance().slider.onChange({ target: { value: "1.4" } });
    expect(enhance().input.value).toBe("1.4");
    enhance().reset.onClick();
    expect(useAppStore.getState().enhanceCfg).toBe(6);
    useAppStore.setState({ workbenchImage: { ...image, width: 832, height: 1216 } });
    enhance().scales[1].props.onClick();
    expect(enhance().run.disabled).toBe(true);
    enhance().run.onRun();
    expect(submit).not.toHaveBeenCalled();
  });
});

it("separates the style field label and clear button from the focusable scrollbar", () => {
  const { tree } = render(() => PromptAndParams({}));
  const field = tree.find(n => n.props["data-panel-section"] === "style")!;
  expect(field.type).toBe("div");
  const children = elements(field.props.children);
  const style = children.find(n => n.type === StylePromptHorizontalInput)!;
  const label = children.find(n => n.type === "label")!;
  expect(label.props.htmlFor).toBeTruthy();
  expect(label.props.htmlFor).toBe(style.props.id);
  expect(elements(label).some(n => n === style || n.type === "button")).toBe(false);
  expect(style.props.value).toBe("night");
});

it("starts with all cards folded, expands new and paused cards independently and restores columns on remount", () => {
  const characters = ["a", "b"].map(id => ({ id, enabled: id !== "b", prompt: id, negativePrompt: "", x: 0, y: 1, useCoords: false }));
  useAppStore.setState({ charCaptions: characters });
  const modal = () => render(() => CharCaptionsModal({ onClose: noop }));
  const columns = () => modal().byClass("char-sort-list")[0].props["data-columns"];
  const expanded = () => modal().byClass("is-full-row").map(row => row.props["data-character-id"]);
  expect(columns()).toBe("2");
  expect(modal().byClass("collapsed")).toHaveLength(2);
  modal().byClass("char-row-toggle")[1].props.onClick();
  expect(expanded()).toEqual(["b"]);
  expect(useAppStore.getState().charCaptions[1].enabled).toBe(false);
  modal().byType(CharacterEnabledToggle)[1].props.onChange(true);
  expect(expanded()).toEqual(["b"]);
  useAppStore.getState().addCharCaption();
  const next = useAppStore.getState().charCaptions[2].id;
  expect(expanded()).toEqual(["b", next]);
  modal().byClass("char-layout-switch")[0].props.children[0].props.onClick();
  expect(columns()).toBe("1");
  expect(desktop.setSetting).toHaveBeenCalledWith("characterCardColumns", 1);
  expect(localStorage.getItem("langbai.characterCardColumns")).toBe("1");
  expect(useAppStore.getState().settings?.characterCardColumns).toBe(1);
  hooks.reset();
  expect(columns()).toBe("1");
  expect(modal().byClass("collapsed")).toHaveLength(3);
  expect(useAppStore.getState().charCaptions[1].enabled).toBe(true);
});

it("shares the shortcut list, not the image strength, and never replaces vibe controls", () => {
  const refs = [2.55, 1].map((strength, i) => ({
    id: String(i), previewUrl: "img", type: "character" as const, strength, fidelity: 1, base64: "ref",
  }));
  useAppStore.setState({
    preciseReferences: refs, vibeImages: [{ id: "v", previewUrl: "img", base64: "vibe", infoExtracted: 1, strength: 0.6 }],
  });
  const modal = () => render(() => VibeTransferModal({ onClose: noop }));
  const controls = () => modal().byType(PreciseStrengthPresets).map(n => n.props);
  expect(controls().map(p => p.presets)).toEqual([[2.55], [2.55]]);
  controls()[0].onPresetsChange([2.55, 0.8]);
  expect(controls()[1].presets).toEqual([2.55, 0.8]);
  useAppStore.getState().setParam("model", "nai-diffusion-4-5-full");
  expect(controls()[0]).toMatchObject({ max: 1, value: 2.55 });
  controls()[1].onChange(0.8);
  controls()[0].onPresetsChange([]);
  expect(useAppStore.getState().preciseReferences.map(r => r.strength)).toEqual([2.55, 0.8]);
  expect(useAppStore.getState().vibeImages[0].strength).toBe(0.6);
  expect(modal().byType(SliderInput).some(n => n.props.value === 0.6)).toBe(true);
  expect(desktop.setSetting).toHaveBeenCalledWith("preciseStrengthPresets", []);
  hooks.reset();
  expect(controls().map(p => p.presets)).toEqual([[], []]);
  expect(localStorage.getItem("langbai.preciseStrengthPresets")).toBe("[]");
});

function metadata() {
  const { tree } = render(() => MetadataInspector({ onBack: noop }));
  const drop = tree.find(n => n.props["data-image-paste"] === "drop")!;
  const nodes = elements(drop);
  const input = nodes.find(n => n.type === "input" && n.props.type === "file")!.props;
  input.ref.current ??= { accept: input.accept, value: "", click: vi.fn() };
  return { drop: drop.props, input, open: nodes.find(n => n.props.onClick)!.props.onClick };
}

it("uses one metadataRestore slot for choose/replace, never for drops, and ignores stale replies", async () => {
  const result = { ok: true, fileName: "selected.png", bytes: new Uint8Array([1, 2, 3]), mimeType: "image/png" };
  desktop.pickImageWithMemory.mockResolvedValue(result);
  metadata().open();
  metadata().open();
  await tick();
  expect(desktop.pickImageWithMemory).toHaveBeenCalledExactlyOnceWith({
    slot: "metadataRestore", title: "选择图片", extensions: ["png", "jpg", "jpeg", "webp"],
  });
  metadata().open();
  await tick();
  expect(desktop.pickImageWithMemory).toHaveBeenLastCalledWith(expect.objectContaining({ slot: "metadataRestore", title: "替换图片" }));
  const { drop, input, open } = metadata();
  open();
  drop.onDrop({ preventDefault: noop, dataTransfer: { files: [new File(["different"], "later-drop.png")] } });
  await tick();
  expect(desktop.pickImageWithMemory).toHaveBeenCalledTimes(3);
  expect(elements(metadata().drop.children).find(n => n.type === "strong")?.props.children).toBe("later-drop.png");
  desktop.pickImageWithMemory.mockResolvedValueOnce({ ok: false, canceled: true });
  metadata().open();
  await tick();
  expect(elements(metadata().drop.children).find(n => n.type === "strong")?.props.children).toBe("later-drop.png");
  expect(input.ref.current.click).not.toHaveBeenCalled();
});
