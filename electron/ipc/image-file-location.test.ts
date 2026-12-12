import { type BrowserWindow, ipcRenderer, shell } from "electron";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "../preload";
import { FavoritesNoticeSupport } from "../../src/components/LocalFavorites";
import { useAppStore } from "../../src/store";
import { isSameImageDirectory, openFileLocationContextMenuItem } from "./image-file-location";
import { toLocalMediaUrl } from "./local-media-protocol";

// Exercise the production preload subscription, renderer listener and Toast store.
// Only the native transport, shell, settings and React effect lifecycle are simulated.
const fixture = vi.hoisted(() => ({
  language: "zh-CN", desktop: {}, cleanup: [] as (() => void)[],
}));
vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    contextBridge: { exposeInMainWorld(name: string, api: object) {
      if (name === "naiDesktop") fixture.desktop = api;
    } },
    ipcRenderer: new EventEmitter(), webUtils: {},
    shell: { showItemInFolder: vi.fn(), openPath: vi.fn() },
  };
});
vi.mock("./store", () => ({ getSettings: () => ({ language: fixture.language }) }));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useEffect(effect: () => void | (() => void)) {
    const dispose = effect();
    if (dispose) fixture.cleanup.push(dispose);
  },
}));
vi.mock("../../src/components/ui", () => ({ SelectMenuCompat: () => null }));
vi.mock("../../src/components/ImagePreviewDialog", () => ({ ImagePreviewDialog: () => null }));
vi.mock("../../src/apply-image-parameters", () => ({ applyImageParameters: vi.fn() }));

let root: string, file: string;
const destroyed = vi.fn(() => false);
const contentsDestroyed = vi.fn(() => false);
const send = vi.fn((channel: string, message: string) => ipcRenderer.emit(channel, {}, message));
const win = {
  isDestroyed: destroyed,
  webContents: { isDestroyed: contentsDestroyed, send },
} as unknown as BrowserWindow;
const menu = (src?: string) => {
  // On macOS exercise the system alias, not just the canonical temp directory.
  const source = process.platform === "darwin" ? file.replace(/^\/private(?=\/(?:tmp|var)\/)/, "") : file;
  return openFileLocationContextMenuItem(src ?? toLocalMediaUrl(source, "revision #1"), win);
};
const toast = () => useAppStore.getState().toast;

