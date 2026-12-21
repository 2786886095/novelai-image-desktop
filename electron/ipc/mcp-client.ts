// Minimal MCP (Model Context Protocol) client used to drive tag-search servers
// such as DanbooruSearchOnline. Supports three transports:
//   - "http"  : Streamable HTTP (the modern transport; what DanbooruSearchOnline
//               exposes at /mcp/mcp). One endpoint, JSON-RPC over POST, replies
//               as application/json OR text/event-stream, session via header.
//   - "sse"   : Legacy HTTP+SSE transport (GET opens a stream that first sends an
//               "endpoint" event; subsequent JSON-RPC requests POST to it).
//   - "stdio" : Spawn a local server and speak newline-delimited JSON-RPC.
//
// We perform the standard handshake (initialize -> notifications/initialized),
// discover the tool's argument schema via tools/list, then tools/call. The tool
// result's text content is returned to the caller for tag parsing.

import axios from "axios";
import { createHash } from "crypto";
import { StringDecoder } from "string_decoder";
import { spawnMcpStdio } from "./mcp-stdio-process";
import { acquireDesktopWorker } from "./desktop-worker-lifetime";
import { EventEmitter } from "events";
import { proxyConfig } from "./proxy";

const CLIENT_INFO = { name: "langbai-novelai-studio", version: "3.4.4" };
const PROTOCOL_VERSION = "2024-11-05";

interface JsonRpcMessage {
  jsonrpc: "2.0";
  id?: number | string;
  method?: string;
  params?: unknown;
  result?: any;
  error?: { code: number; message: string };
}

function rpc(method: string, params?: unknown, id?: number): JsonRpcMessage {
  const msg: JsonRpcMessage = { jsonrpc: "2.0", method };
  if (id !== undefined) msg.id = id;
  if (params !== undefined) msg.params = params;
  return msg;
}

/** Parse a body that may be plain JSON or SSE-framed (`data: {...}`). */
function parseBody(raw: string): JsonRpcMessage | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  if (text.startsWith("{") || text.startsWith("[")) {
    try {
      return JSON.parse(text);
    } catch {
      /* fall through to SSE parsing */
    }
  }
  let last: JsonRpcMessage | null = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^data:\s?(.*)$/);
    if (!m) continue;
    try {
      last = JSON.parse(m[1]);
    } catch {
      /* ignore keep-alive / non-JSON frames */
    }
  }
  return last;
}

export interface McpToolInfo { name: string; description?: string; inputSchema: Record<string, any> }
/** Discover all pages; a repeated cursor is an error, not an infinite loop. */
async function collectTools(send: (body: JsonRpcMessage, id: number) => Promise<JsonRpcMessage | null>): Promise<McpToolInfo[]> {
  const tools = new Map<string, McpToolInfo>(), cursors = new Set<string>();
  let cursor: string | undefined;
  for (let page=0; page<50; page++) {
    const result = await send(rpc("tools/list", cursor ? {cursor} : {}, 2+page), 2+page);
    if (result?.error || !Array.isArray(result?.result?.tools)) throw Error("MCP tools/list failed");
    for (const tool of result!.result.tools) {
      if (typeof tool?.name !== 'string' || !tool.name.trim() || !tool.inputSchema || typeof tool.inputSchema !== 'object') throw Error('Invalid MCP tool schema');
      tools.set(tool.name, {name:tool.name, ...(typeof tool.description==='string'?{description:tool.description}:{}), inputSchema:tool.inputSchema});
    }
    const next = result!.result.nextCursor;
    if (next === undefined || next === null || next === '') return [...tools.values()];
    if (typeof next !== 'string' || cursors.has(next)) throw Error('Invalid MCP pagination cursor');
    cursors.add(next); cursor=next;
  }
  throw Error('MCP tool list exceeds page limit');
}
function buildArgs(schema: any, query: string, limit: number): Record<string, unknown> {
  const props=schema?.properties;
  if (!props || typeof props!=='object') return {query};
  const args:Record<string,unknown>={};
  const queryKey=Object.keys(props).find(k=>/^(query|q|text|prompt|description|tags?|keywords?|search)$/i.test(k))
    ?? Object.keys(props).find(k=>props[k]?.type==='string'||(props[k]?.type==='array'&&props[k]?.items?.type==='string'));
  for (const [key,def] of Object.entries<any>(props)) {
    if (key===queryKey) args[key]=def.type==='array'?query.split(/[,，\n]/).map(s=>s.trim()).filter(Boolean):query;
    else if (['integer','number'].includes(def?.type)&&/limit|top|count|num|size|^k$/i.test(key)) args[key]=limit;
    else if (Array.isArray(schema?.required)&&schema.required.includes(key)) {
      if (def.default!==undefined) args[key]=def.default;
      else throw Error('MCP required argument needs explicit configuration: '+key);
    }
  }
  return args;
}

