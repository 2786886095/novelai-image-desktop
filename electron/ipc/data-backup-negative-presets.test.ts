import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";

const fixture = vi.hoisted(() => ({
  root: "",
  store: {
    settings: {},
    history: [],
    historyGroups: [],
    reverseHistory: [],
    convertHistory: [],
  } as any,
}));

vi.mock("electron", () => ({
  app: { getPath: () => fixture.root, getVersion: () => "test" },
  dialog: { showOpenDialog: vi.fn() },
}));
vi.mock("./store", () => ({
  credentialIssues: () => [],
  defaultSettings: () => ({
    language: "zh-CN",
    outputDir: fixture.root,
    negativePromptPresets: [
      { id: "negative-reinforced-v1", name: "强化版", prompt: "worst quality", createdAt: "2026-10-08T00:00:00Z" },
    ],
  }),
  readStore: () => fixture.store,
  writeStore: (value: unknown) => {
    fixture.store = value;
  },
  ensureOutputDir: () => fixture.root,
}));
vi.mock("./local-media", () => ({ imageFileUrl: (p: string) => p }));
vi.mock("./agent-store", () => ({
  readAgentWorkspace: () => ({ conversations: [], characters: [], personas: [], lorebooks: [], samplerPresets: [] }),
  agentAttachmentsDirectory: () => fixture.root,
  mergeImportedAgentWorkspace: vi.fn(() => ({ imported: 0, skipped: 0, renamed: 0 })),
}));
vi.mock("./artist-favorites", () => ({
  ARTIST_FAVORITE_COLLECTIONS: ["random", "v5-repair", "artist-string-draw"],
  loadArtistFavoriteLibrary: vi.fn(async () => ({ collections: {} })),
  importArtistFavoriteLibrary: vi.fn(),
}));
vi.mock("./reference-presets", () => ({
  listReferencePresets: async () => ({ groups: [], presets: [] }),
  importReferencePresets: vi.fn(),
}));

import { ARTIST_FAVORITE_COLLECTIONS } from "./artist-favorites";
import { exportDataBackup, importDataBackup } from "./data-backup";

beforeEach(async () => {
  fixture.root = await fs.mkdtemp(path.join(os.tmpdir(), "studio-negative-backup-"));
  fixture.store = {
    settings: {
      language: "zh-CN",
      outputDir: fixture.root,
      negativePromptPresets: [
        {
          id: "local-neg-1",
          name: "本机常用",
          prompt: "2.0::worst quality, lowres,\nbad hands",
          createdAt: "2026-12-01T00:00:00Z",
        },
      ],
    },
    history: [],
    historyGroups: [],
    reverseHistory: [],
    convertHistory: [],
  };
  const lib = await import("./artist-favorites");
  vi.mocked(lib.loadArtistFavoriteLibrary).mockResolvedValue({
    collections: Object.fromEntries(ARTIST_FAVORITE_COLLECTIONS.map((k) => [k, []])),
  } as any);
});

afterEach(async () => {
  if (path.dirname(fixture.root) !== os.tmpdir() || !path.basename(fixture.root).startsWith("studio-negative-backup-")) {
    throw Error("invalid cleanup");
  }
  await fs.rm(fixture.root, { recursive: true, force: true });
});

it("exports negativePromptPresets under promptPresets and excludes it from configuration", async () => {
  const exported = await exportDataBackup({
    categories: ["configuration", "promptPresets"],
    destination: "internal",
  });
  expect(exported.ok, exported.message).toBe(true);
  const zip = await JSZip.loadAsync(await fs.readFile(exported.path!));
  const promptPresets = JSON.parse(await zip.file("data/prompt-presets.json")!.async("string"));
  const configuration = JSON.parse(await zip.file("data/configuration.json")!.async("string"));

  expect(promptPresets.negativePromptPresets).toEqual([
    {
      id: "local-neg-1",
      name: "本机常用",
      prompt: "2.0::worst quality, lowres,\nbad hands",
      createdAt: "2026-12-01T00:00:00Z",
    },
  ]);
  expect(configuration.negativePromptPresets).toBeUndefined();
});

it("keeps the two picker paths local, even when restoring an older configuration that includes them", async () => {
  const local = { preciseReference: "C:/private/refs", metadataRestore: "D:/private/originals" };
  Object.assign(fixture.store.settings, {
    pickerDirectories: local, preciseStrengthPresets: [], characterCardColumns: 1, enhanceCfg: 7.2,
  });
  const exported = await exportDataBackup({ categories: ["configuration"], destination: "internal" });
  expect(exported.ok, exported.message).toBe(true);
  const zip = await JSZip.loadAsync(await fs.readFile(exported.path!));
  const config = JSON.parse(await zip.file("data/configuration.json")!.async("string"));
  expect(config).not.toHaveProperty("pickerDirectories");
  expect(config).toMatchObject({ preciseStrengthPresets: [], characterCardColumns: 1, enhanceCfg: 7.2 });
  const legacy = new JSZip();
  legacy.file("manifest.json", JSON.stringify({
    format: "langbai-novelai-studio-backup", version: 1,
    categories: [{ category: "configuration", items: 1, bytes: 0 }],
  }));
  legacy.file("data/configuration.json", JSON.stringify({
    pickerDirectories: { metadataRestore: "E:/other/device" },
    preciseStrengthPresets: [], enhanceCfg: 0.5, characterCardColumns: 7,
  }));
  const filePath = path.join(fixture.root, "machine-local.naisbackup");
  await fs.writeFile(filePath, await legacy.generateAsync({ type: "nodebuffer" }));
  const restored = await importDataBackup({ path: filePath, categories: ["configuration"], confirmConfigurationOverwrite: true });
  expect(restored.ok, restored.message).toBe(true);
  expect(fixture.store.settings).toMatchObject({
    pickerDirectories: local, preciseStrengthPresets: [], enhanceCfg: 1, characterCardColumns: 2,
  });
});

