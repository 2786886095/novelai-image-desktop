import { shell, type BrowserWindow, type MenuItemConstructorOptions } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { favoritesText } from "../../src/favorites-text";
import { localMediaUrlToPath } from "./local-media-protocol";
import { getSettings } from "./store";

function localImagePath(src: string) {
  const file = localMediaUrlToPath(src);
  // The protocol also serves audio/video. Match the clipboard's UNC and ADS restrictions.
  if (!file || !/^\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(path.extname(file))) return null;
  if (file.startsWith("\\\\") || (process.platform === "win32" && file.slice(2).includes(":"))) return null;
  return file;
}

function isLive(win: BrowserWindow) {
  return !win.isDestroyed() && !win.webContents.isDestroyed();
}

// Accept only Apple's two exact system-prefix expansions. A link below either
// root still changes the suffix, and a link at the image itself fails lstat.
export function isSameImageDirectory(parent: string, real: string, platform = process.platform) {
  if (parent === real) return true;
  if (platform === "win32") return parent.toLowerCase() === real.toLowerCase();
  return platform === "darwin" && /^\/(?:var|tmp)(?:\/|$)/.test(parent) && real === "/private" + parent;
}

// Keep raw paths private to this menu. Never pass the image itself to openPath.
async function revealLocalFile(file: string, win: BrowserWindow) {
  const directory = path.dirname(file);
  const parent = await fs.realpath(directory);
  if (!isSameImageDirectory(directory, parent)) return "failed";
  const image = path.join(parent, path.basename(file));

  let stat;
  try {
    stat = await fs.lstat(image);
  } catch (error) {
    // A permission error or a failed reveal is not evidence that the image was moved.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return "failed";
    if (!(await fs.lstat(parent)).isDirectory()) return "failed";
    if (!isLive(win)) return;
    // Keep the trailing separator so the shell only gets a directory path.
    const message = await shell.openPath(path.join(parent, path.sep));
    return message === "" ? "fallback-dir" : "failed";
  }

  if (!stat.isFile()) return "failed";
  if (isLive(win)) shell.showItemInFolder(image);
}

export function openFileLocationContextMenuItem(src: string, win: BrowserWindow) {
  const file = localImagePath(src);
  const text = favoritesText(getSettings().language);
  return {
    label: text.openLocation,
    enabled: Boolean(file),
    click: async () => {
      if (!file || !isLive(win)) return;
      const result = await revealLocalFile(file, win).catch(() => "failed");
      if (!result || !isLive(win)) return;
      win.webContents.send("image-copy:notice",
        result === "fallback-dir" ? text.openLocationMissingFallback : text.openLocationFailed);
    },
  } satisfies MenuItemConstructorOptions;
}
