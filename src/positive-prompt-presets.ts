import {normalizeCharacterPresets} from "./character-presets";
import type { PositivePromptPreset, StylePromptPreviewImage } from "./types";

export const POSITIVE_PROMPT_PRESET_IMAGE_LIMIT = 3;
export const POSITIVE_PROMPT_PRESET_GROUP_MAX_LENGTH = 60;
const STORAGE_PREFIX = "positive-prompt-";

export function positivePromptPresetStorageId(id: string): string {
  return `${STORAGE_PREFIX}${String(id ?? "").trim()}`;
}

export function normalizePositivePromptPresetGroup(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, POSITIVE_PROMPT_PRESET_GROUP_MAX_LENGTH);
}

export function collectPositivePromptPresetGroups(
  savedGroups: readonly string[] | undefined,
  presets: readonly Pick<PositivePromptPreset, "group">[],
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const push = (raw: unknown) => {
    const clean = normalizePositivePromptPresetGroup(raw);
    if (!clean) return;
    const key = clean.toLocaleLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };
  for (const group of savedGroups ?? []) push(group);
  for (const preset of presets) push(preset.group);
  return result;
}

export function addPositivePromptPresetGroup(
  groups: readonly string[],
  rawName: string,
): { groups: string[]; name: string; added: boolean } {
  const clean = normalizePositivePromptPresetGroup(rawName);
  const existing = collectPositivePromptPresetGroups(groups, []);
  if (!clean) return { groups: existing, name: "", added: false };
  const match = existing.find((item) => item.toLocaleLowerCase() === clean.toLocaleLowerCase());
  if (match) return { groups: existing, name: match, added: false };
  return { groups: [...existing, clean], name: clean, added: true };
}

export function renamePositivePromptPresetGroup(
  groups: readonly string[],
  presets: readonly PositivePromptPreset[],
  oldName: string,
  rawNewName: string,
): { groups: string[]; presets: PositivePromptPreset[]; name: string; renamed: boolean } {
  const from = normalizePositivePromptPresetGroup(oldName);
  const to = normalizePositivePromptPresetGroup(rawNewName);
  const currentGroups = collectPositivePromptPresetGroups(groups, presets);
  if (!from || !to) {
    return { groups: currentGroups, presets: [...presets], name: from, renamed: false };
  }
  const fromKey = from.toLocaleLowerCase();
  const toKey = to.toLocaleLowerCase();
  if (from === to) {
    return { groups: currentGroups, presets: [...presets], name: to, renamed: false };
  }
  if (
    fromKey !== toKey &&
    currentGroups.some((item) => item.toLocaleLowerCase() === toKey)
  ) {
    return { groups: currentGroups, presets: [...presets], name: from, renamed: false };
  }
  const nextGroups = currentGroups.map((item) =>
    item.toLocaleLowerCase() === fromKey ? to : item,
  );
  const nextPresets = presets.map((preset) =>
    normalizePositivePromptPresetGroup(preset.group).toLocaleLowerCase() === fromKey
      ? { ...preset, group: to }
      : preset,
  );
  return { groups: nextGroups, presets: nextPresets, name: to, renamed: true };
}

export function removePositivePromptPresetGroup(
  groups: readonly string[],
  presets: readonly PositivePromptPreset[],
  targetName: string,
): { groups: string[]; presets: PositivePromptPreset[] } {
  const targetKey = normalizePositivePromptPresetGroup(targetName).toLocaleLowerCase();
  if (!targetKey) return { groups: collectPositivePromptPresetGroups(groups, presets), presets: [...presets] };
  const nextGroups = collectPositivePromptPresetGroups(groups, presets).filter(
    (item) => item.toLocaleLowerCase() !== targetKey,
  );
  const nextPresets = presets.map((preset) => {
    if (normalizePositivePromptPresetGroup(preset.group).toLocaleLowerCase() !== targetKey) {
      return preset;
    }
    const { group: _removed, ...rest } = preset;
    return rest;
  });
  return { groups: nextGroups, presets: nextPresets };
}

export function matchesPositivePromptPresetQuery(
  preset: Pick<PositivePromptPreset, "name" | "prompt" | "group" | "captions">,
  query: string,
): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  if (preset.name.toLocaleLowerCase().includes(needle)) return true;
  if (preset.prompt.toLocaleLowerCase().includes(needle)) return true;
  if (normalizePositivePromptPresetGroup(preset.group).toLocaleLowerCase().includes(needle)) {
    return true;
  }
  return (preset.captions ?? []).some(
    (caption) =>
      (caption.name ?? "").toLocaleLowerCase().includes(needle) ||
      caption.prompt.toLocaleLowerCase().includes(needle) ||
      (caption.negativePrompt ?? "").toLocaleLowerCase().includes(needle),
  );
}

export interface PositivePromptPresetFolderSection {
  name: string;
  presets: PositivePromptPreset[];
  totalCount: number;
  previewImages: StylePromptPreviewImage[];
}

export const POSITIVE_PRESET_FILTER_ALL = "__all__";
export const POSITIVE_PRESET_FILTER_UNGROUPED = "__ungrouped__";

