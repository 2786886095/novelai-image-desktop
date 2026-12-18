import {ToolWaypoints} from "./components/ToolWaypoints";
import { confirmAction } from "./components/confirm";
import { deleteFavoriteImageText } from "./shell/shell-text";
import {PreviewImageViewer} from './components/PreviewImageViewer';
import {FavoriteStyleExport} from './components/FavoriteStyleExport';
import {parseCustomArtistPool, customArtistPoolText} from './custom-artist-pool';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { AppPortal, Button, SelectMenu, SelectMenuCompat } from "./components/ui";
import { Icon } from "./components/icons";
import { normalizeArtistPoolCount, MAX_ARTIST_POOL_COUNT } from "./artist-pool-options";
import { ArtistCatalogStatus, artistCatalogText, formatCatalogUpdateError } from "./components/ArtistCatalogStatus";
import type { ArtistCatalogMode, ArtistCatalogSelection } from "./artist-lab";
import { QualityPresetControl } from "./components/QualityPresetControl";
import { PositivePromptPresetControl } from "./PositivePromptPresets";
import { WeightDistributionControls } from "./components/WeightDistributionControls";
import { DEFAULT_WEIGHT_DISTRIBUTION, type WeightControlMode } from "./weight-distribution";
import {
  expandArtistRecipeComparisons,
  formatArtistCardTags,
  formatArtistFullPrompt,
  generatePopularArtistRecipes,
  parseCustomTagPoolValues,
  toggleCustomTagInPool,
  randomizeArtistRecipeWeights,
  type ArtistRecipeComparison,
  type ArtistRecipeVariant,
  type CustomTagMode,
  type GeneratedArtistRecipe,
  type StyleMutationCategory,
} from "./artist-recipe";
import {
  customTagCategoryLabel,
  customTagMeaning,
  matchesCustomTagSearch,
  RANDOM_CUSTOM_TAG_LIBRARY,
} from "./random-custom-tag-library";
import { createArtistLabRandom, type ArtistTagRecord, type ArtistPoolSyncProgress } from "./artist-lab";
import { artistPoolSyncCopy } from "./components/ArtistPoolStatus";
import { useAppStore } from "./store";
import {
  DEFAULT_PARAMS,
  NAI_MODELS,
  NAI_SAMPLERS,
  NAI_UC_PRESETS,
  normalizeGenerateParams,
  isNAIV4PlusModel,
  supportsNAINoiseScheduleControl,
  supportsNAIVariety,
  type AppLanguage,
  type ArtistStyleCatalogScope,
  type ArtistStylePreviewResult,
  type GenerateParams,
  type HistoryItem,
  type TagSuggestion,
} from "./types";
import {
  fitNAIImageSize,
  maxNAIDimensionFor,
  snapNAIDimensionWithinArea,
} from "./nai-dimensions";
import {
  addArtistFavorite,
  ARTIST_FAVORITES_CHANGED_EVENT,
  loadArtistFavorites,
  removeArtistFavorite,
  RANDOM_ARTIST_SESSION_STORAGE_KEY,
} from "./artist-favorite-library";

type RandomResult = ArtistRecipeComparison & {
  sequence: number;
  status: "pending" | "generating" | "done" | "failed";
  image?: HistoryItem;
  error?: string;
  liked?: boolean;
  saving?: boolean;
  /** Model actually used for this card. Kept with favorites so mixed-model
   * collections never lose provenance when the session model changes later. */
  generationModel?: string;
  /** Concrete seed used by this card. Random mode still shares it within an
   * A/B pair so the comparison changes only the optional style terms. */
  generationSeed?: number;
};

type RandomSession = {
  customArtists?: string;
  useCustomArtists?: boolean;
  poolSize: number;
  poolMode: ArtistCatalogMode;
  poolSeed: number;
  basePrompt: string;
  auxiliaryPrompt: string;
  count: number;
  artistMinCount: number;
  artistMaxCount: number;
  artistWeightMin: number;
  artistWeightMax: number;
  weightControlMode: WeightControlMode;
  artistWeightMode: number;
  artistWeightLeftDispersion: number;
  artistWeightRightDispersion: number;
  artistWeightSoftBalance: number;
  customTagPool: string;
  customTagModes: Record<string, CustomTagMode>;
  randomCustomTagMinCount: number;
  randomCustomTagMaxCount: number;
  customTagWeightMin: number;
  customTagWeightMax: number;
  includeFranchiseStyles: boolean;
  franchiseMinCount: number;
  franchiseMaxCount: number;
  franchiseWeightMin: number;
  franchiseWeightMax: number;
  seedMode: "random" | "fixed";
  seed: number;
  drawSeed: number;
  mutateAuxiliary: boolean;
  biasFavorites: boolean;
  weightTuneInput: string;
  weightTuneCount: number;
  weightVariation: number;
  generationParams: GenerateParams;
  results: RandomResult[];
  favorites: RandomResult[];
};

const STORAGE_KEY = RANDOM_ARTIST_SESSION_STORAGE_KEY;
const CATALOG_SELECTION_KEY = "langbai.artist-catalog.selection.v1";
const LEGACY_STORAGE_KEYS = [
  "langbai.artist-lab.random.v5",
  "langbai.artist-lab.random.v4",
] as const;
const RANDOM_V5_DEFAULTS = {
  artistMinCount: 3,
  artistMaxCount: 7,
  artistWeightMin: 0.2,
  artistWeightMax: 1.2,
  weightControlMode: "novice" as WeightControlMode,
  artistWeightMode: DEFAULT_WEIGHT_DISTRIBUTION.mode,
  artistWeightLeftDispersion: DEFAULT_WEIGHT_DISTRIBUTION.leftDispersion,
  artistWeightRightDispersion: DEFAULT_WEIGHT_DISTRIBUTION.rightDispersion,
  artistWeightSoftBalance: DEFAULT_WEIGHT_DISTRIBUTION.softBalance,
  customTagWeightMin: 0.2,
  customTagWeightMax: 1.2,
  randomCustomTagMinCount: 1,
  randomCustomTagMaxCount: 3,
  franchiseMinCount: 0,
  franchiseMaxCount: 2,
  franchiseWeightMin: 0.15,
  franchiseWeightMax: 0.8,
} as const;
const ARTIST_STYLE_CATALOG_PAGE_SIZE = 120;
const ARTIST_STYLE_SCOPE_BY_CATEGORY: Record<string, ArtistStyleCatalogScope> = {
  all: "all",
  quality: "quality",
  render3d: "render3d",
  medium: "medium",
  lighting: "lighting",
  color: "color",
  texture: "texture",
  stylization: "stylization",
  "danbooru-style": "style",
  copyright: "copyright",
};

type ArtistStylePreviewPopover = {
  tag: string;
  meaning: string;
  left: number;
  top: number;
  status: "loading" | "ready" | "empty";
  result?: ArtistStylePreviewResult;
};
let sessionCache: RandomSession | null = null;

const CUSTOM_TAG_TEXT = {
  "zh-CN": {
    title: "手动 Tag",
    hint: "逗号或换行分隔。“每串必加”保留手写权重；“随机加入”会覆盖手写权重。没写权重的 Tag 都从下方区间抽取。",
    placeholder: "例如：anime coloring, watercolor (medium), official style",
    range: "Tag 权重区间", library: "画风 Tag 库", libraryHint: "仅保留画风、媒介、渲染、光色与画质；动作、背景、特效、情绪不混入画师串。面板默认折叠。",
    selected: "已选 {count} 个", available: "本地按需载入", search: "搜索 Tag、中文含义或作品名", all: "全部画风 / 动漫游戏", clear: "清空全部",
    noResults: "没有匹配项；完整库需要先在设置中安装 Danbooru 标签数据。", styleTags: "Danbooru 画风模仿", copyright: "动漫 / 游戏 / 漫画作品", always: "每串必加", random: "随机加入", selectedTitle: "已选 Tag 与加入方式", randomRange: "每串随机抽取数量", loadMore: "载入更多", loading: "正在读取本地 Tag 库…", sourceCatalog: "完整本地数据库", sourceBilingual: "中英离线库", sourceNone: "未安装本地数据库", collapse: "折叠画风 Tag 库",
  },
  "zh-TW": {
    title: "手動 Tag", hint: "以逗號或換行分隔。「每串必加」保留手寫權重；「隨機加入」會覆蓋手寫權重。未指定權重的 Tag 皆從下方範圍抽取。", placeholder: "例如：anime coloring, watercolor (medium), official style",
    range: "Tag 權重範圍", library: "畫風 Tag 庫", libraryHint: "只保留畫風、媒材、渲染、光色與畫質；不混入動作、背景、特效或情緒。面板預設收合。", selected: "已選 {count} 個", available: "本機按需載入", search: "搜尋 Tag、中文意思或作品名", all: "全部畫風 / 動漫遊戲", clear: "全部清除", noResults: "找不到結果；完整資料庫需先在設定安裝 Danbooru 標籤資料。", styleTags: "Danbooru 畫風模仿", copyright: "動畫／遊戲／漫畫作品", always: "每串必加", random: "隨機加入", selectedTitle: "已選 Tag 與加入方式", randomRange: "每串隨機抽取數量", loadMore: "載入更多", loading: "正在讀取本機 Tag 庫…", sourceCatalog: "完整本機資料庫", sourceBilingual: "中英離線庫", sourceNone: "未安裝本機資料庫", collapse: "收合畫風 Tag 庫",
  },
  "en-US": {
    title: "Manual Tags", hint: "Separate with commas or new lines. Always keeps a weight you enter. Random replaces it. Tags without a weight draw from the range below in either mode.", placeholder: "Example: anime coloring, watercolor (medium), official style",
    range: "Tag weight range", library: "Visual-style Tag library", libraryHint: "Only visual style, medium, rendering, lighting/color, and quality are included—never action, background, effects, or emotion. Collapsed by default.", selected: "{count} selected", available: "Loaded locally on demand", search: "Search Tags, meanings, anime, or games", all: "All styles / franchises", clear: "Clear all", noResults: "No matches. Install the Danbooru tag data in Settings for the complete catalog.", styleTags: "Danbooru style parodies", copyright: "Anime / game / manga sources", always: "Always", random: "Random", selectedTitle: "Selected Tags and inclusion mode", randomRange: "Random Tags per string", loadMore: "Load more", loading: "Reading the local Tag catalog…", sourceCatalog: "Full local database", sourceBilingual: "Bilingual offline catalog", sourceNone: "Local catalog not installed", collapse: "Collapse style Tag library",
  },
  "ja-JP": {
    title: "手動 Tag", hint: "カンマまたは改行で区切ります。「毎回追加」は指定ウェイトを保持し、「ランダム」は上書きします。未指定のウェイトはどちらも下の範囲から抽選します。", placeholder: "例：anime coloring, watercolor (medium), official style",
    range: "Tag ウェイト範囲", library: "画風 Tag ライブラリ", libraryHint: "画風・画材・レンダリング・光色・品質のみ。動作、背景、効果、感情は混在させません。初期状態は折りたたみです。", selected: "{count} 個選択", available: "ローカルから必要時に読込", search: "Tag・意味・作品名を検索", all: "全画風 / アニメ・ゲーム", clear: "すべて解除", noResults: "一致なし。完全な一覧は設定から Danbooru Tag データを導入してください。", styleTags: "Danbooru 画風模倣", copyright: "アニメ／ゲーム作品", always: "毎回追加", random: "ランダム", selectedTitle: "選択 Tag と追加方式", randomRange: "各画家列のランダム数", loadMore: "さらに読込", loading: "ローカル Tag を読込中…", sourceCatalog: "完全ローカルDB", sourceBilingual: "日中オフラインDB", sourceNone: "ローカルDB未導入", collapse: "画風 Tag を折りたたむ",
  },
  "ko-KR": {
    title: "수동 Tag", hint: "쉼표나 줄바꿈으로 구분합니다. 항상 추가는 입력한 가중치를 유지하고 무작위는 덮어씁니다. 가중치를 입력하지 않으면 두 모드 모두 아래 범위에서 뽑습니다.", placeholder: "예: anime coloring, watercolor (medium), official style",
    range: "Tag 가중치 범위", library: "화풍 Tag 라이브러리", libraryHint: "화풍·매체·렌더링·빛/색·품질만 포함하며 동작, 배경, 효과, 감정은 섞지 않습니다. 기본은 접힌 상태입니다.", selected: "{count}개 선택", available: "로컬에서 필요할 때 불러오기", search: "Tag, 의미, 작품명 검색", all: "전체 화풍 / 애니·게임", clear: "모두 지우기", noResults: "검색 결과가 없습니다. 설정에서 Danbooru Tag 데이터를 설치하면 전체 목록을 사용할 수 있습니다.", styleTags: "Danbooru 화풍 모방", copyright: "애니 / 게임 작품", always: "항상", random: "무작위", selectedTitle: "선택 Tag 및 추가 방식", randomRange: "문자열당 무작위 Tag 수", loadMore: "더 불러오기", loading: "로컬 Tag 목록을 읽는 중…", sourceCatalog: "전체 로컬 DB", sourceBilingual: "중영 오프라인 DB", sourceNone: "로컬 DB 미설치", collapse: "화풍 Tag 접기",
  },
} satisfies Record<AppLanguage, Record<string, string>>;

const STYLE_PREVIEW_TEXT = {
  "zh-CN": { title: "Danbooru 参考图", loading: "正在载入参考图…", empty: "这个画风 Tag 暂无可用参考图" },
  "zh-TW": { title: "Danbooru 參考圖", loading: "正在載入參考圖…", empty: "這個畫風 Tag 暫無可用參考圖" },
  "en-US": { title: "Danbooru reference", loading: "Loading a reference image…", empty: "No reference image is available for this style Tag" },
  "ja-JP": { title: "Danbooru 参考画像", loading: "参考画像を読込中…", empty: "この画風 Tag の参考画像はありません" },
  "ko-KR": { title: "Danbooru 참고 이미지", loading: "참고 이미지를 불러오는 중…", empty: "이 화풍 Tag에 사용할 참고 이미지가 없습니다" },
} satisfies Record<AppLanguage, { title: string; loading: string; empty: string }>;

