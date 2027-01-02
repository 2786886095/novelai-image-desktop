import type { PickerMemorySlot } from "./types";

export function extensionsFromAccept(accept?: string): string[] {
  if (!accept) return ["png", "jpg", "jpeg", "webp"];
  const found = new Set<string>();
  for (const rawPart of accept.split(",")) {
    const part = rawPart.trim().toLowerCase();
    if (!part) continue;
    if (part === "image/png" || part === ".png") found.add("png");
    else if (part === "image/jpeg" || part === ".jpg" || part === ".jpeg") {
      found.add("jpg");
      found.add("jpeg");
    } else if (part === "image/webp" || part === ".webp") {
      found.add("webp");
    }
  }
  return found.size > 0 ? Array.from(found) : ["png", "jpg", "jpeg", "webp"];
}

export async function pickImageFileWithMemory(
  slot: PickerMemorySlot,
  options: { title?: string; accept?: string } = {},
): Promise<{ handled: boolean; file: File | null; canceled?: boolean }> {
  const desktop = typeof window !== "undefined" ? window.naiDesktop : undefined;
  const pick = desktop?.pickImageWithMemory;
  if (typeof pick !== "function") {
    return { handled: false, file: null };
  }
  try {
    const result = await pick({
      slot,
      title: options.title,
      extensions: extensionsFromAccept(options.accept),
    });
    if (result?.canceled) return { handled: true, file: null, canceled: true };
    if (!result?.ok || !result.bytes?.length || !result.fileName) {
      return { handled: true, file: null };
    }
    const file = new File([new Uint8Array(result.bytes)], result.fileName, {
      type: result.mimeType || "application/octet-stream",
      lastModified: result.lastModified,
    });
    return { handled: true, file };
  } catch {
    // The native dialog may already have opened. Never ask the user twice.
    return { handled: true, file: null };
  }
}
