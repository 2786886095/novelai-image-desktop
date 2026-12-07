import { normalizeAppLanguage } from "./i18n";
import { styleCoverIndex } from "./style-library";
import type { StylePromptPreset } from "./types";

export interface StylePromptSubItem {
  id: string;
  raw: string;
  content: string;
  weight: number | null;
  label: string;
  isArtistTag: boolean;
}

export interface StylePromptSegment {
  id: string;
  raw: string;
  content: string;
  weight: number | null;
  label: string;
  isArtistTag: boolean;
  preset?: StylePromptPreset;
  coverUrl?: string;
  /** Child artist/tag entries inside this style block (always length >= 1). */
  children: StylePromptSubItem[];
  /** True when the segment itself is wrapped by a single outer `w::a, b::` block. */
  outerWrapped: boolean;
}

const WEIGHT_BLOCK_RE = /^(-?\d+(?:\.\d+)?)\s*::([\s\S]*?)\s*::$/;
const LEADING_WEIGHT_RE = /^(-?\d+(?:\.\d+)?)\s*::\s*([\s\S]+)$/;
const TRAILING_COLON_RE = /\s*::$/;

export const DEFAULT_STYLE_WEIGHT_STEP = 0.05;

function normalizeAtom(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function formatStyleWeight(weight: number): string {
  const clamped = Math.max(0.05, Math.min(3, Math.round(weight * 100) / 100));
  return clamped.toFixed(2).replace(/\.?0+$/, "");
}

/**
 * Unwrap a NovelAI numeric weight block such as `0.95::artist:foo::`,
 * `0.25::artist:mx2j ::`, or accidentally nested `1.1::0.25::artist:mx2j ::`.
 */
export function unwrapStyleWeight(raw: string): { weight: number | null; content: string } {
  let current = (raw ?? "").trim();
  if (!current) return { weight: null, content: "" };

  let lastWeight: number | null = null;
  // Unwrap complete `w::...::` wrappers (including spaces before closing `::`).
  for (let depth = 0; depth < 4; depth += 1) {
    const match = WEIGHT_BLOCK_RE.exec(current);
    if (!match) break;
    const weight = Number(match[1]);
    const inner = match[2].trim();
    if (!Number.isFinite(weight) || !inner) break;
    // Only unwrap further if `inner` doesn't contain separate sibling `::` blocks
    // (e.g. `1.1::0.25::a::, 0.9::b::` should not lose sibling separators, while
    // `1.1::0.25::a` or `1.1::0.25::a::` IS a nested single-item wrapper).
    const commaOutside = splitStylePromptAtoms(inner).length > 1;
    if (commaOutside && inner.includes("::")) break;
    lastWeight = weight;
    current = inner;
    // If inner starts with another `num::` without its own closing `::` (legacy broken nesting),
    // strip that inner weight cleanly too and prefer the outermost/effective weight.
    const nested = LEADING_WEIGHT_RE.exec(current);
    if (nested && !current.includes(",") && !TRAILING_COLON_RE.test(current)) {
      const innerWeight = Number(nested[1]);
      if (Number.isFinite(innerWeight) && nested[2].trim()) {
        current = nested[2].trim();
        lastWeight = Math.round(weight * innerWeight * 100) / 100;
      }
      break;
    }
  }

  // Handle malformed single-item leading prefix without matching closing `::` (e.g. `1.1::0.25::artist:mx2j ::`).
  if (lastWeight === null && !current.includes(",") && !current.includes("，")) {
    const leading = LEADING_WEIGHT_RE.exec(current);
    if (leading) {
      const w1 = Number(leading[1]);
      let rest = leading[2].replace(TRAILING_COLON_RE, "").trim();
      if (Number.isFinite(w1) && rest) {
        const leading2 = LEADING_WEIGHT_RE.exec(rest);
        if (leading2) {
          const w2 = Number(leading2[1]);
          const rest2 = leading2[2].replace(TRAILING_COLON_RE, "").trim();
          if (Number.isFinite(w2) && rest2) {
            return { weight: Math.round(w1 * w2 * 100) / 100, content: rest2 };
          }
        }
        return { weight: w1, content: rest };
      }
    }
  }

  // Clean up stray trailing/leading `::` when there is no valid numeric weight wrapper (e.g. `year 2026::`).
  const cleaned = current.replace(/^::+|::+$/g, "").trim();
  return { weight: lastWeight, content: cleaned || current };
}

export function wrapStyleWeight(content: string, weight: number | null): string {
  const clean = content.trim();
  if (!clean) return "";
  if (weight === null || !Number.isFinite(weight)) return clean;
  const rounded = Math.max(0.05, Math.min(3, Math.round(weight * 100) / 100));
  if (Math.abs(rounded - 1) < 0.001) return clean;
  return `${formatStyleWeight(rounded)}::${clean}::`;
}

/**
 * Split a style/artist prompt on top-level commas while keeping commas inside
 * `weight::...::`, `{...}`, `[...]`, and `(...)` intact.
 */
export function splitStylePromptAtoms(prompt: string): string[] {
  const source = (prompt ?? "").trim();
  if (!source) return [];
  const atoms: string[] = [];
  let start = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  let parenDepth = 0;
  let inWeightBlock = false;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === ":" && source[i + 1] === ":") {
      if (!inWeightBlock) {
        const before = source.slice(start, i);
        if (/(?:^|[\s,，])(-?\d+(?:\.\d+)?)\s*$/.test(before)) {
          inWeightBlock = true;
          i += 1;
          continue;
        }
      } else {
        // Check if this `::` is an accidental nested opener (e.g. `1.1::0.25::artist:x ::`)
        const between = source.slice(start, i);
        const afterPrev = between.slice(between.lastIndexOf("::") + 2);
        if (/^\s*-?\d+(?:\.\d+)?\s*$/.test(afterPrev)) {
          i += 1;
          continue;
        }
        inWeightBlock = false;
        i += 1;
        continue;
      }
    }
    if (!inWeightBlock) {
      if (ch === "{") braceDepth += 1;
      else if (ch === "}" && braceDepth > 0) braceDepth -= 1;
      else if (ch === "[") bracketDepth += 1;
      else if (ch === "]" && bracketDepth > 0) bracketDepth -= 1;
      else if (ch === "(") parenDepth += 1;
      else if (ch === ")" && parenDepth > 0) parenDepth -= 1;
    }
    if (
      (ch === "," || ch === "，") &&
      !inWeightBlock &&
      braceDepth === 0 &&
      bracketDepth === 0 &&
      parenDepth === 0
    ) {
      const token = source.slice(start, i).trim();
      if (token) atoms.push(token);
      start = i + 1;
    }
  }
  const tail = source.slice(start).trim();
  if (tail) atoms.push(tail);
  return atoms;
}

