import sharp from "sharp";

export const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 64 * 1024 * 1024;
export function isWebp(bytes: Buffer) {
  return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}
/** Canvas coordinates are in display space, not JPEG sensor space. */
export function displayDimensions(meta: {width?: number; height?: number; orientation?: number}) {
  const swap = (meta.orientation ?? 1) >= 5 && (meta.orientation ?? 1) <= 8;
  return {width:(swap ? meta.height : meta.width) ?? 0,height:(swap ? meta.width : meta.height) ?? 0};
}
/** Electron nativeImage does not decode WebP on every platform. Keep source files
 * untouched; orient JPEG pixels to match the display, including mirrored EXIF. */
export async function processableImage(bytes: Buffer): Promise<Buffer> {
  const jpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (!isWebp(bytes) && !jpeg) return bytes;
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error("Image exceeds 32 MB");
  const image = sharp(bytes, {limitInputPixels: MAX_IMAGE_PIXELS, pages: 1});
  if (jpeg && ((await image.metadata()).orientation ?? 1) === 1) return bytes;
  return image.rotate().png().toBuffer();
}

export async function validateImage(bytes: Buffer) {
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new Error("Image is empty or exceeds 32 MB");
  const meta = await sharp(bytes, {limitInputPixels: MAX_IMAGE_PIXELS, pages: 1}).metadata();
  if (!meta.width || !meta.height || !["png", "jpeg", "webp", "gif", "avif", "tiff"].includes(meta.format ?? "")) throw new Error("Unsupported image data");
  // Decoding, not just the filename/header, validates the clipboard payload.
  await sharp(bytes, {limitInputPixels: MAX_IMAGE_PIXELS, pages: 1}).resize({width: 1, height: 1}).raw().toBuffer();
  return {width: meta.width, height: meta.pageHeight ?? meta.height, extension: meta.format === "jpeg" ? "jpg" : meta.format!};
}