const RANDOM_RESET_TEXT = {
  "zh-CN": { label: "恢复抽卡默认", hint: "V5 默认：画师与画风 Tag 权重 0.2～1.2；随机 Tag 每串 1～3 个。", done: "已恢复 V5 抽卡默认；提示词、收藏与生成参数未清除。" },
  "zh-TW": { label: "恢復抽卡預設", hint: "V5 預設：畫師與畫風 Tag 權重 0.2～1.2；每串隨機 1～3 個。", done: "已恢復 V5 抽卡預設；提示詞、收藏與生成參數未清除。" },
  "en-US": { label: "Restore draw defaults", hint: "V5 defaults: artist/style weights 0.2–1.2 and 1–3 random Tags per string.", done: "V5 draw defaults restored; prompts, favorites, and generation settings were kept." },
  "ja-JP": { label: "抽選設定を初期化", hint: "V5 初期値：画家／画風 Tag 0.2～1.2、ランダム Tag は各列 1～3 個。", done: "V5 初期値へ戻しました。プロンプト・お気に入り・生成設定は維持されます。" },
  "ko-KR": { label: "뽑기 기본값 복원", hint: "V5 기본값: 작가/화풍 Tag 0.2～1.2, 문자열당 무작위 Tag 1～3개.", done: "V5 기본값을 복원했습니다. 프롬프트·즐겨찾기·생성 설정은 유지됩니다." },
} satisfies Record<AppLanguage, { label: string; hint: string; done: string }>;

const RANDOM_SIZE_PRESETS = [
  { width: 832, height: 1216 },
  { width: 1024, height: 1024 },
  { width: 1216, height: 832 },
  { width: 1024, height: 1536 },
  { width: 1536, height: 1024 },
  { width: 1472, height: 1472 },
] as const;

const TEXT = {
  "zh-CN": { title: "随机画师串抽卡", subtitle: "每次抽卡重新组合画师、权重和可选风格词；内容与生成参数保持不变，Seed 可按组随机或全批固定。", back: "返回画风实验室", pool: "热门画师候选库", poolSize: "按热度载入前 N 名", load: "载入", ready: "当前候选库共 {count} 名画师", loading: "正在读取热门画师…", refresh: "刷新排行", hint: "画师 Tag 来源：Danbooru", base: "固定内容提示词", auxiliary: "固定附加词（每次都保留）", mutate: "抽卡时额外加入随机风格词", mutateHint: "开启后，每组使用同一画师串、提示词、Seed 和参数生成 A/B 两张：A 不加风格词，B 从画风、媒介/笔触、色彩与光影中抽取 2～6 个带 0.3～1.5 权重的词。", count: "本批画师串数量", range: "每串画师数量（最多 20 名）", min: "最少", max: "最多", seed: "固定 NovelAI Seed", draw: "重新抽卡", preview: "本批抽卡预览", previewHint: "开启随机风格词时，每组生成 A/B 两张对照图；重新抽卡会清除上一批未收藏的临时图片。", generate: "生成这一批", stop: "停止任务", refine: "根据喜欢项再抽卡", needPool: "画师池尚未载入。", needPrompt: "请填写固定内容提示词。", needLikes: "请先收藏至少一个喜欢项。", running: "正在生成 {done}/{total}", complete: "本批已完成；未收藏图片会在下一次抽卡时自动清理。", pending: "等待", generating: "生成中", done: "已完成", failed: "失败", like: "收藏到喜欢", saved: "已收藏", saving: "保存中…", retry: "重试", apply: "应用到生成", copy: "复制", copied: "已复制画师串。", applied: "已应用到生成页。", empty: "画师池加载后即可抽卡。", unlimited: "输入画师串组数；开启随机风格词时，实际图片数为两倍。", mutation: "本次风格/光影变异词", favorites: "喜欢的画风", favoritesHint: "A、B 可分别收藏；收藏 B 后，开启风格词的偏好抽卡也会参考其风格词与权重。", remove: "移除收藏", removed: "已移除收藏和本地图片。", categories: "艺术风格|媒介/笔触|色彩|光影", variantPlain: "A｜仅画师串", variantMutated: "B｜画师串＋随机风格词", copyArtists: "复制画师串", copyFull: "复制完整提示词", copiedArtists: "已复制画师串。", copiedFull: "已复制完整提示词。", pairSummary: "{pairs} 组 · {images} 张", artistWeight: "画师权重区间", franchise: "加入游戏 / 动漫系列风格 Tag", franchiseHint: "从当前热门的 Danbooru 作品系列标签中随机抽取；它可能影响角色或题材，不只是画风。", franchiseRange: "系列风格 Tag 数量", franchiseWeight: "系列风格 Tag 权重", seedMode: "NovelAI Seed 模式", seedRandom: "每组随机", seedFixed: "固定 Seed", randomFixedSeed: "随机一个固定 Seed", franchiseTerms: "本次游戏 / 动漫系列 Tag", allModels: "全部模型", modelGroup: "生成模型", previewImage: "双击预览大图" },
  "zh-TW": { title: "隨機畫師串抽卡", subtitle: "每次抽卡重新組合畫師、權重與可選風格詞；內容與生成參數保持不變，Seed 可按組隨機或全批固定。", back: "返回畫風實驗室", pool: "熱門畫師候選庫", poolSize: "依熱度載入前 N 名", load: "載入", ready: "目前候選庫共 {count} 名畫師", loading: "正在讀取熱門畫師…", refresh: "更新排行", hint: "畫師 Tag 來源：Danbooru", base: "固定內容提示詞", auxiliary: "固定附加詞（每次保留）", mutate: "抽卡時額外加入隨機風格詞", mutateHint: "開啟後，每組以相同畫師串、提示詞、Seed 與參數生成 A/B 兩張：A 不加風格詞，B 抽取 2～6 個帶 0.3～1.5 權重的畫風詞。", count: "本批畫師串組數", range: "每串畫師數量（最多 20 名）", min: "最少", max: "最多", seed: "固定 NovelAI Seed", draw: "重新抽卡", preview: "本批抽卡預覽", previewHint: "開啟隨機風格詞時每組生成 A/B 兩張；重新抽卡會清除未收藏暫存圖。", generate: "生成這一批", stop: "停止任務", refine: "依喜歡項再抽卡", needPool: "畫師池尚未載入。", needPrompt: "請填寫固定內容提示詞。", needLikes: "請先收藏至少一項。", running: "正在生成 {done}/{total}", complete: "本批已完成；未收藏圖片會於下次抽卡清理。", pending: "等待", generating: "生成中", done: "已完成", failed: "失敗", like: "收藏到喜歡", saved: "已收藏", saving: "儲存中…", retry: "重試", apply: "套用到生成", copy: "複製", copied: "已複製畫師串。", applied: "已套用到生成頁。", empty: "畫師池載入後即可抽卡。", unlimited: "輸入畫師串組數；開啟隨機風格詞時實際圖片數為兩倍。", mutation: "本次風格/光影變異詞", favorites: "喜歡的畫風", favoritesHint: "A、B 可分別收藏；收藏 B 後，偏好抽卡也會參考其風格詞與權重。", remove: "移除收藏", removed: "已移除收藏與本機圖片。", categories: "藝術風格|媒介/筆觸|色彩|光影", variantPlain: "A｜僅畫師串", variantMutated: "B｜畫師串＋隨機風格詞", copyArtists: "複製畫師串", copyFull: "複製完整提示詞", copiedArtists: "已複製畫師串。", copiedFull: "已複製完整提示詞。", pairSummary: "{pairs} 組 · {images} 張", artistWeight: "畫師權重區間", franchise: "加入遊戲 / 動漫系列風格 Tag", franchiseHint: "從目前熱門的 Danbooru 作品系列標籤隨機抽取；可能影響角色或題材，不只影響畫風。", franchiseRange: "系列風格 Tag 數量", franchiseWeight: "系列風格 Tag 權重", seedMode: "NovelAI Seed 模式", seedRandom: "每組隨機", seedFixed: "固定 Seed", randomFixedSeed: "隨機一個固定 Seed", franchiseTerms: "本次遊戲 / 動漫系列 Tag", allModels: "全部模型", modelGroup: "生成模型", previewImage: "雙擊預覽大圖" },
  "en-US": { title: "Random Artist-string Gacha", subtitle: "Every draw rerolls artists, weights, and optional style terms while content and generation settings stay fixed; the seed can be random per group or fixed for the whole batch.", back: "Back to Artist Lab", pool: "Popular artist pool", poolSize: "Load top N by popularity", load: "Load", ready: "{count} artists in the current pool", loading: "Loading popular artists…", refresh: "Refresh ranking", hint: "Artist tag source: Danbooru", base: "Fixed content prompt", auxiliary: "Fixed extra terms (always kept)", mutate: "Add random style terms during the draw", mutateHint: "When enabled, each group creates a fair A/B pair with the same artist string, prompt, seed, and settings: A has no random style terms; B adds 2–6 terms weighted 0.3–1.5.", count: "Artist-string groups in this batch", range: "Artists per string (maximum 20)", min: "Minimum", max: "Maximum", seed: "Fixed NovelAI seed", draw: "Draw again", preview: "Current draw", previewHint: "Style mode creates two A/B images per group. Starting a new draw clears unliked temporary images.", generate: "Generate this batch", stop: "Stop", refine: "Draw from favorites", needPool: "The artist pool is not ready.", needPrompt: "Enter a fixed content prompt.", needLikes: "Save at least one favorite first.", running: "Generating {done}/{total}", complete: "Batch complete. Unliked images will be cleared by the next draw.", pending: "Pending", generating: "Generating", done: "Complete", failed: "Failed", like: "Save favorite", saved: "Saved", saving: "Saving…", retry: "Retry", apply: "Apply to Generate", copy: "Copy", copied: "Artist string copied.", applied: "Applied to Generate.", empty: "Draws appear after the pool loads.", unlimited: "Enter the number of artist-string groups. Style mode generates twice as many images.", mutation: "Style / lighting terms in this draw", favorites: "Favorite styles", favoritesHint: "A and B can be saved independently. Favorite B terms and weights can guide later style-enabled draws.", remove: "Remove favorite", removed: "Favorite and local image removed.", categories: "Art style|Medium / brushwork|Color|Lighting", variantPlain: "A | Artist string only", variantMutated: "B | Artist string + random styles", copyArtists: "Copy artist string", copyFull: "Copy full prompt", copiedArtists: "Artist string copied.", copiedFull: "Full prompt copied.", pairSummary: "{pairs} groups · {images} images", artistWeight: "Artist weight range", franchise: "Add game / anime franchise style tags", franchiseHint: "Draws from current high-volume Danbooru copyright tags. These can affect characters or subject matter as well as style.", franchiseRange: "Franchise tag count", franchiseWeight: "Franchise tag weight", seedMode: "NovelAI Seed mode", seedRandom: "Random per group", seedFixed: "Fixed Seed", randomFixedSeed: "Randomize a fixed Seed", franchiseTerms: "Game / anime franchise tags in this draw", allModels: "All models", modelGroup: "Generation model", previewImage: "Double-click to preview" },
  "ja-JP": { title: "ランダム画家タグ抽選", subtitle: "抽選ごとに画家・重み・任意の画風語を再構成し、内容と生成設定は維持します。Seed は組ごとのランダムまたはバッチ全体の固定を選べます。", back: "画風ラボへ戻る", pool: "人気画家候補", poolSize: "人気順の上位 N 名", load: "読込", ready: "現在の候補は全 {count} 名", loading: "人気画家を読込中…", refresh: "順位を更新", hint: "画家 Tag の出典：Danbooru", base: "固定内容プロンプト", auxiliary: "固定追加語（常に保持）", mutate: "抽選時に画風語を追加", mutateHint: "有効時は同じ画家列・プロンプト・Seed・設定で A/B を生成します。A は画風語なし、B は 0.3～1.5 重みの画風語を 2～6 個追加します。", count: "このバッチの画家列グループ数", range: "1組の画家数（最大20名）", min: "最小", max: "最大", seed: "固定 NovelAI Seed", draw: "再抽選", preview: "現在の抽選", previewHint: "画風語を有効にすると1組につき A/B の2枚を生成します。再抽選時に未保存画像を消去します。", generate: "このバッチを生成", stop: "停止", refine: "お気に入りから抽選", needPool: "画家候補が未準備です。", needPrompt: "固定内容を入力してください。", needLikes: "先に1件以上保存してください。", running: "生成中 {done}/{total}", complete: "完了。未保存画像は次回抽選時に消去されます。", pending: "待機", generating: "生成中", done: "完了", failed: "失敗", like: "お気に入り保存", saved: "保存済み", saving: "保存中…", retry: "再試行", apply: "生成へ適用", copy: "コピー", copied: "コピーしました。", applied: "生成へ適用しました。", empty: "候補読込後に抽選できます。", unlimited: "画家列の組数を入力します。画風語モードでは画像数が2倍になります。", mutation: "今回の画風・光変異語", favorites: "お気に入り画風", favoritesHint: "A/B は個別保存できます。B の画風語と重みは次の画風語抽選にも反映できます。", remove: "お気に入り削除", removed: "お気に入りと画像を削除しました。", categories: "画風|画材・筆致|色彩|光", variantPlain: "A｜画家列のみ", variantMutated: "B｜画家列＋ランダム画風語", copyArtists: "画家列をコピー", copyFull: "完全プロンプトをコピー", copiedArtists: "画家列をコピーしました。", copiedFull: "完全プロンプトをコピーしました。", pairSummary: "{pairs} 組 · {images} 枚", artistWeight: "画家の重み範囲", franchise: "ゲーム / アニメ作品の画風 Tag を追加", franchiseHint: "人気の Danbooru 作品タグから抽選します。画風だけでなくキャラクターや題材にも影響する場合があります。", franchiseRange: "作品 Tag 数", franchiseWeight: "作品 Tag の重み", seedMode: "NovelAI Seed モード", seedRandom: "グループごとにランダム", seedFixed: "Seed 固定", randomFixedSeed: "固定 Seed をランダム生成", franchiseTerms: "今回のゲーム / アニメ作品 Tag", allModels: "すべてのモデル", modelGroup: "生成モデル", previewImage: "ダブルクリックで拡大" },
  "ko-KR": { title: "무작위 작가 조합 뽑기", subtitle: "매번 작가·가중치·선택적 화풍 용어를 다시 뽑고 내용과 생성 설정은 유지합니다. Seed는 그룹별 무작위 또는 전체 배치 고정을 선택할 수 있습니다.", back: "화풍 실험실로", pool: "인기 작가 후보", poolSize: "인기순 상위 N명", load: "불러오기", ready: "현재 후보 풀 총 {count}명", loading: "인기 작가 로딩 중…", refresh: "순위 새로고침", hint: "작가 Tag 출처: Danbooru", base: "고정 내용 프롬프트", auxiliary: "고정 추가 용어 (항상 유지)", mutate: "뽑을 때 무작위 화풍 용어 추가", mutateHint: "켜면 동일한 작가 문자열·프롬프트·Seed·설정으로 A/B를 생성합니다. A는 화풍 용어가 없고 B는 0.3～1.5 가중치의 용어 2～6개를 추가합니다.", count: "이번 배치 작가 문자열 그룹 수", range: "조합당 작가 수 (최대 20명)", min: "최소", max: "최대", seed: "고정 NovelAI Seed", draw: "다시 뽑기", preview: "현재 뽑기", previewHint: "화풍 용어를 켜면 그룹마다 A/B 두 장을 생성합니다. 다시 뽑으면 저장하지 않은 임시 이미지를 삭제합니다.", generate: "이 배치 생성", stop: "중지", refine: "즐겨찾기 기반 뽑기", needPool: "작가 풀이 준비되지 않았습니다.", needPrompt: "고정 프롬프트를 입력하세요.", needLikes: "먼저 하나 이상 저장하세요.", running: "생성 중 {done}/{total}", complete: "완료. 저장하지 않은 이미지는 다음 뽑기 때 삭제됩니다.", pending: "대기", generating: "생성 중", done: "완료", failed: "실패", like: "즐겨찾기 저장", saved: "저장됨", saving: "저장 중…", retry: "재시도", apply: "생성에 적용", copy: "복사", copied: "복사했습니다.", applied: "생성 화면에 적용했습니다.", empty: "풀 로드 후 뽑을 수 있습니다.", unlimited: "작가 문자열 그룹 수를 입력합니다. 화풍 용어 모드에서는 이미지 수가 두 배입니다.", mutation: "이번 화풍/조명 변이 용어", favorites: "좋아하는 화풍", favoritesHint: "A/B를 각각 저장할 수 있습니다. B의 화풍 용어와 가중치는 이후 화풍 추첨에도 반영됩니다.", remove: "즐겨찾기 제거", removed: "즐겨찾기와 로컬 이미지를 삭제했습니다.", categories: "화풍|매체/붓질|색상|조명", variantPlain: "A｜작가 문자열만", variantMutated: "B｜작가 문자열＋무작위 화풍", copyArtists: "작가 문자열 복사", copyFull: "전체 프롬프트 복사", copiedArtists: "작가 문자열을 복사했습니다.", copiedFull: "전체 프롬프트를 복사했습니다.", pairSummary: "{pairs} 그룹 · {images}장", artistWeight: "작가 가중치 범위", franchise: "게임 / 애니메이션 작품 화풍 Tag 추가", franchiseHint: "인기 Danbooru 작품 태그에서 추첨합니다. 화풍뿐 아니라 캐릭터나 소재에도 영향을 줄 수 있습니다.", franchiseRange: "작품 Tag 수", franchiseWeight: "작품 Tag 가중치", seedMode: "NovelAI Seed 모드", seedRandom: "그룹별 무작위", seedFixed: "Seed 고정", randomFixedSeed: "고정 Seed 무작위 생성", franchiseTerms: "이번 게임 / 애니메이션 작품 Tag", allModels: "모든 모델", modelGroup: "생성 모델", previewImage: "더블 클릭하여 미리보기" },
} satisfies Record<AppLanguage, Record<string, string>>;

