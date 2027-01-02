import { describe, expect, it, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  CHARACTER_CARD_COLUMNS_STORAGE_KEY,
  characterLayoutLabels,
  loadCharacterCardColumns,
  normalizeCharacterCardColumns,
  saveCharacterCardColumns,
} from "./components/CharacterEditing";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
    clear: () => { map.clear(); },
  };
}

describe("character card layout & collapse preferences", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", createMemoryStorage());
  });

  it("defaults to 2 columns on first use and remembers subsequent switches", () => {
    expect(loadCharacterCardColumns()).toBe(2);
    expect(saveCharacterCardColumns(1)).toBe(1);
    expect(localStorage.getItem(CHARACTER_CARD_COLUMNS_STORAGE_KEY)).toBe("1");
    expect(loadCharacterCardColumns()).toBe(1);
    expect(saveCharacterCardColumns(2)).toBe(2);
    expect(loadCharacterCardColumns()).toBe(2);
  });

  it("prefers explicit persisted settings over localStorage fallback", () => {
    saveCharacterCardColumns(1);
    expect(loadCharacterCardColumns(2)).toBe(2);
    expect(normalizeCharacterCardColumns("1")).toBe(1);
    expect(normalizeCharacterCardColumns("2")).toBe(2);
    expect(normalizeCharacterCardColumns("invalid")).toBe(2);
  });

  it("provides localized single/double column labels across supported languages", () => {
    expect(characterLayoutLabels("zh-CN")).toEqual({
      group: "角色卡片布局",
      single: "单列",
      double: "双列",
    });
    expect(characterLayoutLabels("en-US")).toEqual({
      group: "Character card layout",
      single: "1 col",
      double: "2 cols",
    });
  });

  it("collapses existing characters on open, expands full-row in 2-col mode, and forces 1-col while dragging", () => {
    const appSource = readFileSync(path.resolve(__dirname, "App.tsx"), "utf8");
    const modal = appSource.slice(
      appSource.indexOf("export function CharCaptionsModal"),
      appSource.indexOf("export function StylePresetImagesModal"),
    );
    expect(modal).toContain("new Set(useAppStore.getState().charCaptions.map((caption) => caption.id))");
    expect(modal).toContain("const effectiveTwoColumn = cardColumns === 2 && !reorder.dragId;");
    expect(modal).toContain('effectiveTwoColumn && "is-two-column"');
    expect(modal).toContain('effectiveTwoColumn && !collapsed && "is-full-row"');
    expect(modal).toContain("char-layout-switch");

    for (const cssFile of ["styles.css", "styles-redesign.css"]) {
      const css = readFileSync(path.resolve(__dirname, cssFile), "utf8");
      expect(css).toContain(".char-sort-list.is-two-column");
      expect(css).toContain(".char-sort-list.is-two-column.is-dragging");
      expect(css).toContain("grid-column: 1 / -1;");
    }

    // Classic dark mode sets --accent-text to #161616; dark-purple active pills must use white text.
    const controlsCss = readFileSync(path.resolve(__dirname, "workbench-controls.css"), "utf8");
    expect(controlsCss).toMatch(/\.char-layout-switch\s*>\s*button\.active\s*\{[^}]*color:\s*#fff;/s);
    expect(controlsCss).toMatch(/\.precise-strength-toggle-btn\.is-open\s*\{[^}]*color:\s*#fff;/s);
    expect(controlsCss).toContain(".char-sort-list .char-row .char-row-head .char-row-actions");
  });
});
