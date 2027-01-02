import path from "node:path";
import fs from "node:fs/promises";
import os from "node:os";
import type { BrowserWindow } from "electron";
import { describe, expect, it, vi } from "vitest";
import {
  isPickerMemorySlot,
  mimeTypeForImagePath,
  normalizePickerDirectories,
  pickImageWithMemory,
  resolveRememberedPickerDir,
  type PickerDirectoryMap,
  type PickerMemorySlot,
} from "./picker-memory";

vi.mock("electron", () => ({ dialog: { showOpenDialog: vi.fn() } }));

const reference = path.resolve("characters", "参考.PNG");
const original = path.resolve("originals", "scene.JpEg");

function picker(dirs: PickerDirectoryMap = {}) {
  const getSavedDirs = vi.fn(() => dirs);
  const saveDir = vi.fn((slot: PickerMemorySlot, dir: string) => { dirs[slot] = dir; });
  const showOpenDialogFn = vi.fn();
  const readFileFn = vi.fn().mockResolvedValue(Buffer.from([0, 127, 255]));
  const isDirectory = vi.fn(() => true);
  const select = (file: string) => showOpenDialogFn.mockResolvedValueOnce({ canceled: false, filePaths: [file] });
  const pick = (slot: PickerMemorySlot, options: { owner?: BrowserWindow; title?: string; extensions?: string[] } = {}) =>
    pickImageWithMemory({ slot, getSavedDirs, saveDir, showOpenDialogFn, readFileFn, isDirectory, ...options });
  return { dirs, getSavedDirs, saveDir, showOpenDialogFn, readFileFn, isDirectory, select, pick };
}