/** Join an MCP tool result's content blocks into a single text string. */
function resultToText(result: any): string {
  if (result?.isError) throw Error("MCP tool returned an error");
  if (!result) return "";
  const content = result.content;
  if (Array.isArray(content)) {
    const text = content
      .map((c: any) => (typeof c === "string" ? c : typeof c?.text === "string" ? c.text : ""))
      .filter(Boolean)
      .join("\n")
      .trim();
    if (text) return text;
  }
  if (result.structuredContent) return JSON.stringify(result.structuredContent);
  return "";
}

// ── Streamable HTTP transport ──────────────────────────────────────────────────
// Cache the handshake (session id + tool arg schema) per endpoint so repeated
// capsule searches only cost ONE round-trip (tools/call) instead of three.
interface HttpSession {
  sessionId: string;
  argSchema: any;
  ts: number;
}
const httpSessions = new Map<string, HttpSession>();
const SESSION_TTL_MS = 5 * 60 * 1000;
const MAX_HTTP_SESSIONS = 32;
const MAX_SSE_BUFFER_BYTES = 4 * 1024 * 1024;

function saveHttpSession(key: string, session: HttpSession): void {
  httpSessions.delete(key);
  const now = Date.now();
  for (const [existingKey, existing] of httpSessions) {
    if (now - existing.ts >= SESSION_TTL_MS) httpSessions.delete(existingKey);
  }
  while (httpSessions.size >= MAX_HTTP_SESSIONS) {
    const oldest = httpSessions.keys().next().value;
    if (oldest === undefined) break;
    httpSessions.delete(oldest);
  }
  httpSessions.set(key, session);
}

class McpHttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly sessionExpired = false,
    readonly evictSessionOnly = false,
    readonly rpcCode?: number,
  ) {
    super(message);
    this.name = "McpHttpError";
  }
}

// Strict transport-level MCP session expiry signatures (MCP Streamable HTTP):
// Only unambiguous MCP transport-layer rejections (NEVER empty bodies, NEVER
// arbitrary business prose, NEVER JSON-RPC errors carrying a request id or
// standard/business error code like -32601/-32602/-32603, and NEVER HTTP 200
// JSON-RPC errors) may authorize a transparent single replay of tools/call.
const MCP_TRANSPORT_HEADER_PATTERN = /\bmcp-session-id\b/i;
const SESSION_HINT_PATTERN =
  /\b(?:mcp[\s-]session(?:[\s-]id)?|session[\s_-]?id|session\s+(?:not\s+found|expired|invalid|terminated|unknown|closed)|(?:invalid|unknown|missing|expired)\s+session)\b/i;
const STRICT_EXPLICIT_MCP_SESSION_ERROR =
  /^(?:bad\s+request\s*:\s*)?(?:(?:invalid|unknown|missing|expired)(?:\s+or\s+expired)?\s+mcp[\s-]session(?:[\s-]id)?|mcp[\s-]session(?:[\s-]id)?(?:\s+header)?\s+(?:is\s+)?(?:required|missing|invalid|unknown|expired|not\s+found|terminated|closed)|no\s+valid\s+session\s+id(?:\s+provided)?)[.!:\s]*$/i;
