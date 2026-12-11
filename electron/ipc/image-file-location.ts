import { shell, type BrowserWindow, type MenuItemConstructorOptions } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { favoritesText } from "../../src/favorites-text";
import { localMediaUrlToPath } from "./local-media-protocol";
import { getSettings } from "./store";

export type RevealLocalFileResult =
  | { status: "revealed"; targetPath: string }
  | { status: "opened-dir"; targetPath: string }
  | { status: "fallback-dir"; targetPath: string }
  | { status: "failed"; error: string };

/**
 * Reveal a local file in the OS file manager (highlighted/selected).
 * If the target file has been moved or deleted, falls back to opening its
 * parent directory when that directory still exists.
 */
export async function revealLocalFile(targetPath: string): Promise<RevealLocalFileResult> {
  if (!targetPath) {
    return { status: "failed", error: "Empty path" };
  }
  const resolved = path.resolve(targetPath);
  try {
    const stat = await fs.stat(resolved);
    if (stat.isDirectory()) {
      const err = await shell.openPath(resolved);
      if (err) return { status: "failed", error: err };
      return { status: "opened-dir", targetPath: resolved };
    }
    shell.showItemInFolder(resolved);
    return { status: "revealed", targetPath: resolved };
  } catch {
    const fallback = path.dirname(resolved);
    try {
      const parentStat = await fs.stat(fallback);
      if (!parentStat.isDirectory()) {
        return { status: "failed", error: "Parent path is not a directory" };
      }
      const err = await shell.openPath(fallback);
      if (err) return { status: "failed", error: err };
      return { status: "fallback-dir", targetPath: fallback };
    } catch (error) {
      return {
        status: "failed",
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

export function openFileLocationContextMenuItem(
  src: string,
  win: BrowserWindow,
): MenuItemConstructorOptions {
  const file = localMediaUrlToPath(src);
  const text = favoritesText(getSettings().language);
  return {
    label: text.openLocation,
    enabled: Boolean(file),
    click: () => {
      if (!file || win.isDestroyed()) return;
      void revealLocalFile(file).then((result) => {
        if (win.isDestroyed()) return;
        if (result.status === "fallback-dir") {
          win.webContents.send("image-copy:notice", text.openLocationMissingFallback);
        } else if (result.status === "failed") {
          win.webContents.send("image-copy:notice", text.openLocationFailed);
        }
      });
    },
  };
}
