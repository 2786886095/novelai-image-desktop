import { galleryGet } from "./gallery-network";
import { readAitagResponse, aitagTransportError, type AitagResponseKind } from "./aitag-response";
import type { AitagSearchRequest } from "../../src/aitag";
import { AITAG_PAGE_SIZE, aitagImageUrl, normalizeAitagConfig, normalizeAitagDetail, normalizeAitagSearch } from "../../src/aitag";
import { cacheAitagImage } from "./aitag-cache";

const API_BASE = "https://aitag.win";
const AITAG_API_PAGE_SIZE = 60;
const REQUEST_TIMEOUT = 30_000;
const MAX_SEARCH_LENGTH = 2_000;
const DATA_CACHE_TTL_MS = 10 * 60_000;
const MAX_SEARCH_CACHE = 64;
const MAX_WORK_CACHE = 200;
type CachedRequest = { expires: number; promise: Promise<unknown> };
let configCache: CachedRequest | null = null;
const searchCache = new Map<string, CachedRequest>();
const workCache = new Map<number, CachedRequest>();

function setBoundedCache<K>(map: Map<K, CachedRequest>, key: K, value: CachedRequest, limit: number): void {
  map.delete(key);
  if (!value.expires) return;
  const now = Date.now();
  for (const [k, entry] of map) {
    if (entry.expires <= now) map.delete(k);
  }
  while (map.size >= limit) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
  map.set(key, value);
}
let defaultSnapshot: { config: unknown; search: unknown } | null = null;
let defaultFreshInFlight: Promise<unknown> | null = null;
let cacheGeneration = 0;

function cached(cache: CachedRequest | undefined | null, load: () => Promise<unknown>, save: (value: CachedRequest) => void) {
  if (cache && cache.expires > Date.now()) return cache.promise;
  const gen = cacheGeneration;
  const value: CachedRequest = { expires: Date.now() + DATA_CACHE_TTL_MS, promise: load() };
  save(value);
  value.promise.catch(() => {
    if (gen === cacheGeneration) save({ expires: 0, promise: Promise.resolve(undefined) });
  });
  return value.promise;
}

function safePage(value: unknown): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 && page <= 10_000 ? page : 1;
}

function safePageSize(value: unknown): number {
  const size = Number(value);
  return [12, 24, 48, 60].includes(size) ? size : AITAG_PAGE_SIZE;
}

function safeSearch(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, MAX_SEARCH_LENGTH) : "";
}

export function normalizeAitagSearchRequest(value: unknown): Required<AitagSearchRequest> {
  const request = value && typeof value === "object"
    ? (value as AitagSearchRequest)
    : {};
  return {
    page: safePage(request.page),
    pageSize: safePageSize(request.pageSize),
    query: safeSearch(request.query),
    prompt: safeSearch(request.prompt),
    sort: request.sort === "monthly" ? "monthly" : "new",
    timeRange: /^(?:all|older|current|y\d{4}|q\d{4}Q[1-4]|m\d{4}-(?:0[1-9]|1[0-2]))$/.test(request.timeRange ?? "")
      ? request.timeRange!
      : request.sort === "monthly" ? "current" : "all",
  };
}

function requestConfig() {
  return {
    timeout: REQUEST_TIMEOUT,
    headers: {
      Accept: "application/json",
      // AITag requires the same source context as its public website. Without
      // this header the data endpoints return Cloudflare HTML 403, even when
      // the homepage and image CDN work. Apply to config, lists, ranks, detail.
      Referer: `${API_BASE}/`,
      "User-Agent": "Langbai-NovelAI-Studio/AITag-Data-Client",
    },
  };
}

async function requestJson(path: string, kind: AitagResponseKind, params?: Record<string, string | number>) {
  try {
    const response = await galleryGet(`${API_BASE}${path}`, {
      ...requestConfig(), params, maxContentLength: 16 * 1024 * 1024,
      validateStatus: () => true,
    });
    return readAitagResponse(response.status, response.data, kind);
  } catch (reason) {
    throw aitagTransportError(reason);
  }
}

export async function getAitagConfig(): Promise<unknown> {
  return cached(configCache, () => requestJson("/api/config", "config"),
    (value) => { configCache = value.expires ? value : null; });
}

export async function searchAitag(raw: unknown): Promise<unknown> {
  const request = normalizeAitagSearchRequest(raw);
  const cacheKey = JSON.stringify(request);
  return cached(searchCache.get(cacheKey), () => searchAitagNetwork(request), (value) => {
    setBoundedCache(searchCache, cacheKey, value, MAX_SEARCH_CACHE);
  });
}

