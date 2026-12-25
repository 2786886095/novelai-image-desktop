import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import type { PositivePromptPreset } from "./types";
import { historyPickerText } from "./components/HistoryImagePicker";
import { positivePromptPresetStorageId } from "./positive-prompt-presets";

const harness = vi.hoisted(() => {
  type Slot = { value?: unknown; deps?: unknown[]; cleanup?: () => void };
  const slots: Slot[] = [];
  const effects: Array<() => void> = [];
  let cursor = 0;
  const changed = (a?: unknown[], b?: unknown[]) =>
    !a || !b || a.length !== b.length || a.some((x, i) => !Object.is(x, b[i]));
  return {
    slots,
    effects,
    store: {
      settings: {
        language: "zh-CN" as const,
        positivePromptPresets: [] as PositivePromptPreset[],
        positivePromptPresetGroups: [] as string[],
      },
      refreshSettings: vi.fn(async () => undefined),
      setToast: vi.fn(),
    },
    begin() {
      cursor = 0;
    },
    state(initial: unknown) {
      const i = cursor++;
      if (!slots[i]) {
        slots[i] = { value: typeof initial === "function" ? initial() : initial };
      }
      return [
        slots[i].value,
        (value: unknown) => {
          slots[i].value = typeof value === "function" ? value(slots[i].value) : value;
        },
      ];
    },
    memo(factory: () => unknown, deps?: unknown[]) {
      const i = cursor++;
      if (!slots[i] || changed(slots[i].deps, deps)) {
        slots[i] = { value: factory(), deps };
      }
      return slots[i].value;
    },
    effect(callback: () => void | (() => void), deps?: unknown[]) {
      const i = cursor++;
      if (!slots[i] || changed(slots[i].deps, deps)) {
        const previous = slots[i]?.cleanup;
        slots[i] = { deps };
        effects.push(() => {
          previous?.();
          const cleanup = callback();
          slots[i].cleanup = typeof cleanup === "function" ? cleanup : undefined;
        });
      }
    },
    flushEffects() {
      while (effects.length) effects.shift()!();
    },
    reset() {
      for (const slot of slots) slot.cleanup?.();
      slots.length = 0;
      effects.length = 0;
      cursor = 0;
    },
  };
});

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (value: unknown) => harness.state(value),
  useMemo: (factory: () => unknown, deps?: unknown[]) => harness.memo(factory, deps),
  useCallback: (callback: unknown, deps?: unknown[]) => harness.memo(() => callback, deps),
  useEffect: (callback: () => void | (() => void), deps?: unknown[]) =>
    harness.effect(callback, deps),
}));
vi.mock("./store", () => ({
  useAppStore: Object.assign(
    (selector: (state: typeof harness.store) => unknown) => selector(harness.store),
    { getState: () => harness.store },
  ),
}));
vi.mock("./components/ui", () => ({
  AppPortal: () => null,
  Button: () => null,
  SelectMenu: () => null,
}));
vi.mock("./components/icons", () => ({ Icon: () => null }));
vi.mock("./components/PreviewImageViewer", () => ({ PreviewImageViewer: () => null }));
vi.mock("./components/confirm", () => ({ confirmAction: vi.fn(async () => true) }));
vi.mock("./components/HistoryImagePicker", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./components/HistoryImagePicker")>();
  return {
    ...actual,
    HistoryImagePicker: () => null,
  };
});

import { PositivePromptPresetControl } from "./PositivePromptPresets";
import { HistoryImagePicker } from "./components/HistoryImagePicker";
import { Button, SelectMenu } from "./components/ui";

type Node = ReactElement<Record<string, any>>;
function walk(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(walk);
  if (!value || typeof value !== "object" || !("props" in value)) return [];
  const node = value as Node;
  return [node, ...walk(node.props.children)];
}

function textOf(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(textOf).join("");
  if (value && typeof value === "object" && "props" in value) {
    return textOf((value as Node).props.children);
  }
  return "";
}