const STRICT_TRANSPORT_404_SESSION_ERROR =
  /^(?:bad\s+request\s*:\s*)?(?:mcp\s+)?(?:session\s*(?:not\s*found|expired|invalid|terminated|unknown|closed)|(?:invalid|unknown|missing|expired)(?:\s+or\s+expired)?\s+session(?:\s+id)?)[.!:\s]*$/i;

interface ParsedMcpError {
  message: string;
  isJsonRpc: boolean;
  hasRequestId: boolean;
  rpcCode: number | null;
}

function parseMcpError(rawData: string): ParsedMcpError {
  const trimmed = rawData.trim();
  if (!trimmed) return { message: "", isJsonRpc: false, hasRequestId: false, rpcCode: null };
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (parsed && typeof parsed === "object") {
      const hasRequestId = parsed.id !== undefined && parsed.id !== null;
      const rpcErr = parsed.error;
      if (rpcErr && typeof rpcErr === "object") {
        const errObj = rpcErr as { code?: unknown; message?: unknown };
        const message = typeof errObj.message === "string" ? errObj.message.trim() : "";
        const rpcCode = typeof errObj.code === "number" ? errObj.code : null;
        return { message, isJsonRpc: true, hasRequestId, rpcCode };
      }
      if (typeof rpcErr === "string") {
        return { message: rpcErr.trim(), isJsonRpc: parsed.jsonrpc === "2.0", hasRequestId, rpcCode: null };
      }
      if (typeof parsed.message === "string") {
        return { message: parsed.message.trim(), isJsonRpc: parsed.jsonrpc === "2.0", hasRequestId, rpcCode: null };
      }
      return { message: "", isJsonRpc: parsed.jsonrpc === "2.0", hasRequestId, rpcCode: null };
    }
  } catch {
    // Plain-text HTTP body
  }
  return { message: trimmed, isJsonRpc: false, hasRequestId: false, rpcCode: null };
}

function isStrictTransportSessionError(status: number, rawData: string): boolean {
  if (status !== 404 && status !== 400) return false;
  const { message, hasRequestId, rpcCode } = parseMcpError(rawData);
  if (!message || message.length > 160) return false;
  // Any error carrying a non-null request id or a standard/business RPC error
  // code (anything other than server-defined transport -32000) proves the
  // request entered dispatch -> NEVER transparently replay tools/call.
  if (hasRequestId || (rpcCode !== null && rpcCode !== -32000)) {
    return false;
  }
  if (STRICT_EXPLICIT_MCP_SESSION_ERROR.test(message)) {
    return true;
  }
  // On HTTP 404 only, plain-text or id:null/-32000 transport envelope saying
  // "Session not found" / "Invalid session" is a standard Streamable HTTP expiry.
  // On HTTP 400, bare "Session expired" without explicit MCP transport framing
  // is ambiguous with tool/auth business errors -> never replay.
  return status === 404 && STRICT_TRANSPORT_404_SESSION_ERROR.test(message);
}

export function clearMcpHttpSessionsForTests(): void {
  httpSessions.clear();
}

function makePost(
  url: string,
  headers: Record<string, string>,
  getSid: () => string,
  setSid: (s: string) => void,
  signal?: AbortSignal,
) {
  return async (body: JsonRpcMessage): Promise<JsonRpcMessage | null> => {
    signal?.throwIfAborted();
    const h = { ...headers };
    const sid = getSid();
    if (sid) h["Mcp-Session-Id"] = sid;
    const resp = await axios.post(url, body, {
      headers: h,
      timeout: 20_000,
      responseType: "text",
      transformResponse: (d) => d,
      validateStatus: () => true,
      signal,
      ...proxyConfig("mcp"),
    });
    const rawData = typeof resp.data === "string" ? resp.data : JSON.stringify(resp.data ?? "");
    if (resp.status < 200 || resp.status >= 300) {
      const confirmedSessionExpired =
        Boolean(sid) &&
        (resp.status === 404 || resp.status === 400) &&
        isStrictTransportSessionError(resp.status, rawData);
      // Empty 404, ambiguous/business 404, or business 400 mentioning session
      // must NEVER transparently replay tools/call; only evict cached session
      // so the next caller-initiated request establishes a fresh session.
      const evictSessionOnly =
        !confirmedSessionExpired &&
        Boolean(sid) &&
        (resp.status === 404 ||
          (resp.status === 400 &&
            (MCP_TRANSPORT_HEADER_PATTERN.test(rawData) || SESSION_HINT_PATTERN.test(rawData))));
      throw new McpHttpError(`MCP HTTP ${resp.status}`, resp.status, confirmedSessionExpired, evictSessionOnly);
    }
    const newSid = resp.headers["mcp-session-id"];
    if (newSid) setSid(String(newSid));
    return parseBody(rawData);
  };
}