async function searchAitagNetwork(request: Required<AitagSearchRequest>): Promise<unknown> {
  const historicalRank = request.sort === "monthly" && request.timeRange !== "current";
  const endpoint = request.sort === "monthly"
    ? historicalRank ? "/api/rank/monthly/fixed" : "/api/rank/monthly/real"
    : "/api/ai_works_search";
  const clientOffset = (request.page - 1) * request.pageSize;
  const clientEnd = clientOffset + request.pageSize;
  const firstApiPage = Math.floor(clientOffset / AITAG_API_PAGE_SIZE) + 1;
  const lastApiPage = Math.floor((clientEnd - 1) / AITAG_API_PAGE_SIZE) + 1;

  const fetchApiPage = async (apiPage: number) => {
    const params: Record<string, string | number> = {
      page: apiPage,
      page_size: AITAG_API_PAGE_SIZE,
    };
    if (request.query) params.q = request.query;
    if (request.prompt) params.prompt = request.prompt;
    if (request.sort === "new") {
      params.sort = "new";
      params.time_range = request.timeRange;
    } else if (historicalRank) {
      params.month = request.timeRange === "older"
        ? "older"
        : request.timeRange.slice(1);
    }
    return normalizeAitagSearch(await requestJson(endpoint, "search", params));
  };

  const apiPages = await Promise.all(
    Array.from({ length: lastApiPage - firstApiPage + 1 }, (_, index) => fetchApiPage(firstApiPage + index)),
  );
  const combinedItems = apiPages.flatMap((page) => page.items);
  const sliceStart = clientOffset - (firstApiPage - 1) * AITAG_API_PAGE_SIZE;
  return {
    page: request.page,
    page_size: request.pageSize,
    total: apiPages[0]?.total ?? 0,
    items: combinedItems.slice(sliceStart, sliceStart + request.pageSize),
  };
}

export async function searchAitagFresh(raw: unknown): Promise<unknown> {
  const request = normalizeAitagSearchRequest(raw);
  const isDefault = request.page === 1 && request.pageSize === AITAG_PAGE_SIZE && !request.query && !request.prompt && request.sort === "new" && request.timeRange === "all";
  if (isDefault && defaultFreshInFlight) return defaultFreshInFlight;
  const gen = cacheGeneration;
  const networkRequest = searchAitagNetwork(request);
  if (isDefault) defaultFreshInFlight = networkRequest;
  let value: unknown;
  try {
    value = await networkRequest;
  } finally {
    if (isDefault && defaultFreshInFlight === networkRequest) defaultFreshInFlight = null;
  }
  // A pre-clear request must never repopulate searchCache or defaultSnapshot after clearAitagDataCache().
  if (gen !== cacheGeneration) return value;
  const cacheKey = JSON.stringify(request);
  const cachedValue = Promise.resolve(value);
  setBoundedCache(searchCache, cacheKey, { expires: Date.now() + DATA_CACHE_TTL_MS, promise: cachedValue }, MAX_SEARCH_CACHE);
  if (isDefault) {
    // Optional CDN/filter configuration must not discard a successful page.
    void getAitagConfig().then(config => {
      // A superseded/cleared page must not repopulate the current snapshot.
      if (gen === cacheGeneration && searchCache.get(cacheKey)?.promise === cachedValue) {
        defaultSnapshot = { config, search: value };
      }
    }).catch(() => undefined);
  }
  return value;
}

export function getAitagSnapshot() {
  return defaultSnapshot;
}

export async function getAitagWork(rawId: unknown): Promise<unknown> {
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid AITag work id");
  return cached(workCache.get(id), async () => {
    return requestJson(`/api/work/${id}`, "work");
  }, (value) => {
    setBoundedCache(workCache, id, value, MAX_WORK_CACHE);
  });
}

export function clearAitagDataCache() {
  cacheGeneration += 1;
  configCache = null;
  searchCache.clear();
  workCache.clear();
  defaultSnapshot = null;
  defaultFreshInFlight = null;
}

export async function prewarmAitag(rawRetentionDays: unknown) {
  const gen = cacheGeneration;
  const [rawConfig, rawSearch] = await Promise.all([
    getAitagConfig(),
    searchAitagFresh({ page: 1, query: "", prompt: "", sort: "new", timeRange: "all" }),
  ]);
  if (gen !== cacheGeneration) {
    return { works: 0, images: 0 };
  }
  defaultSnapshot = { config: rawConfig, search: rawSearch };
  const config = normalizeAitagConfig(rawConfig);
  const result = normalizeAitagSearch(rawSearch);
  const queue = result.items.slice(0, 12);
  let cursor = 0;
  const worker = async () => {
    while (cursor < queue.length) {
      if (gen !== cacheGeneration) return;
      const work = queue[cursor++];
      try {
        const detail = normalizeAitagDetail(await getAitagWork(work.id));
        if (gen !== cacheGeneration) return;
        const first = detail.images[0];
        if (first) await cacheAitagImage(aitagImageUrl(config, first), rawRetentionDays);
      } catch {
        // Prewarming is best effort and must never affect the workbench.
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { works: result.items.length, images: Math.min(queue.length, 12) };
}