describe("PositivePromptPresetControl history image picker", () => {
  const listeners = new Map<string, Set<(event: any) => void>>();
  let setSetting: ReturnType<typeof vi.fn>;
  let reconcile: ReturnType<typeof vi.fn>;
  let importPaths: ReturnType<typeof vi.fn>;
  let tree: Node;

  function render() {
    harness.begin();
    tree = PositivePromptPresetControl({
      value: "1girl",
      onApply: vi.fn(),
    }) as Node;
    harness.flushEffects();
    return tree;
  }

  function nodes() {
    return walk(tree);
  }

  beforeEach(() => {
    harness.reset();
    listeners.clear();
    setSetting = vi.fn(async (key: string, next: any) => {
      if (key === "positivePromptPresets") {
        harness.store.settings = { ...harness.store.settings, positivePromptPresets: next };
      } else if (key === "positivePromptPresetGroups") {
        harness.store.settings = { ...harness.store.settings, positivePromptPresetGroups: next };
      }
      return next;
    });
    reconcile = vi.fn(async (_id: string, known: unknown[]) => known);
    importPaths = vi.fn(async (paths: string[]) => [
      {
        id: "img-from-history",
        name: "history.png",
        filePath: paths[0],
        fileUrl: "file:///history.png",
      },
    ]);
    harness.store.settings = {
      language: "zh-CN",
      positivePromptPresets: [
        {
          id: "preset-1",
          name: "测试正面预设",
          prompt: "1girl, cinematic",
          createdAt: "2026-12-18T00:00:00Z",
          previewImages: [],
        },
      ],
      positivePromptPresetGroups: [],
    };
    vi.stubGlobal("window", {
      addEventListener: (type: string, fn: (event: any) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: (event: any) => void) => {
        listeners.get(type)?.delete(fn);
      },
      naiDesktop: {
        setSetting,
        reconcileStylePromptPresetImages: reconcile,
        importStylePromptPresetImagePaths: importPaths,
        importStylePromptPresetImages: vi.fn(async () => []),
        deleteStylePromptPresetImage: vi.fn(async () => undefined),
        deleteStylePromptPresetImages: vi.fn(async () => undefined),
      },
    });
  });

  afterEach(() => {
    harness.reset();
    vi.unstubAllGlobals();
  });

  it("opens HistoryImagePicker from Reference images, imports selected history path, and closes picker on Escape", async () => {
    render();
    const trigger = nodes().find((n) => n.props["aria-haspopup"] === "dialog")!;
    trigger.props.onClick();
    render();
    render();

    const historyLabel = historyPickerText("zh-CN")[0];
    const historyBtn = nodes().find(
      (n) => n.type === Button && textOf(n).includes(historyLabel),
    )!;
    expect(historyBtn).toBeDefined();
    expect(historyBtn.props.disabled).toBe(false);

    // Toggle open history picker
    historyBtn.props.onClick();
    render();
    const picker = nodes().find((n) => n.type === HistoryImagePicker)!;
    expect(picker).toBeDefined();

    // Pressing Escape closes only the history picker, keeping dialog open
    for (const fn of listeners.get("keydown") ?? []) fn({ key: "Escape" });
    render();
    expect(nodes().find((n) => n.type === HistoryImagePicker)).toBeUndefined();
    expect(nodes().find((n) => n.props.role === "dialog")).toBeDefined();

    // Reopen and choose a history image
    const historyBtnAgain = nodes().find(
      (n) => n.type === Button && textOf(n).includes(historyLabel),
    )!;
    historyBtnAgain.props.onClick();
    render();
    const pickerAgain = nodes().find((n) => n.type === HistoryImagePicker)!;
    pickerAgain.props.onChoose(["/history/2026-12-18/sample.png"]);
    pickerAgain.props.onClose();
    await new Promise((resolve) => setTimeout(resolve, 0));
    render();

    expect(importPaths).toHaveBeenCalledWith(
      ["/history/2026-12-18/sample.png"],
      positivePromptPresetStorageId("preset-1"),
      3,
    );
    expect(setSetting).toHaveBeenCalledWith(
      "positivePromptPresets",
      expect.arrayContaining([
        expect.objectContaining({
          id: "preset-1",
          previewImages: [
            expect.objectContaining({ id: "img-from-history", filePath: "/history/2026-12-18/sample.png" }),
          ],
        }),
      ]),
    );
  });

  it("disables Choose from history once preset already has 3 reference images", () => {
    harness.store.settings.positivePromptPresets[0].previewImages = [
      { id: "1", name: "a.png", filePath: "/a.png", fileUrl: "file:///a.png", createdAt: "2026-12-18T00:00:00Z" },
      { id: "2", name: "b.png", filePath: "/b.png", fileUrl: "file:///b.png", createdAt: "2026-12-18T00:00:00Z" },
      { id: "3", name: "c.png", filePath: "/c.png", fileUrl: "file:///c.png", createdAt: "2026-12-18T00:00:00Z" },
    ];
    render();
    nodes().find((n) => n.props["aria-haspopup"] === "dialog")!.props.onClick();
    render();
    render();

    const historyLabel = historyPickerText("zh-CN")[0];
    const historyBtn = nodes().find(
      (n) => n.type === Button && textOf(n).includes(historyLabel),
    )!;
    expect(historyBtn.props.disabled).toBe(true);
  });

  it("creates a folder, moves a preset into it, toggles collapse/expand, and deletes the folder without losing presets", async () => {
    render();
    nodes().find((n) => n.props["aria-haspopup"] === "dialog")!.props.onClick();
    render();
    render();

    // Open inline new folder form
    const newFolderBtn = nodes().find((n) => n.props["data-testid"] === "positive-preset-new-folder")!;
    expect(newFolderBtn).toBeDefined();
    newFolderBtn.props.onClick();
    render();

    const folderForm = nodes().find((n) => n.props["data-testid"] === "positive-preset-folder-form")!;
    expect(folderForm).toBeDefined();
    const folderInput = walk(folderForm).find((n) => n.type === "input")!;
    folderInput.props.onChange({ target: { value: "角色1" } });
    render();

    const saveFolderBtn = walk(
      nodes().find((n) => n.props["data-testid"] === "positive-preset-folder-form")!,
    ).find((n) => n.type === Button && n.props.variant === "primary")!;
    saveFolderBtn.props.onClick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    render();

    expect(harness.store.settings.positivePromptPresetGroups).toEqual(["角色1"]);
    expect(nodes().find((n) => n.props["data-testid"] === "positive-preset-folder-角色1")).toBeDefined();

    // Move preset-1 into folder "角色1" via detail SelectMenu
    const detailSelect = nodes().find((n) => n.type === SelectMenu && n.props.id === "positive-preset-detail-folder")!;
    expect(detailSelect).toBeDefined();
    detailSelect.props.onChange("角色1");
    await new Promise((resolve) => setTimeout(resolve, 0));
    render();

    expect(harness.store.settings.positivePromptPresets[0].group).toBe("角色1");
    expect(nodes().find((n) => n.props["data-testid"] === "positive-preset-item-preset-1")).toBeDefined();

    // Collapse folder -> collapse region marked hidden/inert; expand -> visible again
    const folderSection = nodes().find((n) => n.props["data-testid"] === "positive-preset-folder-角色1")!;
    const toggleBtn = walk(folderSection).find((n) => String(n.props.className ?? "").includes("positive-preset-folder-toggle"))!;
    expect(toggleBtn.props["aria-expanded"]).toBe(true);
    expect(nodes().find((n) => n.props["data-testid"] === "positive-preset-folder-body-角色1")!.props["aria-hidden"]).toBe(false);
    toggleBtn.props.onClick();
    render();
    const collapsedBody = nodes().find((n) => n.props["data-testid"] === "positive-preset-folder-body-角色1")!;
    expect(collapsedBody.props["aria-hidden"]).toBe(true);
    expect(collapsedBody.props.inert).toBe(true);

    const toggleBtnClosed = walk(
      nodes().find((n) => n.props["data-testid"] === "positive-preset-folder-角色1")!,
    ).find((n) => String(n.props.className ?? "").includes("positive-preset-folder-toggle"))!;
    expect(toggleBtnClosed.props["aria-expanded"]).toBe(false);
    toggleBtnClosed.props.onClick();
    render();
    const expandedBody = nodes().find((n) => n.props["data-testid"] === "positive-preset-folder-body-角色1")!;
    expect(expandedBody.props["aria-hidden"]).toBe(false);
    expect(expandedBody.props.inert).toBe(false);
    expect(nodes().find((n) => n.props["data-testid"] === "positive-preset-item-preset-1")).toBeDefined();

    // Delete folder -> presets remain safely ungrouped
    const actionsDiv = walk(
      nodes().find((n) => n.props["data-testid"] === "positive-preset-folder-角色1")!,
    ).find((n) => String(n.props.className ?? "").includes("positive-preset-folder-actions"))!;
    const deleteFolderBtn = walk(actionsDiv).filter((n) => n.type === "button")[2]!;
    deleteFolderBtn.props.onClick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    render();

    expect(harness.store.settings.positivePromptPresetGroups).toEqual([]);
    expect(harness.store.settings.positivePromptPresets).toHaveLength(1);
    expect(harness.store.settings.positivePromptPresets[0].group).toBeUndefined();
  });
});
