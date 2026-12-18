import {searchV5Artists, detailV5Artist} from "./tags-gallery-v5";
import {loadTagsGalleryPage, tagsGalleryDetailUrl, parseTagsGalleryDetail} from "../../src/tags-gallery";
import { galleryImageHeaders, validateGalleryImage, MAX_GALLERY_IMAGE_BYTES } from "../../src/gallery-download";
import { quickCatalogNavigation, quickResolveCollection, quickCollectionType, quickCategories, quickLink, quickMatch, quickSafe, quickSourceUrl } from "../../src/quicktag";
import { type AxiosRequestConfig } from "axios";
import { galleryGet, optionalGalleryValue } from "./gallery-network";
import {naxCollectionUrl,parseNaxAlbumPage,type NaxAlbumPage} from "../../src/nax-gallery";
import { createHash } from "crypto";
import { dialog } from "electron";
import { mkdir, open, rm } from "fs/promises";
import path from "path";
import type {
  OnlineGalleryDetail,
  OnlineGalleryDetailRequest,
  OnlineGalleryDownloadRequest,
  OnlineGalleryDownloadResult,
  OnlineGalleryItem,
  OnlineGalleryMedia,
  OnlineGalleryPage,
  OnlineGallerySearchRequest,
  OnlineGalleryTagGroups,
} from "../../src/online-gallery";
import {
  DEFAULT_GELBOORU_API_KEY,
  DEFAULT_GELBOORU_USER_ID,
  emptyOnlineGalleryTagGroups,
  splitOnlineGalleryTags,
} from "../../src/online-gallery";
import { getSettings, setSetting } from "./store";

const PAGE_SIZE = 60;
const REQUEST_TIMEOUT = 30_000;
const MAX_QUERY_LENGTH = 2_000;
const QUICK_TAG_SOURCE = "https://novelai.quicktagcloud.com/data-source.json";
const USER_AGENT = "Langbai-NovelAI-Studio/Online-Gallery-Client";
const JSON_CACHE_TTL_MS = 10 * 60_000;

type ExternalSource = OnlineGallerySearchRequest["source"];
type JsonRecord = Record<string, unknown>;
type QuickTagCodexMeta = JsonRecord & {
  id: string;
  title: string;
  author: string;
  version: string;
  entryCount: number;
  imagedCount: number;
  cover: string;
  coverCodexId: string;
  nsfw: boolean;
  dataUrl: string;
  assetBaseUrl: string;
  assetPathMode: string;
};
type QuickTagCatalog = {
  baseUrl: string;
  release: string;
  releaseBaseUrl: string;
  siteBaseUrl: string;
  media: { baseUrl: string; imagePrefix: string; originalPrefix: string };
  manifestFiles: Record<string, { sha256: string; size: number }>;
  codexes: QuickTagCodexMeta[];
};
type QuickTagCodex = QuickTagCodexMeta & { entries: JsonRecord[]; source?: string; contributors?: unknown[] };