function presetCoverUrl(preset: StylePromptPreset): string | undefined {
  const images = preset.previewImages ?? [];
  if (!images.length) return undefined;
  return images[styleCoverIndex(preset)]?.fileUrl || images[0]?.fileUrl;
}

function displayLabelForRaw(content: string): { label: string; isArtistTag: boolean } {
  const cleaned = content.replace(/^[{[(]+|[}\])]+$/g, "").trim();
  const artistMatch = /^artist\s*:\s*(.+)$/i.exec(cleaned);
  if (artistMatch) {
    return { label: artistMatch[1].trim(), isArtistTag: true };
  }
  return { label: cleaned || content.trim(), isArtistTag: /\bartist\s*:/i.test(cleaned) };
}

function buildSubItem(raw: string, idPrefix: string): StylePromptSubItem {
  const { weight, content } = unwrapStyleWeight(raw);
  const { label, isArtistTag } = displayLabelForRaw(content);
  return {
    id: `${idPrefix}:${label}:${raw}`,
    raw: raw.trim(),
    content,
    weight,
    label,
    isArtistTag,
  };
}

function normalizeCoreAtom(atom: string): string {
  return normalizeAtom(unwrapStyleWeight(atom).content);
}

interface IndexedPreset {
  preset: StylePromptPreset;
  exactAtoms: string[];
  coreAtoms: string[];
  coreSet: Set<string>;
  normalized: string;
  order: number;
}

interface PresetIndex {
  all: IndexedPreset[];
  byFirstCore: Map<string, IndexedPreset[]>;
  byContainedCore: Map<string, IndexedPreset[]>;
  // Snapshot for O(N) mutation guard so even in-place array/preset edits stay 100% accurate.
  length: number;
  refs: readonly StylePromptPreset[];
  prompts: readonly string[];
  names: readonly string[];
  covers: readonly (string | undefined)[];
}

