import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyMessageDelta } from "../../src/PiAgentPage";
import type { AgentWorkspaceData } from "../../src/agent/types";

const fixture = vi.hoisted(() => ({ root: "" }));

vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: () => fixture.root,
    getAppPath: () => path.join(fixture.root, "app"),
  },
  BrowserWindow: { getAllWindows: () => [] },
  shell: { openPath: vi.fn() },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
}));

vi.mock("./proxy", () => ({
  proxyConfig: () => ({ proxy: false }),
}));

function createTagCatalogDb(filePath: string, tags: Array<{ id: number; name: string; count: number }>) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const db = new DatabaseSync(filePath);
  try {
    db.exec(`
      CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT, category INTEGER, post_count INTEGER);
      CREATE TABLE aliases (tag_id INTEGER, alias TEXT);
      CREATE VIRTUAL TABLE tag_search USING fts5(term, kind, tag_id UNINDEXED);
    `);
    const insTag = db.prepare("INSERT INTO tags (id, name, category, post_count) VALUES (?, ?, 0, ?)");
    const insFts = db.prepare("INSERT INTO tag_search (term, kind, tag_id) VALUES (?, 'name', ?)");
    for (const t of tags) {
      insTag.run(t.id, t.name, t.count);
      insFts.run(t.name.replaceAll("_", " "), t.id);
    }
  } finally {
    db.close();
  }
}

beforeEach(() => {
  fixture.root = fs.mkdtempSync(path.join(os.tmpdir(), "codex-batch2-"));
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
  if (
    path.dirname(fixture.root) !== path.resolve(os.tmpdir()) ||
    !path.basename(fixture.root).startsWith("codex-batch2-")
  ) {
    throw new Error("Invalid fixture cleanup path");
  }
  fs.rmSync(fixture.root, { recursive: true, force: true });
});

