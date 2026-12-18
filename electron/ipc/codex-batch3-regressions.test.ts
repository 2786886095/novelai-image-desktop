import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import axios from "axios";
import sharp from "sharp";
import { openPromise } from "yauzl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ root: "" }));

vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: () => fixture.root,
    getAppPath: () => path.join(fixture.root, "app"),
  },
  protocol: {
    isProtocolHandled: vi.fn(() => false),
    unhandle: vi.fn(),
    handle: vi.fn(),
  },
  dialog: { showSaveDialog: vi.fn() },
  shell: { openPath: vi.fn(), showItemInFolder: vi.fn() },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
}));

beforeEach(() => {
  fixture.root = fs.mkdtempSync(path.join(os.tmpdir(), "codex-batch3-"));
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
  if (
    path.dirname(fixture.root) !== path.resolve(os.tmpdir()) ||
    !path.basename(fixture.root).startsWith("codex-batch3-")
  ) {
    throw new Error("Invalid fixture cleanup path");
  }
  fs.rmSync(fixture.root, { recursive: true, force: true });
});

describe("Codex Batch 3 Electron/Frontend regressions (#7, #11-#13, #30)", () => {
  it("#7: local-media-protocol serves full/range/416/aborted requests via a single FileHandle with no fd leaks", async () => {
    const media = await import("./local-media-protocol");
    const pngFile = path.join(fixture.root, "sample.png");
    const payload = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4, 5, 6, 7, 8]);
    fs.writeFileSync(pngFile, payload);
    const url = media.toLocalMediaUrl(pngFile, "id-1");

    // 1. Full 200 GET
    const resFull = await media.handleLocalMediaRequest(new Request(url));
    expect(resFull.status).toBe(200);
    expect(resFull.headers.get("content-type")).toBe("image/png");
    expect(resFull.headers.get("content-length")).toBe(String(payload.length));
    expect(Buffer.from(await resFull.arrayBuffer())).toEqual(payload);

    // 2. Partial 206 Range GET
    const resRange = await media.handleLocalMediaRequest(
      new Request(url, { headers: { Range: "bytes=0-3" } }),
    );
    expect(resRange.status).toBe(206);
    expect(resRange.headers.get("content-range")).toBe(`bytes 0-3/${payload.length}`);
    expect(Buffer.from(await resRange.arrayBuffer())).toEqual(payload.subarray(0, 4));

    // 3. Invalid 416 Range GET closes handle cleanly
    const res416 = await media.handleLocalMediaRequest(
      new Request(url, { headers: { Range: "bytes=9999-10000" } }),
    );
    expect(res416.status).toBe(416);
    expect(res416.headers.get("content-range")).toBe(`bytes */${payload.length}`);

    // 4. Pre-aborted signal returns 499 without holding handle
    const ac = new AbortController();
    ac.abort();
    const resAborted = await media.handleLocalMediaRequest(new Request(url, { signal: ac.signal }));
    expect(resAborted.status).toBe(499);

    // 5. Mid-open abort and createReadStream throw both close the opened handle cleanly!
    const closeSpy = vi.fn().mockResolvedValue(undefined);
    const acMid = new AbortController();
    const openSpy = vi.spyOn(fs.promises, "open").mockImplementationOnce(async () => {
      acMid.abort();
      return {
        stat: vi.fn(),
        close: closeSpy,
        createReadStream: vi.fn(),
      } as unknown as fs.promises.FileHandle;
    });
    const resMidAbort = await media.handleLocalMediaRequest(new Request(url, { signal: acMid.signal }));
    expect(resMidAbort.status).toBe(499);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    openSpy.mockRestore();

    const closeOnStreamThrow = vi.fn().mockResolvedValue(undefined);
    const openThrowSpy = vi.spyOn(fs.promises, "open").mockImplementationOnce(async () => ({
      stat: vi.fn().mockResolvedValue({ isFile: () => true, size: payload.length }),
      close: closeOnStreamThrow,
      createReadStream: () => { throw new Error("stream creation failed"); },
    } as unknown as fs.promises.FileHandle));
    const resStreamErr = await media.handleLocalMediaRequest(new Request(url));
    expect(resStreamErr.status).toBe(404);
    expect(closeOnStreamThrow).toHaveBeenCalledTimes(1);
    openThrowSpy.mockRestore();

    // On Windows, unlinking succeeds immediately ONLY if zero FileHandles were leaked!
    expect(() => fs.unlinkSync(pngFile)).not.toThrow();
  });

  it("#30: writeStreamedImagesZip streams images in STORE mode atomically with zero temp leftovers", async () => {
    const { writeStreamedImagesZip } = await import("./storage");
    const img1 = path.join(fixture.root, "one.png");
    const img2 = path.join(fixture.root, "two.webp");
    const missing = path.join(fixture.root, "missing.png");
    const bytes1 = Buffer.from("PNG-PAYLOAD-ONE-1234567890");
    const bytes2 = Buffer.from("WEBP-PAYLOAD-TWO-ABCDEFGHIJ");
    fs.writeFileSync(img1, bytes1);
    fs.writeFileSync(img2, bytes2);

    const outZip = path.join(fixture.root, "exported.zip");
    const res = await writeStreamedImagesZip(outZip, [
      { sourcePath: img1, entryName: "001_one.png" },
      { sourcePath: missing, entryName: "002_missing.png" },
      { sourcePath: img2, entryName: "003_two.webp" },
    ]);
    expect(res).toEqual({ added: 2, failed: 1 });
    expect(fs.existsSync(outZip)).toBe(true);

    // Verify no stray .tmp files left behind.
    const tmpFiles = fs.readdirSync(fixture.root).filter((f) => f.endsWith(".tmp"));
    expect(tmpFiles).toEqual([]);

    // Inspect ZIP entries with yauzl: verify exact bytes and STORE (compressionMethod === 0).
    const zip = await openPromise(outZip, { lazyEntries: true });
    const extracted = new Map<string, { method: number; bytes: Buffer }>();
    try {
      await new Promise<void>((resolve, reject) => {
        zip.on("error", reject);
        zip.on("end", () => resolve());
        zip.on("entry", async (entry) => {
          try {
            const chunks: Buffer[] = [];
            const stream = await zip.openReadStreamPromise(entry);
            for await (const chunk of stream) chunks.push(Buffer.from(chunk));
            extracted.set(entry.fileName, {
              method: entry.compressionMethod,
              bytes: Buffer.concat(chunks),
            });
            zip.readEntry();
          } catch (err) {
            reject(err);
          }
        });
        zip.readEntry();
      });
    } finally {
      await zip.close();
    }

    expect(extracted.get("001_one.png")).toEqual({ method: 0, bytes: bytes1 });
    expect(extracted.get("003_two.webp")).toEqual({ method: 0, bytes: bytes2 });
    expect(extracted.has("002_missing.png")).toBe(false);

    // Failure path: if output fails during open of a source file, reject promptly without hanging,
    // remove temp files, and leave existing destination intact!
    const existingContent = fs.readFileSync(outZip);
    const realOpen = fs.promises.open.bind(fs.promises);
    let openCount = 0;
    const failSpy = vi.spyOn(fs.promises, "open").mockImplementation(async (p, flags, ...rest) => {
      openCount++;
      const handle = await realOpen(p, flags as any, ...(rest as any));
      if (openCount === 1) {
        // Make the destination write stream fail asynchronously while the next entry opens.
        const origCreateWrite = handle.createWriteStream.bind(handle);
        handle.createWriteStream = ((opts?: any) => {
          const ws = origCreateWrite(opts);
          setTimeout(() => ws.destroy(new Error("simulated disk full")), 10);
          return ws;
        }) as typeof handle.createWriteStream;
      } else if (openCount === 2) {
        await new Promise((r) => setTimeout(r, 40));
      }
      return handle;
    });
    await expect(
      writeStreamedImagesZip(outZip, [
        { sourcePath: img1, entryName: "001_one.png" },
        { sourcePath: img2, entryName: "002_two.webp" },
      ]),
    ).rejects.toThrow(/simulated disk full|premature|aborted/i);
    failSpy.mockRestore();
    expect(fs.readdirSync(fixture.root).filter((f) => f.endsWith(".tmp"))).toEqual([]);
    expect(fs.readFileSync(outZip)).toEqual(existingContent);
  });

  it("P1-05: real quoteAnlasCost + prepareExtras unify WebP & EXIF-rotated JPEG cache keys, dedupe parallel encodes, pin across 70 vibes, and avoid display-quote pin leaks", async () => {
    const store = await import("./store");
    store.setToken("official-test-token");
    const nai = await import("./nai");
    const h = nai.__vibeCacheHelpersForTests();
    h.clear();

    let encodeCalls = 0;
    const postSpy = vi.spyOn(axios, "post").mockImplementation(async (url: string) => {
      if (url.includes("/ai/encode-vibe")) {
        encodeCalls += 1;
        await new Promise((r) => setTimeout(r, 10));
        return {
          status: 200,
          headers: { "content-type": "application/octet-stream" },
          data: Buffer.from(`encoded-vibe-${encodeCalls}`),
        } as any;
      }
      throw new Error(`Unexpected axios.post URL: ${url}`);
    });

    try {
      const model = "nai-diffusion-4-5-full";
      const baseParams = {
        model,
        positivePrompt: "1girl",
        negativePrompt: "",
        width: 832,
        height: 1216,
        steps: 23,
        scale: 5,
        sampler: "k_euler_ancestral",
        seed: 1,
        nSamples: 1,
      } as any;
      const account = {
        hasToken: true,
        anlasBalance: 500,
        tierLevel: 3,
        tierName: "Opus",
        hasActiveSubscription: true,
      } as any;

      // 1. Synthesize real WebP AND real EXIF-6 rotated JPEG (both converted to PNG by processableImage!).
      const webpBuf = await sharp({
        create: { width: 8, height: 8, channels: 4, background: { r: 30, g: 90, b: 200, alpha: 1 } },
      }).webp().toBuffer();
      const exifJpegBuf = await sharp({
        create: { width: 16, height: 8, channels: 3, background: { r: 200, g: 50, b: 80 } },
      }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
      const webpB64 = webpBuf.toString("base64");
      const exifJpegB64 = exifJpegBuf.toString("base64");

      const webpExtras = {
        vibeImages: [{ base64: webpB64, infoExtracted: 1.0, strength: 0.6 }],
      } as any;
      const exifExtras = {
        vibeImages: [{ base64: exifJpegB64, infoExtracted: 1.0, strength: 0.6 }],
      } as any;

      // 2. Display-only preview quote (no queueJobId / runId) MUST NOT leak pins!
      await nai.quoteAnlasCost({
        feature: "generate",
        params: baseParams,
        extras: webpExtras,
        batchCount: 1,
        account,
        alreadyQueuedVibes: 1,
      });
      expect(h.pinnedOwnerCount()).toBe(0);

      // 3. Tail job quotes WebP + EXIF-6 JPEG with ownerId="job-tail" (runId="run-1") -> pins BOTH!
      const tailExtras = {
        vibeImages: [
          { base64: webpB64, infoExtracted: 1.0, strength: 0.6 },
          { base64: exifJpegB64, infoExtracted: 1.0, strength: 0.6 },
        ],
      } as any;
      await nai.quoteAnlasCost({
        feature: "generate",
        params: baseParams,
        extras: tailExtras,
        batchCount: 1,
        account,
        alreadyQueuedVibes: 2,
        queueJobId: "job-tail",
        runId: "run-1",
      });
      expect(h.pinnedOwnerCount()).toBe(1);

      // 4. Same-job parallel Promise.all with 2 IDENTICAL raw WebP vibes -> ONLY 1 /ai/encode-vibe call!
      const dupWebpExtras = {
        vibeImages: [
          { base64: webpB64, infoExtracted: 1.0, strength: 0.6 },
          { base64: webpB64, infoExtracted: 1.0, strength: 0.5 },
        ],
      } as any;
      await nai.prepareExtras(baseParams, dupWebpExtras);
      expect(encodeCalls).toBe(1);

      // Also encode EXIF-6 JPEG via J1 (1 more call -> total 2).
      await nai.prepareExtras(baseParams, exifExtras);
      expect(encodeCalls).toBe(2);
      // countCachedVibes MUST recognize BOTH raw WebP and raw EXIF-6 JPEG immediately!
      expect(nai.countCachedVibes(tailExtras, baseParams)).toBe(2);

      // 5. Encode 70 distinct unpinned intermediate PNG vibes (>64 LRU cap) via real prepareExtras!
      for (let i = 0; i < 70; i++) {
        const pngBuf = await sharp({
          create: {
            width: 4,
            height: 4,
            channels: 4,
            background: { r: (i * 3) & 255, g: (i * 7 + 1) & 255, b: (i * 11 + 2) & 255, alpha: 1 },
          },
        }).png().toBuffer();
        await nai.prepareExtras(baseParams, {
          vibeImages: [{ base64: pngBuf.toString("base64"), infoExtracted: 1.0, strength: 0.6 }],
        } as any);
      }
      expect(encodeCalls).toBe(72);
      expect(h.size()).toBe(64);

      // 6. Tail job arrives -> BOTH WebP and EXIF-6 JPEG MUST STILL hit cache (0 new encode calls)!
      expect(nai.countCachedVibes(tailExtras, baseParams)).toBe(2);
      await nai.prepareExtras(baseParams, tailExtras);
      expect(encodeCalls).toBe(72);

      // 7. Releasing job-tail / run-1 clears pins cleanly.
      nai.releaseVibePins({ runId: "run-1" });
      expect(h.pinnedOwnerCount()).toBe(0);

      // 8. Delayed tail-job append AFTER 70 intermediate vibes (initial run pins
      //    uncached vibe on FIRST cache miss where alreadyEncodedVibes === 0!):
      h.clear();
      const delayedStartCalls = encodeCalls;
      const initialQuote = await nai.quoteAnlasCost(
        {
          feature: "generate",
          params: baseParams,
          extras: webpExtras,
          batchCount: 1,
          account,
          runId: "run-delayed",
        },
        "display",
        42, // renderer senderId
      );
      // Initial run was an actual cache miss -> includes the 2-Anlas encode fee AND pins webpExtras under run-delayed!
      expect(typeof initialQuote.amount).toBe("number");
      expect(h.pinnedOwnerCount()).toBe(1);
      // J1 encodes WebP vibe, then 70 intermediate vibes run BEFORE any tail job is appended!
      await nai.prepareExtras(baseParams, webpExtras);
      for (let i = 100; i < 170; i++) {
        const pngBuf = await sharp({
          create: {
            width: 4,
            height: 4,
            channels: 4,
            background: { r: (i * 5) & 255, g: (i * 9 + 3) & 255, b: (i * 13 + 7) & 255, alpha: 1 },
          },
        }).png().toBuffer();
        await nai.prepareExtras(baseParams, {
          vibeImages: [{ base64: pngBuf.toString("base64"), infoExtracted: 1.0, strength: 0.6 }],
        } as any);
      }
      expect(encodeCalls).toBe(delayedStartCalls + 71);
      // ONLY NOW append late tail job using webpExtras -> STILL cached, deducts the exact 2-Anlas encode fee, 0 re-encodes!
      const lateTailQuote = await nai.quoteAnlasCost(
        {
          feature: "generate",
          params: baseParams,
          extras: webpExtras,
          batchCount: 1,
          account,
          alreadyQueuedVibes: 1,
          queueJobId: "job-late",
          runId: "run-delayed",
        },
        "display",
        42,
      );
      expect(initialQuote.amount! - lateTailQuote.amount!).toBe(2);
      await nai.prepareExtras(baseParams, webpExtras);
      expect(encodeCalls).toBe(delayedStartCalls + 71);

      // 9. Renderer crash/destroy cleanup by senderId clears all pins owned by sender 42!
      expect(h.pinnedOwnerCount()).toBe(2);
      nai.releaseVibePins({ senderId: 42 });
      expect(h.pinnedOwnerCount()).toBe(0);

      // 10. Residual A & B: Unencoded pending pins NEVER speculatively discount
      //     either a second paused queued job J2 (which must remain accurately
      //     quoted if J1 is removed before running) OR an independent MCP
      //     "legacy-anlas-budget" check!
      h.clear();
      const unencodedZBuf = await sharp({
        create: { width: 8, height: 8, channels: 4, background: { r: 12, g: 234, b: 56, alpha: 1 } },
      }).png().toBuffer();
      const unencodedZExtras = {
        vibeImages: [{ base64: unencodedZBuf.toString("base64"), infoExtracted: 1.0, strength: 0.6 }],
      } as any;
      // Baseline without vibes so we know the exact base generation price.
      const baseOnlyQuote = await nai.quoteAnlasCost(
        { feature: "generate", params: baseParams, batchCount: 1, account },
        "display",
      );
      // J1 queued while paused (unencoded Z -> pinned, includes +2 Anlas encode fee).
      const j1Quote = await nai.quoteAnlasCost(
        {
          feature: "generate",
          params: baseParams,
          extras: unencodedZExtras,
          batchCount: 1,
          account,
          queueJobId: "paused-j1",
          runId: "paused-run",
        },
        "display",
        99,
      );
      expect(j1Quote.amount! - baseOnlyQuote.amount!).toBe(2);
      // J2 queued while paused (same unencoded Z -> MUST NOT deduct J1's unencoded pin!).
      const j2Quote = await nai.quoteAnlasCost(
        {
          feature: "generate",
          params: baseParams,
          extras: unencodedZExtras,
          batchCount: 1,
          account,
          alreadyQueuedVibes: 1,
          queueJobId: "paused-j2",
          runId: "paused-run",
        },
        "display",
        99,
      );
      expect(j2Quote.amount! - baseOnlyQuote.amount!).toBe(2);
      // Independent MCP legacy-anlas-budget check MUST ALSO NOT inherit desktop's unencoded pin!
      const mcpBudgetQuote = await nai.quoteAnlasCost(
        {
          feature: "generate",
          params: baseParams,
          extras: unencodedZExtras,
          batchCount: 1,
          account,
        },
        "legacy-anlas-budget",
      );
      expect(mcpBudgetQuote.amount! - baseOnlyQuote.amount!).toBe(2);
      // Remove J1 before running; J2 still runs and encodes Z once matching its exact quote!
      nai.releaseVibePins({ ownerId: "paused-j1" });
      const beforeJ2Encode = encodeCalls;
      await nai.prepareExtras(baseParams, unencodedZExtras);
      expect(encodeCalls).toBe(beforeJ2Encode + 1);
      nai.releaseVibePins({ runId: "paused-run" });
      expect(h.pinnedOwnerCount()).toBe(0);
    } finally {
      postSpy.mockRestore();
      h.clear();
    }
  });

  it("#11, #12, #13: favorite cache/id sync, Classic Settings Esc exclusion, and InpaintCanvas interactive-control guard", () => {
    const favSrc = fs.readFileSync(path.join(process.cwd(), "src", "components", "ImageFavoriteButton.tsx"), "utf8");
    expect(favSrc).toContain("favoriteSrcsById");
    expect(favSrc).toContain("MAX_READ_CACHE_ENTRIES");
    expect(favSrc).toContain("if(!current.size){listeners.delete(src);reads.delete(src);untrackSrc(src);}");

    const appSrc = fs.readFileSync(path.join(process.cwd(), "src", "App.tsx"), "utf8");
    expect(appSrc).toContain('className="modal-backdrop settings-modal-backdrop"');
    expect(appSrc).toContain(".modal-backdrop:not(.settings-page-backdrop):not(.settings-modal-backdrop)");

    const inpaintSrc = fs.readFileSync(path.join(process.cwd(), "src", "InpaintCanvas.tsx"), "utf8");
    expect(inpaintSrc).toContain("if (event.defaultPrevented || event.isComposing) return;");
    expect(inpaintSrc).toContain("isInteractiveControl");
    expect(inpaintSrc).toContain("button, a[href], [role='button']");
  });
});