const PARAM_TEXT = {
  "zh-CN": {
    title: "NovelAI 生成参数",
    hint: "默认使用软件初始参数；此处修改只用于抽卡，A/B 对照使用完全相同的参数。可随时同步生成页或恢复初始值。",
    sync: "从生成页同步",
    reset: "恢复初始参数",
    model: "模型",
    size: "图片尺寸",
    sizeValues: "竖图|方图|横图|高竖图|宽横图|大方图",
    width: "宽度",
    height: "高度",
    negative: "负面提示词",
    steps: "步数",
    cfg: "CFG Scale",
    rescale: "CFG Rescale",
    sampler: "采样器",
    noise: "噪声计划",
    uc: "负面预设",
    ucValues: "强负面|轻负面|人物优先|无",
    quality: "质量词",
    variety: "Variety+",
    smea: "SMEA",
    smeaDyn: "SMEA Dyn",
  },
  "zh-TW": {
    title: "NovelAI 生成參數",
    hint: "預設使用軟體初始參數；此處修改只用於抽卡，A/B 對照使用完全相同的參數。",
    sync: "從生成頁同步",
    reset: "恢復初始參數",
    model: "模型",
    size: "圖片尺寸",
    sizeValues: "直式|方形|橫式|高直式|寬橫式|大方形",
    width: "寬度",
    height: "高度",
    negative: "負面提示詞",
    steps: "步數",
    cfg: "CFG Scale",
    rescale: "CFG Rescale",
    sampler: "採樣器",
    noise: "噪聲計畫",
    uc: "負面預設",
    ucValues: "強負面|輕負面|人物優先|無",
    quality: "品質詞",
    variety: "Variety+",
    smea: "SMEA",
    smeaDyn: "SMEA Dyn",
  },
  "en-US": {
    title: "NovelAI generation settings",
    hint: "Uses the app defaults initially. Changes affect only gacha and each A/B pair uses identical settings.",
    sync: "Sync from Generate",
    reset: "Restore defaults",
    model: "Model",
    size: "Image size",
    sizeValues: "Portrait|Square|Landscape|Tall portrait|Wide landscape|Large square",
    width: "Width",
    height: "Height",
    negative: "Negative prompt",
    steps: "Steps",
    cfg: "CFG Scale",
    rescale: "CFG Rescale",
    sampler: "Sampler",
    noise: "Noise schedule",
    uc: "UC preset",
    ucValues: "Heavy|Light|Human Focus|None",
    quality: "Quality tags",
    variety: "Variety+",
    smea: "SMEA",
    smeaDyn: "SMEA Dyn",
  },
  "ja-JP": {
    title: "NovelAI 生成設定",
    hint: "初期値はアプリ既定設定です。ここでの変更は抽選だけに使われ、A/B は同じ設定で比較されます。",
    sync: "生成画面から同期",
    reset: "初期設定に戻す",
    model: "モデル",
    size: "画像サイズ",
    sizeValues: "縦長|正方形|横長|高い縦長|広い横長|大正方形",
    width: "幅",
    height: "高さ",
    negative: "ネガティブプロンプト",
    steps: "ステップ",
    cfg: "CFG Scale",
    rescale: "CFG Rescale",
    sampler: "サンプラー",
    noise: "ノイズスケジュール",
    uc: "UC プリセット",
    ucValues: "強|弱|人物優先|なし",
    quality: "品質タグ",
    variety: "Variety+",
    smea: "SMEA",
    smeaDyn: "SMEA Dyn",
  },
  "ko-KR": {
    title: "NovelAI 생성 설정",
    hint: "초기값은 앱 기본 설정입니다. 여기의 변경은 뽑기에만 적용되며 A/B는 동일한 설정을 사용합니다.",
    sync: "생성 화면에서 동기화",
    reset: "초기값 복원",
    model: "모델",
    size: "이미지 크기",
    sizeValues: "세로|정사각|가로|긴 세로|넓은 가로|큰 정사각",
    width: "너비",
    height: "높이",
    negative: "네거티브 프롬프트",
    steps: "스텝",
    cfg: "CFG Scale",
    rescale: "CFG Rescale",
    sampler: "샘플러",
    noise: "노이즈 스케줄",
    uc: "UC 프리셋",
    ucValues: "강함|약함|인물 우선|없음",
    quality: "품질 태그",
    variety: "Variety+",
    smea: "SMEA",
    smeaDyn: "SMEA Dyn",
  },
} satisfies Record<AppLanguage, Record<string, string>>;

const TUNE_TEXT = {
  "zh-CN": {
    title: "已有画师串权重微调",
    hint: "保持画师名单和顺序不变，只在原权重上下随机浮动。无权重标签按 1.0 处理。",
    input: "粘贴画师串",
    count: "候选组数",
    variation: "权重浮动（±%）",
    generate: "生成权重微调候选",
    noArtists: "没有识别到 artist: 画师标签。",
    copied: "已复制 ✓",
  },
  "zh-TW": {
    title: "既有畫師串權重微調",
    hint: "保持畫師名單與順序不變，只在原權重上下隨機浮動。無權重標籤按 1.0 處理。",
    input: "貼上畫師串",
    count: "候選組數",
    variation: "權重浮動（±%）",
    generate: "生成權重微調候選",
    noArtists: "未識別到 artist: 畫師標籤。",
    copied: "已複製 ✓",
  },
  "en-US": {
    title: "Fine-tune an existing artist string",
    hint: "Keep artist names and order fixed while varying only their weights around the originals. Unweighted tags use 1.0.",
    input: "Paste artist string",
    count: "Candidate groups",
    variation: "Weight variation (±%)",
    generate: "Generate weight-tuned candidates",
    noArtists: "No artist: tags were recognized.",
    copied: "Copied ✓",
  },
  "ja-JP": {
    title: "既存の画家列の重みを微調整",
    hint: "画家名と順序を固定し、元の重みだけを上下に変化させます。重みなしは 1.0 とします。",
    input: "画家列を貼り付け",
    count: "候補グループ数",
    variation: "重み変動（±%）",
    generate: "重み候補を生成",
    noArtists: "artist: 画家タグを認識できませんでした。",
    copied: "コピー済み ✓",
  },
  "ko-KR": {
    title: "기존 작가 문자열 가중치 미세 조정",
    hint: "작가 목록과 순서는 유지하고 원래 가중치만 위아래로 변경합니다. 가중치가 없으면 1.0입니다.",
    input: "작가 문자열 붙여넣기",
    count: "후보 그룹 수",
    variation: "가중치 변동 (±%)",
    generate: "가중치 후보 생성",
    noArtists: "artist: 작가 태그를 인식하지 못했습니다.",
    copied: "복사됨 ✓",
  },
} satisfies Record<AppLanguage, Record<string, string>>;

function freshSeed(): number {
  const values = new Uint32Array(1);
  globalThis.crypto?.getRandomValues?.(values);
  return values[0] || ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
}

function freshNaiSeed(): number {
  return freshSeed() % 2_147_483_647 || 1;
}

function positiveInteger(value: unknown, fallback = 1): number {
  const number = Math.floor(Number(value));
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

function clampRecipeWeight(value: unknown, fallback: number): number {
  const numeric = Number(value);
  return Math.round(Math.max(0.1, Math.min(10, Number.isFinite(numeric) ? numeric : fallback)) * 100) / 100;
}

function clampDispersion(value: unknown, fallback = 0.4): number {
  const numeric = Number(value);
  return Math.round(Math.max(0, Math.min(1, Number.isFinite(numeric) ? numeric : fallback)) * 100) / 100;
}

function clampRecipeCount(value: unknown, fallback: number, minimum = 0): number {
  const numeric = Number(value);
  return Math.max(minimum, Math.min(20, Math.floor(Number.isFinite(numeric) ? numeric : fallback)));
}


type NumericDraftInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: number;
  onCommit: (value: number) => void;
  normalize?: (value: number) => number;
};

/** Preserve temporary empty/partial numeric text and validate on blur/Enter. */
function NumericDraftInput({ value, onCommit, normalize, min, max, ...props }: NumericDraftInputProps) {
  const [draft, setDraft] = useState(String(value));
  const cancelBlurRef = useRef(false);

  useEffect(() => setDraft(String(value)), [value]);

  const commit = () => {
    if (cancelBlurRef.current) {
      cancelBlurRef.current = false;
      setDraft(String(value));
      return;
    }
    const parsed = Number(draft);
    let next = Number.isFinite(parsed) ? parsed : value;
    if (typeof min === "number") next = Math.max(min, next);
    if (typeof max === "number") next = Math.min(max, next);
    next = normalize ? normalize(next) : next;
    onCommit(next);
    setDraft(String(next));
  };

  return <input
    {...props}
    type="number"
    value={draft}
    min={min}
    max={max}
    onChange={(event) => setDraft(event.target.value)}
    onBlur={commit}
    onKeyDown={(event) => {
      if (event.key === "Enter") event.currentTarget.blur();
      else if (event.key === "Escape") {
        cancelBlurRef.current = true;
        setDraft(String(value));
        event.currentTarget.blur();
      }
      props.onKeyDown?.(event);
    }}
  />;
}

export function normalizeGenerationParams(
  value: Partial<GenerateParams> | undefined,
  inherited: GenerateParams,
): GenerateParams {
  const dimensions = fitNAIImageSize(
    value?.width ?? inherited.width,
    value?.height ?? inherited.height,
    inherited,
  );
  return {
    // Random gacha is not the 4.5-only target-iteration workflow. Preserve
    // saved/synced model choices and normalize model-specific quality flags.
    ...normalizeGenerateParams({ ...inherited, ...(value ?? {}) }),
    positivePrompt: "",
    stylePrompt: "",
    width: dimensions.width,
    height: dimensions.height,
    steps: Math.max(1, Math.min(50, positiveInteger(value?.steps ?? inherited.steps, 28))),
    cfgScale: Math.max(1, Math.min(10, Number(value?.cfgScale ?? inherited.cfgScale) || 6)),
    cfgRescale: Math.max(0, Math.min(1, Number(value?.cfgRescale ?? inherited.cfgRescale) || 0)),
  };
}

