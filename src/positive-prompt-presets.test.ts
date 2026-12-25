import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  POSITIVE_PRESET_FILTER_ALL,
  POSITIVE_PRESET_FILTER_UNGROUPED,
  addPositivePromptPresetGroup,
  collectPositivePromptPresetGroups,
  defaultPositivePromptPresetName,
  groupPositivePromptPresets,
  matchesPositivePromptPresetQuery,
  normalizePositivePromptPresetGroup,
  positivePromptPresetStorageId,
  removePositivePromptPresetGroup,
  renamePositivePromptPresetGroup,
  samePositivePromptPreset,
  uniquePositivePromptPresetName,
} from "./positive-prompt-presets";
import { getGeneratePanelText } from "./i18n";
import type { AppLanguage, PositivePromptPreset } from "./types";

describe("positive prompt presets", () => {
  it("derives a compact default name without changing Danbooru punctuation", () => {
    expect(defaultPositivePromptPresetName("  1girl, cinematic lighting, masterpiece  "))
      .toBe("1girl, cinematic lighting");
    expect(defaultPositivePromptPresetName("", 3)).toBe("正面提示词 3");
  });

  it("increments same-name presets while ignoring the edited item", () => {
    const presets = [
      { id: "a", name: "夜景" },
      { id: "b", name: "夜景 (1)" },
    ];
    expect(uniquePositivePromptPresetName(presets, "夜景")).toEqual({
      value: "夜景 (2)",
      renamed: true,
    });
    expect(uniquePositivePromptPresetName(presets, "夜景", "a")).toEqual({
      value: "夜景",
      renamed: false,
    });
  });

  it("uses exact name and prompt content for duplicate detection", () => {
    expect(samePositivePromptPreset(
      { name: "Preset", prompt: "1girl, blue hair" },
      { name: "Preset", prompt: "1girl, blue hair" },
    )).toBe(true);
    expect(samePositivePromptPreset(
      { name: "Preset", prompt: "1girl" },
      { name: "Preset", prompt: "1boy" },
    )).toBe(false);
    expect(positivePromptPresetStorageId("abc")).toBe("positive-prompt-abc");
  });
});


describe('unified character preset library', () => {
 it('migrates complete roles, avoids ID/name collisions and preserves zero/blank fields', async () => {
  const {mergeCharacterPresets}=await import('./positive-prompt-presets');
  const existing={id:'character-old',name:'Team',prompt:'base',createdAt:'now'};
  const next=mergeCharacterPresets([existing],[{id:'old',name:'Team',createdAt:'then',captions:[{prompt:'alice',negativePrompt:'hat',x:0,y:1,useCoords:true},{prompt:'',negativePrompt:'',x:.5,y:0,useCoords:false}]}]);
  expect(next[0]).toBe(existing);expect(next[1].id).toBe('character-old-imported');expect(next[1].name).toBe('Team (1)');
  expect(next[1].captions?.[0]).toEqual({prompt:'alice',negativePrompt:'hat',x:0,y:1,useCoords:true});expect(next[1].captions?.[1].prompt).toBe('');
  expect(mergeCharacterPresets(next,[])).toEqual(next);
 });
 it('does not mistake different character configurations for duplicate text presets',()=>{
  const a={name:'Role',prompt:'alice',captions:[{prompt:'alice',negativePrompt:'hat',x:0,y:1,useCoords:true}]};
  expect(samePositivePromptPreset(a,{name:'Role',prompt:'alice'})).toBe(false);
  expect(samePositivePromptPreset(a,{...a,captions:[{...a.captions[0],x:1}]})).toBe(false);
  expect(samePositivePromptPreset(a,JSON.parse(JSON.stringify(a)))).toBe(true);
 });
});

