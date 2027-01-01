import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PARAMS } from "../../src/types";

const state = vi.hoisted(() => ({
  root: "",
  post: vi.fn(),
  get: vi.fn(),
  proxySync: vi.fn(),
  proxyForUrl: vi.fn(),
}));

vi.mock("axios", () => ({
  default: { post: state.post, get: state.get, isCancel: () => false },
}));
vi.mock("./proxy", () => ({
  proxyConfig: state.proxySync,
  proxyConfigForUrl: state.proxyForUrl,
}));
vi.mock("./logger", () => ({ logInfo: vi.fn(), logError: vi.fn(), appendLog: vi.fn() }));
vi.mock("./nai-accounts-runtime", () => ({
  currentNaiAccount: () => null,
  getNaiAccountSummary: () => ({ hasToken: true }),
}));
vi.mock("./store", () => ({
  getToken: () => "synthetic-upscale-proxy-token",
  getSettings: () => ({
    outputDir: state.root,
    apiBaseUrl: "https://api.novelai.net",
    imageBaseUrl: "https://image.novelai.net",
    allowCustomEndpoint: false,
    keepImageMetadata: true,
    proxyMode: "auto",
    proxyForNai: true,
    proxyForAi: true,
  }),
  getAccountSummary: () => ({ hasToken: true, anlasBalance: 100 }),
  getHistoryGroups: () => [],
  addHistory: vi.fn(),
  ensureHistoryGroup: vi.fn(),
  setAccountSummary: vi.fn(),
  setToken: vi.fn(),
  updateHistoryItem: vi.fn(),
}));
vi.mock("electron", async () => {
  const { PNG: Codec } = await import("pngjs");
  const wrap = (png: any): any => ({
    isEmpty: () => false,
    getSize: () => ({ width: png.width, height: png.height }),
    toPNG: () => Codec.sync.write(png),
    resize: ({ width, height }: { width: number; height: number }) => wrap(new Codec({ width, height })),
  });
  return {
    app: { isPackaged: false, getPath: () => state.root },
    dialog: { showOpenDialog: vi.fn() },
    protocol: {},
    nativeImage: { createFromBuffer: (buf: Buffer) => wrap(Codec.sync.read(buf)) },
  };
});

const makePng = (w: number, h: number) => PNG.sync.write(new PNG({ width: w, height: h }));

beforeEach(() => {
  state.root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-upscale-proxy-"));
  vi.clearAllMocks();
  // Simulate stale startup cache (e.g. startup happened on China relay or before VPN started)
  state.proxySync.mockReturnValue({});
  state.proxyForUrl.mockResolvedValue({
    httpsAgent: { mockLiveProxy: "http://127.0.0.1:7890" },
    proxy: false,
  });
});

afterEach(() => {
  fs.rmSync(state.root, { recursive: true, force: true });
});

describe("real-time per-URL proxy routing for upscale and augment", () => {
  it("resolves live proxy for /ai/upscale instead of stale startup proxyConfig", async () => {
    const { upscaleImg } = await import("./nai");
    const src = path.join(state.root, "sample.png");
    fs.writeFileSync(src, makePng(64, 64));
    state.post.mockResolvedValueOnce({ data: makePng(128, 128) });

    const res = await upscaleImg(2, DEFAULT_PARAMS.model, src);
    expect(res.ok, res.message).toBe(true);
    expect(state.proxySync).not.toHaveBeenCalled();
    expect(state.proxyForUrl).toHaveBeenCalledWith(
      "nai",
      "https://image.novelai.net/ai/upscale",
      expect.objectContaining({ imageBaseUrl: "https://image.novelai.net" }),
    );
    expect(state.post.mock.calls[0][2]).toMatchObject({
      httpsAgent: { mockLiveProxy: "http://127.0.0.1:7890" },
      proxy: false,
    });
  });

  it("explains 180s upscale timeout clearly while preserving upscale-contract-v2 diagnostics", async () => {
    const { upscaleImg } = await import("./nai");
    const src = path.join(state.root, "sample-timeout.png");
    fs.writeFileSync(src, makePng(64, 64));
    state.post.mockRejectedValueOnce(
      Object.assign(new Error("timeout of 180000ms exceeded"), { code: "ECONNABORTED" }),
    );

    const res = await upscaleImg(2, DEFAULT_PARAMS.model, src);
    expect(res.ok).toBe(false);
    expect(res.message).toContain("timeout of 180000ms exceeded");
    expect(res.message).toContain("请求超分接口超时（180 秒无响应）");
    expect(res.message).toContain("upscale-contract-v2");
  });

  it("resolves live proxy for /ai/augment-image instead of stale startup proxyConfig", async () => {
    const { augmentImg } = await import("./nai");
    const src = path.join(state.root, "sample-augment.png");
    fs.writeFileSync(src, makePng(64, 64));
    state.post.mockResolvedValueOnce({ data: makePng(64, 64) });

    const res = await augmentImg(
      "lineart",
      { defry: 0, colorizePrompt: "", emotion: "neutral", emotionLevel: 0 },
      src,
    );
    expect(res.ok, res.message).toBe(true);
    expect(state.proxySync).not.toHaveBeenCalled();
    expect(state.proxyForUrl).toHaveBeenCalledWith(
      "nai",
      "https://image.novelai.net/ai/augment-image",
      expect.objectContaining({ imageBaseUrl: "https://image.novelai.net" }),
    );
    expect(state.post.mock.calls[0][2]).toMatchObject({
      httpsAgent: { mockLiveProxy: "http://127.0.0.1:7890" },
      proxy: false,
    });
  });
});
