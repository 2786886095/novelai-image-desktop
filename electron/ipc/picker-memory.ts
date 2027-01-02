import fs from "node:fs";
import path from "node:path";
import { dialog, type BrowserWindow, type OpenDialogOptions } from "electron";
import type { MemoryImagePickerOptions, PickedMemoryImageResult, PickerDirectoryMap, PickerMemorySlot } from "../../src/types";
import { MAX_METADATA_IMAGE_BYTES } from "../../src/image-metadata-pixels";

export type { PickedMemoryImageResult, PickerDirectoryMap, PickerMemorySlot };
const PICKER_SLOTS: readonly PickerMemorySlot[] = ["preciseReference", "metadataRestore"];

export function isPickerMemorySlot(value: unknown): value is PickerMemorySlot {
  return PICKER_SLOTS.some((slot) => value === slot);
}

export function normalizePickerDirectories(raw: unknown): PickerDirectoryMap {
  const dirs: PickerDirectoryMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return dirs;
  for (const slot of PICKER_SLOTS) {
    if (!Object.hasOwn(raw, slot)) continue;
    const dir = (raw as Record<string, unknown>)[slot];
    if (typeof dir === "string" && dir.trim() && !dir.includes("\0")) dirs[slot] = dir.trim();
  }
  return dirs;
}

export async function resolveRememberedPickerDir(
  slot: PickerMemorySlot,
  dirs: PickerDirectoryMap | undefined,
  isDirectory: (p: string) => boolean | Promise<boolean> = async (p) => (await fs.promises.stat(p)).isDirectory(),
): Promise<string | undefined> {
  if (!isPickerMemorySlot(slot)) return undefined;
  const dir = normalizePickerDirectories(dirs)[slot];
  if (!dir || !path.isAbsolute(dir)) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Offline devices can stall a stat for seconds. Never block Electron's UI.
    const exists = await Promise.race([
      isDirectory(dir),
      new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), 1500); }),
    ]);
    return exists ? dir : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

const IMAGE_MIME_TYPES = new Map([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["webp", "image/webp"],
]);

function imageExtension(filePath: string): string {
  return path.extname(filePath).slice(1).toLowerCase();
}

export function mimeTypeForImagePath(filePath: string): string {
  return IMAGE_MIME_TYPES.get(imageExtension(filePath)) ?? "application/octet-stream";
}

function allowedExtensions(raw: unknown): string[] {
  const allowed = new Set<string>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item !== "string") continue;
      const ext = item.trim().toLowerCase().replace(/^\./, "");
      if (IMAGE_MIME_TYPES.has(ext)) allowed.add(ext);
    }
  }
  return allowed.size ? [...allowed] : [...IMAGE_MIME_TYPES.keys()];
}

async function readPickedImage(filePath: string, maxBytes: number) {
  const handle = await fs.promises.open(filePath, "r");
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size <= 0 || stat.size > maxBytes) throw Error("Invalid image size");
    // Limit the IPC payload even if the file grows while it is being read.
    const bytes = new Uint8Array(stat.size);
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw Error("Incomplete image");
      offset += bytesRead;
    }
    return { bytes, lastModified: Math.trunc(stat.mtimeMs) };
  } finally {
    await handle.close();
  }
}

export async function pickImageWithMemory(options: MemoryImagePickerOptions & {
  owner?: BrowserWindow | null;
  getSavedDirs: () => PickerDirectoryMap | undefined;
  saveDir: (slot: PickerMemorySlot, dir: string) => void;
  showOpenDialogFn?: typeof dialog.showOpenDialog;
  isDirectory?: (p: string) => boolean | Promise<boolean>;
  readFileFn?: (file: string) => Promise<Uint8Array>;
}): Promise<PickedMemoryImageResult> {
  const { slot, owner, title } = options;
  if (!isPickerMemorySlot(slot)) return { ok: false, message: "Invalid picker slot" };

  try {
    const defaultPath = await resolveRememberedPickerDir(slot, options.getSavedDirs(), options.isDirectory);
    const extensions = allowedExtensions(options.extensions);
    const dialogOptions: OpenDialogOptions = {
      ...(typeof title === "string" && title.trim() ? { title } : {}),
      ...(defaultPath ? { defaultPath } : {}),
      properties: ["openFile"],
      filters: [{ name: "Images", extensions }],
    };
    const show = options.showOpenDialogFn ?? dialog.showOpenDialog;
    const open = (config: OpenDialogOptions) => owner && !owner.isDestroyed()
      ? show(owner, config)
      : show(config);
    let result;
    try {
      result = await open(dialogOptions);
    } catch (error) {
      // The device can disappear after stat but before the native dialog opens.
      if (!defaultPath || owner?.isDestroyed()) throw error;
      const { defaultPath: _stalePath, ...fallback } = dialogOptions;
      result = await open(fallback);
    }
    if (result.canceled || !result.filePaths?.length) return { ok: false, canceled: true };

    const chosen = result.filePaths[0];
    // Some native dialogs allow typing a filename outside the selected filter.
    if (!extensions.includes(imageExtension(chosen))) return { ok: false, message: "Unsupported image type" };
    const maxBytes = slot === "metadataRestore" ? MAX_METADATA_IMAGE_BYTES : (await import("./image-codec.js")).MAX_IMAGE_BYTES;
    const image = options.readFileFn
      ? { bytes: new Uint8Array(await options.readFileFn(chosen)) }
      : await readPickedImage(chosen, maxBytes);
    if (!image.bytes.length || image.bytes.length > maxBytes) throw Error("Invalid image size");
    // A read-only settings directory must not discard a valid selection.
    try { options.saveDir(slot, path.dirname(chosen)); } catch { /* best effort */ }
    return {
      ok: true,
      fileName: path.basename(chosen),
      mimeType: mimeTypeForImagePath(chosen),
      ...image,
      filePath: chosen,
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}
