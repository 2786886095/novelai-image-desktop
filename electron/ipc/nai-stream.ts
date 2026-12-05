import { decode } from "@msgpack/msgpack";

export interface NaiStreamFrame {
  eventType: "intermediate" | "final" | "error" | string;
  sampleIndex: number;
  stepIndex?: number;
  image?: Buffer;
  error?: string;
}

const MAX_FRAME_BYTES = 128 * 1024 * 1024;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value instanceof Map) {
    return Object.fromEntries(
      Array.from(value.entries(), ([key, entry]) => [String(key), entry]),
    );
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function optionalInteger(value: unknown): number | undefined {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : undefined;
}

function looksLikeBase64(value: string): boolean {
  const compact = value.replace(/\s+/g, "");
  return compact.length >= 4
    && compact.length % 4 === 0
    && /^[A-Za-z0-9+/]*={0,2}$/.test(compact);
}

function decodeImage(value: unknown): Buffer | undefined {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (Array.isArray(value) && value.every((entry) => Number.isInteger(entry))) {
    return Buffer.from(value as number[]);
  }
  if (typeof value === "string" && value.length > 0) {
    try {
      const compact = value.replace(/^data:image\/[^;]+;base64,/i, "").replace(/\s+/g, "");
      if (!looksLikeBase64(compact)) return undefined;
      return Buffer.from(compact, "base64");
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function frameFromRecord(
  message: Record<string, unknown>,
  fallbackEventType?: string,
): NaiStreamFrame {
  const nested = asRecord(message.payload) ?? asRecord(message.data);
  const source = nested && !message.image && !message.event_type
    ? { ...message, ...nested }
    : message;
  const eventType = String(
    source.event_type
      ?? source.eventType
      ?? source.type
      ?? fallbackEventType
      ?? "intermediate",
  );
  const errorValue = source.message ?? source.error;
  return {
    eventType,
    sampleIndex: optionalInteger(source.samp_ix ?? source.sampleIndex ?? source.sample_index) ?? 0,
    stepIndex: optionalInteger(source.step_ix ?? source.stepIndex ?? source.step_index),
    image: decodeImage(source.image ?? source.data ?? source.image_data ?? source.imageData),
    error:
      eventType === "error" || (source.error != null && source.error !== false && source.error !== "")
        ? String(errorValue ?? "Stream generation failed")
        : undefined,
  };
}

export function decodeNaiStreamFrame(bytes: Uint8Array): NaiStreamFrame | null {
  const message = asRecord(decode(bytes));
  if (!message) return null;
  return frameFromRecord(message);
}

function decodeSseData(eventType: string, value: string): NaiStreamFrame | null {
  const data = value.trim();
  if (!data || data === "[DONE]") return null;

  try {
    const parsed = JSON.parse(data) as unknown;
    const record = asRecord(parsed);
    if (record) return frameFromRecord(record, eventType || undefined);
    if (typeof parsed === "string") return decodeSseData(eventType, parsed);
  } catch {
    // A number of NovelAI-compatible gateways wrap the MessagePack payload or
    // the preview image directly in base64 instead of JSON. Try those forms
    // below without turning malformed text into arbitrary image bytes.
  }

  if (!looksLikeBase64(data)) {
    if (eventType === "error") {
      return { eventType, sampleIndex: 0, error: data };
    }
    return null;
  }
  const bytes = Buffer.from(data.replace(/\s+/g, ""), "base64");
  try {
    const decoded = decodeNaiStreamFrame(bytes);
    if (decoded) {
      if ((!decoded.eventType || decoded.eventType === "intermediate") && eventType) {
        decoded.eventType = eventType;
      }
      return decoded;
    }
  } catch {
    // Direct image payload. Image validation is intentionally lightweight here;
    // the renderer will decode the same bytes and the final archive parser still
    // validates the generated file before saving it.
  }
  return {
    eventType: eventType || "intermediate",
    sampleIndex: 0,
    image: bytes,
  };
}

/** Incremental Server-Sent Events decoder used by NovelAI-compatible proxy
 * endpoints. The official endpoint currently uses framed MessagePack, while
 * some gateways return the same events as `event:` / `data:` records. */
export class NaiSseFrameDecoder {
  private pending = "";
  private tail: string[] = [];
  private tailSize = 0;
  private eventSize = 0;
  private eventType = "";
  private dataLines: string[] = [];
  private readonly textDecoder = new TextDecoder("utf-8");

  private dispatch(): NaiStreamFrame[] {
    if (!this.dataLines.length) {
      this.eventType = "";
      return [];
    }
    const frame = decodeSseData(this.eventType, this.dataLines.join("\n"));
    this.eventType = "";
    this.dataLines = [];
    this.eventSize = 0;
    return frame ? [frame] : [];
  }

  private consumeLines(final = false): NaiStreamFrame[] {
    const frames: NaiStreamFrame[] = [];
    let newline = this.pending.indexOf("\n");
    while (newline >= 0) {
      let line = this.pending.slice(0, newline);
      this.pending = this.pending.slice(newline + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (!line) {
        frames.push(...this.dispatch());
      } else if (!line.startsWith(":")) {
        const colon = line.indexOf(":");
        const field = colon < 0 ? line : line.slice(0, colon);
        let value = colon < 0 ? "" : line.slice(colon + 1);
        if (value.startsWith(" ")) value = value.slice(1);
        if (field === "event") this.eventType = value.trim();
        else if (field === "data") this.addData(value);
      }
      newline = this.pending.indexOf("\n");
    }
    if (final) {
      if (this.pending) {
        const line = this.pending.endsWith("\r") ? this.pending.slice(0, -1) : this.pending;
        const colon = line.indexOf(":");
        const field = colon < 0 ? line : line.slice(0, colon);
        let value = colon < 0 ? "" : line.slice(colon + 1);
        if (value.startsWith(" ")) value = value.slice(1);
        if (field === "event") this.eventType = value.trim();
        else if (field === "data") this.addData(value);
      }
      this.pending = "";
      frames.push(...this.dispatch());
    }
    return frames;
  }

  private addData(value: string) {
    this.eventSize += value.length + 1;
    if (this.eventSize > MAX_FRAME_BYTES) throw Error("NovelAI SSE event too large");
    this.dataLines.push(value);
  }

  private appendText(text: string, final = false): NaiStreamFrame[] {
    const frames: NaiStreamFrame[] = [];
    let start = 0;
    do {
      const end = text.indexOf("\n", start);
      const part = text.slice(start, end < 0 ? undefined : end+1);
      this.tailSize += part.length;
      if (this.tailSize > MAX_FRAME_BYTES) throw Error("NovelAI SSE line too large");
      if (part) this.tail.push(part);
      if (end < 0 && !final) break;
      this.pending = this.tail.join(""); this.tail=[]; this.tailSize=0;
      frames.push(...this.consumeLines(final && end < 0));
      if (end < 0) break;
      start=end+1;
    } while(start<=text.length);
    return frames;
  }

  push(chunk: Uint8Array): NaiStreamFrame[] {
    return this.appendText(this.textDecoder.decode(chunk, {stream:true}));
  }

  finish(): NaiStreamFrame[] {
    return this.appendText(this.textDecoder.decode(), true);
  }
}

/**
 * Incrementally decodes NovelAI's stream protocol:
 * a four-byte big-endian message length followed by one MessagePack object.
 */
export class NaiStreamFrameDecoder {
  private readonly header = Buffer.alloc(4);
  private headerBytes = 0;
  private length = 0;
  private parts: Buffer[] = [];
  private received = 0;

  push(chunk: Uint8Array): NaiStreamFrame[] {
    const incoming = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    const frames: NaiStreamFrame[] = [];
    for (let i = 0; i < incoming.length;) {
      if (this.headerBytes < 4) {
        const n = Math.min(4-this.headerBytes, incoming.length-i);
        incoming.copy(this.header, this.headerBytes, i, i+n);
        i += n; this.headerBytes += n;
        if (this.headerBytes < 4) break;
        this.length = this.header.readUInt32BE(0);
        if (!this.length || this.length > MAX_FRAME_BYTES) throw Error('Invalid NovelAI stream frame length: '+this.length);
      }
      const n = Math.min(this.length-this.received, incoming.length-i);
      if (n) {
        // Fill bounded blocks; never repeatedly copy a growing partial frame.
        let offset = i;
        while (offset < i+n) {
          const pos = this.received % 65536;
          if (!pos) this.parts.push(Buffer.allocUnsafe(Math.min(65536,this.length-this.received)));
          const block = this.parts[this.parts.length-1];
          const copied = incoming.copy(block,pos,offset,offset+Math.min(block.length-pos,i+n-offset));
          offset += copied; this.received += copied;
        }
        i += n;
      }
      if (this.received !== this.length) break;
      const frame = decodeNaiStreamFrame(this.parts.length === 1 ? this.parts[0] : Buffer.concat(this.parts,this.length));
      this.parts=[]; this.received=0; this.headerBytes=0; this.length=0;
      if (frame) frames.push(frame);
    }
    return frames;
  }

  remainingBytes(): Buffer {
    return Buffer.concat([this.header.subarray(0,this.headerBytes),...this.parts],this.headerBytes+this.received);
  }
}

export function frameNaiStreamMessage(message: Uint8Array): Buffer {
  const header = Buffer.allocUnsafe(4);
  header.writeUInt32BE(message.byteLength, 0);
  return Buffer.concat([
    header,
    Buffer.from(message.buffer, message.byteOffset, message.byteLength),
  ]);
}