it("merges negativePromptPresets non-destructively, bounds renamed names to 100 chars, and is idempotent", async () => {
  const longName = "N".repeat(100);
  fixture.store.settings.negativePromptPresets.push({
    id: "long-existing",
    name: longName,
    prompt: "existing long prompt",
    createdAt: "2026-12-01T00:00:00Z",
  });
  const zip = new JSZip();
  zip.file(
    "manifest.json",
    JSON.stringify({
      format: "langbai-novelai-studio-backup",
      version: 1,
      categories: [{ category: "promptPresets", items: 3, bytes: 0 }],
    }),
  );
  zip.file(
    "data/prompt-presets.json",
    JSON.stringify({
      negativePromptPresets: [
        // Exact duplicate of local-neg-1 -> skipped
        { id: "local-neg-1", name: "本机常用", prompt: "2.0::worst quality, lowres,\nbad hands", createdAt: "2026-12-01T00:00:00Z" },
        // Same name (100 chars) with different prompt -> renamed and <= 100 chars
        { id: "long-incoming", name: longName, prompt: "1.8::bad anatomy,\nblurry", createdAt: "2026-12-02T00:00:00Z" },
        // Same name as local-neg-1 with different prompt -> renamed
        { id: "same-name-diff-prompt", name: "本机常用", prompt: "extra fingers, watermark", createdAt: "2026-12-03T00:00:00Z" },
      ],
    }),
  );
  const archivePath = path.join(fixture.root, "neg-merge.naisbackup");
  await fs.writeFile(archivePath, await zip.generateAsync({ type: "nodebuffer" }));

  const first = await importDataBackup({
    path: archivePath,
    categories: ["promptPresets"],
    confirmConfigurationOverwrite: false,
  });
  expect(first.ok, first.message).toBe(true);
  expect(first.imported).toBe(2);
  expect(first.skipped).toBe(1);
  expect(first.renamed).toBe(2);

  const presets = fixture.store.settings.negativePromptPresets;
  expect(presets).toHaveLength(4);
  expect(presets.every((p: any) => p.name.length <= 100)).toBe(true);
  expect(presets.find((p: any) => p.id === "long-incoming")?.prompt).toBe("1.8::bad anatomy,\nblurry");
  expect(presets.find((p: any) => p.id === "same-name-diff-prompt")?.name).toBe("本机常用 (1)");

  // Re-importing the exact same archive must be idempotent
  const second = await importDataBackup({
    path: archivePath,
    categories: ["promptPresets"],
    confirmConfigurationOverwrite: false,
  });
  expect(second.ok, second.message).toBe(true);
  expect(second.imported).toBe(0);
  expect(fixture.store.settings.negativePromptPresets).toHaveLength(4);
});

it("importing configuration alone preserves local negativePromptPresets, and legacy backups merge via promptPresets", async () => {
  const zip = new JSZip();
  zip.file(
    "manifest.json",
    JSON.stringify({
      format: "langbai-novelai-studio-backup",
      version: 1,
      categories: [
        { category: "configuration", items: 2, bytes: 0 },
        { category: "promptPresets", items: 0, bytes: 0 },
      ],
    }),
  );
  // Pre-v3.3.2 backup: negativePromptPresets lived in data/configuration.json only
  zip.file(
    "data/configuration.json",
    JSON.stringify({
      language: "en-US",
      negativePromptPresets: [
        { id: "legacy-neg", name: "旧备份负面词", prompt: "ugly, deformed", createdAt: "2026-10-08T00:00:00Z" },
      ],
    }),
  );
  zip.file("data/prompt-presets.json", JSON.stringify({ stylePromptPresets: [] }));
  const archivePath = path.join(fixture.root, "legacy.naisbackup");
  await fs.writeFile(archivePath, await zip.generateAsync({ type: "nodebuffer" }));

  // 1. Configuration-only import must NOT overwrite local negativePromptPresets
  const cfgOnly = await importDataBackup({
    path: archivePath,
    categories: ["configuration"],
    confirmConfigurationOverwrite: true,
  });
  expect(cfgOnly.ok, cfgOnly.message).toBe(true);
  expect(fixture.store.settings.language).toBe("en-US");
  expect(fixture.store.settings.negativePromptPresets.map((p: any) => p.id)).toEqual(["local-neg-1"]);

  // 2. promptPresets import recovers legacy negativePromptPresets non-destructively
  const presetsImport = await importDataBackup({
    path: archivePath,
    categories: ["promptPresets"],
    confirmConfigurationOverwrite: false,
  });
  expect(presetsImport.ok, presetsImport.message).toBe(true);
  expect(fixture.store.settings.negativePromptPresets.map((p: any) => p.id)).toEqual([
    "local-neg-1",
    "legacy-neg",
  ]);
});