const presetIndexCache = new WeakMap<readonly StylePromptPreset[], PresetIndex>();
let lastParsePrompt = "";
let lastParseIndex: PresetIndex | null = null;
let lastParseResult: StylePromptSegment[] = [];

function isPresetIndexValid(cached: PresetIndex, presets: readonly StylePromptPreset[]): boolean {
  if (cached.length !== presets.length) return false;
  for (let i = 0; i < presets.length; i += 1) {
    const preset = presets[i];
    if (
      preset !== cached.refs[i] ||
      preset.prompt !== cached.prompts[i] ||
      preset.name !== cached.names[i] ||
      presetCoverUrl(preset) !== cached.covers[i]
    ) {
      return false;
    }
  }
  return true;
}

function getPresetIndex(presets: readonly StylePromptPreset[]): PresetIndex {
  const cached = presetIndexCache.get(presets);
  if (cached && isPresetIndexValid(cached, presets)) {
    return cached;
  }

  const refs: StylePromptPreset[] = new Array(presets.length);
  const prompts: string[] = new Array(presets.length);
  const names: string[] = new Array(presets.length);
  const covers: (string | undefined)[] = new Array(presets.length);
  const all: IndexedPreset[] = [];

  for (let i = 0; i < presets.length; i += 1) {
    const preset = presets[i];
    refs[i] = preset;
    prompts[i] = preset.prompt;
    names[i] = preset.name;
    covers[i] = presetCoverUrl(preset);

    const atoms = splitStylePromptAtoms(preset.prompt);
    if (atoms.length === 0) continue;
    const exactAtoms = atoms.map(normalizeAtom);
    const coreAtoms = atoms.map(normalizeCoreAtom);
    all.push({
      preset,
      exactAtoms,
      coreAtoms,
      coreSet: new Set(coreAtoms),
      normalized: normalizeAtom(preset.prompt),
      order: 0,
    });
  }

  all.sort((a, b) => b.exactAtoms.length - a.exactAtoms.length || b.normalized.length - a.normalized.length);

  const byFirstCore = new Map<string, IndexedPreset[]>();
  const byContainedCore = new Map<string, IndexedPreset[]>();
  for (let i = 0; i < all.length; i += 1) {
    const entry = all[i];
    entry.order = i;
    const firstCore = entry.coreAtoms[0];
    let firstBucket = byFirstCore.get(firstCore);
    if (!firstBucket) {
      firstBucket = [];
      byFirstCore.set(firstCore, firstBucket);
    }
    firstBucket.push(entry);

    if (entry.coreAtoms.length >= 2) {
      for (const core of entry.coreSet) {
        let containedBucket = byContainedCore.get(core);
        if (!containedBucket) {
          containedBucket = [];
          byContainedCore.set(core, containedBucket);
        }
        containedBucket.push(entry);
      }
    }
  }

  const index: PresetIndex = {
    all,
    byFirstCore,
    byContainedCore,
    length: presets.length,
    refs,
    prompts,
    names,
    covers,
  };
  presetIndexCache.set(presets, index);
  return index;
}

function summarizeGroupWeight(children: readonly StylePromptSubItem[]): number | null {
  if (children.length === 0) return null;
  if (children.length === 1) return children[0].weight;
  const weights = children.map((child) => child.weight ?? 1);
  const first = weights[0];
  if (weights.every((w) => Math.abs(w - first) < 0.001)) {
    return Math.abs(first - 1) < 0.001 ? null : first;
  }
  return null;
}

/**
 * Parse a stylePrompt string into visual segments with expandable child artist entries.
 * Presets remain matched even after individual child artist weights are tweaked or
 * a subset of child artists is removed.
 */