beforeEach(async () => {
  vi.resetAllMocks();
  vi.mocked(shell.openPath).mockResolvedValue("");
  fixture.language = "zh-CN";
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "nai-location-")));
  file = path.join(root, "作品 #1.PNG");
  await fs.writeFile(file, PNG.sync.write(new PNG({ width: 1, height: 1 })));
  vi.stubGlobal("window", { naiDesktop: fixture.desktop });
  FavoritesNoticeSupport();
});
afterEach(async () => {
  for (const dispose of fixture.cleanup.splice(0)) dispose();
  useAppStore.getState().clearToast();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

it.each([
  ["/var", "/private/var", true],
  ["/var/folders/a/cache", "/private/var/folders/a/cache", true],
  ["/tmp", "/private/tmp", true],
  ["/tmp/album", "/private/tmp/album", true],
  ["/tmp2", "/private/tmp2", false],
  ["/variant/a", "/private/variant/a", false],
  ["/var/folders/a", "/private/var/folders/b", false],
  ["/tmp/album", "/private/tmp/other", false],
  ["/tmp/album", "/Users/other", false],
  ["/private/tmp", "/tmp", false],
] as const)("Darwin directory policy: %s -> %s", (parent, real, allowed) => {
  expect(isSameImageDirectory(parent, real, "darwin")).toBe(allowed);
  expect(isSameImageDirectory(parent, real, "linux")).toBe(false);
  expect(isSameImageDirectory(parent, real, "win32")).toBe(false);
});

it("selects a registered image, without opening it or emitting a Toast", async () => {
  const item = menu();
  expect(item.enabled).toBe(true);
  await item.click();
  expect(shell.showItemInFolder).toHaveBeenCalledExactlyOnceWith(file);
  expect(shell.openPath).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

it.each([
  ["zh-CN", "打开文件位置", "原文件不存在，已打开所在文件夹", "打开文件位置失败"],
  ["zh-TW", "開啟檔案位置", "原檔案不存在，已開啟所在資料夾", "開啟檔案位置失敗"],
  ["en-US", "Open file location", "Original file is missing; opened its folder instead.", "Failed to open file location"],
  ["ja-JP", "ファイルの場所を開く", "元のファイルが見つからないため、フォルダーを開きました", "ファイルの場所を開けませんでした"],
  ["ko-KR", "파일 위치 열기", "원본 파일이 없어 해당 폴더를 열었습니다", "파일 위치를 열지 못했습니다"],
])("%s: a move falls back to the folder; fallback and failure reach the real Toast store", async (lang, label, missing, failure) => {
  fixture.language = lang;
  const item = menu();
  expect(item.label).toBe(label);
  await fs.rename(file, path.join(root, "moved.png"));
  await item.click();
  expect(shell.showItemInFolder).not.toHaveBeenCalled();
  expect(shell.openPath).toHaveBeenCalledExactlyOnceWith(path.join(root, path.sep));
  expect(send).toHaveBeenCalledExactlyOnceWith("image-copy:notice", missing);
  expect(toast()).toBe(missing);

  vi.mocked(shell.openPath).mockResolvedValueOnce("private OS error");
  await menu().click();
  expect(toast()).toBe(failure);
});

it("rejects raw, remote, malformed, forged and non-image media even on a forced click", async () => {
  const secret = pathToFileURL(path.join(root, "unregistered.png")).href;
  const invalid = [
    "", file, pathToFileURL(file).href, "https://example.invalid/test.png",
    "data:image/png;base64,AAAA", "blob:https://example.invalid/id", "nai-local://file/%",
    "nai-local://file/" + encodeURIComponent(secret),
    ...["tool.exe", "audio.mp3", "clip.mp4"].map(name => toLocalMediaUrl(path.join(root, name))),
  ];
  if (process.platform === "win32") invalid.push(toLocalMediaUrl(file + ":stream.png"), toLocalMediaUrl(String.raw`\\server\share\file.png`));
  for (const src of invalid) {
    const item = menu(src);
    expect(item.enabled).toBe(false);
    await item.click();
  }
  expect(shell.showItemInFolder).not.toHaveBeenCalled();
  expect(shell.openPath).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

it.each(["absent", "file", "junction", "image-directory"])("never opens a substituted or invalid path: %s", async kind => {
  const parent = path.join(root, "folder");
  const item = menu(toLocalMediaUrl(path.join(parent, "image.png")));
  if (kind === "file") await fs.writeFile(parent, "not a directory");
  if (kind === "junction") {
    const other = path.join(root, "other");
    await fs.mkdir(other);
    await fs.symlink(other, parent, "junction");
  }
  if (kind === "image-directory") await fs.mkdir(path.join(parent, "image.png"), { recursive: true });
  await item.click();
  expect(shell.openPath).not.toHaveBeenCalled();
  expect(shell.showItemInFolder).not.toHaveBeenCalled();
  expect(toast()).toBe("打开文件位置失败");
});

it("does not treat access errors or a throwing reveal as a missing file", async () => {
  vi.spyOn(fs, "lstat").mockRejectedValueOnce(Object.assign(new Error("denied"), { code: "EACCES" }));
  await menu().click();
  expect(shell.showItemInFolder).not.toHaveBeenCalled();
  expect(toast()).toBe("打开文件位置失败");
  useAppStore.getState().clearToast();
  vi.mocked(shell.showItemInFolder).mockImplementationOnce(() => { throw new Error("shell failed"); });
  await menu().click();
  expect(shell.showItemInFolder).toHaveBeenCalledOnce();
  expect(toast()).toBe("打开文件位置失败");
  expect(shell.openPath).not.toHaveBeenCalled();
});

it("handles a rejected open after deletion without leaking the error", async () => {
  const item = menu();
  await fs.unlink(file);
  vi.mocked(shell.openPath).mockRejectedValueOnce(new Error(file));
  await item.click();
  expect(shell.openPath).toHaveBeenCalledOnce();
  expect(toast()).toBe("打开文件位置失败");
});

it.each(["window", "contents"])("guards a destroyed %s before click, during lookup and before notification", async kind => {
  const dead = kind === "window" ? destroyed : contentsDestroyed;
  const item = menu();
  dead.mockReturnValue(true);
  await item.click();
  dead.mockReturnValue(false);
  const pending = item.click();
  dead.mockReturnValue(true);
  await pending;
  expect(shell.showItemInFolder).not.toHaveBeenCalled();
  expect(shell.openPath).not.toHaveBeenCalled();

  dead.mockReturnValue(false);
  await fs.unlink(file);
  vi.mocked(shell.openPath).mockImplementationOnce(async () => { dead.mockReturnValue(true); return ""; });
  await item.click();
  expect(shell.openPath).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
});
