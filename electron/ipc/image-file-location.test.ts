import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  language: "zh-CN",
  showItemInFolder: vi.fn(),
  openPath: vi.fn<(target: string) => Promise<string>>(),
}));

vi.mock("electron", () => ({
  shell: {
    showItemInFolder: mocks.showItemInFolder,
    openPath: mocks.openPath,
  },
}));

vi.mock("./store", () => ({
  getSettings: () => ({ language: mocks.language }),
}));

import {
  openFileLocationContextMenuItem,
  revealLocalFile,
} from "./image-file-location";
import { toLocalMediaUrl } from "./local-media-protocol";

describe("image-file-location context menu", () => {
  beforeEach(() => {
    mocks.language = "zh-CN";
    mocks.showItemInFolder.mockReset();
    mocks.openPath.mockReset();
    mocks.openPath.mockResolvedValue("");
  });

  it("reveals an existing registered local image in the file manager and highlights it", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "nai-open-loc-"));
    try {
      const file = path.join(dir, "sample.png");
      await fs.writeFile(file, Buffer.from([137, 80, 78, 71]));
      const send = vi.fn();
      const win = { isDestroyed: () => false, webContents: { send } } as any;

      const menu = openFileLocationContextMenuItem(toLocalMediaUrl(file), win);
      expect(menu.label).toBe("打开文件位置");
      expect(menu.enabled).toBe(true);

      (menu.click as Function)();
      await vi.waitFor(() => {
        expect(mocks.showItemInFolder).toHaveBeenCalledWith(path.resolve(file));
      });
      expect(mocks.openPath).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("falls back to parent folder with a toast when the file was deleted", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "nai-open-loc-missing-"));
    try {
      const missingFile = path.join(dir, "deleted.png");
      const src = toLocalMediaUrl(missingFile);
      const send = vi.fn();
      const win = { isDestroyed: () => false, webContents: { send } } as any;

      const menu = openFileLocationContextMenuItem(src, win);
      expect(menu.enabled).toBe(true);
      (menu.click as Function)();

      await vi.waitFor(() => {
        expect(mocks.openPath).toHaveBeenCalledWith(path.resolve(dir));
        expect(send).toHaveBeenCalledWith(
          "image-copy:notice",
          "原文件不存在，已打开所在文件夹",
        );
      });
      expect(mocks.showItemInFolder).not.toHaveBeenCalled();
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("reports failure toast when neither file nor parent folder can be opened", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "nai-open-loc-fail-"));
    const nestedFile = path.join(dir, "gone", "sample.png");
    const src = toLocalMediaUrl(nestedFile);
    await fs.rm(dir, { recursive: true, force: true });

    const send = vi.fn();
    const win = { isDestroyed: () => false, webContents: { send } } as any;
    const menu = openFileLocationContextMenuItem(src, win);
    (menu.click as Function)();

    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledWith("image-copy:notice", "打开文件位置失败");
    });
    expect(mocks.showItemInFolder).not.toHaveBeenCalled();
  });

  it("disables external, raw file://, and non-whitelisted URLs, and ignores destroyed windows", async () => {
    const send = vi.fn();
    const win = { isDestroyed: () => false, webContents: { send } } as any;

    for (const badSrc of [
      "https://example.com/image.png",
      "file:///C:/Windows/System32/cmd.exe",
      "data:image/png;base64,AAAA",
      "",
    ]) {
      const item = openFileLocationContextMenuItem(badSrc, win);
      expect(item.enabled).toBe(false);
      (item.click as Function)();
    }

    const validPath = path.join(os.tmpdir(), "destroyed-window-check.png");
    const deadWin = { isDestroyed: () => true, webContents: { send } } as any;
    const deadItem = openFileLocationContextMenuItem(toLocalMediaUrl(validPath), deadWin);
    expect(deadItem.enabled).toBe(true);
    (deadItem.click as Function)();

    expect(mocks.showItemInFolder).not.toHaveBeenCalled();
    expect(mocks.openPath).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("supports all five UI languages and returns failed on empty path", async () => {
    const win = { isDestroyed: () => false, webContents: { send: vi.fn() } } as any;
    const expected: Array<[string, string]> = [
      ["zh-CN", "打开文件位置"],
      ["zh-TW", "開啟檔案位置"],
      ["en-US", "Open file location"],
      ["ja-JP", "ファイルの場所を開く"],
      ["ko-KR", "파일 위치 열기"],
    ];
    for (const [lang, label] of expected) {
      mocks.language = lang;
      expect(openFileLocationContextMenuItem("", win).label).toBe(label);
    }
    expect(await revealLocalFile("")).toEqual({ status: "failed", error: "Empty path" });
  });
});
