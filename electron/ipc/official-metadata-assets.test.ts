import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { OFFICIAL_METADATA_ASSETS } from "../../shared/official-metadata-assets";
import { createOfficialMetadataAssetDownloader, fetchOfficialAssetWithResilience } from "./official-metadata-assets";

describe("official metadata public-asset bridge", () => {
  it.each(["https://example.com/image.png", "../token", "", null, { image: "private" }])("rejects non-allowlisted input %j before requesting", async input => {
    const request = vi.fn();
    await expect(createOfficialMetadataAssetDownloader(request as typeof fetch)(input)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it("requests only a fixed public GET with no image, auth or cookie", async () => {
    const asset = OFFICIAL_METADATA_ASSETS[0];
    const request = vi.fn().mockResolvedValue(new Response("unavailable", { status: 503 }));
    await expect(createOfficialMetadataAssetDownloader(request as typeof fetch)(asset.id)).rejects.toThrow("download failed");
    expect(request).toHaveBeenCalledTimes(1);
    const [url, options] = request.mock.calls[0];
    expect(url).toBe(asset.url);
    expect(options.method).toBe("GET");
    expect(options.credentials).toBe("omit");
    expect(options.redirect).toBe("error");
    expect(options.body).toBeUndefined();
    expect(options.headers).toEqual({ Accept: "application/octet-stream" });
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it("bounds the response before reading a declared excessive asset", async () => {
    const request = vi.fn().mockResolvedValue(new Response("x", { headers: { "content-length": "999999999" } }));
    await expect(createOfficialMetadataAssetDownloader(request as typeof fetch)(OFFICIAL_METADATA_ASSETS[0].id)).rejects.toThrow("too large");
  });

  it("rejects a short response rather than running changed official code", async () => {
    const request = vi.fn().mockResolvedValue(new Response(new Uint8Array([1])));
    await expect(createOfficialMetadataAssetDownloader(request as typeof fetch)(OFFICIAL_METADATA_ASSETS[0].id)).rejects.toThrow("integrity changed");
  });

  it("rejects a same-length response with the wrong SHA", async () => {
    const asset = OFFICIAL_METADATA_ASSETS[0];
    const request = vi.fn().mockResolvedValue(new Response(new Uint8Array(asset.bytes)));
    await expect(createOfficialMetadataAssetDownloader(request as typeof fetch)(asset.id)).rejects.toThrow("integrity changed");
  });

  it("rejects a streaming oversized response and cancels the stream", async () => {
    const asset = OFFICIAL_METADATA_ASSETS[0]; const cancel = vi.fn();
    const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(asset.bytes + 1)); }, cancel });
    const request = vi.fn().mockResolvedValue(new Response(body));
    await expect(createOfficialMetadataAssetDownloader(request as typeof fetch)(asset.id)).rejects.toThrow("size changed");
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("deduplicates in-flight downloads but allows a retry after failure", async () => {
    const asset = OFFICIAL_METADATA_ASSETS[0];
    const request = vi.fn().mockImplementation(async () => new Response("unavailable", { status: 503 }));
    const download = createOfficialMetadataAssetDownloader(request as typeof fetch);
    await Promise.allSettled([download(asset.id), download(asset.id)]);
    expect(request).toHaveBeenCalledOnce();
    await expect(download(asset.id)).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("cancels in-flight public asset requests when leaving online mode", async () => {
    const request = vi.fn().mockImplementation((_url, options: RequestInit) => new Promise((_resolve, reject) => {
      options.signal?.addEventListener("abort", () => reject(options.signal?.reason), { once: true });
    }));
    const download = createOfficialMetadataAssetDownloader(request as typeof fetch);
    const pending = download(OFFICIAL_METADATA_ASSETS[0].id);
    download.cancel();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it("an immediate new read cannot inherit the cancelled request promise", async () => {
    const request = vi.fn()
      .mockImplementationOnce((_url, options: RequestInit) => new Promise((_resolve, reject) => {
        options.signal?.addEventListener("abort", () => reject(options.signal?.reason), { once: true });
      }))
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }));
    const download = createOfficialMetadataAssetDownloader(request as typeof fetch);
    const old = download(OFFICIAL_METADATA_ASSETS[0].id);
    const oldCheck = expect(old).rejects.toMatchObject({ name: "AbortError" });
    download.cancel();
    const next = download(OFFICIAL_METADATA_ASSETS[0].id);
    await oldCheck;
    await expect(next).rejects.toThrow("download failed");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("rejects and deletes a tampered disk cache file instead of trusting it", async () => {
    const asset = OFFICIAL_METADATA_ASSETS[0];
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "official-meta-cache-"));
    try {
      const cacheFile = path.join(cacheDir, `${asset.id}-${asset.sha256.slice(0, 16)}.bin`);
      fs.writeFileSync(cacheFile, new Uint8Array(asset.bytes));
      const request = vi.fn().mockResolvedValue(new Response("unavailable", { status: 503 }));
      const download = createOfficialMetadataAssetDownloader(request as typeof fetch, { cacheDir });
      await expect(download(asset.id)).rejects.toThrow("download failed");
      expect(request).toHaveBeenCalledTimes(1);
      expect(fs.existsSync(cacheFile)).toBe(false);
    } finally {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  it("includes the HTTP status code in non-200 download errors", async () => {
    const asset = OFFICIAL_METADATA_ASSETS[0];
    const request = vi.fn().mockResolvedValue(new Response("not found", { status: 404 }));
    await expect(createOfficialMetadataAssetDownloader(request as typeof fetch)(asset.id))
      .rejects.toThrow("Official metadata asset download failed (HTTP 404)");
  });

  it("retries transient 503/429 responses and succeeds without leaking image data", async () => {
    const url = OFFICIAL_METADATA_ASSETS[0].url;
    const baseFetch = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("busy", { status: 429 }))
      .mockResolvedValueOnce(new Response("gateway", { status: 503 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const response = await fetchOfficialAssetWithResilience(baseFetch, url, { method: "GET" }, [0, 0]);
    expect(response.status).toBe(200);
    expect(baseFetch).toHaveBeenCalledTimes(3);
    expect(baseFetch.mock.calls.map((call) => call[0])).toEqual([url, url, url]);
  });

  it("falls back to the exact same unpinned pathname when a ?dpl= chunk returns 404", async () => {
    const assetWithDpl = OFFICIAL_METADATA_ASSETS.find((item) => item.url.includes("?dpl="))!;
    const unpinnedUrl = new URL(assetWithDpl.url);
    const expectedUnpinned = `${unpinnedUrl.origin}${unpinnedUrl.pathname}`;
    const baseFetch = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("missing deployment", { status: 404 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const response = await fetchOfficialAssetWithResilience(baseFetch, assetWithDpl.url, { method: "GET" }, [0]);
    expect(response.status).toBe(200);
    expect(baseFetch.mock.calls.map((call) => call[0])).toEqual([assetWithDpl.url, expectedUnpinned]);
  });

  it("aborts during transient retry backoff when the caller cancels", async () => {
    const controller = new AbortController();
    const baseFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("busy", { status: 503 }));
    const pending = fetchOfficialAssetWithResilience(
      baseFetch,
      OFFICIAL_METADATA_ASSETS[0].url,
      { method: "GET", signal: controller.signal },
      [5000],
    );
    await Promise.resolve();
    controller.abort(new DOMException("cancelled", "AbortError"));
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(baseFetch).toHaveBeenCalledTimes(1);
  });
});
