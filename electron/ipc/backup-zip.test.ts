import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import { Writable } from "node:stream";
import path from "node:path";
import JSZip from "jszip";
import { BackupReader, MAX_ASSET_BYTES, writeBackupZip } from "./backup-zip";

let root: string;
let target: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "studio-zip64-"));
  target = path.join(root, "test.naisbackup");
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (path.dirname(root) !== os.tmpdir() || !path.basename(root).startsWith("studio-zip64-")) throw Error("invalid fixture");
  await fs.rm(root, { recursive: true, force: true });
});

it("never replaces a valid destination with a partial file on a late error", async () => {
  await fs.writeFile(target, "previous");
  await expect(writeBackupZip(target, async append => {
    await append("manifest.json", Buffer.from("{}"));
    await append("assets/a.png", Buffer.alloc(1024 * 1024));
    throw Error("fixture interrupted");
  })).rejects.toThrow("fixture interrupted");
  expect(await fs.readdir(root)).toEqual(["test.naisbackup"]);
  expect(await fs.readFile(target, "utf8")).toBe("previous");
});

it("aborts an active member on a write error and removes the unfinished backup", async () => {
  const open = fs.open.bind(fs);
  vi.spyOn(fs, "open").mockImplementationOnce(async (...args) => {
    const handle = await open(...args);
    vi.spyOn(handle, "createWriteStream").mockReturnValue(new Writable({
      write(_bytes, _encoding, callback) { setImmediate(callback, new Error("disk full")); },
    }) as ReturnType<typeof handle.createWriteStream>);
    return handle;
  });
  await expect(writeBackupZip(target, async append => {
    for (let n = 0; n < 5; n++) await append("assets/" + n + ".png", Buffer.alloc(1024 * 1024));
  })).rejects.toThrow("disk full");
  expect(await fs.readdir(root)).toEqual([]);
});

it("propagates a failed final rename without deleting the previous copy", async () => {
  await fs.writeFile(target, "previous");
  vi.spyOn(fs, "rename").mockRejectedValueOnce(Error("rename failed"));
  await expect(writeBackupZip(target, append => append("manifest.json", Buffer.from("{}"))))
    .rejects.toThrow("rename failed");
  expect(await fs.readdir(root)).toEqual(["test.naisbackup"]);
  expect(await fs.readFile(target, "utf8")).toBe("previous");
});

it("rejects corrupted payloads, oversized members and mismatched content hashes before restore", async () => {
  const zip = new JSZip();
  zip.file("unused.bin", Buffer.from("uncorrupted"), { compression: "STORE" });
  const good = await zip.generateAsync({ type: "nodebuffer" });
  const bad = Buffer.from(good);
  bad[bad.indexOf("uncorrupted")] ^= 1;
  await fs.writeFile(target, bad);
  await expect(BackupReader.open(target)).rejects.toThrow(/CRC/);
  const central = good.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));
  expect(central).toBeGreaterThan(0);
  good.writeUInt32LE(MAX_ASSET_BYTES + 1, central + 20);
  good.writeUInt32LE(MAX_ASSET_BYTES + 1, central + 24);
  await fs.writeFile(target, good);
  await expect(BackupReader.open(target)).rejects.toThrow(/容量/);
  await writeBackupZip(target, append => append("assets/" + "0".repeat(64) + ".png", Buffer.from("wrong hash")));
  await expect(BackupReader.open(target)).rejects.toThrow(/素材校验/);
});