export function groupPositivePromptPresets(
  presets: readonly PositivePromptPreset[],
  savedGroups: readonly string[] | undefined,
  options?: { query?: string; activeGroup?: string },
): {
  groups: string[];
  sections: PositivePromptPresetFolderSection[];
  ungrouped: PositivePromptPreset[];
  ungroupedTotal: number;
  totalVisible: number;
} {
  const groups = collectPositivePromptPresetGroups(savedGroups, presets);
  const query = options?.query?.trim() ?? "";
  const activeGroup = options?.activeGroup ?? POSITIVE_PRESET_FILTER_ALL;
  const canonicalByKey = new Map<string, string>();
  for (const group of groups) canonicalByKey.set(group.toLocaleLowerCase(), group);

  const allByGroup = new Map<string, PositivePromptPreset[]>();
  const matchedByGroup = new Map<string, PositivePromptPreset[]>();
  for (const group of groups) {
    allByGroup.set(group, []);
    matchedByGroup.set(group, []);
  }
  const ungroupedAll: PositivePromptPreset[] = [];
  const ungroupedMatched: PositivePromptPreset[] = [];

  for (const preset of presets) {
    const rawGroup = normalizePositivePromptPresetGroup(preset.group);
    const canonical = rawGroup ? canonicalByKey.get(rawGroup.toLocaleLowerCase()) ?? rawGroup : "";
    const matches = matchesPositivePromptPresetQuery(preset, query);
    if (canonical) {
      allByGroup.get(canonical)?.push(preset);
      if (matches) matchedByGroup.get(canonical)?.push(preset);
    } else {
      ungroupedAll.push(preset);
      if (matches) ungroupedMatched.push(preset);
    }
  }

  const sections: PositivePromptPresetFolderSection[] = [];
  for (const group of groups) {
    if (
      activeGroup !== POSITIVE_PRESET_FILTER_ALL &&
      activeGroup !== group
    ) {
      continue;
    }
    const items = matchedByGroup.get(group) ?? [];
    const total = allByGroup.get(group)?.length ?? 0;
    const folderMatchesQuery = Boolean(query) && group.toLocaleLowerCase().includes(query.toLocaleLowerCase());
    if (query && items.length === 0 && !folderMatchesQuery) continue;
    const previewImages: StylePromptPreviewImage[] = [];
    for (const preset of allByGroup.get(group) ?? []) {
      const first = preset.previewImages?.[0];
      if (first) previewImages.push(first);
      if (previewImages.length >= 3) break;
    }
    sections.push({
      name: group,
      presets: items,
      totalCount: total,
      previewImages,
    });
  }

  const showUngrouped =
    activeGroup === POSITIVE_PRESET_FILTER_ALL ||
    activeGroup === POSITIVE_PRESET_FILTER_UNGROUPED;
  const ungrouped = showUngrouped ? ungroupedMatched : [];
  const totalVisible =
    sections.reduce((sum, section) => sum + section.presets.length, 0) + ungrouped.length;

  return {
    groups,
    sections,
    ungrouped,
    ungroupedTotal: ungroupedAll.length,
    totalVisible,
  };
}

/** Use the first readable part of the prompt as the default display name.
 * This never changes the saved prompt itself. */
export function defaultPositivePromptPresetName(
  prompt: string,
  fallbackIndex = 1,
): string {
  const compact = String(prompt ?? "")
    .replace(/\s+/g, " ")
    .replace(/^,+|,+$/g, "")
    .trim();
  if (!compact) return `正面提示词 ${Math.max(1, Math.trunc(fallbackIndex) || 1)}`;
  const parts = compact.split(/[,，、;；]+/).map((part) => part.trim()).filter(Boolean);
  let candidate = parts[0] ?? compact;
  for (const part of parts.slice(1)) {
    if (`${candidate}, ${part}`.length > 28) break;
    candidate = `${candidate}, ${part}`;
  }
  if (candidate.length > 28) {
    candidate = candidate.slice(0, 28).replace(/\s+\S*$/, "").trim() || candidate.slice(0, 28);
  }
  candidate = candidate.trim().replace(/[,，、;；:\s]+$/g, "");
  return candidate || `正面提示词 ${Math.max(1, Math.trunc(fallbackIndex) || 1)}`;
}

export function uniquePositivePromptPresetName(
  presets: readonly Pick<PositivePromptPreset, "id" | "name">[],
  requested: string,
  excludeId = "",
): { value: string; renamed: boolean } {
  const base = String(requested ?? "").trim().slice(0, 120) || "正面提示词";
  const existing = new Set(
    presets
      .filter((preset) => preset.id !== excludeId)
      .map((preset) => preset.name.trim().toLocaleLowerCase()),
  );
  let value = base;
  let index = 1;
  while (existing.has(value.toLocaleLowerCase())) value = `${base} (${index++})`;
  return { value, renamed: value !== base };
}

export function samePositivePromptPreset(
  left: Pick<PositivePromptPreset, "name" | "prompt" | "captions">,
  right: Pick<PositivePromptPreset, "name" | "prompt" | "captions">,
): boolean {
  return left.name.trim() === right.name.trim() && left.prompt === right.prompt
    && JSON.stringify(left.captions ?? []) === JSON.stringify(right.captions ?? []);
}

export function mergeCharacterPresets(presets: PositivePromptPreset[], legacy: unknown): PositivePromptPreset[] {
  const next = [...presets];
  for (const item of normalizeCharacterPresets(legacy)) {
    let id = `character-${item.id}`;
    while (next.some(p => p.id === id)) id += '-imported';
    next.push({id, name: uniquePositivePromptPresetName(next, item.name).value,
      prompt: item.captions.map(c => c.prompt).join('\n'), captions: item.captions,
      createdAt: item.createdAt, previewImages: []});
  }
  return next;
}