async function callHttp(
  endpoint: string,
  apiKey: string,
  tool: string,
  query: string,
  limit: number,
  listOnly = false,
  signal?: AbortSignal,
): Promise<string> {
  signal?.throwIfAborted();
  const url = endpoint.replace(/\/+$/, "");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const keyHash = apiKey ? createHash("sha256").update(apiKey).digest("hex") : "";
  const cacheKey = `${url}|${tool}|${keyHash}`;

  let sessionId = "";
  const post = makePost(url, headers, () => sessionId, (s) => { sessionId = s; }, signal);

  // Fast path: reuse a warm session and skip initialize + tools/list.
  // Only evict and re-handshake ONCE on explicit session expiry (HTTP 404 or
  // session-not-found/expired error); never retry business errors, 429s, 5xx,
  // timeouts, or caller aborts.
  const cached = httpSessions.get(cacheKey);
  if (!listOnly && cached && Date.now() - cached.ts < SESSION_TTL_MS) {
    sessionId = cached.sessionId;
    try {
      const call = await post(rpc("tools/call", { name: tool, arguments: buildArgs(cached.argSchema, query, limit) }, 1002));
      if (call?.error) {
        // HTTP 200 JSON-RPC errors may originate from tool business logic (e.g.,
        // an upstream login "session expired"); NEVER transparently replay
        // tools/call. Evict the cached MCP session for subsequent calls on any
        // session-related error message so the next call re-handshakes cleanly.
        const errMsg = call.error.message ?? "";
        const evictOnly =
          Boolean(sessionId) &&
          (MCP_TRANSPORT_HEADER_PATTERN.test(errMsg) || SESSION_HINT_PATTERN.test(errMsg));
        throw new McpHttpError(
          call.error.message || "MCP tools/call failed",
          undefined,
          false,
          evictOnly,
          call.error.code,
        );
      }
      const text = resultToText(call?.result);
      // Only refresh the warm session if it is STILL the active entry in
      // httpSessions (never resurrect a session concurrently evicted or
      // replaced by a sibling request's failure/re-handshake!).
      if (httpSessions.get(cacheKey) === cached) {
        cached.sessionId = sessionId;
        cached.ts = Date.now();
        saveHttpSession(cacheKey, cached);
      }
      return text;
    } catch (error) {
      if (error instanceof McpHttpError && error.evictSessionOnly) {
        if (httpSessions.get(cacheKey) === cached) {
          httpSessions.delete(cacheKey);
        }
        throw error;
      }
      if (!(error instanceof McpHttpError) || !error.sessionExpired || signal?.aborted) {
        throw error;
      }
      if (httpSessions.get(cacheKey) === cached) {
        httpSessions.delete(cacheKey);
      }
      sessionId = "";
    }
  }

  await post(rpc("initialize", { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO }, 1));
  try {
    await post(rpc("notifications/initialized"));
  } catch (error) {
    if (signal?.aborted) throw error;
    /* notification failures are non-fatal */
  }

  const tools = await collectTools(body => post(body));
  if (listOnly) return JSON.stringify(tools);
  const found = tools.find(t => t.name === tool);
  if (!found) throw Error('Selected MCP tool was not discovered');
  const argSchema = found.inputSchema;

  const call = await post(rpc("tools/call", { name: tool, arguments: buildArgs(argSchema, query, limit) }, 3));
  if (call?.error) throw new Error(call.error.message || "MCP tools/call 失败");
  saveHttpSession(cacheKey, { sessionId, argSchema, ts: Date.now() });
  return resultToText(call?.result);
}

