import { randomUUID, createHash } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { PassThrough, type Readable } from "node:stream";
import { finished, pipeline } from "node:stream/promises";
import { crc32 } from "node:zlib";
import { openPromise, type Entry, type ZipFile as InputZip } from "yauzl";
import { ZipFile } from "yazl";

export const MAX_JSON_BYTES = 128 * 1024 * 1024;
export const MAX_ASSET_BYTES = 256 * 1024 * 1024;
const MAX_ENTRIES = 200_000;
const MAX_DIRECTORY_BYTES = 64 * 1024 * 1024;

function checkSize(name: string, size: number) {
  if (!Number.isSafeInteger(size) || size < 0 ||
      size > (name.endsWith(".json") ? MAX_JSON_BYTES : MAX_ASSET_BYTES)) {
    throw Error("备份成员超出容量限制。");
  }
}

export type AppendMember = (name: string, bytes: Buffer) => Promise<void>;

// The caller supplies one member at a time. Never queue a gallery of addBuffer()
// calls: writers can retain their input closures until the directory is closed.
export async function writeBackupZip<T>(destination: string, build: (append: AppendMember) => Promise<T>) {
  const temporary = destination + "." + randomUUID() + ".tmp";
  await fs.mkdir(path.dirname(destination), { recursive: true });
  const handle = await fs.open(temporary, "wx", 0o600);
  const zip = new ZipFile();
  const output = zip.outputStream as Readable;
  let active: PassThrough | undefined;
  let failure: Error | undefined;
  zip.on("error", (error: Error) => output.destroy(error));
  // Observe disk failures immediately, including while the producer is reading
  // another file. A stalled member must not wait forever on a closed consumer.
  const done = pipeline(output, handle.createWriteStream()).catch((error: Error) => {
    failure = error;
    active?.destroy(error);
  });
  let count = 0;
  try {
    const result = await build(async (name, bytes) => {
      if (failure) throw failure;
      if (active) throw Error("备份写入顺序异常。");
      if (++count > MAX_ENTRIES) throw Error("备份文件数量过多，请分批导出。");
      checkSize(name, bytes.length);
      const input = active = new PassThrough();
      zip.addReadStream(input, name, { size: bytes.length, compressionLevel: name.endsWith(".json") ? 1 : 0 });
      const consumed = finished(input, { cleanup: true });
      input.end(bytes);
      await consumed;
      active = undefined;
    });
    if (failure) throw failure;
    zip.end(); // yazl emits ZIP64 only when sizes, offsets or counts require it.
    await done;
    if (failure) throw failure;
    await fs.rename(temporary, destination);
    return result;
  } catch (error) {
    output.destroy();
    await done;
    await handle.close().catch(() => undefined);
    await fs.rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

class BackupMember {
  readonly name: string;
  readonly dir: boolean;
  constructor(private readonly zip: InputZip, private readonly entry: Entry) {
    this.name = entry.fileName;
    this.dir = this.name.endsWith("/");
  }

  // Verify by streaming before any restore. On actual use, bound the output
  // independently of its declared size and verify it again before returning.
  async read(collect: boolean) {
    const expected = this.entry.uncompressedSize;
    const bytes = collect ? Buffer.allocUnsafe(expected) : undefined;
    const digest = /^assets\/[0-9a-f]{64}(?:\.[^/]+)?$/.test(this.name) ? createHash("sha256") : null;
    let offset = 0, crc = 0;
    for await (const chunk of await this.zip.openReadStreamPromise(this.entry)) {
      if (offset + chunk.length > expected) throw Error("备份成员超出声明容量。");
      crc = crc32(chunk, crc);
      digest?.update(chunk);
      bytes?.set(chunk, offset);
      offset += chunk.length;
    }
    if (offset !== expected || crc !== this.entry.crc32) throw Error("备份文件不完整或 CRC 校验失败。");
    if (digest && digest.digest("hex") !== this.name.slice(7, 71)) throw Error("备份素材校验失败，尚未导入。");
    return bytes;
  }

  // Same two read operations as the portable-project JSZip adapter.
  async(type: "string"): Promise<string>;
  async(type: "nodebuffer"): Promise<Buffer>;
  async(type: "string" | "nodebuffer"): Promise<string | Buffer> {
    return this.read(true).then(bytes => type === "string" ? bytes!.toString("utf8") : bytes!);
  }
}

export class BackupReader {
  readonly files: Record<string, BackupMember> = Object.create(null);
  private constructor(private readonly zip: InputZip) {}

  static async open(filePath: string) {
    const zip = await openPromise(filePath, { autoClose: false, strictFileNames: true, validateEntrySizes: true });
    const reader = new BackupReader(zip);
    try {
      if (!Number.isSafeInteger(zip.entryCount) || zip.entryCount > MAX_ENTRIES) throw Error("备份文件数量过多。");
      let directorySize = 0;
      for await (const entry of zip.eachEntry()) {
        const name = entry.fileName;
        directorySize += 46 + entry.fileNameLength + entry.extraFieldLength + entry.fileCommentLength;
        if (directorySize > MAX_DIRECTORY_BYTES || name.length > 1024 || !name || reader.files[name] ||
            entry.isEncrypted() || ![0, 8].includes(entry.compressionMethod)) throw Error("无效的备份目录。");
        checkSize(name, entry.uncompressedSize);
        reader.files[name] = new BackupMember(zip, entry);
      }
      for (const file of Object.values(reader.files)) if (!file.dir) await file.read(false);
      return reader;
    } catch (error) {
      await reader.close();
      throw error;
    }
  }

  file(name: string) {
    const member = this.files[name];
    return member && !member.dir ? member : null;
  }

  async close() {
    if (!this.zip.isOpen) return;
    const closed = once(this.zip, "close");
    this.zip.close();
    await closed;
  }
}
