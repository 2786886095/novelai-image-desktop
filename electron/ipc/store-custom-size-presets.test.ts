import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ root: "" }));

vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: () => fixture.root,
    getAppPath: () => fixture.root,
    getVersion: () => "3.4.8",
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
}));

beforeEach(() => {
  fixture.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-custom-sizes-"));
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(fixture.root, { recursive: true, force: true });
});

it("defaults customSizePresets to empty array and persists normalized presets across reloads", async () => {
  let store = await import("./store");
  expect(store.defaultSettings().customSizePresets).toEqual([]);
  expect(store.getSetting("customSizePresets")).toEqual([]);

  const saved = store.setSetting("customSizePresets", [
    { id: "s1", name: "  立绘  ", width: 896, height: 1152, createdAt: "2026-12-31T00:00:00.000Z" },
    { id: "invalid", name: "无效", width: 777, height: 999, createdAt: "2026-12-31T00:00:00.000Z" },
    { id: "dup", name: "重复", width: 896, height: 1152, createdAt: "2026-12-31T00:00:00.000Z" },
    { id: "s2", name: "", width: 1408, height: 960, createdAt: "2026-12-31T00:00:00.000Z" },
  ]);

  expect(saved).toHaveLength(2);
  expect(saved![0]).toMatchObject({ id: "s1", name: "立绘", width: 896, height: 1152 });
  expect(saved![1]).toMatchObject({ id: "s2", name: "", width: 1408, height: 960 });

  vi.resetModules();
  store = await import("./store");
  expect(store.getSetting("customSizePresets")).toEqual(saved);
});

it("exports and restores customSizePresets cleanly in configuration backups", async () => {
  const store = await import("./store");
  const backup = await import("./data-backup");
  const presets = [
    { id: "p1", name: "封面竖图", width: 960, height: 1280, createdAt: "2026-12-31T00:00:00.000Z" },
    { id: "p2", name: "", width: 1536, height: 960, createdAt: "2026-12-31T00:00:00.000Z" },
  ];
  store.setSetting("customSizePresets", presets);

  const exported = await backup.exportDataBackup({
    categories: ["configuration"],
    destination: "internal",
  });
  expect(exported.ok).toBe(true);
  expect(exported.path).toBeTruthy();

  store.setSetting("customSizePresets", []);
  expect(store.getSetting("customSizePresets")).toEqual([]);

  const restored = await backup.importDataBackup({
    path: exported.path!,
    categories: ["configuration"],
    confirmConfigurationOverwrite: true,
  });
  expect(restored.ok).toBe(true);
  expect(store.getSetting("customSizePresets")).toEqual(presets);
});
