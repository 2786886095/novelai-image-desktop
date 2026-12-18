import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ root: "" }));

vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: (name?: string) =>
      name === "exe"
        ? path.join(fixture.root, "app-install", "app.exe")
        : path.join(fixture.root, "userdata"),
    getAppPath: () => path.join(fixture.root, "app-install"),
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
}));

beforeEach(() => {
  fixture.root = fs.mkdtempSync(path.join(os.tmpdir(), "codex-batch1-store-"));
  vi.resetModules();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (
    path.dirname(fixture.root) !== path.resolve(os.tmpdir()) ||
    !path.basename(fixture.root).startsWith("codex-batch1-store-")
  ) {
    throw new Error("Invalid fixture cleanup path");
  }
  fs.rmSync(fixture.root, { recursive: true, force: true });
});

describe("Codex Batch 1 store regressions (#1, #2)", () => {
  it("#1: stale lazy recovery cache never deletes a recently moved or WebP-converted history image", async () => {
    const store = await import("./store");
    const outputDir = path.join(fixture.root, "outputs");
    const dayDir = path.join(outputDir, "2026-12-18");
    const movedDir = path.join(outputDir, "2026-12-18", "moved");
    fs.mkdirSync(dayDir, { recursive: true });
    fs.mkdirSync(movedDir, { recursive: true });

    const imgA = path.join(dayDir, "a-missing.png");
    const imgB = path.join(dayDir, "b-moved.png");
    const imgC = path.join(dayDir, "c-deleted.png");
    fs.writeFileSync(imgA, "png-a");
    fs.writeFileSync(imgB, "png-b");
    fs.writeFileSync(imgC, "png-c");

    store.setSetting("outputDir", outputDir);
    const makeItem = (id: string, filePath: string) => ({
      id,
      filePath,
      fileUrl: "",
      date: "2026-12-18",
      createdAt: "2026-12-18T12:00:00.000Z",
      params: { positivePrompt: `prompt-${id}` } as any,
      actualSeed: 1,
      model: "nai-diffusion-5-full",
      width: 512,
      height: 512,
    });
    store.addHistory([
      makeItem("img-a", imgA),
      makeItem("img-b", imgB),
      makeItem("img-c", imgC),
    ]);

    // Populate lazyRecoveryConvertedCache WITHOUT triggering writeStore():
    // delete img-a and leave an unreadable/invalid .webp counterpart in the same
    // dayDir so findConvertedWebpCounterpart caches dayDir's listing and returns
    // "unavailable" (leaving lazyRecoveryConvertedCache genuinely warm and stale!).
    fs.unlinkSync(imgA);
    fs.writeFileSync(path.join(dayDir, "a-missing.webp"), "not-a-valid-webp");
    const resA = store.recoverMissingHistoryItem("img-a");
    expect(resA.status).toBe("unavailable");

    // Within 20s TTL (caches are genuinely warm & stale!), move img-b to movedDir!
    const imgBMoved = path.join(movedDir, "b-moved.png");
    fs.renameSync(imgB, imgBMoved);

    const resB = store.recoverMissingHistoryItem("img-b");
    expect(resB.status).toBe("relinked");
    expect(resB.item?.filePath).toBe(imgBMoved);
    expect(store.getHistory().some((row) => row.id === "img-b")).toBe(true);

    // Genuinely deleted img-c still gets removed after fresh re-verification.
    fs.unlinkSync(imgC);
    const resC = store.recoverMissingHistoryItem("img-c");
    expect(resC.status).toBe("removed");
    expect(store.getHistory().some((row) => row.id === "img-c")).toBe(false);
  });

  it("#2a: edit B during in-flight deferred write A is never dropped when A completes, and sync flush failure retains dirty flag", async () => {
    vi.useFakeTimers();
    const store = await import("./store");
    store.setSetting("language", "zh-CN");
    const storeFile = path.join(fixture.root, "userdata", "novelai-image-desktop.json");

    // Gate async write A while it is in flight inside fs.promises.open.
    let openStarted!: () => void;
    const openStartedPromise = new Promise<void>((resolve) => { openStarted = resolve; });
    let releaseOpenA!: () => void;
    const realOpen = fs.promises.open.bind(fs.promises);
    const openSpy = vi.spyOn(fs.promises, "open").mockImplementationOnce(async (...args) => {
      openStarted();
      await new Promise<void>((resolve) => { releaseOpenA = resolve; });
      return realOpen(...args);
    });

    try {
      // Edit A starts and parks inside async write A.
      store.setSetting("theme", "dark");
      await vi.advanceTimersByTimeAsync(1600);
      await openStartedPromise;
      expect(openSpy).toHaveBeenCalledTimes(1);

      // While write A is still in flight, Edit B happens!
      store.setSetting("theme", "light");
      expect(store.__hasPendingDeferredStoreFlushForTests()).toBe(true);

      // Let write A finish! Because Edit B already bumped storeWriteVersion,
      // write A MUST NOT clear deferredFlushDirty.
      releaseOpenA();
      await store.__waitForDeferredStoreFlushForTests();
      expect(store.__hasPendingDeferredStoreFlushForTests()).toBe(true);

      // Now advance Edit B's timer and verify "light" is persisted cleanly.
      await vi.advanceTimersByTimeAsync(1600);
      await store.__waitForDeferredStoreFlushForTests();
      expect(store.__hasPendingDeferredStoreFlushForTests()).toBe(false);
      expect(JSON.parse(fs.readFileSync(storeFile, "utf8")).settings.theme).toBe("light");

      // Now simulate a quit-time sync flush failure: dirty flag MUST remain true so retry persists!
      openSpy.mockRestore();
      store.setSetting("theme", "dark");
      const openSyncSpy = vi.spyOn(fs, "openSync").mockImplementationOnce(() => {
        throw Object.assign(new Error("simulated sync EIO"), { code: "EIO" });
      });
      expect(() => store.flushPendingStoreWrites()).toThrow("simulated sync EIO");
      expect(store.__hasPendingDeferredStoreFlushForTests()).toBe(true);
      openSyncSpy.mockRestore();
      store.flushPendingStoreWrites();
      expect(store.__hasPendingDeferredStoreFlushForTests()).toBe(false);
      expect(JSON.parse(fs.readFileSync(storeFile, "utf8")).settings.theme).toBe("dark");
    } finally {
      releaseOpenA?.();
      await store.__waitForDeferredStoreFlushForTests().catch(() => undefined);
    }
  });

  it("#2b: deferred async store flush failure retains dirty flag so flushPendingStoreWrites persists on quit", async () => {
    vi.useFakeTimers();
    const store = await import("./store");
    // Seed initial persisted file.
    store.setSetting("language", "zh-CN");
    const storeFile = path.join(fixture.root, "userdata", "novelai-image-desktop.json");
    expect(JSON.parse(fs.readFileSync(storeFile, "utf8")).settings.theme).not.toBe("dark");

    // Force the deferred async write to fail with a disk error.
    const openSpy = vi
      .spyOn(fs.promises, "open")
      .mockRejectedValueOnce(Object.assign(new Error("simulated disk busy"), { code: "EIO" }));

    store.setSetting("theme", "dark");
    expect(store.__hasPendingDeferredStoreFlushForTests()).toBe(true);

    // Trigger the scheduled deferred flush (1500ms) and await its failure.
    await vi.advanceTimersByTimeAsync(1600);
    await store.__waitForDeferredStoreFlushForTests();
    expect(openSpy).toHaveBeenCalledTimes(1);

    // Dirty flag MUST STILL be true after failure!
    expect(store.__hasPendingDeferredStoreFlushForTests()).toBe(true);
    expect(JSON.parse(fs.readFileSync(storeFile, "utf8")).settings.theme).not.toBe("dark");

    // Quit-time synchronous flush recovers and persists the setting cleanly.
    openSpy.mockRestore();
    store.flushPendingStoreWrites();
    expect(store.__hasPendingDeferredStoreFlushForTests()).toBe(false);
    expect(JSON.parse(fs.readFileSync(storeFile, "utf8")).settings.theme).toBe("dark");
  });
});