// SECURITY: the server picks the "endpoint" event's URL. Without an origin
// check, a malicious or compromised server (or a MITM on the configured
// proxy) could point it at an attacker-controlled host and still receive our
// Authorization header on the POST that follows. Same-origin only.
export function resolveSseEndpoint(
  data: string,
  streamUrl: string,
): { ok: true; url: string } | { ok: false; origin: string } {
  const resolved = data.startsWith("http") ? data : new URL(data, streamUrl).toString();
  const resolvedOrigin = new URL(resolved).origin;
  if (resolvedOrigin !== new URL(streamUrl).origin) return { ok: false, origin: resolvedOrigin };
  return { ok: true, url: resolved };
}

// ── Legacy HTTP + SSE transport ────────────────────────────────────────────────
async function callSse(
  endpoint: string,
  apiKey: string,
  tool: string,
  query: string,
  limit: number,
  listOnly = false,
  signal?: AbortSignal,
): Promise<string> {
  signal?.throwIfAborted();
  const url = endpoint.replace(/\/+$/, "");
  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  // Open the SSE stream; the server's first "endpoint" event tells us where to POST.
  const sseAbort = new AbortController();
  let streamFailure: Error | null = null;
  let activeStream: NodeJS.ReadableStream | null = null;
  const emitter = new EventEmitter();
  const pending = new Map<number, { resolve: (msg: JsonRpcMessage) => void; reject: (err: Error) => void }>();
  const failStream = (err: Error) => {
    if (streamFailure) return;
    streamFailure = err;
    emitter.emit("endpoint-error", err);
    for (const waiter of pending.values()) waiter.reject(err);
    pending.clear();
    try { (activeStream as any)?.destroy?.(); } catch { /* ignore */ }
  };
  const onExternalAbort = () => {
    sseAbort.abort();
    failStream(new Error("SSE MCP 已取消"));
  };
  signal?.addEventListener("abort", onExternalAbort, { once: true });

  const connectTimer = setTimeout(() => sseAbort.abort(), 15_000);
  let streamResp;
  try {
    streamResp = await axios.get(url, {
      headers: { ...headers, Accept: "text/event-stream" },
      responseType: "stream",
      timeout: 0,
      signal: sseAbort.signal,
      ...proxyConfig("mcp"),
    });
  } catch (error) {
    signal?.removeEventListener("abort", onExternalAbort);
    throw error;
  } finally {
    clearTimeout(connectTimer);
  }

  let postUrl = "";
  let buffer = "";
  const utf8Decoder = new StringDecoder("utf8");

  const stream = streamResp.data as NodeJS.ReadableStream;
  activeStream = stream;
  if (signal?.aborted) {
    onExternalAbort();
  }
  stream.on("error", (err: unknown) => {
    failStream(err instanceof Error ? err : new Error(String(err || "SSE 流异常断开")));
  });
  stream.on("end", () => {
    failStream(new Error("SSE 连接已提前关闭"));
  });
  stream.on("close", () => {
    failStream(new Error("SSE 连接已关闭"));
  });
  stream.on("data", (chunk: Buffer | string) => {
    if (streamFailure) return;
    buffer += typeof chunk === "string" ? chunk : utf8Decoder.write(chunk);
    if (buffer.length > MAX_SSE_BUFFER_BYTES) {
      failStream(new Error("MCP SSE 响应过大"));
      return;
    }
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() ?? "";
    for (const ev of events) {
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of ev.split(/\r?\n/)) {
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      const data = dataLines.join("\n");
      if (eventName === "endpoint") {
        const resolution = resolveSseEndpoint(data, url);
        if (!resolution.ok) {
          emitter.emit("endpoint-error", new Error(`MCP endpoint 事件跳转到了不同源（${resolution.origin}），已拒绝以避免泄露密钥。`));
        } else {
          postUrl = resolution.url;
          emitter.emit("endpoint");
        }
      } else if (data) {
        try {
          const msg: JsonRpcMessage = JSON.parse(data);
          if (typeof msg.id === "number" && pending.has(msg.id)) {
            const waiter = pending.get(msg.id)!;
            pending.delete(msg.id);
            waiter.resolve(msg);
          }
        } catch {
          /* ignore non-JSON frames */
        }
      }
    }
  });

  const waitEndpoint = new Promise<void>((resolve, reject) => {
    if (postUrl) return resolve();
    if (streamFailure) return reject(streamFailure);
    const t = setTimeout(() => reject(new Error("SSE 未在 10s 内返回 endpoint 事件")), 10_000);
    emitter.once("endpoint", () => {
      clearTimeout(t);
      resolve();
    });
    emitter.once("endpoint-error", (err: Error) => {
      clearTimeout(t);
      reject(err);
    });
  });

  const send = (body: JsonRpcMessage, expectId?: number): Promise<JsonRpcMessage | null> =>
    new Promise(async (resolve, reject) => {
      if (streamFailure) return reject(streamFailure);
      if (signal?.aborted) return reject(new Error("SSE MCP 已取消"));
      let timer: NodeJS.Timeout | undefined;
      if (expectId !== undefined) {
        timer = setTimeout(() => {
          pending.delete(expectId);
          reject(new Error("MCP 响应超时"));
        }, 20_000);
        pending.set(expectId, {
          resolve: (msg) => {
            if (timer) clearTimeout(timer);
            resolve(msg);
          },
          reject: (err) => {
            if (timer) clearTimeout(timer);
            reject(err);
          },
        });
      }
      try {
        await axios.post(postUrl, body, {
          headers: { ...headers, "Content-Type": "application/json" },
          timeout: 20_000,
          signal: sseAbort.signal,
          ...proxyConfig("mcp"),
        });
        if (expectId === undefined) resolve(null);
      } catch (e) {
        if (timer) clearTimeout(timer);
        if (expectId !== undefined) pending.delete(expectId);
        reject(e);
      }
    });

  try {
    await waitEndpoint;
    await send(rpc("initialize", { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO }, 1), 1);
    await send(rpc("notifications/initialized"));
    const tools = await collectTools((body,id) => send(body,id));
    if (listOnly) return JSON.stringify(tools);
    const found = tools.find(t => t.name === tool);
    if (!found) throw Error('Selected MCP tool was not discovered');
    const argSchema = found.inputSchema;
    const call = await send(rpc("tools/call", { name: tool, arguments: buildArgs(argSchema, query, limit) }, 3), 3);
    if (call?.error) throw new Error(call.error.message || "MCP tools/call 失败");
    return resultToText(call?.result);
  } finally {
    signal?.removeEventListener("abort", onExternalAbort);
    sseAbort.abort();
    failStream(new Error("SSE 会话已结束"));
    try {
      (stream as any).destroy?.();
    } catch {
      /* ignore */
    }
  }
}