export function parseStylePromptSegments(
  stylePrompt: string,
  presets: readonly StylePromptPreset[] = [],
): StylePromptSegment[] {
  const promptText = stylePrompt ?? "";
  if (!promptText.trim()) return [];
  const index = getPresetIndex(presets);
  if (lastParseIndex === index && lastParsePrompt === promptText) {
    return lastParseResult.slice();
  }

  const rawAtoms = splitStylePromptAtoms(promptText);
  if (!rawAtoms.length) return [];
  const exactAtoms = rawAtoms.map(normalizeAtom);
  const coreAtoms = rawAtoms.map(normalizeCoreAtom);
  const segments: StylePromptSegment[] = [];

  let i = 0;
  while (i < rawAtoms.length) {
    let matched: {
      preset: StylePromptPreset;
      span: number;
      raw: string;
      weight: number | null;
      content: string;
      children: StylePromptSubItem[];
      outerWrapped: boolean;
    } | null = null;

    // 1. Exact or weight-tweaked full-sequence preset match starting at i
    const firstCandidates = index.byFirstCore.get(coreAtoms[i]);
    if (firstCandidates) {
      for (const candidate of firstCandidates) {
        const span = candidate.exactAtoms.length;
        if (i + span > rawAtoms.length) continue;
        let exactMatch = true;
        let coreMatch = true;
        for (let j = 0; j < span; j += 1) {
          if (exactAtoms[i + j] !== candidate.exactAtoms[j]) exactMatch = false;
          if (coreAtoms[i + j] !== candidate.coreAtoms[j]) coreMatch = false;
          if (!exactMatch && !coreMatch) break;
        }
        if (exactMatch || coreMatch) {
          const slice = rawAtoms.slice(i, i + span);
          const raw = slice.join(", ");
          const children = slice.map((atom, idx) => buildSubItem(atom, `${segments.length}-${idx}`));
          const outerWrapped = span === 1 && splitStylePromptAtoms(children[0].content).length > 1;
          const expandedChildren = outerWrapped
            ? splitStylePromptAtoms(children[0].content).map((atom, idx) => buildSubItem(atom, `${segments.length}-${idx}`))
            : children;
          matched = {
            preset: candidate.preset,
            span,
            raw,
            weight: outerWrapped ? children[0].weight : summarizeGroupWeight(expandedChildren),
            content: outerWrapped ? children[0].content : raw,
            children: expandedChildren,
            outerWrapped,
          };
          break;
        }
      }
    }

    // 2. Weight-wrapped single block matching a multi-atom preset (e.g. `1.2::artist:a, artist:b::`)
    if (!matched) {
      const unwrapped = unwrapStyleWeight(rawAtoms[i]);
      if (unwrapped.weight !== null) {
        const innerRawAtoms = splitStylePromptAtoms(unwrapped.content);
        if (innerRawAtoms.length > 1) {
          const innerCores = innerRawAtoms.map(normalizeCoreAtom);
          const wrappedCandidates = index.byFirstCore.get(innerCores[0]);
          if (wrappedCandidates) {
            for (const candidate of wrappedCandidates) {
              if (
                candidate.coreAtoms.length === innerCores.length &&
                candidate.coreAtoms.every((core, idx) => core === innerCores[idx])
              ) {
                matched = {
                  preset: candidate.preset,
                  span: 1,
                  raw: rawAtoms[i],
                  weight: unwrapped.weight,
                  content: unwrapped.content,
                  children: innerRawAtoms.map((atom, idx) => buildSubItem(atom, `${segments.length}-${idx}`)),
                  outerWrapped: true,
                };
                break;
              }
            }
          }
        }
      }
    }

    // 3. Ordered contiguous subset match (when user expanded a multi-artist preset and deleted 1+ sub-artists)
    if (!matched) {
      let bestSubset: { candidate: IndexedPreset; span: number } | null = null;
      const subsetCandidates = index.byContainedCore.get(coreAtoms[i]);
      if (subsetCandidates) {
        for (const candidate of subsetCandidates) {
          const pIdx = candidate.coreAtoms.indexOf(coreAtoms[i]);
          if (pIdx < 0) continue;
          let span = 1;
          let scanPreset = pIdx + 1;
          while (i + span < rawAtoms.length && scanPreset < candidate.coreAtoms.length) {
            const foundAt = candidate.coreAtoms.indexOf(coreAtoms[i + span], scanPreset);
            if (foundAt < 0) break;
            span += 1;
            scanPreset = foundAt + 1;
          }
          // Require at least 2 matching atoms so we don't steal an unrelated single artist
          if (span >= 2 && (!bestSubset || span > bestSubset.span)) {
            bestSubset = { candidate, span };
          }
        }
      }
      if (bestSubset) {
        const slice = rawAtoms.slice(i, i + bestSubset.span);
        const raw = slice.join(", ");
        const children = slice.map((atom, idx) => buildSubItem(atom, `${segments.length}-${idx}`));
        matched = {
          preset: bestSubset.candidate.preset,
          span: bestSubset.span,
          raw,
          weight: summarizeGroupWeight(children),
          content: raw,
          children,
          outerWrapped: false,
        };
      }
    }

    if (matched) {
      segments.push({
        id: `${segments.length}:${matched.preset.id}`,
        raw: matched.raw,
        content: matched.content,
        weight: matched.weight,
        label: matched.preset.name,
        isArtistTag: matched.children.some((child) => child.isArtistTag),
        preset: matched.preset,
        coverUrl: presetCoverUrl(matched.preset),
        children: matched.children,
        outerWrapped: matched.outerWrapped,
      });
      i += matched.span;
      continue;
    }

    // 4. Unmatched single atom (which may itself be a weight-wrapped multi-tag block `1.1::a, b::`)
    const raw = rawAtoms[i];
    const { weight, content } = unwrapStyleWeight(raw);
    const innerAtoms = splitStylePromptAtoms(content);
    const outerWrapped = weight !== null && innerAtoms.length > 1;
    const children = outerWrapped
      ? innerAtoms.map((atom, idx) => buildSubItem(atom, `${segments.length}-${idx}`))
      : [buildSubItem(raw, `${segments.length}-0`)];
    const { label, isArtistTag } = displayLabelForRaw(outerWrapped ? innerAtoms[0] : content);
    segments.push({
      id: `${segments.length}:${raw}`,
      raw,
      content,
      weight,
      label: outerWrapped ? `${label} (+${innerAtoms.length - 1})` : label,
      isArtistTag: outerWrapped ? children.some((c) => c.isArtistTag) : isArtistTag,
      children,
      outerWrapped,
    });
    i += 1;
  }

  lastParsePrompt = promptText;
  lastParseIndex = index;
  lastParseResult = segments;
  return segments.slice();
}