describe("image picker memory", () => {
  it("keeps only own, non-empty directory strings for the two allowed slots", async () => {
    expect(normalizePickerDirectories({
      preciseReference: "  references  ", metadataRestore: "originals", history: "ignored",
    })).toEqual({ preciseReference: "references", metadataRestore: "originals" });
    for (const raw of [null, [], "text", { preciseReference: " ", metadataRestore: 32 },
      { preciseReference: "bad\0path" }, Object.create({ preciseReference: "inherited" })]) {
      expect(normalizePickerDirectories(raw)).toEqual({});
    }
    expect(isPickerMemorySlot("preciseReference")).toBe(true);
    expect(isPickerMemorySlot("metadataRestore")).toBe(true);
    expect(await resolveRememberedPickerDir("metadataRestore", undefined)).toBeUndefined();
    expect(await resolveRememberedPickerDir("metadataRestore", { metadataRestore: "." })).toBeUndefined();
    expect(await resolveRememberedPickerDir("metadataRestore", { metadataRestore: process.cwd() })).toBe(process.cwd());
  });

  it("rejects unknown slots before accessing settings, the dialog or the filesystem", async () => {
    const p = picker();
    for (const slot of ["history", "constructor", "__proto__", "", null, 42, ["preciseReference"]]) {
      expect(isPickerMemorySlot(slot)).toBe(false);
      expect(await p.pick(slot as PickerMemorySlot)).toEqual({ ok: false, message: "Invalid picker slot" });
    }
    expect(p.getSavedDirs).not.toHaveBeenCalled();
    expect(p.showOpenDialogFn).not.toHaveBeenCalled();
    expect(p.readFileFn).not.toHaveBeenCalled();
    expect(p.saveDir).not.toHaveBeenCalled();
  });

  it("reopens each slot at its own last directory and returns the file's exact bytes and identity", async () => {
    const p = picker();
    p.select(reference);
    p.select(original);
    p.select(reference);
    p.select(original);
    const first = await p.pick("preciseReference");
    expect(first).toEqual({
      ok: true, fileName: "参考.PNG", mimeType: "image/png", bytes: new Uint8Array([0, 127, 255]), filePath: reference,
    });
    expect(Buffer.isBuffer(first.bytes)).toBe(false);
    expect(await p.pick("metadataRestore")).toMatchObject({ fileName: "scene.JpEg", mimeType: "image/jpeg" });
    await p.pick("preciseReference");
    await p.pick("metadataRestore");
    const calls = p.showOpenDialogFn.mock.calls;
    expect(calls[0][0]).not.toHaveProperty("defaultPath");
    expect(calls[1][0]).not.toHaveProperty("defaultPath");
    expect(calls[2][0].defaultPath).toBe(path.dirname(reference));
    expect(calls[3][0].defaultPath).toBe(path.dirname(original));
    expect(p.dirs).toEqual({ preciseReference: path.dirname(reference), metadataRestore: path.dirname(original) });
    expect(p.readFileFn).toHaveBeenNthCalledWith(1, reference);
    expect(p.saveDir).toHaveBeenNthCalledWith(2, "metadataRestore", path.dirname(original));
  });

  it("never reads or changes the remembered directory on cancellation or an empty selection", async () => {
    const p = picker({ preciseReference: "keep" });
    for (const result of [{ canceled: true, filePaths: [reference] }, { canceled: false, filePaths: [] }, {}]) {
      p.showOpenDialogFn.mockResolvedValueOnce(result);
      expect(await p.pick("preciseReference")).toEqual({ ok: false, canceled: true });
    }
    expect(p.readFileFn).not.toHaveBeenCalled();
    expect(p.saveDir).not.toHaveBeenCalled();
    expect(p.dirs).toEqual({ preciseReference: "keep" });
  });

  it("omits stale and disconnected directories, then remembers a successful replacement", async () => {
    const p = picker({ preciseReference: path.resolve("unmounted"), metadataRestore: "keep" });
    p.isDirectory.mockReturnValueOnce(false).mockImplementationOnce(() => { throw new Error("offline"); });
    p.showOpenDialogFn.mockResolvedValueOnce({ canceled: true, filePaths: [] });
    p.select(reference);
    await p.pick("preciseReference");
    expect(p.dirs.preciseReference).toBe(path.resolve("unmounted"));
    await p.pick("preciseReference");
    for (const [options] of p.showOpenDialogFn.mock.calls) expect(options).not.toHaveProperty("defaultPath");
    expect(p.dirs).toEqual({ preciseReference: path.dirname(reference), metadataRestore: "keep" });
  });

  it("retries once without a vanished default path, but never retries cancellation", async () => {
    const p = picker({ metadataRestore: path.dirname(original) });
    p.showOpenDialogFn.mockRejectedValueOnce(new Error("ENOENT")).mockResolvedValueOnce({ canceled: true });
    expect(await p.pick("metadataRestore")).toEqual({ ok: false, canceled: true });
    expect(p.showOpenDialogFn).toHaveBeenCalledTimes(2);
    expect(p.showOpenDialogFn.mock.calls[0][0].defaultPath).toBe(path.dirname(original));
    expect(p.showOpenDialogFn.mock.calls[1][0]).not.toHaveProperty("defaultPath");
    expect(p.saveDir).not.toHaveBeenCalled();
  });

  it("stops waiting on stalled network paths without blocking the dialog", async () => {
    vi.useFakeTimers();
    try {
      const pending = resolveRememberedPickerDir("metadataRestore", { metadataRestore: process.cwd() },
        () => new Promise<boolean>(() => {}));
      await vi.advanceTimersByTimeAsync(1500);
      await expect(pending).resolves.toBeUndefined();
    } finally { vi.useRealTimers(); }
  });

  it("reads exact bytes and mtime from disk, tolerates settings failures and rejects empty files", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "picker-memory-"));
    const file = path.join(root, "选图.webp");
    const bytes = new Uint8Array([82, 73, 70, 70, 0, 255]);
    const saveDir = vi.fn(() => { throw Error("read-only"); });
    const showOpenDialogFn = vi.fn().mockResolvedValue({ filePaths: [file], canceled: false });
    const pick = () => pickImageWithMemory({ slot: "metadataRestore", saveDir, showOpenDialogFn,
      getSavedDirs: () => ({ metadataRestore: file }) });
    try {
      await fs.writeFile(file, bytes);
      expect(await pick()).toMatchObject({
        ok: true, fileName: "选图.webp", bytes, lastModified: Math.trunc((await fs.stat(file)).mtimeMs),
      });
      expect(showOpenDialogFn.mock.calls[0][0]).not.toHaveProperty("defaultPath");
      expect(saveDir).toHaveBeenCalledWith("metadataRestore", root);
      await fs.truncate(file, 0);
      expect((await pick()).ok).toBe(false);
      await fs.unlink(file);
      expect((await pick()).ok).toBe(false);
      expect(saveDir).toHaveBeenCalledOnce();
    } finally { await fs.rm(root, { recursive: true, force: true }); }
  });

  it("commits only after the file read succeeds", async () => {
    const p = picker({ metadataRestore: "previous" });
    p.select(original);
    p.readFileFn.mockRejectedValueOnce(new Error("EACCES"));
    expect(await p.pick("metadataRestore")).toEqual({ ok: false, message: "EACCES" });
    expect(p.saveDir).not.toHaveBeenCalled();
    expect(p.dirs.metadataRestore).toBe("previous");
  });

  it("uses the owner overload and a sanitized single-image filter, even for untrusted extensions", async () => {
    const p = picker();
    const owner = { isDestroyed: () => false } as BrowserWindow;
    p.select(reference);
    await p.pick("preciseReference", { owner, title: "参考图", extensions: [".PNG", "png", " * ", "exe", "WEBP"] });
    expect(p.showOpenDialogFn).toHaveBeenCalledWith(owner, {
      title: "参考图", properties: ["openFile"], filters: [{ name: "Images", extensions: ["png", "webp"] }],
    });
    p.select("not-an-image.txt");
    expect((await p.pick("metadataRestore", { extensions: ["*"] })).ok).toBe(false);
    expect(p.showOpenDialogFn.mock.calls[1][0].filters[0].extensions).toEqual(["png", "jpg", "jpeg", "webp"]);
    expect(p.readFileFn).toHaveBeenCalledOnce();
    expect(p.saveDir).toHaveBeenCalledOnce();
  });

  it.each([
    ["a.PNG", "image/png"], ["a.jpg", "image/jpeg"], ["b.JPEG", "image/jpeg"], ["c.WeBp", "image/webp"],
    ["a.png.bin", "application/octet-stream"], ["no-extension", "application/octet-stream"],
  ])("maps %s to %s", (file, mimeType) => {
    expect(mimeTypeForImagePath(file)).toBe(mimeType);
  });
});
