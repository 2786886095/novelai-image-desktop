import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";

const mockAxiosPost = vi.hoisted(() => vi.fn());
vi.mock("axios", () => ({
  default: {
    post: mockAxiosPost,
    get: vi.fn(),
  },
}));
vi.mock("./proxy", () => ({ proxyConfig: () => ({}) }));

import { mcpSearch } from "./mcp-client";

describe("deep optimization regressions (electron main)", () => {
  afterEach(() => {
    mockAxiosPost.mockReset();
  });

  it("evicts a stale Streamable HTTP MCP session on fast-path failure and transparently re-initializes", async () => {
    let callCount = 0;
    let sawExpiredFastPath = false;
    mockAxiosPost.mockImplementation(async (_url: string, body: any, config: any) => {
      callCount += 1;
      const sid = config?.headers?.["Mcp-Session-Id"];
      if (body.method === "initialize") {
        const nextSid = callCount <= 4 ? "sid-1" : "sid-2";
        return { status: 200, headers: { "mcp-session-id": nextSid }, data: JSON.stringify({ jsonrpc: "2.0", id: body.id, result: {} }) };
      }
      if (body.method === "notifications/initialized") {
        return { status: 200, headers: {}, data: "" };
      }
      if (body.method === "tools/list") {
        return {
          status: 200,
          headers: {},
          data: JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: { tools: [{ name: "search_tags", inputSchema: { type: "object", properties: { query: { type: "string" } } } }] },
          }),
        };
      }
      if (body.method === "tools/call") {
        if (sid === "sid-1" && body.id === 1002) {
          sawExpiredFastPath = true;
          return { status: 404, headers: {}, data: "Session expired" };
        }
        return {
          status: 200,
          headers: {},
          data: JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: { content: [{ type: "text", text: `ok:${sid}` }] },
          }),
        };
      }
      throw new Error(`Unexpected method ${body.method}`);
    });

    const cfg = { type: "http" as const, url: "https://mcp.test.local/mcp", apiKey: "secret-key-123", tool: "search_tags" };
    const first = await mcpSearch(cfg, "blue_eyes", 10);
    expect(first).toBe("ok:sid-1");

    // Second call hits warm session sid-1, receives 404, evicts it, and re-handshakes into sid-2.
    const second = await mcpSearch(cfg, "white_hair", 10);
    expect(sawExpiredFastPath).toBe(true);
    expect(second).toBe("ok:sid-2");
  });

  it("local-media-protocol streams files via createReadStream instead of buffering full files with readFile", () => {
    const src = fs.readFileSync("electron/ipc/local-media-protocol.ts", "utf8");
    expect(src).toContain("createReadStream");
    expect(src).toContain("Readable.toWeb");
    expect(src).not.toContain("fs.promises.readFile(");
  });

  it("artist-lab continues fallback tag variants on HTTP 400/422 instead of breaking early", () => {
    const src = fs.readFileSync("electron/ipc/artist-lab.ts", "utf8");
    expect(src).toContain("if (status === 400 || status === 422)");
    expect(src).toContain("continue;");
  });
});
