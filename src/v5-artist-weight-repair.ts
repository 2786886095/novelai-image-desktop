import {
  canonicalArtistTagName,
  parseCustomTagPool,
  type GeneratedArtistRecipe,
  type ParsedRecipeToken,
  type RecipeTokenKind,
} from "./artist-recipe";
import { CURATED_ARTIST_TAGS } from "./curated-artists";
import { sampleControlledWeight, softBalanceWeights, type WeightDistributionConfig } from "./weight-distribution";

/**
 * Community migration reports for early NAI Diffusion V5 commonly suggest
 * starting at roughly one third to one half of a V4.5 prompt weight. NovelAI
 * does not publish an official conversion ratio, so this remains an
 * experimental migration heuristic rather than a model guarantee.
 */
export const MIN_V5_ARTIST_REPAIR_MULTIPLIER = 1 / 3;
export const MAX_V5_ARTIST_REPAIR_MULTIPLIER = 1 / 2;
export const DEFAULT_V5_ARTIST_DRAW_MIN = 0.2;
export const DEFAULT_V5_ARTIST_DRAW_MAX = 1.2;

export interface V5ArtistWeightRepairResult {
  output: string;
  /** Legacy field: number of parsed tags that already carried a weight. */
  adjustedWeightedGroups: number;
  /** Legacy field retained for compatibility with earlier callers. */
  wrappedUnweightedArtists: number;
  /** Every valid tag is normalized and adjusted, not just artist tags. */
  totalAdjusted: number;
  artistTagCount: number;
  qualityTagCount: number;
  otherTagCount: number;
}

interface PromptTag extends ParsedRecipeToken {
  sourceWeighted: boolean;
}