describe('positive/negative preset layout integration', () => {
  const source = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

  it('places both libraries first in More without consuming a main-toolbar slot', () => {
    const app = source('./App.tsx');
    const mainToolbarStart = app.indexOf('<SlidingPromptToolbar language={settings?.language}');
    const toolbar = app.slice(mainToolbarStart, app.indexOf('</SlidingPromptToolbar>', mainToolbarStart));
    expect(toolbar).not.toContain('data-preset-toolbar');
    const translation = toolbar.indexOf('label={translationText(settings?.language).title}');
    const positive = toolbar.indexOf('<PositivePromptPresetControl compact');
    const negative = toolbar.indexOf('<NegativePromptLibraryControl');
    const optimize = toolbar.indexOf('label={editorText.optimize}');
    const more = toolbar.indexOf('overflow={[');
    expect(translation).toBeGreaterThan(0);
    expect(more).toBeGreaterThan(optimize);
    expect(positive).toBeGreaterThan(more);
    expect(negative).toBeGreaterThan(positive);
    expect(toolbar.slice(0, more)).not.toContain('PositivePromptPresetControl');
    expect(toolbar.slice(0, more)).not.toContain('NegativePromptLibraryControl');
    expect(toolbar.indexOf('label={generateText.prompt.normalize}')).toBeGreaterThan(negative);
    expect(toolbar).toContain('setPromptField("positivePrompt",value)');
    expect(toolbar).toContain('setPromptField("negativePrompt",value)');
  });

  it('retains the shared 1120 × 760 viewport-bounded frame without widening main-toolbar buttons', () => {
    for (const file of ['./PositivePromptPresets.tsx', './NegativePromptLibrary.tsx']) {
      expect(source(file)).toContain('./prompt-preset-layout.css');
    }
    const css = source('./prompt-preset-layout.css');
    expect(css).toContain(':is(.positive-preset-modal, .negative-library-dialog)');
    expect(css).toContain('width: min(1120px,');
    expect(css).toContain('height: min(760px,');
    expect(css).toContain('100dvh');
    expect(css).toContain('--prompt-preset-gutter: 16px');
    expect(css).toContain('--prompt-preset-gutter: 8px');
    expect(css).not.toContain('[data-preset-toolbar]');
    expect(css).not.toContain('flex: 0 0 36px');
  });

  it('places Find to the left of Clear on the same token-counter row with undo commit and 5-language labels', () => {
    const app = source('./App.tsx');
    expect(app).toContain('hideFindButton');
    const counterStart = app.indexOf('<div className="token-counter">');
    expect(counterStart).toBeGreaterThan(0);
    const counterBlock = app.slice(counterStart, app.indexOf('</div>', app.indexOf('token-counter-stats', counterStart)) + 16);
    const findIdx = counterBlock.indexOf('testId="prompt-find-btn"');
    const clearIdx = counterBlock.indexOf('data-testid="prompt-clear-btn"');
    const statsIdx = counterBlock.indexOf('token-counter-stats');
    expect(findIdx).toBeGreaterThan(0);
    expect(clearIdx).toBeGreaterThan(findIdx);
    expect(statsIdx).toBeGreaterThan(clearIdx);
    expect(counterBlock).toContain('promptHistory.commit("")');
    expect(counterBlock).toContain('disabled={!promptValue || (promptTab === "negative" && mediumEffort)}');

    const langs: AppLanguage[] = ["zh-CN", "zh-TW", "en-US", "ja-JP", "ko-KR"];
    for (const lang of langs) {
      const promptText = getGeneratePanelText(lang).prompt;
      expect(promptText.clearPrompt.trim().length).toBeGreaterThan(0);
      expect(promptText.clearPromptTitle.trim().length).toBeGreaterThan(0);
      expect(promptText.clearPromptToast.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("positive prompt preset folders / collections", () => {
  const mkPreset = (
    id: string,
    name: string,
    prompt: string,
    group?: string,
    previewCount = 0,
  ): PositivePromptPreset => ({
    id,
    name,
    prompt,
    ...(group ? { group } : {}),
    createdAt: "2026-12-25T00:00:00Z",
    previewImages: Array.from({ length: previewCount }, (_, index) => ({
      id: `${id}-img-${index}`,
      name: `p${index}.png`,
      filePath: `/tmp/${id}-${index}.png`,
      fileUrl: `file:///tmp/${id}-${index}.png`,
      createdAt: "2026-12-25T00:00:00Z",
    })),
  });

  it("normalizes, deduplicates, adds, renames, and deletes folders without deleting presets", () => {
    expect(normalizePositivePromptPresetGroup("  角色   1  ")).toBe("角色 1");
    expect(normalizePositivePromptPresetGroup(null)).toBe("");
    expect(normalizePositivePromptPresetGroup("a".repeat(80)).length).toBe(60);

    const presets = [
      mkPreset("p1", "角色1-造型1", "1girl, maid", "角色1", 1),
      mkPreset("p2", "角色1-造型2", "1girl, school uniform", "角色1", 2),
      mkPreset("p3", "通用画质", "masterpiece"),
    ];
    expect(collectPositivePromptPresetGroups(["角色1", " 角色1 ", "角色2"], presets)).toEqual([
      "角色1",
      "角色2",
    ]);

    const added = addPositivePromptPresetGroup(["角色1"], "角色2");
    expect(added).toEqual({ groups: ["角色1", "角色2"], name: "角色2", added: true });
    expect(addPositivePromptPresetGroup(added.groups, "角色2").added).toBe(false);

    const renamed = renamePositivePromptPresetGroup(added.groups, presets, "角色1", "芙宁娜");
    expect(renamed.renamed).toBe(true);
    expect(renamed.groups).toEqual(["芙宁娜", "角色2"]);
    expect(renamed.presets.map((p) => p.group ?? "")).toEqual(["芙宁娜", "芙宁娜", ""]);
    expect(renamePositivePromptPresetGroup(renamed.groups, renamed.presets, "芙宁娜", "角色2").renamed).toBe(false);

    const removed = removePositivePromptPresetGroup(renamed.groups, renamed.presets, "芙宁娜");
    expect(removed.groups).toEqual(["角色2"]);
    expect(removed.presets).toHaveLength(3);
    expect(removed.presets.every((p) => p.group === undefined)).toBe(true);
  });

  it("groups presets into stacked folder sections, filters by folder, and searches by folder name", () => {
    const presets = [
      mkPreset("p1", "日常服", "1girl, casual", "角色1", 1),
      mkPreset("p2", "礼服", "1girl, dress", "角色1", 1),
      mkPreset("p3", "泳装", "1girl, swimsuit", "角色2", 0),
      mkPreset("p4", "通用背景", "scenery, sunset"),
    ];

    const all = groupPositivePromptPresets(presets, ["角色1", "角色2", "空分类"], {
      activeGroup: POSITIVE_PRESET_FILTER_ALL,
    });
    expect(all.sections.map((s) => [s.name, s.totalCount, s.previewImages.length])).toEqual([
      ["角色1", 2, 2],
      ["角色2", 1, 0],
      ["空分类", 0, 0],
    ]);
    expect(all.ungrouped.map((p) => p.id)).toEqual(["p4"]);
    expect(all.totalVisible).toBe(4);

    const onlyRole1 = groupPositivePromptPresets(presets, ["角色1", "角色2"], {
      activeGroup: "角色1",
    });
    expect(onlyRole1.sections.map((s) => s.name)).toEqual(["角色1"]);
    expect(onlyRole1.ungrouped).toEqual([]);

    const onlyUngrouped = groupPositivePromptPresets(presets, ["角色1", "角色2"], {
      activeGroup: POSITIVE_PRESET_FILTER_UNGROUPED,
    });
    expect(onlyUngrouped.sections).toEqual([]);
    expect(onlyUngrouped.ungrouped.map((p) => p.id)).toEqual(["p4"]);

    const byFolderQuery = groupPositivePromptPresets(presets, ["角色1", "角色2", "空分类"], {
      query: "角色2",
    });
    expect(byFolderQuery.sections.map((s) => s.name)).toEqual(["角色2"]);
    expect(byFolderQuery.sections[0].presets.map((p) => p.id)).toEqual(["p3"]);
    expect(matchesPositivePromptPresetQuery(presets[2], "角色2")).toBe(true);
  });
});