function restore(inherited: GenerateParams): RandomSession {
  if (sessionCache) return sessionCache;
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    const legacy = LEGACY_STORAGE_KEYS.map((key) => localStorage.getItem(key)).find(Boolean) ?? null;
    const migratingToV5Weights = current == null && legacy != null;
    const raw = JSON.parse(current ?? legacy ?? "null") as (Partial<RandomSession> & { artistCount?: number }) | null;
    let fixed: {count?:number;mode?:string;seed?:number}|null=null;
    try {fixed=JSON.parse(localStorage.getItem(CATALOG_SELECTION_KEY)??"null");} catch { /* Preserve the existing session if the small preference record is damaged. */ }
    const savedPoolSeed=fixed?.seed??raw?.poolSeed;
    const legacyArtistCount = clampRecipeCount(raw?.artistCount, 5, 1);
    sessionCache = {
      customArtists: typeof raw?.customArtists === "string" ? raw.customArtists : "",
      useCustomArtists: raw?.useCustomArtists === true,
      poolSize: normalizeArtistPoolCount(fixed?.count??raw?.poolSize),
      poolMode: (fixed?.mode??raw?.poolMode) === "ranked" ? "ranked" : "random",
      poolSeed: Number.isSafeInteger(savedPoolSeed) ? Number(savedPoolSeed) >>> 0 : freshSeed(),
      basePrompt: typeof raw?.basePrompt === "string" ? raw.basePrompt : inherited.positivePrompt,
      auxiliaryPrompt: typeof raw?.auxiliaryPrompt === "string" ? raw.auxiliaryPrompt : "",
      count: positiveInteger(raw?.count, 8),
      artistMinCount: clampRecipeCount(raw?.artistMinCount, raw?.artistCount == null ? 3 : legacyArtistCount, 1),
      artistMaxCount: clampRecipeCount(raw?.artistMaxCount, raw?.artistCount == null ? 7 : legacyArtistCount, 1),
      artistWeightMin: clampRecipeWeight(migratingToV5Weights ? undefined : raw?.artistWeightMin, RANDOM_V5_DEFAULTS.artistWeightMin),
      artistWeightMax: clampRecipeWeight(migratingToV5Weights ? undefined : raw?.artistWeightMax, RANDOM_V5_DEFAULTS.artistWeightMax),
      weightControlMode: raw?.weightControlMode === "advanced" ? "advanced" : "novice",
      artistWeightMode: clampRecipeWeight(raw?.artistWeightMode, DEFAULT_WEIGHT_DISTRIBUTION.mode),
      artistWeightLeftDispersion: clampDispersion(raw?.artistWeightLeftDispersion, DEFAULT_WEIGHT_DISTRIBUTION.leftDispersion),
      artistWeightRightDispersion: clampDispersion(raw?.artistWeightRightDispersion, DEFAULT_WEIGHT_DISTRIBUTION.rightDispersion),
      artistWeightSoftBalance: clampDispersion(raw?.artistWeightSoftBalance, DEFAULT_WEIGHT_DISTRIBUTION.softBalance),
      customTagPool: typeof raw?.customTagPool === "string" ? raw.customTagPool : "",
      customTagModes: raw?.customTagModes && typeof raw.customTagModes === "object"
        ? Object.fromEntries(Object.entries(raw.customTagModes).filter((entry): entry is [string, CustomTagMode] => entry[1] === "always" || entry[1] === "random"))
        : {},
      randomCustomTagMinCount: clampRecipeCount(raw?.randomCustomTagMinCount, 1, 0),
      randomCustomTagMaxCount: clampRecipeCount(raw?.randomCustomTagMaxCount, 3, 0),
      customTagWeightMin: clampRecipeWeight(raw?.customTagWeightMin, RANDOM_V5_DEFAULTS.customTagWeightMin),
      customTagWeightMax: clampRecipeWeight(raw?.customTagWeightMax, RANDOM_V5_DEFAULTS.customTagWeightMax),
      includeFranchiseStyles: raw?.includeFranchiseStyles === true,
      franchiseMinCount: clampRecipeCount(raw?.franchiseMinCount, 0),
      franchiseMaxCount: clampRecipeCount(raw?.franchiseMaxCount, 2),
      franchiseWeightMin: clampRecipeWeight(migratingToV5Weights ? undefined : raw?.franchiseWeightMin, RANDOM_V5_DEFAULTS.franchiseWeightMin),
      franchiseWeightMax: clampRecipeWeight(migratingToV5Weights ? undefined : raw?.franchiseWeightMax, RANDOM_V5_DEFAULTS.franchiseWeightMax),
      seedMode: raw?.seedMode === "random" ? "random" : "fixed",
      seed: Math.min(2_147_483_647, Math.max(1, Math.floor(Number(raw?.seed) || 246813579))),
      drawSeed: positiveInteger(raw?.drawSeed, freshSeed()),
      mutateAuxiliary: raw?.mutateAuxiliary === true,
      biasFavorites: raw?.biasFavorites === true,
      weightTuneInput: typeof raw?.weightTuneInput === "string" ? raw.weightTuneInput : "",
      weightTuneCount: positiveInteger(raw?.weightTuneCount, 8),
      weightVariation: Math.max(0, Math.min(100, Number(raw?.weightVariation) || 20)),
      generationParams: normalizeGenerationParams(raw?.generationParams, DEFAULT_PARAMS),
      results: Array.isArray(raw?.results) ? raw.results : [],
      // Dedicated storage restores favorites from any historical v2-v6
      // session once, then remains authoritative for future removals.
      favorites: loadArtistFavorites("random"),
    };
  } catch {
    sessionCache = { poolSize: 1000, poolMode: "random", poolSeed: freshSeed(), basePrompt: inherited.positivePrompt, auxiliaryPrompt: "", customTagPool: "", customTagModes: {}, count: 8, ...RANDOM_V5_DEFAULTS, includeFranchiseStyles: false, seedMode: "fixed", seed: 246813579, drawSeed: freshSeed(), mutateAuxiliary: false, biasFavorites: false, weightTuneInput: "", weightTuneCount: 8, weightVariation: 20, generationParams: normalizeGenerationParams(undefined, DEFAULT_PARAMS), results: [], favorites: loadArtistFavorites("random") };
  }
  return sessionCache;
}