const QUALITY_PATTERN = /^(?:masterpiece|best[_ ]quality|amazing[_ ]quality|very[_ ]aesthetic|extremely[_ ]detailed(?:[_ ]cg)?|ultra[-_ ]?detailed|high[_ ]quality|great[_ ]quality|good[_ ]quality|average[_ ]quality|low[_ ]quality|worst[_ ]quality|aesthetic|very[_ ]pleasing|no[_ ]text)$/i;
const YEAR_PATTERN = /^year[_ ]?\d{4}$/i;
const NEGATIVE_PATTERN = /^(?:no\s+|negative\s+|avoid\s+)/i;
const STYLE_PATTERN = /(?:style|realism|impasto|illustration|painting|lineart|lighting|shading|\bcg\b|photorealistic|monochrome|sketch|watercolor|brushstroke|anime coloring|game cg)/i;
const NUMERIC_SCOPE_PATTERN = /([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*::([\s\S]*?)::/g;

// A bare token is inherently ambiguous. Only locally reviewed Danbooru
// category-1 names (plus the explicitly confirmed compatibility addition) are
// allowed to gain an artist: prefix automatically. Unknown bare tags still
// participate in repair/draw, but remain ordinary tags.
const KNOWN_BARE_ARTIST_TAGS = new Set([
  ...CURATED_ARTIST_TAGS.map((artist) => artist.name),
  "xiaoluo_xl",
]);

export function formatV5ArtistWeight(value: number) {
  const rounded = Math.round(value * 100) / 100;
  return (Object.is(rounded, -0) ? 0 : rounded)
    .toFixed(2)
    .replace(/\.00$/, "")
    .replace(/(\.\d)0$/, "$1");
}

function normalizePromptSource(input: string) {
  return input
    .normalize("NFKC")
    .replace(/\u00a0/g, " ")
    .replace(/\\([_()[\]{}])/g, "$1")
    .replace(/[，、；;\r\n]+/g, ",");
}

function cleanPromptValue(raw: string) {
  return raw
    .trim()
    .replace(/^(?:::)+\s*/, "")
    .replace(/\s*(?:::)+$/, "")
    .trim();
}

function repairKnownBareArtistName(raw: string): string | null {
  const candidate = canonicalArtistTagName(raw);
  if (KNOWN_BARE_ARTIST_TAGS.has(candidate)) return candidate;

  // Recover a single missing final parenthesis only when the repaired value
  // exactly matches the reviewed artist set. This fixes yd_(orange_maru
  // without guessing arbitrary malformed content tags.
  const opens = (candidate.match(/\(/g) ?? []).length;
  const closes = (candidate.match(/\)/g) ?? []).length;
  if (opens === closes + 1 && KNOWN_BARE_ARTIST_TAGS.has(`${candidate})`)) {
    return `${candidate})`;
  }
  return null;
}

function classifyAndNormalizeValue(raw: string): { value: string; kind: RecipeTokenKind } | null {
  const value = cleanPromptValue(raw);
  if (!value) return null;

  const explicitArtist = value.match(/^artist\s*:\s*([\s\S]+)$/i);
  if (explicitArtist) {
    const rawName = explicitArtist[1].trim();
    const name = repairKnownBareArtistName(rawName) ?? canonicalArtistTagName(rawName);
    return name ? { value: `artist:${name}`, kind: "artist" } : null;
  }

  const knownArtist = repairKnownBareArtistName(value);
  if (knownArtist) return { value: `artist:${knownArtist}`, kind: "artist" };

  const comparable = value.replace(/_/g, " ").trim();
  if (YEAR_PATTERN.test(value)) return { value, kind: "year" };
  if (QUALITY_PATTERN.test(value)) return { value, kind: "quality" };
  if (NEGATIVE_PATTERN.test(comparable)) return { value, kind: "negative" };
  if (STYLE_PATTERN.test(comparable)) return { value, kind: "style" };
  return { value, kind: "other" };
}

function parseTerm(
  raw: string,
  inheritedWeight: number | null,
  legacyLevel: number,
): PromptTag | null {
  let value = cleanPromptValue(raw);
  if (!value) return null;

  let baseWeight = inheritedWeight ?? 1;
  let sourceWeighted = inheritedWeight !== null || legacyLevel !== 0;

  // Stable-Diffusion-style compatibility form. Match the final numeric suffix
  // so artist names containing parentheses remain intact.
  const parenthesizedWeight = value.match(
    /^\(\s*([\s\S]+)\s*:\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*\)$/,
  );
  if (parenthesizedWeight) {
    value = parenthesizedWeight[1].trim();
    baseWeight = Number(parenthesizedWeight[2]);
    sourceWeighted = true;
  } else if (value.startsWith("(") && value.endsWith(")")) {
    value = value.slice(1, -1).trim();
  }

  const normalized = classifyAndNormalizeValue(value);
  if (!normalized) return null;
  const weight = baseWeight * Math.pow(1.05, legacyLevel);
  return {
    raw,
    value: normalized.value,
    weight: Number.isFinite(weight) ? weight : 1,
    kind: normalized.kind,
    sourceWeighted,
  };
}

/**
 * Split a comma-delimited section while carrying NovelAI brace/square-bracket
 * emphasis across commas. Braces are removed because every output tag is
 * emitted using explicit numerical emphasis.
 */
function parseTermList(source: string, inheritedWeight: number | null): PromptTag[] {
  const output: PromptTag[] = [];
  let token = "";
  let curly = 0;
  let square = 0;
  let startingLevel: number | null = null;

  const flush = () => {
    const parsed = parseTerm(token, inheritedWeight, startingLevel ?? 0);
    if (parsed) output.push(parsed);
    token = "";
    startingLevel = null;
  };

  for (const char of source) {
    if (char === "{") {
      curly += 1;
      continue;
    }
    if (char === "}") {
      curly = Math.max(0, curly - 1);
      continue;
    }
    if (char === "[") {
      square += 1;
      continue;
    }
    if (char === "]") {
      square = Math.max(0, square - 1);
      continue;
    }
    if (char === ",") {
      flush();
      continue;
    }
    if (startingLevel === null && !/\s/.test(char)) {
      startingLevel = curly - square;
    }
    token += char;
  }
  flush();
  return output;
}

function parsePromptTags(input: string): PromptTag[] {
  const source = normalizePromptSource(input);
  const output: PromptTag[] = [];
  let cursor = 0;

  for (const match of source.matchAll(NUMERIC_SCOPE_PATTERN)) {
    const index = match.index ?? 0;
    output.push(...parseTermList(source.slice(cursor, index), null));
    const weight = Number(match[1]);
    output.push(...parseTermList(match[2], Number.isFinite(weight) ? weight : 1));
    cursor = index + match[0].length;
  }
  output.push(...parseTermList(source.slice(cursor), null));
  return output;
}

function formatPromptTag(tag: PromptTag) {
  const weight = tag.explicitWeight ? tag.weight : formatV5ArtistWeight(tag.weight);
  return `${weight}::${tag.value} ::`;
}

function formatPromptTags(tags: readonly PromptTag[]) {
  return tags.map(formatPromptTag).join(", ");
}

function createRepairResult(tags: PromptTag[]): V5ArtistWeightRepairResult {
  const artistTagCount = tags.filter((tag) => tag.kind === "artist").length;
  const qualityTagCount = tags.filter((tag) => tag.kind === "quality").length;
  return {
    output: formatPromptTags(tags),
    adjustedWeightedGroups: tags.filter((tag) => tag.sourceWeighted).length,
    wrappedUnweightedArtists: tags.filter(
      (tag) => tag.kind === "artist" && !tag.sourceWeighted,
    ).length,
    totalAdjusted: tags.length,
    artistTagCount,
    qualityTagCount,
    otherTagCount: tags.length - artistTagCount - qualityTagCount,
  };
}

function normalizedRandomSample(random: () => number) {
  const value = random();
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5;
}

function randomRepairMultiplier(random: () => number) {
  return MIN_V5_ARTIST_REPAIR_MULTIPLIER
    + normalizedRandomSample(random)
      * (MAX_V5_ARTIST_REPAIR_MULTIPLIER - MIN_V5_ARTIST_REPAIR_MULTIPLIER);
}

function migratePromptTags(
  tags: readonly PromptTag[],
  random: () => number,
  bounds?: readonly [number, number],
) {
  return tags.map((tag) => {
    const migrated = tag.weight * randomRepairMultiplier(random);
    const bounded = bounds
      ? Math.max(bounds[0], Math.min(bounds[1], migrated))
      : migrated;
    return {
      ...tag,
      weight: Math.round(bounded * 100) / 100,
    };
  });
}

function drawPromptTagWeights(
  tags: readonly PromptTag[],
  random: () => number,
  bounds: readonly [number, number],
  distribution?: WeightDistributionConfig,
) {
  const [min, max] = bounds;
  const drawn = tags.map((tag) => ({
    ...tag,
    // Input-draw mode intentionally does not preserve the legacy weight.
    // Parsing/classification is shared with the repair tool, while every
    // retained tag receives an independent final weight over the full range.
    weight: distribution
      ? sampleControlledWeight(distribution, random)
      : Math.round((min + normalizedRandomSample(random) * (max - min)) * 100) / 100,
  }));
  if (!distribution) return drawn;
  const balanced = softBalanceWeights(drawn.map((tag) => tag.weight), distribution);
  return drawn.map((tag, index) => ({ ...tag, weight: balanced[index] }));
}

function generatedRecipeFromTags(
  tags: readonly PromptTag[],
  index: number,
  idPrefix: string,
): GeneratedArtistRecipe {
  const prompt = formatPromptTags(tags);
  const artists = tags
    .filter((tag) => tag.kind === "artist")
    .map((tag) => ({
      name: canonicalArtistTagName(tag.value.replace(/^artist\s*:/i, "")),
      weight: tag.weight,
    }));
  const auxiliary: ParsedRecipeToken[] = tags
    .filter((tag) => tag.kind !== "artist")
    .map((tag) => ({
      raw: formatPromptTag(tag),
      value: tag.value,
      weight: tag.weight,
      kind: tag.kind,
    }));
  const fingerprint = tags
    .map((tag) => `${tag.value}@${formatV5ArtistWeight(tag.weight)}`)
    .join("+");
  return {
    id: `${idPrefix}-${index + 1}-${Date.now().toString(36)}-${fingerprint}`,
    artists,
    auxiliary,
    mutations: [],
    franchiseStyles: [],
    basePrompt: prompt,
    prompt,
  };
}

/** Normalize every valid prompt tag to explicit NovelAI numerical syntax. */
export function normalizeV45ArtistSyntax(input: string): V5ArtistWeightRepairResult {
  return createRepairResult(parsePromptTags(input));
}

/**
 * Apply an independent [1/3, 1/2] multiplier to every valid tag. Artist tags
 * and quality/style/content tags all participate; only artist classification
 * controls whether the artist: prefix is added.
 */
export function repairV45ArtistWeightsForV5(
  input: string,
  random: () => number = Math.random,
): V5ArtistWeightRepairResult {
  const tags = migratePromptTags(parsePromptTags(input), random);
  return createRepairResult(tags);
}

/**
 * Create several independently repaired complete strings for visual A/B
 * testing. Every candidate uses the exact same parser and migration rule as
 * `repairV45ArtistWeightsForV5`; only the sampled multipliers differ.
 */
export function repairV45ArtistCandidatesForV5(
  input: string,
  count: number,
  random: () => number = Math.random,
  distribution?: WeightDistributionConfig,
): GeneratedArtistRecipe[] {
  const sourceTags = parsePromptTags(input);
  if (sourceTags.length === 0 || count < 1) return [];
  const total = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1));
  return Array.from({ length: total }, (_, index) => generatedRecipeFromTags(
    distribution
      ? drawPromptTagWeights(sourceTags, random, [distribution.min, distribution.max], distribution)
      : migratePromptTags(sourceTags, random),
    index,
    "v5-repair",
  ));
}