describe("Codex Batch 2 Electron/Frontend regressions (#3-#6, #8-#10)", () => {
  it("#3 & #4: installing lock blocks handle reopen without caching empty results, and external DB swap invalidates queryCache", async () => {
    const dbFile = path.join(fixture.root, "resources", "autocomplete", "tag_catalog.db");
    createTagCatalogDb(dbFile, [{ id: 1, name: "blue_sky_v1", count: 500 }]);

    const mod = await import("./resource-databases");
    try {
      // Initial query hits v1 and warms queryCache.
      expect(mod.searchResourceTagCatalog("blue", 10).map((t) => t.tag)).toEqual(["blue_sky_v1"]);

      // #3: While installingDatabases lock is held, search returns [] and MUST NOT cache that miss,
      // AND getResourceDatabaseOverview skips opening live DB and reports downloading=true.
      mod.__setInstallingDatabaseForTests("tagCatalog", true);
      expect(mod.searchResourceTagCatalog("sky", 10)).toEqual([]);
      const overviewDuringInstall = await mod.getResourceDatabaseOverview();
      const catalogOverview = overviewDuringInstall.resources.find((r) => r.id === "tagCatalog");
      expect(catalogOverview?.downloading).toBe(true);
      expect(catalogOverview?.valid).toBe(false);
      mod.__setInstallingDatabaseForTests("tagCatalog", false);
      expect(mod.searchResourceTagCatalog("sky", 10).map((t) => t.tag)).toEqual(["blue_sky_v1"]);

      // #4: Replace the SQLite file on disk with a different file (different size/mtime/inode).
      mod.closeResourceDatabases("tagCatalog");
      const tempDb = path.join(fixture.root, "tag_catalog_v2.db");
      createTagCatalogDb(tempDb, [
        { id: 2, name: "blue_sky_v2_replacement", count: 999 },
        { id: 3, name: "blue_ocean_extra", count: 777 },
      ]);
      fs.renameSync(tempDb, dbFile);

      // Re-querying the previously cached key "blue" MUST detect identity change and return v2!
      const afterSwap = mod.searchResourceTagCatalog("blue", 10).map((t) => t.tag).sort();
      expect(afterSwap).toEqual(["blue_ocean_extra", "blue_sky_v2_replacement"]);
    } finally {
      mod.closeResourceDatabases();
    }
  });

  it("#5: MCP HTTP warm session retries ONLY on strict transport session expiry, never on 429, business errors, short RPC business errors, empty 404, prose 404, or prose 400", async () => {
    const calls: Array<{ method: string; sid: string }> = [];
    let mode:
      | "ok"
      | "429"
      | "business-error"
      | "rpc-session-text"
      | "short-rpc-400"
      | "short-rpc-404"
      | "nonrpc-id-404"
      | "nonrpc-id-400"
      | "concurrent-evict-race"
      | "resource-404"
      | "empty-404"
      | "prose-session-404"
      | "prose-400"
      | "404-then-ok" = "ok";
    let sessionSeq = 0;
    let releaseSlowConcurrentOk: (() => void) | null = null;
    let slowConcurrentStarted: (() => void) | null = null;

    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        const sid = String(req.headers["mcp-session-id"] ?? "");
        calls.push({ method: body.method, sid });

        if (body.method === "initialize") {
          sessionSeq++;
          res.writeHead(200, {
            "Content-Type": "application/json",
            "Mcp-Session-Id": `sid-${sessionSeq}`,
          });
          res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2024-11-05" } }));
          return;
        }
        if (body.method === "notifications/initialized") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end("{}");
          return;
        }
        if (body.method === "tools/list") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: {
                tools: [{ name: "search_tags", inputSchema: { properties: { query: { type: "string" } } } }],
              },
            }),
          );
          return;
        }
        if (body.method === "tools/call") {
          if (mode === "429") {
            res.writeHead(429, { "Content-Type": "text/plain" });
            res.end("rate limited");
            return;
          }
          if (mode === "business-error") {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                jsonrpc: "2.0",
                id: body.id,
                result: { isError: true, content: [{ type: "text", text: "invalid tag query" }] },
              }),
            );
            return;
          }
          if (mode === "rpc-session-text") {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                jsonrpc: "2.0",
                id: body.id,
                error: { code: -32000, message: "Upstream account session expired" },
              }),
            );
            return;
          }
          if (mode === "short-rpc-400") {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                jsonrpc: "2.0",
                id: body.id,
                error: { code: -32602, message: "Session expired" },
              }),
            );
            return;
          }
          if (mode === "short-rpc-404") {
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                jsonrpc: "2.0",
                id: body.id,
                error: { code: -32602, message: "Session expired" },
              }),
            );
            return;
          }
          if (mode === "nonrpc-id-404") {
            // Non-JSON-RPC envelope carrying request id + string error -> MUST NOT replay!
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ id: body.id, error: "Session expired" }));
            return;
          }
          if (mode === "nonrpc-id-400") {
            // Non-JSON-RPC envelope carrying request id + top-level message -> MUST NOT replay!
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ id: body.id, message: "Invalid MCP session" }));
            return;
          }
          if (mode === "concurrent-evict-race") {
            const q = String(body.params?.arguments?.query ?? "");
            if (q === "slow-ok") {
              slowConcurrentStarted?.();
              new Promise<void>((resolve) => { releaseSlowConcurrentOk = resolve; }).then(() => {
                res.writeHead(200, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { content: [{ type: "text", text: `slow-ok-${sid}` }] } }));
              });
              return;
            }
            // Sibling request fails with session-evicting business error while slow-ok is in flight!
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, error: { code: -32000, message: "Session expired" } }));
            return;
          }
          if (mode === "resource-404") {
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Document 42 not found" }));
            return;
          }
          if (mode === "empty-404") {
            res.writeHead(404, { "Content-Type": "text/plain" });
            res.end("");
            return;
          }
          if (mode === "prose-session-404") {
            res.writeHead(404, { "Content-Type": "text/plain" });
            res.end("Upstream account session expired");
            return;
          }
          if (mode === "prose-400") {
            res.writeHead(400, { "Content-Type": "text/plain" });
            res.end("Invalid tool argument; see Mcp-Session-Id docs");
            return;
          }
          if (mode === "404-then-ok" && sid === "sid-11") {
            res.writeHead(404, { "Content-Type": "text/plain" });
            res.end("Session not found");
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              jsonrpc: "2.0",
              id: body.id,
              result: { content: [{ type: "text", text: `ok-${sid}` }] },
            }),
          );
          return;
        }
        res.writeHead(400).end();
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    const mcp = await import("./mcp-client");
    mcp.clearMcpHttpSessionsForTests();
    const cfg = {
      type: "http" as const,
      url: `http://127.0.0.1:${port}/mcp`,
      apiKey: "",
      tool: "search_tags",
      command: "",
      args: "",
    };

    try {
      // 1. Warm session (initialize + initialized + tools/list + tools/call) -> sid-1
      expect(await mcp.mcpSearch(cfg, "cat", 5)).toBe("ok-sid-1");
      calls.length = 0;

      // 2. HTTP 429 on warm session -> MUST NOT re-initialize or retry tools/call!
      mode = "429";
      await expect(mcp.mcpSearch(cfg, "cat", 5)).rejects.toThrow("MCP HTTP 429");
      expect(calls).toEqual([{ method: "tools/call", sid: "sid-1" }]);
      calls.length = 0;

      // 3. Tool business error (isError: true) -> MUST NOT re-initialize or retry!
      mode = "business-error";
      await expect(mcp.mcpSearch(cfg, "bad", 5)).rejects.toThrow("MCP tool returned an error");
      expect(calls).toEqual([{ method: "tools/call", sid: "sid-1" }]);
      calls.length = 0;

      // 4. HTTP 200 JSON-RPC error containing "session expired" -> MUST NOT transparently replay tools/call,
      //    AND evicts cached session so the NEXT call re-handshakes cleanly (-> sid-2)!
      mode = "rpc-session-text";
      await expect(mcp.mcpSearch(cfg, "biz", 5)).rejects.toThrow("Upstream account session expired");
      expect(calls).toEqual([{ method: "tools/call", sid: "sid-1" }]);
      calls.length = 0;

      // 4b. Re-warm -> sid-2, then short business JSON-RPC 400 { id: 1002, code: -32602, message: "Session expired" }
      //     MUST NOT replay tools/call, AND evicts session so next call re-handshakes!
      mode = "ok";
      expect(await mcp.mcpSearch(cfg, "cat", 5)).toBe("ok-sid-2");
      calls.length = 0;
      mode = "short-rpc-400";
      await expect(mcp.mcpSearch(cfg, "biz", 5)).rejects.toThrow("MCP HTTP 400");
      expect(calls).toEqual([{ method: "tools/call", sid: "sid-2" }]);
      calls.length = 0;

      // 4c. Re-warm -> sid-3, then short business JSON-RPC 404 { id: 1002, code: -32602, message: "Session expired" }
      //     MUST NOT replay tools/call, AND evicts session so next call re-handshakes!
      mode = "ok";
      expect(await mcp.mcpSearch(cfg, "cat", 5)).toBe("ok-sid-3");
      calls.length = 0;
      mode = "short-rpc-404";
      await expect(mcp.mcpSearch(cfg, "biz", 5)).rejects.toThrow("MCP HTTP 404");
      expect(calls).toEqual([{ method: "tools/call", sid: "sid-3" }]);
      calls.length = 0;

      // 4d. Non-JSON-RPC 404 { id: 1002, error: "Session expired" } -> MUST NOT replay, evicts session!
      mode = "ok";
      expect(await mcp.mcpSearch(cfg, "cat", 5)).toBe("ok-sid-4");
      calls.length = 0;
      mode = "nonrpc-id-404";
      await expect(mcp.mcpSearch(cfg, "biz", 5)).rejects.toThrow("MCP HTTP 404");
      expect(calls).toEqual([{ method: "tools/call", sid: "sid-4" }]);
      calls.length = 0;

      // 4e. Non-JSON-RPC 400 { id: 1002, message: "Invalid MCP session" } -> MUST NOT replay, evicts session!
      mode = "ok";
      expect(await mcp.mcpSearch(cfg, "cat", 5)).toBe("ok-sid-5");
      calls.length = 0;
      mode = "nonrpc-id-400";
      await expect(mcp.mcpSearch(cfg, "biz", 5)).rejects.toThrow("MCP HTTP 400");
      expect(calls).toEqual([{ method: "tools/call", sid: "sid-5" }]);
      calls.length = 0;

      // 4f. Concurrent warm race: A & B share sid-6; A fails and evicts sid-6 while B is still in flight;
      //     B completes later with 200 -> B MUST NOT resurrect sid-6, so C re-handshakes to sid-7!
      mode = "ok";
      expect(await mcp.mcpSearch(cfg, "cat", 5)).toBe("ok-sid-6");
      calls.length = 0;
      mode = "concurrent-evict-race";
      const startedP = new Promise<void>((resolve) => { slowConcurrentStarted = resolve; });
      const slowB = mcp.mcpSearch(cfg, "slow-ok", 5);
      await startedP;
      await expect(mcp.mcpSearch(cfg, "evict-me", 5)).rejects.toThrow("Session expired");
      releaseSlowConcurrentOk!();
      expect(await slowB).toBe("slow-ok-sid-6");
      calls.length = 0;
      mode = "ok";
      expect(await mcp.mcpSearch(cfg, "after-race", 5)).toBe("ok-sid-7");
      expect(calls.map((c) => c.method)).toEqual([
        "initialize",
        "notifications/initialized",
        "tools/list",
        "tools/call",
      ]);
      calls.length = 0;

      // 5. Ordinary business/resource HTTP 404 -> MUST NOT replay current call, only evicts session!
      mode = "resource-404";
      await expect(mcp.mcpSearch(cfg, "doc", 5)).rejects.toThrow("MCP HTTP 404");
      expect(calls).toEqual([{ method: "tools/call", sid: "sid-7" }]);
      calls.length = 0;

      // Re-warm -> sid-8, then verify empty-body HTTP 404 does NOT replay!
      mode = "ok";
      expect(await mcp.mcpSearch(cfg, "cat", 5)).toBe("ok-sid-8");
      calls.length = 0;
      mode = "empty-404";
      await expect(mcp.mcpSearch(cfg, "cat", 5)).rejects.toThrow("MCP HTTP 404");
      expect(calls).toEqual([{ method: "tools/call", sid: "sid-8" }]);
      calls.length = 0;

      // Re-warm -> sid-9, then verify broad prose 404 "Upstream account session expired" does NOT replay!
      mode = "ok";
      expect(await mcp.mcpSearch(cfg, "cat", 5)).toBe("ok-sid-9");
      calls.length = 0;
      mode = "prose-session-404";
      await expect(mcp.mcpSearch(cfg, "cat", 5)).rejects.toThrow("MCP HTTP 404");
      expect(calls).toEqual([{ method: "tools/call", sid: "sid-9" }]);
      calls.length = 0;

      // Re-warm -> sid-10, then verify business 400 mentioning Mcp-Session-Id does NOT replay!
      mode = "ok";
      expect(await mcp.mcpSearch(cfg, "cat", 5)).toBe("ok-sid-10");
      calls.length = 0;
      mode = "prose-400";
      await expect(mcp.mcpSearch(cfg, "cat", 5)).rejects.toThrow("MCP HTTP 400");
      expect(calls).toEqual([{ method: "tools/call", sid: "sid-10" }]);
      calls.length = 0;

      // Re-warm -> sid-11, then verify strict MCP transport 404 "Session not found" DOES re-handshake ONCE to sid-12!
      mode = "ok";
      expect(await mcp.mcpSearch(cfg, "cat", 5)).toBe("ok-sid-11");
      calls.length = 0;
      mode = "404-then-ok";
      expect(await mcp.mcpSearch(cfg, "cat", 5)).toBe("ok-sid-12");
      expect(calls.map((c) => c.method)).toEqual([
        "tools/call",
        "initialize",
        "notifications/initialized",
        "tools/list",
        "tools/call",
      ]);
    } finally {
      server.close();
    }
  });

  it("#6: MCP SSE decodes CRLF events + split multi-byte UTF-8 chunks cleanly and honors external AbortSignal", async () => {
    let sseRes: http.ServerResponse | null = null;
    let holdToolCall = false;

    const server = http.createServer((req, res) => {
      if (req.method === "GET" && req.url === "/sse") {
        sseRes = res;
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });
        // Use CRLF (\r\n\r\n) delimiter!
        res.write("event: endpoint\r\ndata: /messages\r\n\r\n");
        return;
      }
      if (req.method === "POST" && req.url === "/messages") {
        const chunks: Buffer[] = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          res.writeHead(202).end();
          if (body.method === "initialize") {
            sseRes?.write(
              `event: message\r\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2024-11-05" } })}\r\n\r\n`,
            );
          } else if (body.method === "tools/list") {
            sseRes?.write(
              `event: message\r\ndata: ${JSON.stringify({
                jsonrpc: "2.0",
                id: body.id,
                result: { tools: [{ name: "search_tags", inputSchema: { properties: { query: { type: "string" } } } }] },
              })}\r\n\r\n`,
            );
          } else if (body.method === "tools/call" && !holdToolCall) {
            // Split a 3-byte UTF-8 Chinese character ("少女") right across two chunks!
            const payload = Buffer.from(
              `event: message\r\ndata: ${JSON.stringify({
                jsonrpc: "2.0",
                id: body.id,
                result: { content: [{ type: "text", text: "少女_blue_eyes" }] },
              })}\r\n\r\n`,
              "utf8",
            );
            const markerIdx = payload.indexOf(Buffer.from("少女", "utf8"));
            sseRes?.write(payload.subarray(0, markerIdx + 1));
            setTimeout(() => {
              sseRes?.write(payload.subarray(markerIdx + 1));
            }, 15);
          }
        });
        return;
      }
      res.writeHead(404).end();
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    const mcp = await import("./mcp-client");
    const cfg = {
      type: "sse" as const,
      url: `http://127.0.0.1:${port}/sse`,
      apiKey: "",
      tool: "search_tags",
      command: "",
      args: "",
    };

    try {
      const text = await mcp.mcpSearch(cfg, "girl", 5);
      expect(text).toBe("少女_blue_eyes");
      expect(text).not.toContain("\uFFFD");

      // External AbortSignal cancels an in-flight SSE call promptly.
      holdToolCall = true;
      const ac = new AbortController();
      const pending = mcp.mcpSearch(cfg, "girl", 5, ac.signal);
      setTimeout(() => ac.abort(), 40);
      await expect(pending).rejects.toThrow(/取消|abort|cancel/i);
    } finally {
      sseRes?.end();
      server.close();
    }
  });

  it("#10: applyMessageDelta uses cumulative offset idempotently so workspace snapshots + delayed deltas never duplicate text", () => {
    const base = (content: string): AgentWorkspaceData =>
      ({
        conversations: [
          {
            id: "c1",
            messages: [{ id: "m1", role: "assistant", content, attachments: [], tools: [] }],
          },
        ],
      }) as unknown as AgentWorkspaceData;

    // Normal sequential offsets append cleanly.
    const step1 = applyMessageDelta(base(""), "c1", "m1", "Hello ", 0)!;
    expect(step1.conversations[0].messages[0].content).toBe("Hello ");

    // Workspace snapshot already contains "Hello world" (len 11); delayed delta "world" at offset 6 MUST be a no-op!
    const dup = applyMessageDelta(base("Hello world"), "c1", "m1", "world", 6);
    expect(dup).toBeNull();

    // Partial overlap: workspace has "Hello wo" (len 8), delta "world!" at offset 6 appends ONLY "rld!"!
    const partial = applyMessageDelta(base("Hello wo"), "c1", "m1", "world!", 6)!;
    expect(partial.conversations[0].messages[0].content).toBe("Hello world!");
  });

  it("#9b: clearAitagDataCache invalidates default in-flight searchAitagFresh AND stops prewarmAitag detail workers from polluting new generation", async () => {
    const galleryNet = await import("./gallery-network");
    let releaseFirst!: () => void;
    let releasePrewarm!: () => void;
    let searchCalls = 0;
    const workCalls: number[] = [];
    const getSpy = vi.spyOn(galleryNet, "galleryGet").mockImplementation(async (url: string) => {
      if (url.includes("/api/config")) {
        return { status: 200, data: { assetBaseUrl: "https://cdn.example/", availableYears: [2026], availableMonths: ["2026-12"] } } as any;
      }
      if (url.includes("/api/work/")) {
        const id = Number(url.split("/").pop());
        workCalls.push(id);
        return { status: 200, data: { work: { id, title: `w-${id}` }, images: [] } } as any;
      }
      searchCalls += 1;
      const myCall = searchCalls;
      if (myCall === 1) {
        await new Promise<void>((resolve) => { releaseFirst = resolve; });
      } else if (myCall === 3) {
        await new Promise<void>((resolve) => { releasePrewarm = resolve; });
      }
      return {
        status: 200,
        data: { page: 1, page_size: 12, total: 1, items: [{ id: myCall * 100, title: `work-${myCall}` }] },
      } as any;
    });

    const aitag = await import("./aitag");
    aitag.clearAitagDataCache();
    // Use default pageSize (12) so defaultFreshInFlight + defaultSnapshot paths are exercised!
    const staleFresh = aitag.searchAitagFresh({ page: 1, pageSize: 12, query: "", prompt: "", sort: "new", timeRange: "all" });
    aitag.clearAitagDataCache();
    // Concurrent post-clear fresh request starts while pre-clear request is still in flight!
    const postClearFresh = aitag.searchAitagFresh({ page: 1, pageSize: 12, query: "", prompt: "", sort: "new", timeRange: "all" });
    const freshData = (await postClearFresh) as any;
    expect(freshData.items[0].id).toBe(200);
    // Now release the stale pre-clear request — it MUST NOT overwrite searchCache or defaultSnapshot!
    releaseFirst();
    await staleFresh;
    await new Promise((r) => setTimeout(r, 10));
    const cachedAfter = (await aitag.searchAitag({ page: 1, pageSize: 12, query: "", prompt: "", sort: "new", timeRange: "all" })) as any;
    expect(cachedAfter.items[0].id).toBe(200);
    expect((aitag.getAitagSnapshot()?.search as any)?.items?.[0]?.id).toBe(200);

    // Prewarm cleared mid-flight MUST exit cleanly without spawning /api/work/ detail fetches!
    aitag.clearAitagDataCache();
    workCalls.length = 0;
    const prewarmPromise = aitag.prewarmAitag(7);
    aitag.clearAitagDataCache();
    releasePrewarm();
    const prewarmRes = await prewarmPromise;
    expect(prewarmRes).toEqual({ works: 0, images: 0 });
    expect(workCalls).toEqual([]);
    expect(aitag.getAitagSnapshot()).toBeNull();
    getSpy.mockRestore();
  });

  it("#8 & #9: AitagGallery separates ExternalGallery list/detail sequences and guards initial AITag snapshot/fresh refresh with searchSequence", () => {
    const gallerySrc = fs.readFileSync(path.join(process.cwd(), "src", "AitagGallery.tsx"), "utf8");
    expect(gallerySrc).toContain("const listSequence = useRef(0);");
    expect(gallerySrc).toContain("const detailSequence = useRef(0);");
    expect(gallerySrc).not.toContain("requestSequence");
    expect(gallerySrc).toContain("if (active && snapshot && sequence === searchSequence.current)");
    expect(gallerySrc).toContain("if (!active || sequence !== searchSequence.current) return;");
  });
});