type TimedValue<T> = { expiresAt: number; promise: Promise<T> };
let quickCatalogCache: TimedValue<QuickTagCatalog> | null = null;
const quickCodexCache = new Map<string, TimedValue<QuickTagCodex>>();
const requestCache = new Map<string, TimedValue<unknown>>();

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function bool(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function page(value: unknown): number {
  const parsed = Math.trunc(number(value));
  return parsed >= 1 && parsed <= 100_000 ? parsed : 1;
}

function pageSize(value: unknown): number {
  const size = number(value);
  return [12, 24, 48, 60].includes(size) ? size : PAGE_SIZE;
}

function query(value: unknown): string {
  return text(value).trim().slice(0, MAX_QUERY_LENGTH);
}

function gelbooruCredentials(request: Pick<OnlineGallerySearchRequest, "gelbooruApiKey" | "gelbooruUserId">) {
  const apiKey = query(request.gelbooruApiKey) || DEFAULT_GELBOORU_API_KEY;
  const userId = query(request.gelbooruUserId) || DEFAULT_GELBOORU_USER_ID;
  if (!apiKey || !userId) throw new Error("GELBOORU_CREDENTIALS_REQUIRED");
  if (!/^\d+$/.test(userId)) throw new Error("GELBOORU_USER_ID_INVALID");
  return { apiKey, userId };
}

function safeSource(value: unknown): ExternalSource {
  if (value === "danbooru" || value === "safebooru" || value === "gelbooru" || value === "quicktag" || value === "tags-gallery") return value;
  throw new Error("Unsupported online gallery source");
}

function safeCollectionId(value: unknown): string {
  const normalized = text(value).trim();
  return /^[a-z0-9][a-z0-9_-]{0,127}$/i.test(normalized) ? normalized : "";
}

function httpsUrl(value: unknown, base?: string): string {
  const raw = text(value).trim();
  if (!raw) return "";
  try {
    const resolved = new URL(raw, base);
    return resolved.protocol === "https:" ? resolved.toString() : "";
  } catch {
    return "";
  }
}

function encodedPath(value: string) {
  return value.split("/").map((part) => encodeURIComponent(decodeURIComponentSafe(part))).join("/");
}

function decodeURIComponentSafe(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function extensionOf(url: string): string | undefined {
  try {
    const extension = new URL(url).pathname.split(".").pop()?.toLowerCase();
    return extension && /^[a-z0-9]{1,10}$/.test(extension) ? extension : undefined;
  } catch {
    return undefined;
  }
}

function headers(referer: string) {
  return {
    Accept: "application/json",
    Referer: referer,
    "User-Agent": USER_AGENT,
  };
}

const MAX_REQUEST_CACHE = 64;
const MAX_QUICK_CODEX_CACHE = 8;

function pruneTimedMap<V extends { expiresAt: number }>(map: Map<string, V>, limit: number): void {
  const now = Date.now();
  for (const [key, value] of map) {
    if (value.expiresAt <= now) map.delete(key);
  }
  while (map.size >= limit) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

function cached<T>(key: string, load: () => Promise<T>, ttl = JSON_CACHE_TTL_MS): Promise<T> {
  const existing = requestCache.get(key) as TimedValue<T> | undefined;
  if (existing && existing.expiresAt > Date.now()) {
    requestCache.delete(key);
    requestCache.set(key, existing as TimedValue<unknown>);
    return existing.promise;
  }
  pruneTimedMap(requestCache, MAX_REQUEST_CACHE);
  const value: TimedValue<T> = { expiresAt: Date.now() + ttl, promise: load() };
  requestCache.set(key, value as TimedValue<unknown>);
  value.promise.catch(() => {if(requestCache.get(key)===value)requestCache.delete(key);});
  return value.promise;
}

function sourceUrl(source: "danbooru" | "safebooru", id: string) {
  const base = source === "safebooru" ? "https://safebooru.donmai.us" : "https://danbooru.donmai.us";
  return `${base}/posts/${encodeURIComponent(id)}`;
}

function makeMedia(id: string, preview: string, display: string, download: string, width: number, height: number): OnlineGalleryMedia {
  const best = download || display || preview;
  return {
    id,
    previewUrl: preview || display || download,
    displayUrl: display || download || preview,
    downloadUrl: best,
    width: Math.max(0, Math.trunc(width)),
    height: Math.max(0, Math.trunc(height)),
    extension: extensionOf(best),
  };
}

function parseDonmaiPost(value: unknown, source: "danbooru" | "safebooru"): OnlineGalleryItem {
  const post = record(value);
  const id = text(post.id);
  const tags: OnlineGalleryTagGroups = {
    artists: splitOnlineGalleryTags(post.tag_string_artist),
    characters: splitOnlineGalleryTags(post.tag_string_character),
    copyrights: splitOnlineGalleryTags(post.tag_string_copyright),
    general: splitOnlineGalleryTags(post.tag_string_general),
    meta: splitOnlineGalleryTags(post.tag_string_meta),
  };
  const allTags = splitOnlineGalleryTags(post.tag_string);
  const preview = httpsUrl(post.preview_file_url);
  const display = httpsUrl(post.large_file_url ?? post.sample_url ?? post.file_url);
  const download = httpsUrl(post.file_url ?? post.large_file_url ?? post.sample_url);
  return {
    source,
    id,
    kind: "work",
    title: tags.characters[0] || tags.copyrights[0] || `#${id}`,
    author: tags.artists.join(", "),
    description: allTags.slice(0, 16).join(" · "),
    createdAt: text(post.created_at),
    rating: text(post.rating || "g"),
    score: number(post.score),
    favoriteCount: number(post.fav_count),
    viewCount: 0,
    mediaCount: 1,
    prompt: allTags.join(", "),
    negativePrompt: "",
    tags,
    cover: makeMedia(`${source}:${id}:0`, preview, display, download, number(post.image_width), number(post.image_height)),
    sourceUrl: sourceUrl(source, id),
  };
}

function normalizeGelbooruPosts(value: unknown): JsonRecord[] {
  if (Array.isArray(value)) return value.map(record);
  const root = record(value);
  const posts = Array.isArray(root.post) ? root.post : [];
  return posts.map(record);
}

function parseGelbooruPost(value: unknown): OnlineGalleryItem {
  const post = record(value);
  const id = text(post.id);
  const allTags = splitOnlineGalleryTags(post.tags);
  const preview = httpsUrl(post.preview_url);
  const display = httpsUrl(post.sample_url ?? post.file_url);
  const download = httpsUrl(post.file_url ?? post.sample_url);
  return {
    source: "gelbooru",
    id,
    kind: "work",
    title: `#${id}`,
    author: text(post.owner),
    description: allTags.slice(0, 16).join(" · "),
    createdAt: text(post.created_at),
    rating: text(post.rating || "general"),
    score: number(post.score),
    favoriteCount: 0,
    viewCount: 0,
    mediaCount: 1,
    prompt: allTags.join(", "),
    negativePrompt: "",
    tags: { ...emptyOnlineGalleryTagGroups(), general: allTags },
    cover: makeMedia(`gelbooru:${id}:0`, preview, display, download, number(post.width), number(post.height)),
    sourceUrl: `https://gelbooru.com/index.php?page=post&s=view&id=${encodeURIComponent(id)}`,
  };
}

let safebooruFallbackUntil = 0;
const SAFEBOORU_FALLBACK_TTL_MS = 10 * 60_000;

function canFallbackSafebooruToDanbooru(error: unknown): boolean {
  const failure = error as { response?: { status?: number }; code?: string; message?: string } | null;
  const status = failure?.response?.status;
  return status === 403 || status === 502 || status === 503 || status === 504 || status === undefined;
}

async function fetchDonmai(request: OnlineGallerySearchRequest): Promise<OnlineGalleryPage> {
  const source = request.source as "danbooru" | "safebooru";
  const preferFallback = source === "safebooru" && safebooruFallbackUntil > Date.now();
  const primaryBase = source === "safebooru" && !preferFallback ? "https://safebooru.donmai.us" : "https://danbooru.donmai.us";
  const targetPage = page(request.page);
  const targetPageSize = pageSize(request.pageSize);
  const rawQuery = query(request.query);
  const safeOnly = source === "safebooru" ? true : request.safeOnly !== false;
  const tags = [rawQuery, safeOnly ? "rating:g" : ""].filter(Boolean).join(" ");
  const key = `${source}:search:${targetPage}:${targetPageSize}:${tags}`;
  return cached(key, async () => {
    const readFromBase = async (base: string) => {
      const countPromise = cached(`${source}:${base}:count:${tags}`, () => galleryGet(`${base}/counts/posts.json`, {
        params: { tags }, timeout: 3_000, headers: headers(base),
      })).catch(() => null);
      const response = await galleryGet(`${base}/posts.json`, {
        params: { tags, limit: targetPageSize, page: targetPage },
        timeout: REQUEST_TIMEOUT, headers: headers(base),
      });
      const countResponse = await optionalGalleryValue(countPromise);
      const raw = Array.isArray(response.data) ? response.data : [];
      const items = raw.map((post) => parseDonmaiPost(post, source)).filter((item) => item.id && item.cover.previewUrl);
      const count = record(record(countResponse?.data).counts).posts;
      const total = count != null && Number.isFinite(Number(count)) && Number(count) >= 0 ? Number(count) : undefined;
      return {
        source,
        page: targetPage,
        pageSize: targetPageSize,
        total,
        hasMore: total != null
          ? targetPage * targetPageSize < total
          : raw.length >= targetPageSize,
        items,
      };
    };
    try {
      return await readFromBase(primaryBase);
    } catch (error) {
      if (source !== "safebooru" || preferFallback || !canFallbackSafebooruToDanbooru(error)) throw error;
      // Remember Cloudflare 403 / upstream failure for 10 min so subsequent pages load immediately.
      safebooruFallbackUntil = Date.now() + SAFEBOORU_FALLBACK_TTL_MS;
      return await readFromBase("https://danbooru.donmai.us");
    }
  });
}

async function fetchGelbooru(request: OnlineGallerySearchRequest): Promise<OnlineGalleryPage> {
  const targetPage = page(request.page);
  const targetPageSize = pageSize(request.pageSize);
  const rawQuery = query(request.query);
  const safeOnly = request.safeOnly !== false;
  const tags = [rawQuery, safeOnly ? "rating:general" : ""].filter(Boolean).join(" ");
  const { apiKey, userId } = gelbooruCredentials(request);
  const key = `gelbooru:search:${targetPage}:${targetPageSize}:${tags}:${userId}:${createHash("sha256").update(apiKey).digest("hex")}`;
  return cached(key, async () => {
    const response = await galleryGet("https://gelbooru.com/index.php", {
      params: {
        page: "dapi",
        s: "post",
        q: "index",
        json: 1,
        limit: targetPageSize,
        pid: targetPage - 1,
        tags,
        ...(apiKey && userId ? { api_key: apiKey, user_id: userId } : {}),
      },
      timeout: REQUEST_TIMEOUT,
      headers: headers("https://gelbooru.com/"),
    });
    const raw = normalizeGelbooruPosts(response.data);
    const items = raw.map(parseGelbooruPost).filter((item) => item.id && item.cover.previewUrl);
    const total = number(record(response.data)["@attributes"] && record(record(response.data)["@attributes"]).count) || undefined;
    return {
      source: "gelbooru",
      page: targetPage,
      pageSize: targetPageSize,
      total,
      hasMore: raw.length >= targetPageSize,
      items,
    };
  });
}

function normalizeQuickMeta(value: unknown): QuickTagCodexMeta {
  const item = record(value);
  return {
    ...item,
    id: safeCollectionId(item.id),
    title: text(item.title),
    author: text(item.author),
    version: text(item.version),
    entryCount: number(item.entryCount),
    imagedCount: number(item.imagedCount),
    cover: text(item.cover),
    coverCodexId: safeCollectionId(item.coverCodexId),
    nsfw: bool(item.nsfw),
    dataUrl: httpsUrl(item.dataUrl),
    assetBaseUrl: httpsUrl(item.assetBaseUrl),
    assetPathMode: text(item.assetPathMode),
  };
}

function ensureQuickUrl(value: string, allowedHosts: Set<string>) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !allowedHosts.has(url.hostname)) throw new Error("QuickTagCloud returned an untrusted data host");
  return url;
}

async function fetchJson(value: string, referer: string): Promise<unknown> {
  const response = await quickGet(value, {
    timeout: REQUEST_TIMEOUT,
    headers: headers(referer),
  });
  return response.data as unknown;
}

// Retry only idempotent public reads after transient transport/server errors.
async function quickGet<T = unknown>(url: string, options: AxiosRequestConfig) {
  const deadline = Date.now() + Number(options.timeout ?? REQUEST_TIMEOUT);
  for (let attempt = 0; ; attempt++) {
    try { return await galleryGet<T>(url, { ...options, timeout: Math.max(1, deadline - Date.now()) }); }
    catch (error) {
      const failure = error as { code?: string; response?: { status?: number } };
      const transient = ["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "ECONNABORTED", "ERR_NETWORK"].includes(failure.code ?? "") || [502, 503, 504].includes(failure.response?.status ?? 0);
      if (attempt >= 1 || !transient || deadline - Date.now() <= 250) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

async function loadQuickCatalog(): Promise<QuickTagCatalog> {
  if (quickCatalogCache && quickCatalogCache.expiresAt > Date.now()) return quickCatalogCache.promise;
  const promise = (async () => {
    const source = record(await fetchJson(QUICK_TAG_SOURCE, "https://novelai.quicktagcloud.com/"));
    const baseUrl = httpsUrl(source.baseUrl);
    const pointerName = text(source.pointer);
    const allowedHosts = new Set(["assets.quicktagcloud.com", "novelai.quicktagcloud.com"]);
    if (!baseUrl || !/^[-a-z0-9_/]+\.json$/i.test(pointerName)) throw new Error("Invalid QuickTagCloud data source");
    const pointerUrl = ensureQuickUrl(new URL(pointerName, `${baseUrl.replace(/\/+$/, "")}/`).toString(), allowedHosts);
    const pointer = record(await fetchJson(pointerUrl.toString(), "https://novelai.quicktagcloud.com/"));
    const release = safeCollectionId(pointer.release);
    const manifestPath = text(pointer.manifest);
    if (!release || !/^releases\/[a-z0-9_-]+\/manifest\.json$/i.test(manifestPath)) throw new Error("Invalid QuickTagCloud release pointer");
    const releaseBaseUrl = `${baseUrl.replace(/\/+$/, "")}/releases/${encodeURIComponent(release)}/`;
    const manifest = record(await fetchJson(ensureQuickUrl(new URL(manifestPath, `${baseUrl.replace(/\/+$/, "")}/`).toString(), allowedHosts).toString(), "https://novelai.quicktagcloud.com/"));
    const files = record(manifest.files);
    const [codexesRaw, mediaRaw] = await Promise.all([
      fetchJson(`${releaseBaseUrl}codexes.json`, "https://novelai.quicktagcloud.com/"),
      fetchJson(`${releaseBaseUrl}media.json`, "https://novelai.quicktagcloud.com/"),
    ]);
    const media = record(mediaRaw);
    return {
      baseUrl,
      release,
      releaseBaseUrl,
      siteBaseUrl: "https://novelai.quicktagcloud.com",
      media: {
        baseUrl: httpsUrl(media.baseUrl) || "https://assets.quicktagcloud.com",
        imagePrefix: text(media.imagePrefix) || "images",
        originalPrefix: text(media.originalPrefix) || "originals",
      },
      manifestFiles: Object.fromEntries(Object.entries(files).map(([name, metadata]) => {
        const item = record(metadata);
        return [name, { sha256: text(item.sha256), size: number(item.size) }];
      })),
      codexes: list(codexesRaw).map(normalizeQuickMeta).filter((item) => item.id),
    };
  })();
  quickCatalogCache = { expiresAt: Date.now() + 30 * 60_000, promise };
  promise.catch(() => { if(quickCatalogCache?.promise===promise)quickCatalogCache = null; });
  return promise;
}

function quickAssetUrl(catalog: QuickTagCatalog, codex: QuickTagCodexMeta, file: string, kind: "image" | "original", assetCodexId = "") {
  if (!file) return "";
  const absolute = httpsUrl(file);
  if (absolute) return absolute;
  if (codex.assetPathMode === "relative" && codex.assetBaseUrl) {
    return httpsUrl(encodedPath(file), `${codex.assetBaseUrl.replace(/\/+$/, "")}/`);
  }
  const prefix = kind === "original" ? catalog.media.originalPrefix : catalog.media.imagePrefix;
  const collection = assetCodexId || codex.coverCodexId || codex.id;
  return `${catalog.media.baseUrl.replace(/\/+$/, "")}/${encodedPath(prefix)}/${encodedPath(collection)}/${encodedPath(file)}`;
}

function quickCollectionItem(catalog: QuickTagCatalog, codex: QuickTagCodexMeta): OnlineGalleryItem {
  const cover = quickAssetUrl(catalog, codex, codex.cover, "image");
  return {
    source: "quicktag",
    id: codex.id,
    kind: "collection",
    collectionId: codex.id,
    title: codex.title || codex.id,
    author: codex.author,
    description: `${codex.version || "—"} · ${codex.entryCount} 条`,
    createdAt: codex.version,
    rating: codex.nsfw ? "explicit" : "general",
    score: 0,
    favoriteCount: 0,
    viewCount: 0,
    mediaCount: codex.imagedCount,
    prompt: "",
    negativePrompt: "",
    tags: emptyOnlineGalleryTagGroups(),
    cover: makeMedia(`quicktag:${codex.id}:cover`, cover, cover, cover, 0, 0),
    sourceUrl: quickSourceUrl(codex.id),
  };
}

async function loadQuickCodex(catalog: QuickTagCatalog, id: string): Promise<QuickTagCodex> {
  const meta = catalog.codexes.find((item) => item.id === id);
  if (!meta) throw new Error("QuickTagCloud collection was not found");
  const cacheKey = `${catalog.release}:${id}`;
  const cachedCodex = quickCodexCache.get(cacheKey);
  if (cachedCodex && cachedCodex.expiresAt > Date.now()) return cachedCodex.promise;
  const promise = (async () => {
    const canonicalPath = `${id}.json`;
    const url = meta.dataUrl || `${catalog.releaseBaseUrl}${encodedPath(canonicalPath)}`;
    const response = await quickGet<ArrayBuffer>(url, {
      responseType: "arraybuffer",
      timeout: REQUEST_TIMEOUT,
      maxContentLength: 32 * 1024 * 1024,
      maxBodyLength: 32 * 1024 * 1024,
      headers: headers(catalog.siteBaseUrl),
    });
    const bytes = Buffer.from(response.data);
    const manifestEntry = meta.dataUrl ? undefined : catalog.manifestFiles[canonicalPath];
    if (manifestEntry) {
      const sha = createHash("sha256").update(bytes).digest("hex");
      if (bytes.length !== manifestEntry.size || sha !== manifestEntry.sha256) throw new Error("QuickTagCloud collection integrity check failed");
    }
    const parsed = record(JSON.parse(bytes.toString("utf8")));
    return {
      ...meta,
      ...parsed,
      id: meta.id,
      title: text(parsed.title) || meta.title,
      author: text(parsed.author) || meta.author,
      version: text(parsed.version) || meta.version,
      entries: list(parsed.entries).map(record),
    };
  })();
  pruneTimedMap(quickCodexCache, MAX_QUICK_CODEX_CACHE);
  quickCodexCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60_000, promise });
  promise.catch(() => {if(quickCodexCache.get(cacheKey)?.promise===promise)quickCodexCache.delete(cacheKey);});
  return promise;
}

function quickEntryImages(catalog: QuickTagCatalog, codex: QuickTagCodex, entry: JsonRecord, entryId: string): OnlineGalleryMedia[] {
  const values = list(entry.images).map(record);
  if (!values.length && (entry.image || entry.original)) values.push({ path: entry.image, original: entry.original });
  const assetCodexId = safeCollectionId(entry.assetCodexId) || codex.id;
  return values.map((image, index) => {
    const imagePath = text(image.path ?? image.image ?? entry.image);
    const originalPath = text(image.original ?? entry.original) || imagePath;
    const preview = quickAssetUrl(catalog, codex, imagePath, "image", assetCodexId);
    const original = quickAssetUrl(catalog, codex, originalPath, "original", assetCodexId) || preview;
    return makeMedia(
      `quicktag:${codex.id}:${entryId}:${index}`,
      preview,
      preview,
      original,
      number(image.width ?? entry.imageWidth),
      number(image.height ?? entry.imageHeight),
    );
  }).filter((media) => media.previewUrl);
}

function quickEntryItem(catalog: QuickTagCatalog, codex: QuickTagCodex, entry: JsonRecord, index: number): OnlineGalleryItem {
  const id = text(entry.id) || `${codex.id}_${index + 1}`;
  const media = quickEntryImages(catalog, codex, entry, id);
  const prompt = text(entry.tags ?? entry.prompt);
  const path = list(entry.path).map(text).filter(Boolean);
  return {
    source: "quicktag",
    id,
    kind: "work",
    collectionId: codex.id,
    title: text(entry.title) || id,
    author: [text(entry.credit), text(entry.author), codex.author].filter(Boolean).filter((value, position, all) => all.indexOf(value) === position).join(" · "),
    description: text(entry.note) || path.join(" / "),
    createdAt: codex.version,
    rating: codex.nsfw || !quickSafe(entry) ? "explicit" : "general",
    score: 0,
    favoriteCount: 0,
    viewCount: 0,
    mediaCount: media.length,
    prompt,
    negativePrompt: text(entry.negative ?? entry.negativePrompt),
    tags: { ...emptyOnlineGalleryTagGroups(), general: prompt.split(",").map((tag) => tag.trim()).filter(Boolean) },
    cover: media[0] ?? makeMedia(`quicktag:${codex.id}:${id}:0`, "", "", "", 0, 0),
    sourceUrl: quickSourceUrl(codex.id, id, path),
  };
}

async function fetchQuickTag(request: OnlineGallerySearchRequest): Promise<OnlineGalleryPage> {
  const catalog = await loadQuickCatalog();
  const link = quickLink(query(request.query));
  const search = link?.query ?? query(request.query);
  const safeOnly = request.safeOnly !== false;
  const collectionId = quickResolveCollection(catalog.codexes, safeCollectionId(link?.collectionId ?? request.collectionId));
  const collectionType = collectionId ? quickCollectionType(catalog.codexes.find(c => c.id === collectionId)?.type) : request.collectionType ?? "";
  let categoryPath = link?.path.length ? link.path : request.categoryPath ?? [];
  const available = catalog.codexes.filter((item) => (!safeOnly || !item.nsfw) && (!collectionType || quickCollectionType(item.type) === collectionType));
  const navigation: NonNullable<OnlineGalleryPage["navigation"]> = { ...quickCatalogNavigation(catalog.codexes, safeOnly), collectionType, categories: [] as ReturnType<typeof quickCategories>, categoryPath, failedCollections: [] as string[], release: catalog.release };
  const targetPageSize = pageSize(request.pageSize);
  const slice = (filtered: OnlineGalleryItem[], title = ""): OnlineGalleryPage => {
    const targetPage = Math.min(page(request.page), Math.max(1, Math.ceil(filtered.length / targetPageSize)));
    const offset = (targetPage - 1) * targetPageSize;
    return { source: "quicktag", page: targetPage, pageSize: targetPageSize, total: filtered.length, hasMore: offset + targetPageSize < filtered.length, collectionId, collectionTitle: title, navigation, items: filtered.slice(offset, offset + targetPageSize) };
  };
  if (!collectionId && !request.searchAll) {
    const filtered = available.filter((item) => quickMatch({...item, tags:item.id}, search));
    return slice(filtered.map((item) => quickCollectionItem(catalog, item)));
  }
  if (!collectionId) {
    if (!search.trim()) return slice([]);
    const groups: OnlineGalleryItem[][] = Array.from({length:available.length},()=>[]);
    const deadline = Date.now() + 20_000;
    let next = 0;
    await Promise.all(Array.from({length:Math.min(3,available.length)},async()=>{
      while(next < available.length) {
        const index = next++, meta = available[index];
        const remaining = deadline - Date.now();
        if (remaining <= 0) { navigation.failedCollections.push(meta.title); continue; }
        try { const codex = await optionalGalleryValue(loadQuickCodex(catalog, meta.id), remaining);
          if (!codex) throw new Error("QuickTagCloud search time budget exceeded"); groups[index] = codex.entries.flatMap((entry,i) => (!safeOnly || quickSafe(entry)) && quickMatch(entry,search) ? [quickEntryItem(catalog,codex,entry,i)] : []); }
        catch { navigation.failedCollections.push(meta.title); }
      }
    }));
    return slice(groups.flat());
  }
  const codex = await loadQuickCodex(catalog, collectionId);
  if (safeOnly && codex.nsfw) throw new Error("This QuickTagCloud collection is hidden by the all-ages filter");
  const visible = codex.entries.filter((entry)=>!safeOnly || quickSafe(entry));
  navigation.categories = quickCategories(visible, codex.tree, codex.emptyCategories);
  navigation.declaredCount = catalog.codexes.find(c => c.id === collectionId)?.entryCount;
  navigation.loadedCount = codex.entries.length;
  if (link?.code && !link.path.length) {
    const matches = quickCategories(codex.entries, codex.tree, codex.emptyCategories).filter((c)=>c.code===link.code);
    if(matches.length !== 1) throw new Error("QuickTagCloud category link is obsolete or ambiguous");
    categoryPath = matches[0].path;
  }
  navigation.categoryPath = categoryPath;
  const filtered = codex.entries.flatMap((entry,index)=> {
    const entryPath = list(entry.path).map(text);
    return (!safeOnly || quickSafe(entry)) && categoryPath.every((part,i)=>entryPath[i]===part) && (!link?.entry || text(entry.id)===(record(codex.entryAliases)[link.entry] ?? link.entry)) && quickMatch(entry,search) ? [quickEntryItem(catalog,codex,entry,index)] : [];
  });
  return slice(filtered,codex.title);
}

export async function searchOnlineGallery(raw: unknown): Promise<OnlineGalleryPage> {
  const input = record(raw);
  const request: OnlineGallerySearchRequest = {
    source: safeSource(input.source),
    page: page(input.page),
    pageSize: pageSize(input.pageSize),
    query: query(input.query),
    sort: input.sort === "favs" || input.sort === "count" || input.sort === "name" ? input.sort : "score",
    collectionId: safeCollectionId(input.collectionId),
    categoryPath: list(input.categoryPath).filter((s): s is string => typeof s === "string").slice(0, 16),
    searchAll: input.searchAll === true,
    collectionType: query(input.collectionType),
    safeOnly: input.safeOnly !== false,
    gelbooruApiKey: query(input.gelbooruApiKey),
    gelbooruUserId: query(input.gelbooruUserId),
  };
  if (request.source === "danbooru" || request.source === "safebooru") return fetchDonmai(request);
  if (request.source === "gelbooru") return fetchGelbooru(request);
  if (request.source === "tags-gallery" && (!request.categoryPath?.length || request.categoryPath[0] === "v5_artist"))
    return searchV5Artists(request.page ?? 1, request.pageSize ?? 12, request.query ?? "", input.sort == null || input.sort === "favs" ? "favs" : request.sort);
  if (request.source === "tags-gallery") return loadTagsGalleryPage(fetchTagsHtml,request.categoryPath?.[0] ?? "artist",request.page,request.pageSize,request.query,request.sort);
  return fetchQuickTag(request);
}

async function fetchDonmaiDetail(request: OnlineGalleryDetailRequest): Promise<OnlineGalleryDetail> {
  const source = request.source as "danbooru" | "safebooru";
  const preferFallback = source === "safebooru" && safebooruFallbackUntil > Date.now();
  const primaryBase = source === "safebooru" && !preferFallback ? "https://safebooru.donmai.us" : "https://danbooru.donmai.us";
  if (!/^\d+$/.test(request.id)) throw new Error("Invalid post id");
  const readDetail = async (base: string) => {
    const response = await galleryGet(`${base}/posts/${request.id}.json`, {
      timeout: REQUEST_TIMEOUT,
      headers: headers(base),
    });
    const item = parseDonmaiPost(response.data, source);
    return { item, media: [item.cover], prompt: item.prompt, negativePrompt: "", note: "", categoryPath: [], metadata: record(response.data) };
  };
  try {
    return await readDetail(primaryBase);
  } catch (error) {
    if (source !== "safebooru" || preferFallback || !canFallbackSafebooruToDanbooru(error)) throw error;
    safebooruFallbackUntil = Date.now() + SAFEBOORU_FALLBACK_TTL_MS;
    return await readDetail("https://danbooru.donmai.us");
  }
}

async function fetchGelbooruDetail(request: OnlineGalleryDetailRequest): Promise<OnlineGalleryDetail> {
  if (!/^\d+$/.test(request.id)) throw new Error("Invalid post id");
  const { apiKey, userId } = gelbooruCredentials(request);
  const response = await galleryGet("https://gelbooru.com/index.php", {
    params: {
      page: "dapi",
      s: "post",
      q: "index",
      json: 1,
      id: request.id,
      api_key: apiKey,
      user_id: userId,
    },
    timeout: REQUEST_TIMEOUT,
    headers: headers("https://gelbooru.com/"),
  });
  const raw = normalizeGelbooruPosts(response.data)[0];
  if (!raw) throw new Error("Gelbooru post was not found");
  const item = parseGelbooruPost(raw);
  return { item, media: [item.cover], prompt: item.prompt, negativePrompt: "", note: "", categoryPath: [], metadata: raw };
}

async function fetchQuickDetail(request: OnlineGalleryDetailRequest): Promise<OnlineGalleryDetail> {
  const catalog = await loadQuickCatalog();
  const collectionId = safeCollectionId(request.collectionId);
  if (!collectionId) throw new Error("QuickTagCloud collection id is required");
  const codex = await loadQuickCodex(catalog, collectionId);
  const index = codex.entries.findIndex((entry, position) => (text(entry.id) || `${codex.id}_${position + 1}`) === request.id);
  if (index < 0) throw new Error("QuickTagCloud entry was not found");
  const entry = codex.entries[index];
  const item = quickEntryItem(catalog, codex, entry, index);
  return {
    item,
    media: quickEntryImages(catalog, codex, entry, item.id),
    prompt: item.prompt,
    negativePrompt: item.negativePrompt,
    note: text(entry.note),
    categoryPath: list(entry.path).map(text).filter(Boolean),
    metadata: { collectionId: codex.id, collectionTitle: codex.title, collectionVersion: codex.version, entry },
  };
}

export async function getOnlineGalleryDetail(raw: unknown): Promise<OnlineGalleryDetail> {
  const input = record(raw);
  const request: OnlineGalleryDetailRequest = {
    source: safeSource(input.source),
    id: text(input.id).trim().slice(0, 256),
    collectionId: safeCollectionId(input.collectionId),
    gelbooruApiKey: query(input.gelbooruApiKey),
    gelbooruUserId: query(input.gelbooruUserId),
  };
  if (!request.id) throw new Error("Online gallery item id is required");
  if (request.source === "danbooru" || request.source === "safebooru") return fetchDonmaiDetail(request);
  if (request.source === "gelbooru") return fetchGelbooruDetail(request);
  if (request.source === "tags-gallery" && request.id.startsWith("v5_artist/")) return detailV5Artist(request.id);
  if (request.source === "tags-gallery") return parseTagsGalleryDetail(await fetchTagsHtml(tagsGalleryDetailUrl(request.id)),request.id);
  return fetchQuickDetail(request);
}

const naxCache=new Map<string,{at:number; pending:Promise<NaxAlbumPage>}>();
export async function readNaxGallery(collection:unknown,page:unknown=1):Promise<NaxAlbumPage> {
 const url=naxCollectionUrl(collection,page),key=url.href;
 const prior=naxCache.get(key);
 if(prior&&Date.now()-prior.at<10*60_000)return prior.pending;
 if(naxCache.size>=16)naxCache.delete(naxCache.keys().next().value!);
 const pending=galleryGet<string>(key,{responseType:"text",timeout:25000,maxRedirects:0,maxContentLength:8*1024*1024,
   headers:{Accept:"text/html","Accept-Encoding":"gzip, deflate, br","User-Agent":USER_AGENT}}).then(response=>parseNaxAlbumPage(response.data,String(collection),Number(page)));
 naxCache.set(key,{at:Date.now(),pending});
 try{return await pending;}catch(error){if(naxCache.get(key)?.pending===pending)naxCache.delete(key);throw error;}
}

export function clearOnlineGalleryDataCache() {
  safebooruFallbackUntil = 0;
  naxCache.clear();
  quickCatalogCache = null;
  quickCodexCache.clear();
  requestCache.clear();
}

function safeDownloadPart(value: unknown, fallback: string) {
  const normalized = text(value).trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/g, "");
  return (normalized || fallback).slice(0, 96);
}

function safeDownloadUrl(value: unknown) {
  const raw = httpsUrl(value);
  if (!raw) return "";
  const parsed = new URL(raw);
  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host === "0.0.0.0" || host === "127.0.0.1" || host === "::1") return "";
  if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return "";
  return parsed.toString();
}

// Exclusive creation prevents simultaneous downloads from overwriting each other.
async function saveGalleryImage(directory: string, base: string, extension: string, bytes: Buffer) {
  for (let suffix = 0; suffix < 10_000; suffix += 1) {
    const target = path.join(directory, `${base}${suffix ? ` (${suffix})` : ""}.${extension}`);
    let handle;
    try { handle = await open(target, "wx"); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "EEXIST") continue; throw error; }
    try { await handle.writeFile(bytes); }
    catch (error) { await handle.close(); await rm(target, { force: true }).catch(() => undefined); throw error; }
    await handle.close();
    return target;
  }
  throw new Error("FILENAME_EXHAUSTED");
}

