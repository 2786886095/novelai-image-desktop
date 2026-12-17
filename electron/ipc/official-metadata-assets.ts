import { createHash } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import https from "node:https";
import { createRequire } from "node:module";
import path from "node:path";
import { OFFICIAL_METADATA_ASSETS } from "../../shared/official-metadata-assets";
import { proxyConfigForUrl } from "./proxy";
import { getSettings } from "./store";

const REQUEST_TIMEOUT_MS = 20_000;
const MAX_ASSET_BYTES = 10 * 1024 * 1024;
type OfficialAsset = (typeof OFFICIAL_METADATA_ASSETS)[number];

function resolveDefaultCacheDir(): string | null {
  try {
    const req = createRequire(__filename);
    const electron = req("electron") as { app?: { getPath?: (name: string) => string } };
    const userData = electron?.app?.getPath?.("userData");
    return userData ? path.join(userData, "official-metadata-cache") : null;
  } catch {
    return null;
  }
}

function cacheFilePath(cacheDir: string, asset: OfficialAsset): string {
  return path.join(cacheDir, `${asset.id}-${asset.sha256.slice(0, 16)}.bin`);
}

async function readVerifiedDiskCache(cacheDir: string, asset: OfficialAsset): Promise<Uint8Array | null> {
  const file = cacheFilePath(cacheDir, asset);
  try {
    const stat = await fsp.lstat(file);
    if (!stat.isFile() || stat.size !== asset.bytes) {
      await fsp.unlink(file).catch(() => undefined);
      return null;
    }
    const raw = await fsp.readFile(file);
    if (raw.byteLength !== asset.bytes || createHash("sha256").update(raw).digest("hex") !== asset.sha256) {
      await fsp.unlink(file).catch(() => undefined);
      return null;
    }
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  } catch {
    return null;
  }
}

async function writeVerifiedDiskCache(cacheDir: string, asset: OfficialAsset, bytes: Uint8Array): Promise<void> {
  try {
    await fsp.mkdir(cacheDir, { recursive: true });
    const target = cacheFilePath(cacheDir, asset);
    const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
    await fsp.writeFile(temp, bytes);
    try {
      await fsp.rename(temp, target);
    } catch {
      await fsp.unlink(temp).catch(() => undefined);
      if (!fs.existsSync(target)) await fsp.writeFile(target, bytes);
    }
  } catch {
    // Disk cache is an optimization; read-only or unavailable storage never fails a verified read.
  }
}

function toAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException("Official parser download cancelled", "AbortError");
}

const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);
const DEFAULT_RETRY_DELAYS_MS = [350, 800];

function waitAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(toAbortError(signal));
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(toAbortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Bounded retry for transient 429/5xx statuses and same-path ?dpl= expiry
 * fallback (404 -> exact same https://novelai.net/_next/static/... pathname
 * without ?dpl=). Caller still enforces exact byte length and SHA-256.
 */
export async function fetchOfficialAssetWithResilience(
  baseFetch: typeof fetch,
  urlString: string,
  init?: RequestInit,
  retryDelaysMs: readonly number[] = DEFAULT_RETRY_DELAYS_MS,
): Promise<Response> {
  const signal = init?.signal ?? undefined;
  const fetchWithRetries = async (targetUrl: string): Promise<Response> => {
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw toAbortError(signal);
      const response = await baseFetch(targetUrl, init);
      if (response.status === 200 || !RETRYABLE_HTTP_STATUSES.has(response.status) || attempt >= retryDelaysMs.length) {
        return response;
      }
      await response.body?.cancel().catch(() => undefined);
      await waitAbortable(retryDelaysMs[attempt], signal);
    }
  };
  const primary = await fetchWithRetries(urlString);
  if (primary.status === 404) {
    const parsed = new URL(urlString);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname === "novelai.net" &&
      parsed.pathname.startsWith("/_next/static/") &&
      parsed.searchParams.has("dpl")
    ) {
      await primary.body?.cancel().catch(() => undefined);
      const unpinnedUrl = `https://novelai.net${parsed.pathname}`;
      return fetchWithRetries(unpinnedUrl);
    }
  }
  return primary;
}