// ── stdio transport ────────────────────────────────────────────────────────────
async function callStdio(
  command: string,
  argv: string[],
  tool: string,
  query: string,
  limit: number,
  listOnly = false,
  signal?: AbortSignal,
): Promise<string> {
  signal?.throwIfAborted();
  const lease = acquireDesktopWorker();
  try {
    const child = spawnMcpStdio(command, argv);
    const closed = new Promise<void>(resolve => child.once("close", () => resolve()));
    let failure: Error | undefined;
    let pending: { id: number; resolve(msg: JsonRpcMessage): void; reject(err: Error): void } | undefined;
    const fail = (err: Error) => { failure ??= err; pending?.reject(failure); };
    const cancel = () => fail(new Error("stdio MCP 已取消"));
    const earlyExit = () => fail(new Error("stdio MCP 进程提前退出"));
    child.on("error", fail);
    child.once("exit", earlyExit);
    child.stdout.once("end", earlyExit);
    child.stdin.on("error", fail);
    child.stdout.on("error", fail);
    child.stderr.on("error", fail);
    child.stderr.resume(); // Never let a noisy server block, or retain/log its secrets.
    let buffer = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      if (failure) return;
      const lines = (buffer + chunk).split(/\r?\n/);
      buffer = lines.pop()!;
      if (buffer.length > 4 * 1024 * 1024) return fail(Error("stdio MCP 响应过大"));
      for (const line of lines) {
        try {
          const msg: JsonRpcMessage = JSON.parse(line);
          if (pending && msg.id === pending.id) pending.resolve(msg);
        } catch { /* Non-protocol stdout. */ }
      }
    });
    const write = (body: JsonRpcMessage) => {
      if (failure) throw failure;
      child.stdin.write(JSON.stringify(body) + "\n");
    };
    const request = async (body: JsonRpcMessage, id: number) => {
      const timer = setTimeout(() => fail(Error("stdio MCP 响应超时")), 20_000);
      try {
        return await new Promise<JsonRpcMessage>((resolve, reject) => {
          pending = { id, resolve, reject };
          write(body);
        });
      } finally { clearTimeout(timer); pending = undefined; }
    };
    const overall = setTimeout(() => fail(Error("stdio MCP 在 25s 内无响应")), 25_000);
    signal?.addEventListener("abort", cancel, {once:true});
    lease.signal.addEventListener("abort", cancel, {once:true});
    try {
      await request(rpc("initialize", { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO }, 1), 1);
      write(rpc("notifications/initialized"));
      const tools = await collectTools(request);
      if (listOnly) return JSON.stringify(tools);
      const found = tools.find(t => t.name === tool);
      if (!found) throw Error("Selected MCP tool was not discovered");
      const call = await request(rpc("tools/call", {name: tool, arguments: buildArgs(found.inputSchema, query, limit)}, 1002), 1002);
      if (call.error) throw Error(call.error.message || "MCP tools/call 失败");
      return resultToText(call.result);
    } finally {
      clearTimeout(overall);
      signal?.removeEventListener("abort", cancel);
      lease.signal.removeEventListener("abort", cancel);
      child.kill("SIGKILL"); // Native owned handle on Windows, never a persisted PID.
      child.stdin.destroy(); child.stdout.destroy(); child.stderr.destroy();
      await closed;
    }
  } finally { lease.release(); }
}

