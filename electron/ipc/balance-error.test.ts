import { afterEach, describe, expect, it, vi } from "vitest";
import axios from "axios";

const state = vi.hoisted(() => ({
  url: "https://nai.langbai.cc",
}));

vi.mock("./store", () => ({
  getToken: () => "fixture-secret-token",
  getSettings: () => ({
    imageBaseUrl: state.url,
    apiBaseUrl: state.url,
    streamPreviewEnabled: true,
    outputDir: "C:/tmp/test-out",
  }),
}));

vi.mock("./nai-accounts-runtime", () => ({
  currentNaiAccount: () => ({
    id: "acc-1",
    label: "Test",
    method: new URL(state.url).origin === "https://image.novelai.net" ? "token" : "relay",
    apiBaseUrl:
      new URL(state.url).origin === "https://image.novelai.net"
        ? "https://api.novelai.net"
        : state.url,
    imageBaseUrl: state.url,
  }),
  getNaiAccountSummary: () => ({ hasToken: true, anlasBalance: 0 }),
}));

vi.mock("./proxy", () => ({
  proxyConfig: () => ({ proxy: false }),
  proxyConfigForUrl: async () => ({ proxy: false }),
}));

vi.mock("axios", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    isCancel: () => false,
  },
}));

import { DEFAULT_PARAMS } from "../../src/types";
import { detectInsufficientBalance } from "../../src/balance-error";
import { generateImage } from "./nai";
import { encodeStationVibe } from "./station-vibe";

afterEach(() => {
  vi.resetAllMocks();
  state.url = "https://nai.langbai.cc";
});

describe("insufficient balance detection and IPC boundaries", () => {
  it("classifies relay 409 INSUFFICIENT_BALANCE clearly without bare HTTP 409, retry, fallback, or secret leak", async () => {
    const body = Buffer.from(
      JSON.stringify({
        error: {
          code: "INSUFFICIENT_BALANCE",
          message: "余额不足，未提交生成、未扣积分 secret-provider-body",
          remainingPoints: 0,
          requiredPoints: 30,
        },
        message: "余额不足，未提交生成、未扣积分",
        statusCode: 409,
      }),
    );
    const post = vi.mocked(axios.post).mockRejectedValue({
      config: { url: "https://nai.langbai.cc/ai/generate-image" },
      response: { status: 409, data: body, headers: { "content-type": "application/json" } },
    });

    const result = await generateImage({ ...DEFAULT_PARAMS, positivePrompt: "1girl" });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]?.[0]).toBe("https://nai.langbai.cc/ai/generate-image");
    expect(result.ok).toBe(false);
    expect(result.failureKind).toBe("balance");
    expect(result.insufficientBalance).toBe(true);
    expect(result.statusCode).toBe(409);
    expect(result.remainingBalance).toBe(0);
    expect(result.requiredPoints).toBe(30);
    expect(result.message).toContain("站内积分已耗尽/不足");
    expect(result.message).toContain("充值");
    expect(result.message).not.toContain("HTTP 409");
    expect(result.message).not.toContain("secret-provider-body");
  });

  it("classifies relay stream 409 INSUFFICIENT_BALANCE without falling back to /ai/generate-image", async () => {
    const bytes = Buffer.from(
      JSON.stringify({
        error: { code: "INSUFFICIENT_BALANCE", message: "余额不足，未提交生成、未扣积分" },
        statusCode: 409,
      }),
    );
    async function* chunks() {
      yield bytes;
    }
    const post = vi.mocked(axios.post).mockRejectedValue({
      config: { url: "https://nai.langbai.cc/ai/generate-image-stream" },
      response: { status: 409, data: chunks(), headers: { "content-type": "application/json" } },
    });

    const result = await generateImage(
      { ...DEFAULT_PARAMS, positivePrompt: "1girl" },
      undefined,
      { onPreview: () => {} },
    );
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]?.[0]).toBe("https://nai.langbai.cc/ai/generate-image-stream");
    expect(result.failureKind).toBe("balance");
    expect(result.insufficientBalance).toBe(true);
    expect(result.message).toContain("站内积分已耗尽/不足");
  });

  it("classifies official HTTP 402 + Not enough Anlas cleanly without retry or secret leak", async () => {
    state.url = "https://image.novelai.net";
    const post = vi.mocked(axios.post).mockRejectedValue({
      config: { url: "https://image.novelai.net/ai/generate-image" },
      response: { status: 402, data: Buffer.from("Not enough Anlas secret-raw") },
    });

    const result = await generateImage({ ...DEFAULT_PARAMS, positivePrompt: "1girl" });
    expect(post).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(false);
    expect(result.failureKind).toBe("balance");
    expect(result.insufficientBalance).toBe(true);
    expect(result.statusCode).toBe(402);
    expect(result.message).toContain("Anlas 余额不足");
    expect(result.message).not.toContain("secret-raw");
  });

  it("stops encodeStationVibe immediately on 409 INSUFFICIENT_BALANCE without polling /result", async () => {
    const post = vi.mocked(axios.post).mockResolvedValue({
      status: 409,
      headers: { "content-type": "application/json" },
      data: Buffer.from(
        JSON.stringify({
          error: { code: "INSUFFICIENT_BALANCE", message: "余额不足，未提交生成、未扣积分" },
        }),
      ),
    });

    await expect(
      encodeStationVibe({ image: "AQID", model: "nai-diffusion-4-5-full" }, "token-vibe-bal"),
    ).rejects.toMatchObject({
      message: expect.stringContaining("站内积分已耗尽/不足"),
      relayNoResend: true,
    });
    expect(post).toHaveBeenCalledTimes(1);
    expect(axios.get).not.toHaveBeenCalled();
  });

  it("never misclassifies HTML pages or UPSTREAM_ANLAS_INSUFFICIENT as user balance exhaustion", () => {
    expect(
      detectInsufficientBalance(409, "<html><body>secret-token 余额不足</body></html>", {
        isRelay: true,
      }),
    ).toBeNull();
    expect(
      detectInsufficientBalance(
        503,
        JSON.stringify({ error: { code: "UPSTREAM_ANLAS_INSUFFICIENT", message: "上游 Anlas 不足" } }),
        { isRelay: true },
      ),
    ).toBeNull();
  });
});