function normalizedDrawBounds(rawMin: number, rawMax: number): [number, number] {
  const left = Number.isFinite(rawMin) ? rawMin : DEFAULT_V5_ARTIST_DRAW_MIN;
  const right = Number.isFinite(rawMax) ? rawMax : DEFAULT_V5_ARTIST_DRAW_MAX;
  const min = Math.max(0.05, Math.min(10, Math.min(left, right)));
  const max = Math.max(min, Math.max(0.05, Math.min(10, Math.max(left, right))));
  return [min, max];
}

/** Return the number of valid tags retained in every weight-draw candidate. */
export function countV5PromptTags(input: string) {
  return parsePromptTags(input).length;
}

/**
 * Parse and normalize with the repair tool's exact rules, then independently
 * draw every retained tag across the complete user-selected final range. The
 * legacy weight is deliberately ignored in this mode; repair mode remains the
 * dedicated one-third-to-one-half migration workflow.
 */
export function drawAllV5ArtistWeights(
  input: string,
  count: number,
  minWeight = DEFAULT_V5_ARTIST_DRAW_MIN,
  maxWeight = DEFAULT_V5_ARTIST_DRAW_MAX,
  random: () => number = Math.random,
  distribution?: WeightDistributionConfig,
  styleLibrary?: { customTagPool: string; customTagModes?: Record<string, "always" | "random">;
    minRandomCustomTags?: number; maxRandomCustomTags?: number },
): GeneratedArtistRecipe[] {
  const sourceTags = parsePromptTags(input);
  const seen = new Set(sourceTags.map((tag) => tag.value.trim().toLocaleLowerCase()));
  const always: PromptTag[] = [];
  const randomPool: PromptTag[] = [];
  // The style picker can store its mode under the original weighted spelling.
  const modes = new Map<string, "always" | "random">();
  for (const [key, mode] of Object.entries(styleLibrary?.customTagModes ?? {})) {
    for (const tag of parseCustomTagPool(key)) modes.set(tag.value.toLocaleLowerCase(), mode);
  }
  for (const token of parseCustomTagPool(styleLibrary?.customTagPool ?? "")) {
    const normalized = classifyAndNormalizeValue(normalizePromptSource(token.value));
    if (!normalized) continue;
    const key = normalized.value.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const mode = modes.get(token.value.toLocaleLowerCase()) ?? modes.get(key);
    const tag = { ...token, ...normalized, sourceWeighted: !!token.explicitWeight,
      explicitWeight: !!token.explicitWeight && mode !== "random" };
    (mode === "random" ? randomPool : always).push(tag);
  }
  if ((sourceTags.length === 0 && always.length === 0 && randomPool.length === 0) || count < 1) return [];

  const [min, max] = normalizedDrawBounds(minWeight, maxWeight);
  const total = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1));
  return Array.from({ length: total }, (_, index) => {
    const safeCount = (v: number | undefined, fallback: number) => Number.isFinite(v) ? Math.max(0, Math.floor(Number(v))) : fallback;
    const a = safeCount(styleLibrary?.minRandomCustomTags, 1), b = safeCount(styleLibrary?.maxRandomCustomTags, 3);
    const lower = Math.min(randomPool.length, Math.min(a, b)), upper = Math.min(randomPool.length, Math.max(a, b));
    const selected: PromptTag[] = [];
    if (randomPool.length && upper > 0) {
      const take = lower + Math.min(upper - lower, Math.floor(normalizedRandomSample(random) * (upper - lower + 1)));
      const available = [...randomPool];
      while (selected.length < take) selected.push(available.splice(Math.min(available.length - 1, Math.floor(normalizedRandomSample(random) * available.length)), 1)[0]);
    }
    const ordered = [...sourceTags, ...always, ...selected];
    // Pinned library weights neither consume draws nor participate in soft balance.
    const drawn = drawPromptTagWeights(ordered.filter((tag) => !tag.explicitWeight), random, [min, max], distribution);
    let cursor = 0;
    const tags = ordered.map((tag) => tag.explicitWeight ? tag : drawn[cursor++]);
    return generatedRecipeFromTags(tags, index, "v5-weight-draw");
  }).filter((recipe) => recipe.prompt.trim().length > 0);
}