export default function RandomArtistLab({ onBack }: { onBack: () => void }) {
  const language = useAppStore((state) => state.settings?.language ?? "zh-CN");
  const applyParams = useAppStore((state) => state.applyParams);
  const refreshAccount = useAppStore((state) => state.refreshAccount);
  const refreshHistory = useAppStore((state) => state.refreshHistory);
  const deleteHistory = useAppStore((state) => state.deleteHistory);
  const text = TEXT[language];
  const customTagText = CUSTOM_TAG_TEXT[language];
  const paramText = PARAM_TEXT[language];
  const tuneText = TUNE_TEXT[language];
  const resetText = RANDOM_RESET_TEXT[language];
  const ucLabels = paramText.ucValues.split("|");
  const sizeLabels = paramText.sizeValues.split("|");
  const favoriteFolderLabel = {
    "zh-CN": "收藏夹",
    "zh-TW": "收藏夾",
    "en-US": "Favorites",
    "ja-JP": "お気に入り",
    "ko-KR": "즐겨찾기",
  }[language];
  const [session, setSession] = useState(() => restore(useAppStore.getState().params));
  const [customTagQuery, setCustomTagQuery] = useState("");
  const [customTagCategory, setCustomTagCategory] = useState("all");
  const [weightTuneTagQuery, setWeightTuneTagQuery] = useState("");
  const [weightTuneTagCategory, setWeightTuneTagCategory] = useState("quality");
  const [customTagLibraryOpen, setCustomTagLibraryOpen] = useState(false);
  const [catalogItems, setCatalogItems] = useState<TagSuggestion[]>([]);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [catalogSource, setCatalogSource] = useState<"catalog" | "bilingual" | "none">("none");
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogLoadingMore, setCatalogLoadingMore] = useState(false);
  const [stylePreview, setStylePreview] = useState<ArtistStylePreviewPopover | null>(null);
  const stylePreviewText = STYLE_PREVIEW_TEXT[language];
  const selectedCustomTagValues = useMemo(
    () => parseCustomTagPoolValues(session.customTagPool),
    [session.customTagPool],
  );
  const selectedCustomTags = useMemo(
    () => new Set(selectedCustomTagValues.map((tag) => tag.toLocaleLowerCase())),
    [selectedCustomTagValues],
  );
  const dynamicCatalogScope = ARTIST_STYLE_SCOPE_BY_CATEGORY[customTagCategory] ?? "all";
  const staticCatalogSupplements = useMemo<TagSuggestion[]>(() => {
    const categories = customTagCategory === "all"
      ? RANDOM_CUSTOM_TAG_LIBRARY
      : RANDOM_CUSTOM_TAG_LIBRARY.filter((category) => category.id === customTagCategory);
    return categories
      .flatMap((category) => category.tags
        .filter((entry) => matchesCustomTagSearch(category, entry, language, customTagQuery))
        .map((entry) => ({
          tag: entry.tag,
          category: 0,
          count: 0,
          description: customTagMeaning(entry, language),
        })));
  }, [customTagCategory, customTagQuery, language]);
  const visibleCatalogItems = useMemo(() => {
    const seen = new Set<string>();
    return [...catalogItems, ...staticCatalogSupplements].filter((entry) => {
      const key = entry.tag.trim().toLocaleLowerCase().replaceAll(" ", "_");
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [catalogItems, staticCatalogSupplements]);
  const visibleCustomTagCount = visibleCatalogItems.length;
  const weightTuneLibraryItems = useMemo(() => {
    const category = RANDOM_CUSTOM_TAG_LIBRARY.find((item) => item.id === weightTuneTagCategory)
      ?? RANDOM_CUSTOM_TAG_LIBRARY[0];
    return category.tags.filter((entry) => matchesCustomTagSearch(
      category,
      entry,
      language,
      weightTuneTagQuery,
    ));
  }, [language, weightTuneTagCategory, weightTuneTagQuery]);
  const selectedRandomTagCount = selectedCustomTagValues.filter(
    (tag) => session.customTagModes[tag.toLocaleLowerCase()] === "random",
  ).length;
  const [onlinePool, setPool] = useState<ArtistTagRecord[]>([]);
  const customPool = useMemo(()=>parseCustomArtistPool(session.customArtists??""),[session.customArtists]);
  const pool = session.useCustomArtists ? customPool : onlinePool;
  const customPoolText = customArtistPoolText(language);
  const [poolSnapshot, setPoolSnapshot] = useState<ArtistCatalogSelection | null>(null);
  const [latestCatalog, setLatestCatalog] = useState<ArtistCatalogSelection["catalog"] | null>(null);
  const [poolFailed, setPoolFailed] = useState(false);
  const [poolProgress, setPoolProgress] = useState<ArtistPoolSyncProgress | null>(null);
  const poolSyncIdRef = useRef("");
  const poolText = artistPoolSyncCopy(language);
  const selectionText = artistCatalogText(language);
  const [updatingCatalog, setUpdatingCatalog] = useState(false);
  const [confirmCatalogUpdate, setConfirmCatalogUpdate] = useState(false);
  const [catalogMessage, setCatalogMessage] = useState("");
  const poolRequestRef = useRef(0);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [copiedAction, setCopiedAction] = useState("");
  const [previewResult, setPreviewResult] = useState<RandomResult | null>(null);
  const [favoriteModelFilter, setFavoriteModelFilter] = useState("all");
  const copiedTimerRef = useRef<number | null>(null);
  const persistenceTimerRef = useRef<number | null>(null);
  const catalogRequestRef = useRef(0);
  const catalogResultsRef = useRef<HTMLDivElement>(null);
  const stylePreviewTimerRef = useRef<number | null>(null);
  const stylePreviewCacheRef = useRef(new Map<string, ArtistStylePreviewResult | null>());
  const sessionRef = useRef(session);
  const [showFavorites, setShowFavorites] = useState(
    () => localStorage.getItem("langbai.artist-lab.random.view.v1") === "favorites",
  );
  const cancelRef = useRef(false);
  const scrollRef = useRef<HTMLElement>(null);
  const scrollTopToRestoreRef = useRef<number | null>(null);
  const patch = (next: Partial<RandomSession>) => setSession((current) => ({ ...current, ...next }));
  const customTagMode = (tag: string): CustomTagMode =>
    session.customTagModes[tag.trim().toLocaleLowerCase()] ?? "always";
  const setCustomTagMode = (tag: string, mode: CustomTagMode) => {
    const key = tag.trim().toLocaleLowerCase();
    setSession((current) => ({
      ...current,
      customTagModes: { ...current.customTagModes, [key]: mode },
      drawSeed: freshSeed(),
    }));
  };
  const toggleLibraryTag = (tag: string) => {
    const key = tag.trim().toLocaleLowerCase();
    setSession((current) => {
      const values = parseCustomTagPoolValues(current.customTagPool);
      const selected = values.some((value) => value.toLocaleLowerCase() === key);
      const customTagModes = { ...current.customTagModes };
      if (selected) delete customTagModes[key];
      else customTagModes[key] = customTagModes[key] ?? "always";
      return {
        ...current,
        customTagPool: toggleCustomTagInPool(current.customTagPool, tag),
        customTagModes,
        drawSeed: freshSeed(),
      };
    });
  };
  const loadMoreCatalog = async () => {
    if (catalogLoading || catalogLoadingMore || catalogItems.length >= catalogTotal) return;
    const requestId = catalogRequestRef.current;
    const previousScrollTop = catalogResultsRef.current?.scrollTop ?? 0;
    setCatalogLoadingMore(true);
    try {
      const result = await window.naiDesktop.artistStyleCatalog(
        dynamicCatalogScope,
        customTagQuery,
        catalogItems.length,
        ARTIST_STYLE_CATALOG_PAGE_SIZE,
      );
      if (requestId !== catalogRequestRef.current) return;
      setCatalogItems((current) => {
        const seen = new Set(current.map((entry) => entry.tag.toLocaleLowerCase()));
        return [...current, ...result.items.filter((entry) => {
          const key = entry.tag.toLocaleLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })];
      });
      setCatalogTotal(result.total);
      setCatalogSource(result.source);
      window.requestAnimationFrame(() => {
        if (requestId === catalogRequestRef.current && catalogResultsRef.current) {
          catalogResultsRef.current.scrollTop = previousScrollTop;
        }
      });
    } catch {
      // Keep the already visible page intact when an additional page fails.
    } finally {
      if (requestId === catalogRequestRef.current) setCatalogLoadingMore(false);
    }
  };
  const hideStylePreview = () => {
    if (stylePreviewTimerRef.current !== null) {
      window.clearTimeout(stylePreviewTimerRef.current);
      stylePreviewTimerRef.current = null;
    }
    setStylePreview(null);
  };
  const showStylePreview = (
    entry: TagSuggestion,
    meaning: string,
    event: ReactPointerEvent<HTMLElement>,
  ) => {
    if (!/_\(style\)$/i.test(entry.tag)) return;
    if (stylePreviewTimerRef.current !== null) window.clearTimeout(stylePreviewTimerRef.current);
    const rect = event.currentTarget.getBoundingClientRect();
    const popoverWidth = 292;
    const popoverHeight = 356;
    const gap = 12;
    let left = rect.right + gap;
    if (left + popoverWidth > window.innerWidth - gap) left = rect.left - popoverWidth - gap;
    left = Math.max(gap, Math.min(left, window.innerWidth - popoverWidth - gap));
    const top = Math.max(gap, Math.min(rect.top, window.innerHeight - popoverHeight - gap));
    stylePreviewTimerRef.current = window.setTimeout(() => {
      stylePreviewTimerRef.current = null;
      if (stylePreviewCacheRef.current.has(entry.tag)) {
        const result = stylePreviewCacheRef.current.get(entry.tag) ?? undefined;
        setStylePreview({ tag: entry.tag, meaning, left, top, status: result ? "ready" : "empty", result });
        return;
      }
      setStylePreview({ tag: entry.tag, meaning, left, top, status: "loading" });
      void window.naiDesktop.artistLabStylePreview(entry.tag)
        .then((result) => {
          stylePreviewCacheRef.current.set(entry.tag, result);
          setStylePreview((current) => current?.tag === entry.tag
            ? { ...current, status: result ? "ready" : "empty", result: result ?? undefined }
            : current);
        })
        .catch(() => {
          stylePreviewCacheRef.current.set(entry.tag, null);
          setStylePreview((current) => current?.tag === entry.tag
            ? { ...current, status: "empty", result: undefined }
            : current);
        });
    }, 180);
  };
  const restoreDrawDefaults = () => {
    setSession((current) => ({
      ...current,
      ...RANDOM_V5_DEFAULTS,
      count: 8,
      includeFranchiseStyles: false,
      mutateAuxiliary: false,
      seedMode: "fixed",
      seed: 246813579,
      drawSeed: freshSeed(),
    }));
    setMessage(resetText.done);
  };
  const patchGeneration = <K extends keyof GenerateParams>(
    key: K,
    value: GenerateParams[K],
  ) =>
    setSession((current) => {
      const generationParams = { ...current.generationParams, [key]: value };
      if (key === "qualityToggle") {
        generationParams.qualityPreset = value ? "standard" : "none";
      }
      if (key === "model" && !String(value).startsWith("nai-diffusion-5")) {
        if (generationParams.qualityPreset === "light") {
          generationParams.qualityPreset = "standard";
        }
        generationParams.transparentBackground = false;
      }
      generationParams.qualityToggle = generationParams.qualityPreset !== "none";
      return { ...current, generationParams };
    });
  const switchGallery = (favorites: boolean) => {
    setShowFavorites(favorites);
  };
  const rememberScrollTop = () => {
    scrollTopToRestoreRef.current = scrollRef.current?.scrollTop ?? null;
  };
  useLayoutEffect(() => {
    const scrollTop = scrollTopToRestoreRef.current;
    const scroller = scrollRef.current;
    if (scrollTop === null || !scroller) return;
    scrollTopToRestoreRef.current = null;
    scroller.scrollTop = Math.min(scrollTop, Math.max(0, scroller.scrollHeight - scroller.clientHeight));
  });

  useEffect(() => {
    // Persist only the tiny selection record immediately; do not serialize image history on each draw.
    try {localStorage.setItem(CATALOG_SELECTION_KEY,JSON.stringify({count:session.poolSize,mode:session.poolMode,seed:session.poolSeed}));}
    catch {setCatalogMessage(selectionText.settingsFailed);}
  }, [session.poolSize,session.poolMode,session.poolSeed,selectionText.settingsFailed]);
  useEffect(() => {
    sessionCache = session;
    sessionRef.current = session;
    if (persistenceTimerRef.current !== null) window.clearTimeout(persistenceTimerRef.current);
    persistenceTimerRef.current = window.setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(sessionRef.current)); } catch { /* ignore quota errors */ }
      persistenceTimerRef.current = null;
    }, 300);
  }, [session]);
  useEffect(() => {
    if (!customTagLibraryOpen) return;
    let cancelled = false;
    const requestId = ++catalogRequestRef.current;
    setCatalogItems([]);
    setCatalogTotal(0);
    setCatalogLoadingMore(false);
    setCatalogLoading(true);
    if (catalogResultsRef.current) catalogResultsRef.current.scrollTop = 0;
    const timer = window.setTimeout(() => {
      void window.naiDesktop
        .artistStyleCatalog(
          dynamicCatalogScope,
          customTagQuery,
          0,
          ARTIST_STYLE_CATALOG_PAGE_SIZE,
        )
        .then((result) => {
          if (cancelled || requestId !== catalogRequestRef.current) return;
          setCatalogItems(result.items);
          setCatalogTotal(result.total);
          setCatalogSource(result.source);
        })
        .catch(() => {
          if (cancelled || requestId !== catalogRequestRef.current) return;
          setCatalogItems([]);
          setCatalogTotal(0);
          setCatalogSource("none");
        })
        .finally(() => {
          if (!cancelled && requestId === catalogRequestRef.current) setCatalogLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [customTagLibraryOpen, customTagQuery, dynamicCatalogScope]);
  useEffect(() => () => {
    if (stylePreviewTimerRef.current !== null) window.clearTimeout(stylePreviewTimerRef.current);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(
        "langbai.artist-lab.random.view.v1",
        showFavorites ? "favorites" : "results",
      );
    } catch { /* ignore */ }
  }, [showFavorites]);
  useEffect(() => {
    const syncFavorites = (event: Event) => {
      const collection = (event as CustomEvent<{ collection?: string }>).detail?.collection;
      if (collection !== "random") return;
      setSession((current) => ({
        ...current,
        favorites: loadArtistFavorites("random"),
      }));
    };
    window.addEventListener(ARTIST_FAVORITES_CHANGED_EVENT, syncFavorites);
    return () => window.removeEventListener(ARTIST_FAVORITES_CHANGED_EVENT, syncFavorites);
  }, []);
  useEffect(() => {
    if (!previewResult) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreviewResult(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [previewResult]);
  useEffect(() => () => {
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    if (persistenceTimerRef.current !== null) window.clearTimeout(persistenceTimerRef.current);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(sessionRef.current)); } catch { /* ignore */ }
  }, []);

  const interpolate = (value: string, values: Record<string, unknown>) => Object.entries(values).reduce((out, [key, replacement]) => out.replaceAll(`{${key}}`, String(replacement)), value);
  const categoryLabels = useMemo(() => {
    const values = text.categories.split("|");
    return Object.fromEntries((["artStyle", "medium", "color", "lighting"] as StyleMutationCategory[]).map((key, index) => [key, values[index] ?? key])) as Record<StyleMutationCategory, string>;
  }, [text.categories]);

  const loadPool = async (seed = sessionRef.current.poolSeed) => {
    const request = ++poolRequestRef.current;
    setLoading(true); setPoolFailed(false);
    try {
      const current=sessionRef.current;
      const result=await window.naiDesktop.artistLabCatalogSelect(current.poolSize,current.poolMode,seed);
      if(request!==poolRequestRef.current)return;
      setPool(result.items);setPoolSnapshot(result);
      setLatestCatalog(previous=>previous && previous.savedAt>result.catalog.savedAt?previous:result.catalog);
    } catch {if(request===poolRequestRef.current)setPoolFailed(true);}
    finally {if(request===poolRequestRef.current)setLoading(false);}
  };
  const drawPool = () => {
    const seed=freshSeed();patch({poolSeed:seed});void loadPool(seed);
  };
  const updateCatalog = async () => {
    setConfirmCatalogUpdate(false);setUpdatingCatalog(true);setCatalogMessage("");setPoolProgress(null);
    const id=crypto.randomUUID();poolSyncIdRef.current=id;
    try {
      const catalog=await window.naiDesktop.artistLabCatalogUpdate(id);
      if(poolSyncIdRef.current===id) {setLatestCatalog(catalog);setCatalogMessage(selectionText.updated);}
    }
    catch (error) {if(poolSyncIdRef.current===id)setCatalogMessage(formatCatalogUpdateError(error,language));}
    finally {if(poolSyncIdRef.current===id){setUpdatingCatalog(false);poolSyncIdRef.current="";}}
  };
  useEffect(() => {
    const unsubscribe = window.naiDesktop.onArtistPoolSyncProgress(progress => {
      if (progress.requestId === poolSyncIdRef.current) setPoolProgress(progress);
    });
    void loadPool();
    return () => {
      poolRequestRef.current++; unsubscribe();
      const updateId=poolSyncIdRef.current;poolSyncIdRef.current="";
      if (updateId) void window.naiDesktop.artistLabCatalogCancel(updateId).catch(() => undefined);
    };
  }, []);

  const likedArtists = useMemo(
    () => session.favorites.flatMap((item) => item.artists.map((artist) => artist.name)),
    [session.favorites],
  );
  const likedMutations = useMemo(
    () => session.mutateAuxiliary
      ? session.favorites.flatMap((item) => (item.variant ?? (item.mutations.length > 0 ? "mutated" : "plain")) === "mutated" ? item.mutations : [])
      : [],
    [session.favorites, session.mutateAuxiliary],
  );
  const planned = useMemo(() => generatePopularArtistRecipes(pool, {
    count: session.count,
    minArtists: session.artistMinCount,
    maxArtists: session.artistMaxCount,
    artistWeightMin: session.artistWeightMin,
    artistWeightMax: session.artistWeightMax,
    artistWeightDistribution: session.weightControlMode === "advanced" ? {
      min: session.artistWeightMin,
      max: session.artistWeightMax,
      mode: session.artistWeightMode,
      leftDispersion: session.artistWeightLeftDispersion,
      rightDispersion: session.artistWeightRightDispersion,
      softBalance: session.artistWeightSoftBalance,
    } : undefined,
    auxiliaryPrompt: session.auxiliaryPrompt,
    customTagPool: session.customTagPool,
    customTagModes: session.customTagModes,
    minRandomCustomTags: session.randomCustomTagMinCount,
    maxRandomCustomTags: session.randomCustomTagMaxCount,
    customTagWeightMin: session.customTagWeightMin,
    customTagWeightMax: session.customTagWeightMax,
    mutateAuxiliary: session.mutateAuxiliary,
    favoriteArtists: session.biasFavorites ? likedArtists : undefined,
    favoriteMutations: session.mutateAuxiliary && session.biasFavorites ? likedMutations : undefined,
    random: createArtistLabRandom(session.drawSeed),
  }), [pool, session.count, session.artistMinCount, session.artistMaxCount, session.artistWeightMin, session.artistWeightMax, session.weightControlMode, session.artistWeightMode, session.artistWeightLeftDispersion, session.artistWeightRightDispersion, session.artistWeightSoftBalance, session.auxiliaryPrompt, session.customTagPool, JSON.stringify(session.customTagModes), session.randomCustomTagMinCount, session.randomCustomTagMaxCount, session.customTagWeightMin, session.customTagWeightMax, session.mutateAuxiliary, session.biasFavorites, likedArtists.join("|"), likedMutations.map((item) => `${item.category}:${item.value}:${item.weight}`).join("|"), session.drawSeed]);
  const plannedComparisons = useMemo(
    () => expandArtistRecipeComparisons(planned, session.mutateAuxiliary),
    [planned, session.mutateAuxiliary],
  );

  const deleteTemporaryFiles = async (paths: string[]) => {
    const workers = Array.from({ length: Math.min(6, paths.length) }, async (_, worker) => {
      for (let index = worker; index < paths.length; index += 6) {
        await window.naiDesktop.artistLabDeleteTemporary(paths[index]).catch(() => undefined);
      }
    });
    await Promise.allSettled(workers);
  };

  const clearCurrent = () => {
    const temporary = session.results.filter((item) => !item.liked && item.image?.filePath).map((item) => item.image!.filePath);
    // Detach immediately so clearing a large draw never waits on hundreds of
    // filesystem IPC calls. Cleanup remains bounded in the background.
    patch({ results: [] });
    void deleteTemporaryFiles(temporary);
  };

  const draw = async (fromLikes = false) => {
    if (fromLikes && likedArtists.length === 0) return setMessage(text.needLikes);
    clearCurrent();
    patch({ drawSeed: freshSeed() + (fromLikes ? likedArtists.length : 0), biasFavorites: fromLikes });
  };

  const fixedParams = (seed: number) => ({
    ...session.generationParams,
    positivePrompt: session.basePrompt.trim(),
    stylePrompt: "",
    seedMode: "fixed" as const,
    seed,
  });
  const extras = { vibeImages: [], charCaptions: [], preciseReferences: [] };

  const generateOne = async (recipe: RandomResult) => {
    const id = recipe.id;
    const requestParams = { ...fixedParams(recipe.generationSeed ?? session.seed), stylePrompt: recipe.prompt };
    setSession((current) => ({ ...current, results: current.results.map((item) => item.id === id ? { ...item, status: "generating", error: undefined, generationModel: requestParams.model } : item) }));
    try {
      const generated = await window.naiDesktop.generateArtistLab(requestParams, extras, "random");
      const image = generated.items[0];
      if (!generated.ok || !image) throw new Error(generated.message);
      setSession((current) => ({ ...current, results: current.results.map((item) => item.id === id ? { ...item, image, status: "done", error: undefined, generationModel: image.model || requestParams.model } : item) }));
    } catch (error: any) {
      setSession((current) => ({ ...current, results: current.results.map((item) => item.id === id ? { ...item, status: "failed", error: error?.message ?? String(error) } : item) }));
    }
  };

  const runRecipes = async (
    recipes: GeneratedArtistRecipe[],
    compareMutations: boolean,
  ) => {
    clearCurrent();
    const batchId = freshSeed().toString(36);
    const comparisons = expandArtistRecipeComparisons(recipes, compareMutations);
    const pairSeeds = new Map<string, number>();
    const pending: RandomResult[] = comparisons.map((recipe, index) => ({
      ...recipe,
      id: `${batchId}-${recipe.id}`,
      pairId: `${batchId}-${recipe.pairId}`,
      sequence: compareMutations ? Math.floor(index / 2) + 1 : index + 1,
      status: "pending",
      generationModel: session.generationParams.model,
      generationSeed: (() => {
        const existing = pairSeeds.get(recipe.pairId);
        if (existing != null) return existing;
        const seed = session.seedMode === "fixed" ? session.seed : freshNaiSeed();
        pairSeeds.set(recipe.pairId, seed);
        return seed;
      })(),
    }));
    rememberScrollTop();
    patch({ results: pending });
    setRunning(true);
    cancelRef.current = false;
    for (const result of pending) {
      if (cancelRef.current) break;
      await generateOne(result);
    }
    rememberScrollTop();
    setRunning(false);
    await Promise.allSettled([refreshAccount()]);
    if (!cancelRef.current) setMessage(text.complete);
  };

  const run = async (fromLikes = false) => {
    if (pool.length === 0) return setMessage(text.needPool);
    if (!session.basePrompt.trim()) return setMessage(text.needPrompt);
    if (fromLikes && likedArtists.length === 0) return setMessage(text.needLikes);
    const recipes = fromLikes ? generatePopularArtistRecipes(pool, {
      count: session.count,
      minArtists: session.artistMinCount,
      maxArtists: session.artistMaxCount,
      artistWeightMin: session.artistWeightMin,
      artistWeightMax: session.artistWeightMax,
      artistWeightDistribution: session.weightControlMode === "advanced" ? {
        min: session.artistWeightMin,
        max: session.artistWeightMax,
        mode: session.artistWeightMode,
        leftDispersion: session.artistWeightLeftDispersion,
        rightDispersion: session.artistWeightRightDispersion,
        softBalance: session.artistWeightSoftBalance,
      } : undefined,
      auxiliaryPrompt: session.auxiliaryPrompt,
      customTagPool: session.customTagPool,
      customTagModes: session.customTagModes,
      minRandomCustomTags: session.randomCustomTagMinCount,
      maxRandomCustomTags: session.randomCustomTagMaxCount,
      customTagWeightMin: session.customTagWeightMin,
      customTagWeightMax: session.customTagWeightMax,
      mutateAuxiliary: session.mutateAuxiliary,
      favoriteArtists: likedArtists,
      favoriteMutations: session.mutateAuxiliary ? likedMutations : undefined,
      random: createArtistLabRandom(freshSeed()),
    }) : planned;
    await runRecipes(recipes, session.mutateAuxiliary);
  };

  const runWeightTuning = async () => {
    if (!session.basePrompt.trim()) return setMessage(text.needPrompt);
    const recipes = randomizeArtistRecipeWeights(
      session.weightTuneInput,
      session.weightTuneCount,
      session.weightVariation,
      createArtistLabRandom(freshSeed()),
      {
        customTagPool: session.customTagPool,
        customTagModes: session.customTagModes,
        minRandomCustomTags: session.randomCustomTagMinCount,
        maxRandomCustomTags: session.randomCustomTagMaxCount,
        customTagWeightMin: session.customTagWeightMin,
        customTagWeightMax: session.customTagWeightMax,
      },
    );
    if (!recipes.length) return setMessage(tuneText.noArtists);
    await runRecipes(recipes, false);
  };

  const retry = async (result: RandomResult) => {
    if (running || result.status !== "failed") return;
    rememberScrollTop();
    setRunning(true);
    cancelRef.current = false;
    await generateOne(result);
    rememberScrollTop();
    setRunning(false);
    await Promise.allSettled([refreshAccount()]);
  };

  const saveFavorite = async (result: RandomResult) => {
    if (!result.image || result.liked || result.saving) return;
    setSession((current) => ({ ...current, results: current.results.map((item) => item.id === result.id ? { ...item, saving: true } : item) }));
    try {
      const image = await window.naiDesktop.artistLabPromoteFavorite(result.image);
      const saved = { ...result, image, liked: true, saving: false };
      addArtistFavorite("random", saved);
      setSession((current) => {
        return {
          ...current,
          results: current.results.map((item) => item.id === result.id ? saved : item),
          favorites: current.favorites.some((item) => item.id === result.id) ? current.favorites : [saved, ...current.favorites],
        };
      });
      await refreshHistory();
    } catch (error: any) {
      setSession((current) => ({ ...current, results: current.results.map((item) => item.id === result.id ? { ...item, saving: false } : item) }));
      setMessage(error?.message ?? String(error));
    }
  };

  const removeFavorite = async (result: RandomResult) => {
    if (!result.image) return;
    const deleteText = deleteFavoriteImageText(language);
    if (!(await confirmAction(deleteText.message, deleteText.title, undefined, undefined, { confirm: deleteText.confirm, cancel: deleteText.cancel, localized: true }))) return;
    const removedFav = sessionRef.current.favorites.find((item) => item.id === result.id);
    const removedResult = sessionRef.current.results.find((item) => item.id === result.id);
    setSession((current) => ({
      ...current,
      favorites: current.favorites.filter((item) => item.id !== result.id),
      results: current.results.filter((item) => item.id !== result.id),
    }));
    removeArtistFavorite("random", result.id);
    const deleted = await deleteHistory(result.image.id);
    if (deleted) setMessage(text.removed);
    else {
      if (removedFav) addArtistFavorite("random", removedFav);
      setSession((current) => ({
        ...current,
        favorites: removedFav && !current.favorites.some((item) => item.id === removedFav.id)
          ? [removedFav, ...current.favorites]
          : current.favorites,
        results: removedResult && !current.results.some((item) => item.id === removedResult.id)
          ? [removedResult, ...current.results]
          : current.results,
      }));
    }
  };

  const batchDone = session.results.filter((item) => item.status === "done" || item.status === "failed").length;
  const resultModel = (result: RandomResult) => result.generationModel || result.image?.model || "unknown";
  const applicableResultModel = (result: RandomResult): GenerateParams["model"] => {
    const value = resultModel(result);
    return NAI_MODELS.some((item) => item.value === value)
      ? value as GenerateParams["model"]
      : session.generationParams.model;
  };
  const modelLabel = (model: string) => NAI_MODELS.find((item) => item.value === model)?.label ?? model;
  const previewItems=(showFavorites?session.favorites:session.results).filter(item=>item.image);
  const favoriteModels = [...new Set(session.favorites.map(resultModel))];
  const effectiveFavoriteModelFilter = favoriteModelFilter === "all" || favoriteModels.includes(favoriteModelFilter)
    ? favoriteModelFilter
    : "all";
  const visibleFavorites = effectiveFavoriteModelFilter === "all"
    ? session.favorites
    : session.favorites.filter((item) => resultModel(item) === effectiveFavoriteModelFilter);
  const favoriteGroups = favoriteModels
    .filter((model) => effectiveFavoriteModelFilter === "all" || effectiveFavoriteModelFilter === model)
    .map((model) => ({ model, items: visibleFavorites.filter((item) => resultModel(item) === model) }));
  const variantOf = (result: Pick<RandomResult, "variant" | "mutations">): ArtistRecipeVariant => result.variant ?? (result.mutations.length > 0 ? "mutated" : "plain");
  const artistString = (result: Pick<RandomResult, "prompt">) => formatArtistCardTags(result);
  const fullPrompt = (result: RandomResult) => formatArtistFullPrompt(result, session.basePrompt);
  const copyResult = async (value: string, action: string, feedback: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedAction(action);
    setMessage(feedback);
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedAction((current) => current === action ? "" : current);
    }, 1800);
  };
  const renderMutationTerms = (result: GeneratedArtistRecipe) => result.mutations.length > 0 && <div className="artist-mutation-block"><b>{text.mutation}</b><div>{result.mutations.map((token, index) => <span key={`${token.value}-${index}`}><small>{categoryLabels[token.category]}</small>{token.weight}::{token.value}</span>)}</div></div>;
  const renderFranchiseTerms = (result: GeneratedArtistRecipe) => (result.franchiseStyles?.length ?? 0) > 0 && <div className="artist-mutation-block artist-franchise-block"><b>{text.franchiseTerms}</b><div>{result.franchiseStyles.map((token, index) => <span key={`${token.value}-${index}`}><small>Danbooru</small>{token.weight}::{token.value}</span>)}</div></div>;
  const catalogMeaning = (entry: TagSuggestion) => {
    if ((language.startsWith("zh") || entry.count === 0) && entry.description?.trim()) {
      return entry.description.trim();
    }
    const readable = entry.tag
      .replace(/_\(style\)$/i, "")
      .replaceAll("_", " ")
      .replace(/\b\w/g, (letter) => letter.toLocaleUpperCase());
    return `${readable} · ${entry.category === 3 ? customTagText.copyright : customTagText.styleTags}`;
  };
  const catalogSourceLabel = catalogSource === "catalog"
    ? customTagText.sourceCatalog
    : catalogSource === "bilingual"
      ? customTagText.sourceBilingual
      : customTagText.sourceNone;
  const renderCard = (result: RandomResult, favorite = false) => {
    const variant = variantOf(result);
    const artistCopyKey = `${result.id}:artists`;
    const fullCopyKey = `${result.id}:full`;
    const dimensions = {
      width: result.image?.width || session.generationParams.width,
      height: result.image?.height || session.generationParams.height,
    };
    return <article key={result.id} className={`artist-candidate ${result.status} artist-variant-${variant}`}><header className="artist-candidate-header"><div><b>#{String(result.sequence).padStart(2, "0")} · {variant === "mutated" ? text.variantMutated : text.variantPlain}</b><small>{modelLabel(resultModel(result))} · {dimensions.width}×{dimensions.height}</small></div><span>{favorite || result.liked ? text.saved : text[result.status]}</span></header><div className="artist-candidate-media" style={{ aspectRatio: `${dimensions.width} / ${dimensions.height}` }}>{result.image ? <><img src={result.image.fileUrl} loading="lazy" decoding="async" title={text.previewImage} onDoubleClick={() => setPreviewResult(result)} alt={`${variant === "mutated" ? text.variantMutated : text.variantPlain}: ${result.prompt}`} /><button type="button" className="artist-candidate-preview-button" aria-label={text.previewImage} title={text.previewImage} onClick={() => setPreviewResult(result)}><Icon name="search" /></button></> : <div className="artist-candidate-placeholder">{text[result.status]}</div>}</div>{renderFranchiseTerms(result)}{renderMutationTerms(result)}<div className="artist-string-block"><div className="artist-copy-actions"><button type="button" className={copiedAction === artistCopyKey ? "copied" : ""} onClick={() => { void copyResult(artistString(result), artistCopyKey, text.copiedArtists); }}>{copiedAction === artistCopyKey ? tuneText.copied : text.copyArtists}</button><button type="button" className={copiedAction === fullCopyKey ? "copied" : ""} onClick={() => { void copyResult(fullPrompt(result), fullCopyKey, text.copiedFull); }}>{copiedAction === fullCopyKey ? tuneText.copied : text.copyFull}</button></div><code>{artistString(result)}</code></div><small className={`artist-error ${result.error ? "" : "empty"}`} title={result.error}>{result.error ?? "\u00a0"}</small><div className="artist-candidate-actions">{favorite ? <Button variant="ghost" onClick={() => void removeFavorite(result)}>{text.remove}</Button> : result.status === "failed" ? <Button variant="ghost" disabled={running} onClick={() => void retry(result)}>{text.retry}</Button> : <Button variant="ghost" disabled={result.status !== "done" || result.liked || result.saving} onClick={() => void saveFavorite(result)}>{result.saving ? text.saving : result.liked ? text.saved : text.like}</Button>}<Button variant="primary" disabled={result.status !== "done"} onClick={() => { applyParams({ ...session.generationParams, model: applicableResultModel(result), positivePrompt: session.basePrompt.trim(), stylePrompt: result.prompt, seed: result.generationSeed ?? session.seed, seedMode: "fixed" }); setMessage(text.applied); }}>{text.apply}</Button></div></article>;
  };

  return <>
  <main ref={scrollRef} className="artist-lab random-artist-lab">
    <header className="artist-lab-hero"><div><h2>{text.title}</h2><p>{text.subtitle}</p></div><Button onClick={onBack}>{text.back}</Button></header>
    <ToolWaypoints label={text.title} items={[["pool",selectionText.title],["plan",text.preview],["results",favoriteFolderLabel]]}/>
    <section className="artist-lab-panel random-pool-summary" data-tool-anchor="pool" tabIndex={-1}>
      <div>
        <h3>{selectionText.title}</h3>
        <strong>{loading ? selectionText.load : interpolate(text.ready, { count: onlinePool.length })}</strong>
        <p>{selectionText.description}</p>
        <ArtistCatalogStatus snapshot={poolSnapshot} latestCatalog={latestCatalog} language={language} />
        <small className={`artist-pool-warning ${session.poolSize >= 50000 ? "is-large" : ""}`}>{selectionText.warning}</small>
        {poolFailed && <small role="alert">{selectionText.failed}</small>}
        {poolSnapshot && (poolSnapshot.requested !== session.poolSize || poolSnapshot.mode !== session.poolMode) && <small>{selectionText.pending}</small>}
        {updatingCatalog && <small role="status">{poolText.progress.replace("{count}",(poolProgress?.loaded??0).toLocaleString(language)).replace("{pages}",String(poolProgress?.pages??0))}</small>}
        {catalogMessage && <small role="status">{catalogMessage}</small>}
      </div>
      <div className="artist-pool-actions artist-catalog-actions">
        <label>{selectionText.mode}<SelectMenuCompat value={session.poolMode} disabled={loading||running} onChange={event=>patch({poolMode:event.target.value as ArtistCatalogMode})}><option value="random">{selectionText.random}</option><option value="ranked">{selectionText.ranked}</option></SelectMenuCompat></label>
        <label>{selectionText.count}<NumericDraftInput type="number" aria-label={selectionText.count} value={session.poolSize} min={1} max={MAX_ARTIST_POOL_COUNT} step={100} disabled={loading||running} normalize={normalizeArtistPoolCount} onCommit={poolSize=>patch({poolSize})}/></label>
        <Button variant="primary" data-testid="artist-pool-refresh" onClick={drawPool} disabled={loading||running}>{selectionText.draw}</Button>
        {updatingCatalog ? <Button onClick={()=>void window.naiDesktop.artistLabCatalogCancel(poolSyncIdRef.current).catch(error=>setCatalogMessage(formatCatalogUpdateError(error,language)))}>{poolText.cancel}</Button> : <Button data-testid="artist-catalog-update" onClick={()=>setConfirmCatalogUpdate(true)} disabled={running}>{selectionText.update}</Button>}
        {confirmCatalogUpdate && <div className="artist-catalog-confirm"><small>{selectionText.confirm}</small><Button data-testid="artist-catalog-confirm" onClick={()=>void updateCatalog()}>{selectionText.start}</Button><Button onClick={()=>setConfirmCatalogUpdate(false)}>{selectionText.cancel}</Button></div>}
      </div>
    </section>
    <section className="artist-lab-panel">
      <label className="check-field"><input type="checkbox" checked={session.useCustomArtists??false} disabled={running} onChange={e=>patch({useCustomArtists:e.target.checked})}/>{customPoolText.enable}</label>
      {session.useCustomArtists&&<label className="field"><span>{customPoolText.list} · {customPool.length}</span><textarea aria-label={customPoolText.list} value={session.customArtists??""} disabled={running} placeholder="{artist:artist_one}, {artist:artist_two}" onChange={e=>patch({customArtists:e.target.value})}/><small>{customPoolText.hint}</small></label>}
    </section>
    <section className="artist-lab-panel random-artist-settings">
      <div className="random-settings-reset wide"><small>{resetText.hint}</small><Button type="button" variant="ghost" onClick={restoreDrawDefaults}><Icon name="refresh" />{resetText.label}</Button></div>
      <div className="random-fixed-prompt-grid wide">
        <div className="random-fixed-prompt-card">
          <div className="random-fixed-prompt-card-header"><span>{text.base}</span><PositivePromptPresetControl value={session.basePrompt} onApply={(basePrompt) => patch({ basePrompt })} variant="field" /></div>
          <textarea aria-label={text.base} value={session.basePrompt} onChange={(event) => patch({ basePrompt: event.target.value })} />
        </div>
        <div className="random-fixed-prompt-card">
          <div className="random-fixed-prompt-card-header"><span>{text.auxiliary}</span></div>
          <textarea aria-label={text.auxiliary} value={session.auxiliaryPrompt} onChange={(event) => patch({ auxiliaryPrompt: event.target.value })} />
        </div>
      </div>
      <details
        className="random-custom-tag-workbench wide"
        open={customTagLibraryOpen}
        onToggle={(event) => {
          setCustomTagLibraryOpen(event.currentTarget.open);
          if (!event.currentTarget.open) hideStylePreview();
        }}
      >
        <summary className="random-custom-tag-header" title={customTagText.collapse}>
          <span className="random-custom-tag-icon" aria-hidden="true"><Icon name="template" /></span>
          <div>
            <h3 id="random-custom-tag-title">{customTagText.library}</h3>
            <p>{customTagText.libraryHint}</p>
          </div>
          <div className="random-custom-tag-stats">
            <b>{interpolate(customTagText.selected, { count: selectedCustomTagValues.length })}</b>
            <small>{customTagText.available}</small>
          </div>
          <span className="random-custom-tag-disclosure" aria-hidden="true"><Icon name="chevronDown" /></span>
        </summary>
        <div className="random-custom-tag-body">
          <div className="random-custom-tag-editor">
            <label>
              <span>{customTagText.title}</span>
              <textarea
                value={session.customTagPool}
                placeholder={customTagText.placeholder}
                onChange={(event) => patch({ customTagPool: event.target.value, drawSeed: freshSeed() })}
              />
              <small>{customTagText.hint}</small>
            </label>
            <fieldset className="random-custom-tag-weight-range">
              <legend>{customTagText.range}</legend>
              <label><span>{text.min}</span><NumericDraftInput min={0.1} max={10} step={0.05} value={session.customTagWeightMin} normalize={(value) => clampRecipeWeight(value, RANDOM_V5_DEFAULTS.customTagWeightMin)} onCommit={(customTagWeightMin) => patch({ customTagWeightMin, drawSeed: freshSeed() })} /></label>
              <label><span>{text.max}</span><NumericDraftInput min={0.1} max={10} step={0.05} value={session.customTagWeightMax} normalize={(value) => clampRecipeWeight(value, RANDOM_V5_DEFAULTS.customTagWeightMax)} onCommit={(customTagWeightMax) => patch({ customTagWeightMax, drawSeed: freshSeed() })} /></label>
            </fieldset>
          </div>

          {selectedCustomTagValues.length > 0 && <section className="random-custom-tag-selected" aria-label={customTagText.selectedTitle}>
            <header>
              <b>{customTagText.selectedTitle}</b>
              <button type="button" onClick={() => patch({ customTagPool: "", customTagModes: {}, drawSeed: freshSeed() })}>{customTagText.clear}</button>
            </header>
            <div>
              {selectedCustomTagValues.map((tag) => {
                const mode = customTagMode(tag);
                return <article key={tag.toLocaleLowerCase()}>
                  <b title={tag}>{tag}</b>
                  <span role="group" aria-label={`${tag}: ${customTagText.selectedTitle}`}>
                    <button type="button" className={mode === "always" ? "active" : ""} onClick={() => setCustomTagMode(tag, "always")}>{customTagText.always}</button>
                    <button type="button" className={mode === "random" ? "active" : ""} onClick={() => setCustomTagMode(tag, "random")}>{customTagText.random}</button>
                  </span>
                  <button type="button" className="remove" aria-label={`${customTagText.clear}: ${tag}`} onClick={() => toggleLibraryTag(tag)}><Icon name="close" /></button>
                </article>;
              })}
            </div>
          </section>}

          {<fieldset className="random-custom-tag-random-range" disabled={selectedRandomTagCount === 0}>
            <legend>{customTagText.randomRange}</legend>
            <label><span>{text.min}</span><NumericDraftInput min={0} max={selectedRandomTagCount} step={1} value={session.randomCustomTagMinCount} normalize={(value) => clampRecipeCount(value, 1, 0)} onCommit={(randomCustomTagMinCount) => patch({ randomCustomTagMinCount, drawSeed: freshSeed() })} /></label>
            <label><span>{text.max}</span><NumericDraftInput min={0} max={selectedRandomTagCount} step={1} value={session.randomCustomTagMaxCount} normalize={(value) => clampRecipeCount(value, 3, 0)} onCommit={(randomCustomTagMaxCount) => patch({ randomCustomTagMaxCount, drawSeed: freshSeed() })} /></label>
          </fieldset>}

          <div className="random-custom-tag-toolbar">
            <label className="random-custom-tag-search">
              <Icon name="search" />
              <input
                type="search"
                value={customTagQuery}
                placeholder={customTagText.search}
                onChange={(event) => setCustomTagQuery(event.target.value)}
              />
              {customTagQuery && <button type="button" aria-label={customTagText.clear} onClick={() => setCustomTagQuery("")}><Icon name="clear" /></button>}
            </label>
            <div className="random-custom-tag-toolbar-status" aria-live="polite">
              <span>{`${visibleCustomTagCount} / ${Math.max(catalogTotal, visibleCustomTagCount)}`}</span>
              <small>{catalogSourceLabel}</small>
            </div>
          </div>
          <div className="random-custom-tag-categories" role="tablist" aria-label={customTagText.library}>
            <button type="button" role="tab" aria-selected={customTagCategory === "all"} className={customTagCategory === "all" ? "active" : ""} onClick={() => setCustomTagCategory("all")}><span>{customTagText.all}</span><em>{customTagCategory === "all" && !catalogLoading ? catalogTotal : "DB"}</em></button>
            {RANDOM_CUSTOM_TAG_LIBRARY.map((category) => <button key={category.id} type="button" role="tab" aria-selected={customTagCategory === category.id} className={customTagCategory === category.id ? "active" : ""} onClick={() => setCustomTagCategory(category.id)}><span>{customTagCategoryLabel(category, language)}</span><em>{customTagCategory === category.id && !catalogLoading ? catalogTotal : "DB"}</em></button>)}
            <button type="button" role="tab" aria-selected={customTagCategory === "danbooru-style"} className={customTagCategory === "danbooru-style" ? "active" : ""} onClick={() => setCustomTagCategory("danbooru-style")}><span>{customTagText.styleTags}</span><em>{customTagCategory === "danbooru-style" && !catalogLoading ? catalogTotal : "DB"}</em></button>
            <button type="button" role="tab" aria-selected={customTagCategory === "copyright"} className={customTagCategory === "copyright" ? "active" : ""} onClick={() => setCustomTagCategory("copyright")}><span>{customTagText.copyright}</span><em>{customTagCategory === "copyright" && !catalogLoading ? catalogTotal : "DB"}</em></button>
          </div>
          <div className="random-custom-tag-results" ref={catalogResultsRef}>
            {catalogLoading
              ? <div className="random-custom-tag-empty"><span className="spinner" /><span>{customTagText.loading}</span></div>
              : visibleCatalogItems.length === 0
                ? <div className="random-custom-tag-empty"><Icon name="search" /><span>{customTagText.noResults}</span></div>
                : <section aria-label={dynamicCatalogScope === "copyright" ? customTagText.copyright : customTagText.library}>
                  <div className="random-custom-tag-grid">{visibleCatalogItems.map((entry) => {
                    const selected = selectedCustomTags.has(entry.tag.toLocaleLowerCase());
                    const mode = customTagMode(entry.tag);
                    const meaning = catalogMeaning(entry);
                    const canPreview = /_\(style\)$/i.test(entry.tag);
                    return <article
                      key={entry.tag}
                      className={`${selected ? "selected" : ""}${canPreview ? " has-preview" : ""}`}
                      onPointerEnter={canPreview ? (event) => showStylePreview(entry, meaning, event) : undefined}
                      onPointerLeave={canPreview ? hideStylePreview : undefined}
                    >
                      <button type="button" className="random-custom-tag-select" aria-pressed={selected} aria-label={`${entry.tag}: ${meaning}`} onClick={() => toggleLibraryTag(entry.tag)}>
                        <span className="random-custom-tag-check"><Icon name={selected ? "check" : "plus"} /></span>
                        <span><b>{entry.tag}</b><small>{meaning}</small></span>
                        <em>{canPreview ? <Icon name="image" /> : entry.count > 0 ? entry.count.toLocaleString() : ""}</em>
                      </button>
                      {selected && <span className="random-custom-tag-card-modes">
                        <button type="button" className={mode === "always" ? "active" : ""} onClick={() => setCustomTagMode(entry.tag, "always")}>{customTagText.always}</button>
                        <button type="button" className={mode === "random" ? "active" : ""} onClick={() => setCustomTagMode(entry.tag, "random")}>{customTagText.random}</button>
                      </span>}
                    </article>;
                  })}</div>
                  {catalogItems.length < catalogTotal && <div className="random-custom-tag-load-more">
                    <Button type="button" variant="ghost" disabled={catalogLoadingMore} onClick={() => void loadMoreCatalog()}>
                      {catalogLoadingMore && <span className="spinner" />}{customTagText.loadMore}
                    </Button>
                  </div>}
                </section>}
          </div>
        </div>
      </details>
      <label className="random-check wide"><input type="checkbox" checked={session.mutateAuxiliary} onChange={(event) => patch({ mutateAuxiliary: event.target.checked })} /><span><b>{text.mutate}</b><small>{text.mutateHint}</small></span></label>
      <label><span>{text.count}</span><NumericDraftInput min={1} step={1} value={session.count} normalize={(value) => positiveInteger(value, 1)} onCommit={(count) => patch({ count })} /><small>{text.unlimited}</small></label>
      <fieldset className="random-range-fields"><legend>{text.range}</legend><label><span>{text.min}</span><NumericDraftInput min={1} max={20} step={1} value={session.artistMinCount} normalize={(value) => clampRecipeCount(value, 3, 1)} onCommit={(artistMinCount) => patch({ artistMinCount, drawSeed: freshSeed() })} /></label><label><span>{text.max}</span><NumericDraftInput min={1} max={20} step={1} value={session.artistMaxCount} normalize={(value) => clampRecipeCount(value, 7, 1)} onCommit={(artistMaxCount) => patch({ artistMaxCount, drawSeed: freshSeed() })} /></label></fieldset>
      <fieldset className="random-range-fields"><legend>{text.artistWeight}</legend><label><span>{text.min}</span><NumericDraftInput min={0.1} max={10} step={0.05} value={session.artistWeightMin} normalize={(value) => clampRecipeWeight(value, RANDOM_V5_DEFAULTS.artistWeightMin)} onCommit={(artistWeightMin) => patch({ artistWeightMin, drawSeed: freshSeed() })} /></label><label><span>{text.max}</span><NumericDraftInput min={0.1} max={10} step={0.05} value={session.artistWeightMax} normalize={(value) => clampRecipeWeight(value, RANDOM_V5_DEFAULTS.artistWeightMax)} onCommit={(artistWeightMax) => patch({ artistWeightMax, drawSeed: freshSeed() })} /></label></fieldset>
      <WeightDistributionControls
        language={language}
        controlMode={session.weightControlMode}
        min={session.artistWeightMin}
        max={session.artistWeightMax}
        mode={session.artistWeightMode}
        leftDispersion={session.artistWeightLeftDispersion}
        rightDispersion={session.artistWeightRightDispersion}
        softBalance={session.artistWeightSoftBalance}
        onModeChange={(weightControlMode) => patch({ weightControlMode, drawSeed: freshSeed() })}
        onChange={(value) => patch({
          ...(value.mode == null ? {} : { artistWeightMode: value.mode }),
          ...(value.leftDispersion == null ? {} : { artistWeightLeftDispersion: value.leftDispersion }),
          ...(value.rightDispersion == null ? {} : { artistWeightRightDispersion: value.rightDispersion }),
          ...(value.softBalance == null ? {} : { artistWeightSoftBalance: value.softBalance }),
          drawSeed: freshSeed(),
        })}
      />
      <fieldset className="random-seed-fields wide"><legend>{text.seedMode}</legend><div className="random-seed-modes"><label><input type="radio" name="artist-seed-mode" checked={session.seedMode === "random"} onChange={() => patch({ seedMode: "random" })} /><span>{text.seedRandom}</span></label><label><input type="radio" name="artist-seed-mode" checked={session.seedMode === "fixed"} onChange={() => patch({ seedMode: "fixed" })} /><span>{text.seedFixed}</span></label></div>{session.seedMode === "fixed" && <div className="random-fixed-seed"><NumericDraftInput aria-label={text.seed} min={1} max={2147483647} step={1} value={session.seed} normalize={(value) => Math.min(2_147_483_647, Math.max(1, Math.floor(value)))} onCommit={(seed) => patch({ seed })} /><Button type="button" variant="ghost" onClick={() => patch({ seedMode: "fixed", seed: freshNaiSeed() })}>{text.randomFixedSeed}</Button></div>}</fieldset>
    </section>
    <details className="artist-lab-panel random-generation-settings" open>
      <summary>
        <span>
          <b>{paramText.title}</b>
          <small>{paramText.hint}</small>
        </span>
        <span className="random-generation-header-actions">
          <Button
            type="button"
            variant="ghost"
            onClick={(event) => {
              event.preventDefault();
              const currentParams = useAppStore.getState().params;
              patch({ generationParams: normalizeGenerationParams(currentParams, currentParams) });
            }}
          >
            {paramText.sync}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={async (event) => {
              event.preventDefault();
              if (await confirmAction("仅恢复本页生图参数，保留提示词、图片、收藏、模型与路径。", "恢复默认配置？")) patch({ generationParams: normalizeGenerationParams(undefined, DEFAULT_PARAMS) });
            }}
          >
            {paramText.reset}
          </Button>
        </span>
      </summary>
      <div className="random-generation-grid">
        <label className="wide"><span>{paramText.model}</span><SelectMenuCompat value={session.generationParams.model} onChange={(event) => patchGeneration("model", event.target.value as GenerateParams["model"])}>{NAI_MODELS.map((model) => <option key={model.value} value={model.value}>{model.label}</option>)}</SelectMenuCompat></label>
        <fieldset className="random-size-fields">
          <legend>{paramText.size}</legend>
          <div className="random-size-presets" role="group" aria-label={paramText.size}>
            {RANDOM_SIZE_PRESETS.map((preset, index) => {
              const active = session.generationParams.width === preset.width
                && session.generationParams.height === preset.height;
              return <button
                key={`${preset.width}x${preset.height}`}
                type="button"
                className={active ? "active" : ""}
                aria-pressed={active}
                onClick={() => setSession((current) => ({
                  ...current,
                  generationParams: {
                    ...current.generationParams,
                    width: preset.width,
                    height: preset.height,
                  },
                }))}
              >
                <span>{sizeLabels[index]}</span>
                <b>{preset.width}×{preset.height}</b>
              </button>;
            })}
          </div>
          <label><span>{paramText.width}</span><NumericDraftInput min={64} max={maxNAIDimensionFor(session.generationParams.height)} step={64} value={session.generationParams.width} normalize={(value) => snapNAIDimensionWithinArea(value, session.generationParams.height, session.generationParams.width)} onCommit={(value) => patchGeneration("width", value)} /></label>
          <label><span>{paramText.height}</span><NumericDraftInput min={64} max={maxNAIDimensionFor(session.generationParams.width)} step={64} value={session.generationParams.height} normalize={(value) => snapNAIDimensionWithinArea(value, session.generationParams.width, session.generationParams.height)} onCommit={(value) => patchGeneration("height", value)} /></label>
        </fieldset>
        <label><span>{paramText.steps}</span><NumericDraftInput min={1} max={50} step={1} value={session.generationParams.steps} normalize={(value) => Math.max(1, Math.min(50, Math.floor(value)))} onCommit={(value) => patchGeneration("steps", value)} /></label>
        <label><span>{paramText.cfg}</span><NumericDraftInput min={1} max={10} step={0.1} value={session.generationParams.cfgScale} onCommit={(value) => patchGeneration("cfgScale", value)} /></label>
        <label><span>{paramText.rescale}</span><NumericDraftInput min={0} max={1} step={0.01} value={session.generationParams.cfgRescale} onCommit={(value) => patchGeneration("cfgRescale", value)} /></label>
        <label><span>{paramText.sampler}</span><SelectMenuCompat value={session.generationParams.sampler} onChange={(event) => patchGeneration("sampler", event.target.value as GenerateParams["sampler"])}>{NAI_SAMPLERS.map((sampler) => <option key={sampler.value} value={sampler.value}>{sampler.value}</option>)}</SelectMenuCompat></label>
        {supportsNAINoiseScheduleControl(session.generationParams.model) ? <label><span>{paramText.noise}</span><SelectMenuCompat value={session.generationParams.noiseSchedule} onChange={(event) => patchGeneration("noiseSchedule", event.target.value)}><option value="native">native</option><option value="karras">karras</option><option value="exponential">exponential</option></SelectMenuCompat></label> : null}
        <label><span>{paramText.uc}</span><SelectMenuCompat value={session.generationParams.ucPreset} onChange={(event) => patchGeneration("ucPreset", Number(event.target.value) as GenerateParams["ucPreset"])}>{NAI_UC_PRESETS.map((preset, index) => <option key={preset.value} value={preset.value}>{preset.value} · {ucLabels[index]}</option>)}</SelectMenuCompat></label>
        <label className="wide"><span>{paramText.negative}</span><textarea value={session.generationParams.negativePrompt} onChange={(event) => patchGeneration("negativePrompt", event.target.value)} /></label>
        <QualityPresetControl className="wide" language={language} model={session.generationParams.model} value={session.generationParams.qualityPreset} transparentBackground={session.generationParams.transparentBackground} autoAppendQuotedText={session.generationParams.autoAppendQuotedText !== false} onQuotedTextChange={(value) => patchGeneration("autoAppendQuotedText",value)} onChange={(value) => patchGeneration("qualityPreset", value)} onTransparentChange={(value) => patchGeneration("transparentBackground", value)} />
        <div className="random-generation-toggles wide">
          {supportsNAIVariety(session.generationParams.model) ? <label><input type="checkbox" checked={session.generationParams.variety} onChange={(event) => patchGeneration("variety", event.target.checked)} /><span>{paramText.variety}</span></label> : null}
          {!isNAIV4PlusModel(session.generationParams.model) ? <><label><input type="checkbox" checked={session.generationParams.smea} onChange={(event) => patchGeneration("smea", event.target.checked)} /><span>{paramText.smea}</span></label><label><input type="checkbox" checked={session.generationParams.smeaDyn} onChange={(event) => patchGeneration("smeaDyn", event.target.checked)} /><span>{paramText.smeaDyn}</span></label></> : null}
        </div>
      </div>
    </details>
    <details className="artist-lab-panel artist-weight-tuner">
      <summary><span><b>{tuneText.title}</b><small>{tuneText.hint}</small></span></summary>
      <div className="artist-weight-tuner-grid">
        <label className="wide"><span>{tuneText.input}</span><textarea value={session.weightTuneInput} placeholder="1::artist:foo ::, 0.8::artist:bar ::," onChange={(event) => patch({ weightTuneInput: event.target.value })} /></label>
        <details className="random-custom-tag-workbench artist-weight-tuner-inline-library wide">
          <summary>
            <span><b>{customTagText.library}</b><small>{interpolate(customTagText.selected, { count: selectedCustomTagValues.length })} · {customTagText.hint}</small></span>
            <Icon name="chevronDown" />
          </summary>
          <div className="random-custom-tag-body">
            <label className="random-custom-tag-search">
              <Icon name="search" />
              <input type="search" value={weightTuneTagQuery} placeholder={customTagText.search} onChange={(event) => setWeightTuneTagQuery(event.target.value)} />
              {weightTuneTagQuery && <button type="button" aria-label={customTagText.clear} onClick={() => setWeightTuneTagQuery("")}><Icon name="clear" /></button>}
            </label>
            <div className="random-custom-tag-categories" role="tablist" aria-label={customTagText.library}>
              {RANDOM_CUSTOM_TAG_LIBRARY.map((category) => <button key={category.id} type="button" role="tab" aria-selected={weightTuneTagCategory === category.id} className={weightTuneTagCategory === category.id ? "active" : ""} onClick={() => setWeightTuneTagCategory(category.id)}><span>{customTagCategoryLabel(category, language)}</span><em>{category.tags.length}</em></button>)}
            </div>
            <div className="random-custom-tag-results">
              <div className="random-custom-tag-grid">{weightTuneLibraryItems.map((entry) => {
                const selected = selectedCustomTags.has(entry.tag.toLocaleLowerCase());
                const mode = customTagMode(entry.tag);
                return <article key={entry.tag} className={selected ? "selected" : ""}>
                  <button type="button" className="random-custom-tag-select" aria-pressed={selected} onClick={() => toggleLibraryTag(entry.tag)}>
                    <span className="random-custom-tag-check"><Icon name={selected ? "check" : "plus"} /></span>
                    <span><b>{entry.tag}</b><small>{customTagMeaning(entry, language)}</small></span>
                  </button>
                  {selected && <span className="random-custom-tag-card-modes">
                    <button type="button" className={mode === "always" ? "active" : ""} onClick={() => setCustomTagMode(entry.tag, "always")}>{customTagText.always}</button>
                    <button type="button" className={mode === "random" ? "active" : ""} onClick={() => setCustomTagMode(entry.tag, "random")}>{customTagText.random}</button>
                  </span>}
                </article>;
              })}</div>
            </div>
          </div>
        </details>
        <label><span>{tuneText.count}</span><NumericDraftInput min={1} step={1} value={session.weightTuneCount} normalize={(value) => positiveInteger(value, 1)} onCommit={(weightTuneCount) => patch({ weightTuneCount })} /></label>
        <label><span>{tuneText.variation}</span><NumericDraftInput min={0} max={100} step={1} value={session.weightVariation} onCommit={(weightVariation) => patch({ weightVariation })} /></label>
        <Button className="artist-weight-tuner-submit" variant="primary" disabled={running || !session.weightTuneInput.trim()} onClick={() => void runWeightTuning()}>{tuneText.generate}</Button>
      </div>
    </details>
    <section className="artist-lab-panel artist-queue-panel" data-tool-anchor="plan" tabIndex={-1}><div className="artist-section-heading"><div><h3>{text.preview}</h3><small>{text.previewHint}</small></div><div className="artist-preview-actions"><b>{interpolate(text.pairSummary, { pairs: planned.length, images: plannedComparisons.length })}</b></div></div>{planned.length === 0 ? <div className="artist-queue-empty">{text.empty}</div> : <ol className="artist-combination-queue">{planned.map((recipe, index) => <li key={recipe.id}><span>#{String(index + 1).padStart(2, "0")}</span><div><b className="artist-ab-label">{text.variantPlain}</b><code>{formatArtistCardTags({ prompt: recipe.basePrompt })}</code>{renderFranchiseTerms(recipe)}{session.mutateAuxiliary && <><b className="artist-ab-label">{text.variantMutated}</b><code>{formatArtistCardTags(recipe)}</code>{renderMutationTerms(recipe)}</>}</div></li>)}</ol>}</section>
    <section className="artist-result-toolbar" data-tool-anchor="results" tabIndex={-1}>
      <div className="artist-result-actions"><Button onClick={() => void draw(false)} disabled={running || pool.length === 0}><Icon name="dice" />{text.draw}</Button>{running ? <Button variant="danger" onClick={() => { cancelRef.current = true; void window.naiDesktop.cancel(); }}>{text.stop}</Button> : <Button variant="primary" disabled={loading || pool.length === 0} onClick={() => void run(false)}>{text.generate}</Button>}<Button disabled={running || likedArtists.length === 0} onClick={() => void draw(true)}>{text.refine}</Button><span>{running ? interpolate(text.running, { done: batchDone, total: session.results.length }) : message}</span></div>
      <nav className="artist-result-tabs" aria-label={`${text.preview} / ${favoriteFolderLabel}`}>
        <button type="button" className={!showFavorites ? "active" : ""} aria-pressed={!showFavorites} onClick={() => switchGallery(false)}><span>{text.preview}</span><b>{session.results.length}</b></button>
        <button type="button" className={showFavorites ? "active" : ""} aria-pressed={showFavorites} onClick={() => switchGallery(true)}><span>{favoriteFolderLabel}</span><b>{session.favorites.length}</b></button>
      </nav>
    </section>
    {!showFavorites && session.results.length > 0 && <section className="artist-candidate-grid tool-results-scroll" tabIndex={0} aria-label={text.preview}>{session.results.map((result) => renderCard(result))}</section>}
    {showFavorites && <section className="artist-lab-panel artist-favorites-panel">
      <div className="artist-section-heading">
        <div><h3>{favoriteFolderLabel}</h3><small>{text.favoritesHint}</small></div>
        <FavoriteStyleExport items={session.favorites}/>
        <div className="artist-favorite-model-filter">
          <span>{text.modelGroup}</span>
          <SelectMenu
            value={effectiveFavoriteModelFilter}
            ariaLabel={text.modelGroup}
            options={[{ value: "all", label: `${text.allModels} (${session.favorites.length})` }, ...favoriteModels.map((model) => ({ value: model, label: `${modelLabel(model)} (${session.favorites.filter((item) => resultModel(item) === model).length})` }))]}
            onChange={setFavoriteModelFilter}
          />
        </div>
      </div>
      {session.favorites.length === 0 ? <div className="artist-queue-empty">{text.needLikes}</div> : favoriteGroups.map((group) => <section className="artist-favorite-model-group" key={group.model}>
        <header><span>{text.modelGroup}</span><b>{modelLabel(group.model)}</b><em>{group.items.length}</em></header>
        <div className="artist-candidate-grid">{group.items.map((result) => renderCard(result, true))}</div>
      </section>)}
    </section>}
  </main>
  {stylePreview && <AppPortal><aside
    className={`artist-style-reference-popover ${stylePreview.status}`}
    style={{ left: stylePreview.left, top: stylePreview.top }}
    role="status"
    aria-live="polite"
  >
    <header><span><Icon name="image" />{stylePreviewText.title}</span><b>{stylePreview.tag}</b></header>
    <div className="artist-style-reference-media">
      {stylePreview.status === "loading"
        ? <span className="artist-style-reference-message"><span className="spinner" />{stylePreviewText.loading}</span>
        : stylePreview.result
          ? <img src={stylePreview.result.imageUrl} alt={`${stylePreviewText.title}: ${stylePreview.tag}`} />
          : <span className="artist-style-reference-message"><Icon name="image" />{stylePreviewText.empty}</span>}
    </div>
    <footer><span>{stylePreview.meaning}</span>{stylePreview.result && <small>{stylePreview.result.width}×{stylePreview.result.height}</small>}</footer>
  </aside></AppPortal>}
  {previewResult?.image && <AppPortal><div className="modal-backdrop artist-result-preview-backdrop" role="dialog" aria-modal="true" aria-label={text.previewImage} onMouseDown={() => setPreviewResult(null)}><div className="artist-result-preview" onMouseDown={(event) => event.stopPropagation()}><button type="button" className="artist-result-preview-close" aria-label={text.back} onClick={() => setPreviewResult(null)}><Icon name="close" /></button><PreviewImageViewer onBackgroundClick={()=>setPreviewResult(null)} images={previewItems.map(item=>({src:item.image!.fileUrl,alt:item.prompt}))} index={Math.max(0,previewItems.findIndex(item=>item.id===previewResult.id))} onIndex={index=>setPreviewResult(previewItems[index])}/><footer><b>{modelLabel(resultModel(previewResult))}</b><span>{variantOf(previewResult) === "mutated" ? text.variantMutated : text.variantPlain} · {previewResult.image.width}×{previewResult.image.height}</span></footer></div></div></AppPortal>}
  </>;
}