export interface McpConfig {
  type: "http" | "sse" | "stdio";
  url: string;
  apiKey: string;
  tool: string;
  command: string;
  args: string;
}

/**
 * Run a tag search against the configured MCP server. Returns the joined text
 * content of the tool result (the caller parses it into tag suggestions).
 */
export async function mcpSearch(config: McpConfig, query: string, limit: number, signal?: AbortSignal): Promise<string> {
  const tool = config.tool.trim() || "search_tags";
  if (config.type === "stdio") {
    if (!config.command.trim()) throw new Error("stdio 模式需要填写启动命令。");
    const argv = config.args.trim() ? config.args.trim().split(/\s+/) : [];
    return callStdio(config.command.trim(), argv, tool, query, limit, false, signal);
  }
  if (!config.url.trim()) throw new Error("请填写 MCP 服务地址。");
  if (config.type === "sse") return callSse(config.url.trim(), config.apiKey.trim(), tool, query, limit, false, signal);
  return callHttp(config.url.trim(), config.apiKey.trim(), tool, query, limit, false, signal);
}

/** Read-only discovery; never invokes an advertised tool. */
export async function mcpListTools(config: McpConfig): Promise<McpToolInfo[]> {
  const tool=config.tool.trim()||'search_tags';
  if(config.type==='stdio') {
    if(!config.command.trim()) throw Error('MCP command is required');
    return JSON.parse(await callStdio(config.command.trim(), config.args.trim()?config.args.trim().split(/\s+/):[], tool, '', 1, true));
  }
  if(!config.url.trim()) throw Error('MCP URL is required');
  return JSON.parse(await (config.type==='sse'?callSse:callHttp)(config.url.trim(),config.apiKey.trim(),tool,'',1,true));
}