export function composeStylePromptSegments(segments: readonly Pick<StylePromptSegment, "raw">[]): string {
  return segments.map((segment) => segment.raw.trim()).filter(Boolean).join(", ");
}

export function removeStylePromptSegment(
  stylePrompt: string,
  index: number,
  presets: readonly StylePromptPreset[] = [],
): string {
  const segments = parseStylePromptSegments(stylePrompt, presets);
  if (index < 0 || index >= segments.length) return stylePrompt;
  segments.splice(index, 1);
  return composeStylePromptSegments(segments);
}

/**
 * Adjust the weight of a whole segment without ever creating illegal nested `::` wrappers.
 * - Single item or outer-wrapped block: updates its weight directly.
 * - Multi-child preset/group with per-child weights: adjusts every child weight by `delta`.
 */
export function adjustStyleSegmentWeight(
  stylePrompt: string,
  index: number,
  delta: number,
  presets: readonly StylePromptPreset[] = [],
): string {
  const segments = parseStylePromptSegments(stylePrompt, presets);
  const target = segments[index];
  if (!target) return stylePrompt;

  if (target.children.length > 1 && !target.outerWrapped) {
    const nextRaw = target.children
      .map((child) => {
        const current = child.weight ?? 1;
        const nextWeight = Math.max(0.05, Math.min(3, Math.round((current + delta) * 100) / 100));
        return wrapStyleWeight(child.content, nextWeight);
      })
      .filter(Boolean)
      .join(", ");
    segments[index] = { ...target, raw: nextRaw };
    return composeStylePromptSegments(segments);
  }

  const current = target.weight ?? 1;
  const nextWeight = Math.max(0.05, Math.min(3, Math.round((current + delta) * 100) / 100));
  const nextRaw = wrapStyleWeight(target.content, nextWeight);
  segments[index] = { ...target, raw: nextRaw, weight: Math.abs(nextWeight - 1) < 0.001 ? null : nextWeight };
  return composeStylePromptSegments(segments);
}

/**
 * Adjust the weight of a single child artist/tag inside an expanded segment.
 */
