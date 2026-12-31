import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  MAX_CUSTOM_SIZE_PRESETS,
  customSizePresetText,
  formatCustomSizePresetLabel,
  normalizeCustomSizePresets,
  removeCustomSizePreset,
  upsertCustomSizePreset,
  type CustomSizePreset,
} from "./custom-size-presets";
import { CustomSizePresetsBar } from "./components/CustomSizePresetsBar";
import { InpaintSizeControls } from "./components/InpaintSizeControls";

describe("custom size presets model", () => {
  it("normalizes valid 64px NAI presets, drops invalid/oversized entries, and deduplicates dimensions", () => {
    const normalized = normalizeCustomSizePresets([
      { id: "p1", name: "  立绘   竖图  ", width: 896, height: 1152, createdAt: "2026-12-31T00:00:00.000Z" },
      { id: "dup", name: "重复尺寸", width: 896, height: 1152, createdAt: "2026-12-31T00:00:01.000Z" },
      { id: "bad-align", name: "未对齐", width: 800, height: 1200 },
      { id: "bad-area", name: "超像素上限", width: 2048, height: 2048 },
      { id: "bad-zero", name: "零尺寸", width: 0, height: 1024 },
      { id: "", name: "", width: 1344, height: 768 },
    ]);

    expect(normalized).toHaveLength(2);
    expect(normalized[0]).toMatchObject({
      id: "p1",
      name: "立绘 竖图",
      width: 896,
      height: 1152,
    });
    expect(normalized[1]).toMatchObject({
      id: "size-1344x768",
      name: "",
      width: 1344,
      height: 768,
    });
  });

  it("snaps arbitrary user dimensions on upsert, supports rename/edit, collision merge, delete, and 48-item cap", () => {
    const added = upsertCustomSizePreset([], {
      name: "封面",
      width: 1000,
      height: 1500,
      idFactory: () => "preset-1",
      now: "2026-12-31T00:00:00.000Z",
    });
    expect(added.status).toBe("added");
    expect(added.preset).toEqual({
      id: "preset-1",
      name: "封面",
      width: 1024,
      height: 1472,
      createdAt: "2026-12-31T00:00:00.000Z",
    });
    expect(formatCustomSizePresetLabel(added.preset!)).toBe("封面 · 1024×1472");

    // Duplicate size with no name change returns duplicate.
    const dup = upsertCustomSizePreset(added.presets, {
      name: "封面",
      width: 1024,
      height: 1472,
    });
    expect(dup.status).toBe("duplicate");
    expect(dup.presets).toHaveLength(1);

    // Same size with a new name updates the label in place.
    const renamed = upsertCustomSizePreset(added.presets, {
      name: "竖版海报",
      width: 1024,
      height: 1472,
    });
    expect(renamed.status).toBe("updated");
    expect(renamed.presets[0].name).toBe("竖版海报");

    // Add second preset, then edit it cleanly.
    const added2 = upsertCustomSizePreset(renamed.presets, {
      name: "",
      width: 1408,
      height: 960,
      idFactory: () => "preset-2",
    });
    expect(added2.status).toBe("added");
    expect(formatCustomSizePresetLabel(added2.preset!)).toBe("1408×960");

    // Editing preset-2 to collide with preset-1 merges without leaving duplicates.
    const merged = upsertCustomSizePreset(added2.presets, {
      editId: "preset-2",
      name: "合并海报",
      width: 1024,
      height: 1472,
    });
    expect(merged.status).toBe("updated");
    expect(merged.presets).toHaveLength(1);
    expect(merged.presets[0].name).toBe("合并海报");

    // Delete removes cleanly.
    const removed = removeCustomSizePreset(merged.presets, merged.presets[0].id);
    expect(removed).toEqual([]);

    // Enforce maximum cap of 48 presets.
    const full: CustomSizePreset[] = [];
    for (let i = 0; i < MAX_CUSTOM_SIZE_PRESETS; i += 1) {
      const w = 64 * ((i % 12) + 1);
      const h = 64 * (Math.floor(i / 12) + 1);
      full.push({ id: `p-${i}`, name: "", width: w, height: h, createdAt: "2026-12-31T00:00:00.000Z" });
    }
    const overLimit = upsertCustomSizePreset(full, { width: 1024, height: 1024 });
    expect(overLimit.status).toBe("limit");
    expect(overLimit.presets).toHaveLength(MAX_CUSTOM_SIZE_PRESETS);
  });

  it("provides localized UI copy for all five app languages", () => {
    for (const lang of ["zh-CN", "zh-TW", "en-US", "ja-JP", "ko-KR"]) {
      const t = customSizePresetText(lang);
      expect(t.sectionTitle.length).toBeGreaterThan(0);
      expect(t.saveCurrent.length).toBeGreaterThan(0);
      expect(t.savedToast).toContain("{label}");
      expect(t.exceedsMaxHint).toContain("{max}");
    }
  });
});

describe("custom size presets UI integration", () => {
  it("renders saved preset chips and disables sizes above maxDimension in Inpaint", () => {
    const presets: CustomSizePreset[] = [
      { id: "ok", name: "常用竖图", width: 896, height: 1152, createdAt: "2026-12-31T00:00:00.000Z" },
      { id: "big", name: "壁纸横图", width: 1920, height: 1088, createdAt: "2026-12-31T00:00:00.000Z" },
    ];
    const barHtml = renderToStaticMarkup(
      <CustomSizePresetsBar
        width={896}
        height={1152}
        language="zh-CN"
        maxDimension={1600}
        presetsOverride={presets}
        onSelect={() => {}}
      />,
    );
    expect(barHtml).toContain("常用竖图");
    expect(barHtml).toContain("896×1152");
    expect(barHtml).toContain("壁纸横图");
    expect(barHtml).toContain("1920×1088");
    expect(barHtml).toContain("is-active");
    expect(barHtml).toContain("is-disabled");
    expect(barHtml).toContain("当前工具单边上限 1600px");
    // Must not introduce extra listbox triggers inside ResolutionPicker.
    expect(barHtml).not.toContain('aria-haspopup="listbox"');

    const inpaintHtml = renderToStaticMarkup(
      <InpaintSizeControls
        mode="custom"
        custom={{ width: 832, height: 1216 }}
        source={{ width: 896, height: 1152 }}
        language="zh-CN"
        onMode={() => {}}
        onSize={() => {}}
      />,
    );
    expect(inpaintHtml.match(/aria-haspopup="listbox"/g)).toHaveLength(2);
    expect(inpaintHtml).toContain("custom-size-save-trigger");
  });
});