/**
 * Proxy-aware HTTPS GET for fixed public NovelAI parser assets.
 * Honors app manual HTTP/SOCKS5 proxy, Electron system/PAC proxy, or direct/TUN,
 * while strictly sending no cookies, credentials, body, or redirects.
 */
async function singleProxiedOfficialAssetFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const urlString = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const signal = init?.signal ?? undefined;
  if (signal?.aborted) throw toAbortError(signal);

  let agent: https.Agent | undefined;
  try {
    const proxy = await proxyConfigForUrl("nai", urlString, getSettings());
    agent = proxy.httpsAgent as https.Agent | undefined;
  } catch {
    // Invalid or unreachable proxy lookup falls back to direct/TUN only when
    // proxy settings are unavailable in non-Electron test hosts; explicit user
    // proxy errors surface on the socket below.
    agent = undefined;
  }
  if (signal?.aborted) throw toAbortError(signal);

  const parsed = new URL(urlString);
  return await new Promise<Response>((resolve, reject) => {
    let settled = false;
    let onReqAbort: (() => void) | undefined;
    const req = https.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: `${parsed.pathname}${parsed.search}`,
        method: "GET",
        agent,
        headers: {
          Accept: "application/octet-stream",
          "Accept-Encoding": "identity",
          "User-Agent": "Langbai-NovelAI-Studio-Desktop",
        },
      },
      (res) => {
        if (onReqAbort) signal?.removeEventListener("abort", onReqAbort);
        if (settled) { res.resume(); return; }
        settled = true;
        const status = res.statusCode ?? 0;
        const headers = new Headers();
        const contentLength = res.headers["content-length"];
        if (typeof contentLength === "string") headers.set("content-length", contentLength);
        if (status !== 200) {
          res.resume();
          const safeStatus = status >= 200 && status <= 599 ? status : 502;
          resolve(new Response(null, { status: safeStatus, headers }));
          return;
        }
        let onStreamAbort: (() => void) | undefined;
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            onStreamAbort = () => {
              res.destroy();
              req.destroy();
              try { controller.error(toAbortError(signal)); } catch { /* already closed */ }
            };
            if (signal) {
              if (signal.aborted) { onStreamAbort(); return; }
              signal.addEventListener("abort", onStreamAbort, { once: true });
            }
            let ended = false;
            res.on("data", (chunk: Buffer) => {
              try {
                controller.enqueue(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
              } catch {
                res.destroy();
              }
            });
            res.once("end", () => {
              ended = true;
              if (onStreamAbort) signal?.removeEventListener("abort", onStreamAbort);
              try { controller.close(); } catch { /* already closed */ }
            });
            res.once("close", () => {
              if (onStreamAbort) signal?.removeEventListener("abort", onStreamAbort);
              if (!ended) {
                try { controller.error(new Error("Official metadata asset connection closed prematurely")); } catch { /* already closed */ }
              }
            });
            res.once("error", (err) => {
              ended = true;
              if (onStreamAbort) signal?.removeEventListener("abort", onStreamAbort);
              try { controller.error(err); } catch { /* already closed */ }
            });
          },
          cancel() {
            if (onStreamAbort) signal?.removeEventListener("abort", onStreamAbort);
            res.destroy();
            req.destroy();
          },
        });
        resolve(new Response(body, { status: 200, headers }));
      },
    );

    onReqAbort = () => {
      req.destroy(toAbortError(signal));
      if (!settled) { settled = true; reject(toAbortError(signal)); }
    };
    if (signal) signal.addEventListener("abort", onReqAbort, { once: true });
    req.once("error", (err) => {
      if (onReqAbort) signal?.removeEventListener("abort", onReqAbort);
      if (!settled) { settled = true; reject(signal?.aborted ? toAbortError(signal) : err); }
    });
    req.end();
  });
}