export function adjustStyleSubItemWeight(
  stylePrompt: string,
  segmentIndex: number,
  subIndex: number,
  delta: number,
  presets: readonly StylePromptPreset[] = [],
): string {
  const segments = parseStylePromptSegments(stylePrompt, presets);
  const target = segments[segmentIndex];
  if (!target || subIndex < 0 || subIndex >= target.children.length) return stylePrompt;

  const baseOuter = target.outerWrapped ? (target.weight ?? 1) : 1;
  const nextChildrenRaw = target.children
    .map((child, idx) => {
      const effectiveCurrent = target.outerWrapped
        ? Math.round((child.weight ?? 1) * baseOuter * 100) / 100
        : (child.weight ?? 1);
      const nextWeight = idx === subIndex
        ? Math.max(0.05, Math.min(3, Math.round((effectiveCurrent + delta) * 100) / 100))
        : effectiveCurrent;
      return wrapStyleWeight(child.content, nextWeight);
    })
    .filter(Boolean)
    .join(", ");

  segments[segmentIndex] = { ...target, raw: nextChildrenRaw, outerWrapped: false };
  return composeStylePromptSegments(segments);
}

/**
 * Remove a single child artist/tag from inside an expanded segment.
 * If it was the last child, removes the entire segment cleanly.
 */
export function removeStyleSubItem(
  stylePrompt: string,
  segmentIndex: number,
  subIndex: number,
  presets: readonly StylePromptPreset[] = [],
): string {
  const segments = parseStylePromptSegments(stylePrompt, presets);
  const target = segments[segmentIndex];
  if (!target || subIndex < 0 || subIndex >= target.children.length) return stylePrompt;

  const remaining = target.children.filter((_, idx) => idx !== subIndex);
  if (remaining.length === 0) {
    segments.splice(segmentIndex, 1);
    return composeStylePromptSegments(segments);
  }
  const inner = remaining.map((child) => child.raw).join(", ");
  const nextRaw = target.outerWrapped && target.weight !== null
    ? wrapStyleWeight(inner, target.weight)
    : inner;
  segments[segmentIndex] = { ...target, raw: nextRaw };
  return composeStylePromptSegments(segments);
}

export function isPresetInStylePrompt(
  stylePrompt: string,
  preset: StylePromptPreset,
  presets: readonly StylePromptPreset[] = [],
): boolean {
  const segments = parseStylePromptSegments(stylePrompt, presets.length ? presets : [preset]);
  return segments.some((segment) => segment.preset?.id === preset.id);
}

export function removePresetFromStylePrompt(
  stylePrompt: string,
  preset: StylePromptPreset,
  presets: readonly StylePromptPreset[] = [],
): string {
  const all = presets.length ? presets : [preset];
  const segments = parseStylePromptSegments(stylePrompt, all);
  const next = segments.filter((segment) => segment.preset?.id !== preset.id);
  if (next.length === segments.length) return stylePrompt;
  return composeStylePromptSegments(next);
}

export interface StyleComposerUiCopy {
  segmentCount: string;
  artistCount: string;
  clearAll: string;
  removeSegment: string;
  removeSubItem: string;
  expand: string;
  collapse: string;
  expandAllArtists: string;
  collapseAllArtists: string;
  weightUp: string;
  weightDown: string;
  wheelHint: string;
  addedBadge: string;
  removeFromPrompt: string;
  searchPlaceholder: string;
  noSearchMatch: string;
  multiSelectHint: string;
  removedToast: string;
  clearedToast: string;
}

