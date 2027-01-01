import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  install: "",
  temp: "",
  data: {} as any,
  route: vi.fn(),
  get: vi.fn(),
  spawn: vi.fn(),
  quit: vi.fn(),
  send: vi.fn(),
}));

vi.mock("electron", () => ({
  app: {
    getVersion: () => "3.4.9",
    getPath: (key: string) => (key === "temp" ? state.temp : path.join(state.install, "app.exe")),
    quit: state.quit,
  },
}));
vi.mock("./store", () => ({
  readStore: () => state.data,
  getSettings: () => state.data.settings,
}));
vi.mock("./proxy", () => ({
  proxyConfig: () => ({}),
  proxyConfigForUrl: state.route,
}));
vi.mock("axios", () => ({ default: { get: state.get } }));
vi.mock("child_process", () => ({ spawn: state.spawn }));

const goodSha512 = createHash("sha512").update("cnb-installer-bytes").digest("base64");
const cnbManifest = () =>
  `version: 3.4.10\npath: Langbai-NovelAI-Studio-Setup-3.4.10.exe\nsha512: ${goodSha512}\nfiles:\n  - url: Langbai-NovelAI-Studio-Setup-3.4.10.exe\n    size: ${Buffer.byteLength("cnb-installer-bytes")}\n    sha512: ${goodSha512}\n`;

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "nai-cnb-update-"));
  state.install = path.join(root, "installed");
  state.temp = path.join(root, "temp");
  fs.mkdirSync(state.install);
  fs.mkdirSync(state.temp);
  state.data = {
    settings: {
      outputDir: path.join(root, "Pictures"),
      updateSource: "cnb",
    },
    history: [],
  };
  vi.resetModules();
  vi.clearAllMocks();
  state.route.mockResolvedValue({ proxy: false });
});

afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(root, { recursive: true, force: true });
});

describe("CNB.cool China mirror auto-update", () => {
  it("plans and downloads a pinned verified installer through cnb.cool -> asset.cnb.cool", async () => {
    state.get
      .mockResolvedValueOnce({
        status: 302,
        headers: { location: "https://asset.cnb.cool/assets/t/manifest-token" },
        data: "",
      })
      .mockResolvedValueOnce({
        status: 200,
        headers: { "content-type": "text/yaml" },
        data: cnbManifest(),
      })
      .mockResolvedValueOnce({
        status: 302,
        headers: { location: "https://asset.cnb.cool/assets/t/setup-token" },
        data: "",
      })
      .mockResolvedValueOnce({
        status: 200,
        headers: { "content-type": "application/octet-stream" },
        data: Readable.from([Buffer.from("cnb-installer-bytes")]),
      });

    const api = await import("./auto-update");
    const adapter = api.desktopAppUpdateAdapter(() => {});
    const signal = new AbortController().signal;
    const plan = await adapter.plan(signal);
    expect(plan).toEqual({
      version: "3.4.10",
      bytes: Buffer.byteLength("cnb-installer-bytes"),
      sha512: goodSha512,
      sourceUrl:
        "https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/download/v3.4.10/Langbai-NovelAI-Studio-Setup-3.4.10.exe",
    });

    adapter.reserve();
    try {
      await adapter.download(plan!, signal, () => {});
    } finally {
      adapter.release();
    }
    expect(state.get.mock.calls.map((c) => c[0])).toEqual([
      "https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/latest/download/latest.yml",
      "https://asset.cnb.cool/assets/t/manifest-token",
      "https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/download/v3.4.10/Langbai-NovelAI-Studio-Setup-3.4.10.exe",
      "https://asset.cnb.cool/assets/t/setup-token",
    ]);
    expect(state.get.mock.calls.every(([url]) => !String(url).includes("github.com"))).toBe(true);
    const saved = path.join(state.temp, "langbai-novelai-update", "3.4.10", "Langbai-NovelAI-Studio-Setup-3.4.10.exe");
    expect(fs.readFileSync(saved, "utf8")).toBe("cnb-installer-bytes");
  });

  it("rejects off-site redirects when downloading from CNB.cool", async () => {
    state.get.mockResolvedValueOnce({
      status: 302,
      headers: { location: "https://evil.example.com/latest.yml" },
      data: "",
    });
    const api = await import("./auto-update");
    await expect(api.planAppUpdate(undefined, "cnb")).rejects.toThrow(/不受信任/);
    expect(state.get).toHaveBeenCalledTimes(1);
  });

  it("rejects tampered CNB.cool installer bytes on SHA-512 verification", async () => {
    state.get
      .mockResolvedValueOnce({
        status: 200,
        headers: { "content-type": "text/yaml" },
        data: cnbManifest(),
      })
      .mockResolvedValueOnce({
        status: 200,
        headers: { "content-type": "application/octet-stream" },
        data: Readable.from([Buffer.from("tampered-wrong-byte")]),
      });
    const api = await import("./auto-update");
    const adapter = api.desktopAppUpdateAdapter(() => {});
    const signal = new AbortController().signal;
    const plan = await adapter.plan(signal);
    adapter.reserve();
    try {
      await expect(adapter.download(plan!, signal, () => {})).rejects.toThrow("CNB.cool 安装包完整性校验失败");
    } finally {
      adapter.release();
    }
  });
});