async function proxiedOfficialAssetFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const urlString = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  return fetchOfficialAssetWithResilience(singleProxiedOfficialAssetFetch, urlString, init);
}

export interface OfficialMetadataAssetDownloaderOptions {
  cacheDir?: string | null;
}

/** Public GETs only. This transport never receives an image, token, cookie or arbitrary URL. */
export function createOfficialMetadataAssetDownloader(
  request?: typeof fetch,
  options?: OfficialMetadataAssetDownloaderOptions,
) {
  const transport: typeof fetch = request ?? proxiedOfficialAssetFetch;
  const cacheDir = options && "cacheDir" in options
    ? (options.cacheDir ?? null)
    : (request ? null : resolveDefaultCacheDir());
  const cache = new Map<string, Promise<Uint8Array>>();
  const active = new Set<AbortController>();
  return Object.assign(async function fetchOfficialMetadataAsset(assetId: unknown): Promise<Uint8Array> {
    if (typeof assetId !== "string" || assetId.length > 128) throw new Error("Invalid official metadata asset ID");
    const asset = OFFICIAL_METADATA_ASSETS.find(item => item.id === assetId);
    if (!asset) throw new Error("Unknown official metadata asset ID");
    const url = new URL(asset.url);
    const fixedDeployQuery = !url.search || (url.searchParams.size === 1 && url.searchParams.has("dpl") && /^[a-zA-Z0-9-]+$/.test(url.searchParams.get("dpl") || ""));
    if (url.protocol !== "https:" || url.hostname !== "novelai.net" || !url.pathname.startsWith("/_next/static/") || !fixedDeployQuery || url.username || url.password) {
      throw new Error("Invalid official metadata asset source");
    }
    if (asset.bytes <= 0 || asset.bytes > MAX_ASSET_BYTES) throw new Error("Official metadata asset exceeds the safety limit");
    let pending = cache.get(asset.id);
    if (!pending) {
      pending = (async () => {
        if (cacheDir) {
          const cachedBytes = await readVerifiedDiskCache(cacheDir, asset);
          if (cachedBytes) return cachedBytes;
        }
        const controller = new AbortController();
        active.add(controller);
        try {
          const response = await transport(asset.url, {
            method: "GET", credentials: "omit", redirect: "error", cache: "no-store",
            headers: { Accept: "application/octet-stream" }, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
          });
          if (response.status !== 200 || !response.body) {
            throw new Error(`Official metadata asset download failed (HTTP ${response.status})`);
          }
          const declared = response.headers.get("content-length");
          if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_ASSET_BYTES)) throw new Error("Official metadata asset response is too large");
          const reader = response.body.getReader();
          const bytes = new Uint8Array(asset.bytes);
          let offset = 0;
          try {
            while (true) {
              const part = await reader.read();
              if (part.done) break;
              if (offset + part.value.byteLength > bytes.byteLength) throw new Error("Official metadata asset size changed");
              bytes.set(part.value, offset); offset += part.value.byteLength;
            }
          } catch (error) {
            await reader.cancel().catch(() => undefined);
            throw error;
          } finally { reader.releaseLock(); }
          if (offset !== asset.bytes || createHash("sha256").update(bytes).digest("hex") !== asset.sha256) {
            throw new Error("Official metadata asset integrity changed; select offline mode or update the reader");
          }
          if (cacheDir) await writeVerifiedDiskCache(cacheDir, asset, bytes);
          return bytes;
        } finally { active.delete(controller); }
      })();
      cache.set(asset.id, pending);
      pending.catch(() => { if (cache.get(asset.id) === pending) cache.delete(asset.id); });
    }
    return Uint8Array.from(await pending);
  }, { cancel() {
    // Evict synchronously: a new online read must not inherit an aborted promise.
    cache.clear();
    for (const controller of active) controller.abort(new DOMException("Official parser download cancelled", "AbortError"));
  } });
}

export const fetchOfficialMetadataAsset = createOfficialMetadataAssetDownloader();
export function cancelOfficialMetadataAssetDownloads(): void { fetchOfficialMetadataAsset.cancel(); }