function downloadFailure(error: unknown) {
  const value = error as { response?: { status?: number }; code?: string; message?: string };
  if (value.response?.status) return `HTTP_${value.response.status}`;
  if (["IMAGE_TOO_LARGE", "INVALID_IMAGE_RESPONSE", "INVALID_IMAGE_URL", "FILENAME_EXHAUSTED"].includes(value.message ?? "")) return value.message!;
  if (/^[A-Z][A-Z0-9_]{1,48}$/.test(value.code ?? "")) return value.code!;
  return "DOWNLOAD_FAILED";
}

export async function selectOnlineGalleryDownloadDir(): Promise<string | null> {
  const settings = getSettings();
  const result = await dialog.showOpenDialog({
    title: "选择在线画廊下载目录",
    defaultPath: settings.onlineGalleryDownloadDir?.trim() || settings.outputDir,
    properties: ["openDirectory", "createDirectory"],
  });
  const selected = result.canceled ? "" : result.filePaths[0]?.trim() ?? "";
  if (!selected) return null;
  setSetting("onlineGalleryDownloadDir", selected);
  return selected;
}

export async function downloadOnlineGalleryImages(raw: unknown): Promise<OnlineGalleryDownloadResult> {
  const input = record(raw) as unknown as OnlineGalleryDownloadRequest;
  const source = text(input.source).trim();
  if (!["aitag", "artist-ranking", "safebooru", "danbooru", "gelbooru", "quicktag", "tags-gallery"].includes(source)) throw new Error("Invalid gallery source");
  const images = list(input.images).map((entry, index) => {
    const item = record(entry);
    return { id: safeDownloadPart(item.id, String(index + 1)), url: safeDownloadUrl(item.url) };
  });
  if (!images.length) throw new Error("No downloadable gallery images were supplied");
  if (images.length > 1000) throw new Error("Gallery download batch exceeds 1000 images");

  let settings = getSettings();
  let downloadRoot = settings.onlineGalleryDownloadDir?.trim() ?? "";
  if (!downloadRoot) {
    downloadRoot = await selectOnlineGalleryDownloadDir() ?? "";
    if (!downloadRoot) {
      return { ok: false, cancelled: true, savedPaths: [], failed: 0, outputDir: "", message: "Download cancelled" };
    }
    settings = getSettings();
  }
  const folder = safeDownloadPart(`${input.title || "work"}-${input.itemId || Date.now()}`, "work");
  const outputDir = path.join(downloadRoot, "Online Gallery", safeDownloadPart(source, "gallery"), folder);
  await mkdir(outputDir, { recursive: true });
  const savedPaths: string[] = [];
  const failures: { id: string; reason: string }[] = [];
  for (let index = 0; index < images.length; index += 1) {
    const image = images[index];
    try {
      if (!image.url) throw new Error("INVALID_IMAGE_URL");
      const response = await galleryGet<ArrayBuffer>(image.url, {
        responseType: "arraybuffer",
        timeout: 120_000,
        maxContentLength: MAX_GALLERY_IMAGE_BYTES,
        headers: galleryImageHeaders(source),
      });
      const bytes = Buffer.from(response.data);
      const extension = validateGalleryImage(bytes, String(response.headers?.["content-type"] ?? ""));
      savedPaths.push(await saveGalleryImage(outputDir, `${String(index + 1).padStart(2, "0")}-${image.id}`, extension, bytes));
    } catch (error) {
      failures.push({ id: image.id, reason: downloadFailure(error) });
    }
  }
  const failed = failures.length;
  return {
    ok: savedPaths.length > 0 && failed === 0,
    savedPaths,
    failed,
    failures,
    outputDir,
    message: `${savedPaths.length} saved, ${failed} failed`,
  };
}

function fetchTagsHtml(url:string):Promise<string>{
 return cached(`tags:${url}`,async()=>{const response=await galleryGet<string>(url,{responseType:'text',timeout:REQUEST_TIMEOUT,maxContentLength:5_000_000,headers:{...headers('https://tags.gallery/'),Accept:'text/html'},});return response.data;});
}