const STYLE_COMPOSER_COPY: Record<ReturnType<typeof normalizeAppLanguage>, StyleComposerUiCopy> = {
  "zh-CN": {
    segmentCount: "已选 {count} 组风格",
    artistCount: "{count} 个画师",
    clearAll: "清空",
    removeSegment: "删除这段风格",
    removeSubItem: "删除该画师",
    expand: "展开画师串",
    collapse: "收起画师串",
    expandAllArtists: "展开画师串 ({count})",
    collapseAllArtists: "收起画师串",
    weightUp: "提高权重 (+0.05)",
    weightDown: "降低权重 (-0.05)",
    wheelHint: "点击权重选中后可滚轮微调（±0.05，再点或点空白处退出）",
    addedBadge: "已加入",
    removeFromPrompt: "从画师串移除",
    searchPlaceholder: "搜索风格或画师…",
    noSearchMatch: "没有匹配的风格或画师",
    multiSelectHint: "点名称替换，点 + 叠加，点 × 移出该段",
    removedToast: "已移除风格：{name}",
    clearedToast: "已清空风格提示词",
  },
  "zh-TW": {
    segmentCount: "已選 {count} 組風格",
    artistCount: "{count} 位畫師",
    clearAll: "清空",
    removeSegment: "刪除此段風格",
    removeSubItem: "刪除此畫師",
    expand: "展開畫師串",
    collapse: "收合畫師串",
    expandAllArtists: "展開畫師串 ({count})",
    collapseAllArtists: "收合畫師串",
    weightUp: "提高權重 (+0.05)",
    weightDown: "降低權重 (-0.05)",
    wheelHint: "點擊權重選中後可滾輪微調（±0.05，再點或點空白處退出）",
    addedBadge: "已加入",
    removeFromPrompt: "從畫師串移除",
    searchPlaceholder: "搜尋風格或畫師…",
    noSearchMatch: "沒有符合的風格或畫師",
    multiSelectHint: "點名稱替換，點 + 疊加，點 × 移出此段",
    removedToast: "已移除風格：{name}",
    clearedToast: "已清空風格提示詞",
  },
  "en-US": {
    segmentCount: "{count} styles",
    artistCount: "{count} artists",
    clearAll: "Clear",
    removeSegment: "Remove style segment",
    removeSubItem: "Remove artist",
    expand: "Expand artists",
    collapse: "Collapse artists",
    expandAllArtists: "Expand artists ({count})",
    collapseAllArtists: "Collapse artists",
    weightUp: "Increase weight (+0.05)",
    weightDown: "Decrease weight (-0.05)",
    wheelHint: "Click weight badge to enable wheel adjustment (±0.05); click again to exit",
    addedBadge: "Added",
    removeFromPrompt: "Remove from style prompt",
    searchPlaceholder: "Search styles or artists…",
    noSearchMatch: "No matching styles or artists",
    multiSelectHint: "Click name to replace, + to stack, × to remove",
    removedToast: "Removed style: {name}",
    clearedToast: "Cleared style prompt",
  },
  "ja-JP": {
    segmentCount: "{count} 件のスタイル",
    artistCount: "{count} 人の作家",
    clearAll: "クリア",
    removeSegment: "このスタイルを削除",
    removeSubItem: "この作家を削除",
    expand: "作家一覧を展開",
    collapse: "作家一覧を折りたたむ",
    expandAllArtists: "作家一覧を展開 ({count})",
    collapseAllArtists: "作家一覧を折りたたむ",
    weightUp: "重みを上げる (+0.05)",
    weightDown: "重みを下げる (-0.05)",
    wheelHint: "重みをクリックして選択後にホイール調整（±0.05、再クリックで解除）",
    addedBadge: "追加済",
    removeFromPrompt: "スタイルから外す",
    searchPlaceholder: "スタイルや作家を検索…",
    noSearchMatch: "一致するスタイルがありません",
    multiSelectHint: "名前で置換・+ で追加・× で削除",
    removedToast: "スタイルを削除しました：{name}",
    clearedToast: "スタイルプロンプトをクリアしました",
  },
  "ko-KR": {
    segmentCount: "스타일 {count}개",
    artistCount: "작가 {count}명",
    clearAll: "비우기",
    removeSegment: "이 스타일 삭제",
    removeSubItem: "이 작가 삭제",
    expand: "작가 펼치기",
    collapse: "작가 접기",
    expandAllArtists: "작가 펼치기 ({count})",
    collapseAllArtists: "작가 접기",
    weightUp: "가중치 올리기 (+0.05)",
    weightDown: "가중치 내리기 (-0.05)",
    wheelHint: "가중치를 클릭해 선택한 뒤 휠로 조절 (±0.05, 다시 클릭해 해제)",
    addedBadge: "추가됨",
    removeFromPrompt: "스타일에서 제거",
    searchPlaceholder: "스타일 또는 작가 검색…",
    noSearchMatch: "일치하는 스타일이 없습니다",
    multiSelectHint: "이름 클릭 교체 · + 추가 · × 제거",
    removedToast: "스타일 제거됨: {name}",
    clearedToast: "스타일 프롬프트를 비웠습니다",
  },
};

export function styleComposerCopy(language: unknown): StyleComposerUiCopy {
  return STYLE_COMPOSER_COPY[normalizeAppLanguage(language)];
}
