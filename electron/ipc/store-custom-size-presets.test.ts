import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ root: "" }));

vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: (name: string) =>
      name === "exe"
        ? path.join(fixture.root, "app", "desktop.exe")
        : path.join(fixture.root, name),
    getAppPath: () => path.join(fixture.root, "app"),
    getVersion: () => "3.4.8",
  },
  dialog: {},
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
}));

vi.mock("./agent-store", () => ({
  readAgentWorkspace: () => ({
    conversations: [],
    characters: [],
    personas: [],
    lorebooks: [],
    samplerPresets: [],
  }),
  agentAttachmentsDirectory: () => path.join(fixture.root, "attachments"),
  mergeImportedAgentWorkspace: vi.fn(() => ({ imported: 0, skipped: 0, renamed: 0 })),
}));

vi.mock("./artist-favorites", () => ({
  ARTIST_FAVORITE_COLLECTIONS: ["random", "v5-repair", "artist-string-draw"],
  loadArtistFavoriteLibrary: async () => ({
    collections: { random: [], "v5-repair": [], "artist-string-draw": [] },
  }),
}));

vi.mock("./reference-presets", () => ({
  listReferencePresets: async () => ({ groups: [], presets: [] }),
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

it("exports and restores customSizePresets cleanly in configuration backups and sanitizes malformed payloads", async () => {
  const store = await import("./store");
  const backup = await import("./data-backup");
  store.writeStore({
    settings: {
      ...store.defaultSettings(),
      outputDir: path.join(fixture.root, "images"),
      backupDir: path.join(fixture.root, "backups"),
    },
    history: [],
    historyGroups: [],
    convertHistory: [],
    reverseHistory: [],
  });

  const presets = [
    { id: "p1", name: "封面竖图", width: 960, height: 1280, createdAt: "2026-12-31T00:00:00.000Z" },
    { id: "p2", name: "", width: 1536, height: 960, createdAt: "2026-12-31T00:00:00.000Z" },
  ];
  store.setSetting("customSizePresets", presets);

  const exported = await backup.exportDataBackup({
    categories: ["configuration"],
    destination: "internal",
  });
  expect(exported.ok, exported.message).toBe(true);
  expect(exported.path).toBeTruthy();

  // Inject an invalid entry into the exported configuration JSON to verify restore sanitization.
  const archive = await JSZip.loadAsync(fs.readFileSync(exported.path!));
  const cfg = JSON.parse(await archive.file("data/configuration.json")!.async("string"));
  cfg.customSizePresets = [
    ...cfg.customSizePresets,
    { id: "bad", name: "无效", width: 700, height: 700, createdAt: "2026-12-31T00:00:00.000Z" },
  ];
  archive.file("data/configuration.json", JSON.stringify(cfg));
  const sanitizedArchivePath = path.join(fixture.root, "tampered-config.naisbackup");
  fs.writeFileSync(sanitizedArchivePath, await archive.generateAsync({ type: "nodebuffer" }));

  store.setSetting("customSizePresets", []);
  expect(store.getSetting("customSizePresets")).toEqual([]);

  const restored = await backup.importDataBackup({
    path: sanitizedArchivePath,
    categories: ["configuration"],
    confirmConfigurationOverwrite: true,
  });
  expect(restored.ok, restored.message).toBe(true);
  expect(store.getSetting("customSizePresets")).toEqual(presets);
});
