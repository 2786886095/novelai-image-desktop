import FormData from "form-data";
import fs from "node:fs";
import { encode } from "@msgpack/msgpack";
import { PNG } from "pngjs";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  applyOfficialInpaintParameters,
  authenticationFailureMessage,
  buildPayload,
  buildGenerateImageHttpBody,
  compositeInpaintBuffers,
  consumeGenerateImageStream,
  extractEmbeddedGenerationMetadata,
  generateArtistLabImage,
  isOfficialNaiHost,
  isPreflightNetworkFailure,
  parseAccount,
  prepareExtras,
  prepareInpaintAssets,
  prepareImageBufferForSave,
  buildUpscalePayload,
  describeUpscaleRequest,
  resolveUpscaleBaseUrl,
  resolveUpscaleModel,
  resolveUpscaleOutputSize,
  stripPngMetadata,
} from "./nai";
import * as store from "./store";
import { frameNaiStreamMessage } from "./nai-stream";
import {
  DEFAULT_PARAMS,
  normalizeGenerateParams,
  supportsNAIModelMode,
  supportsNAIPreciseReference,
} from "../../src/types";

function b64(text: string) {
  return Buffer.from(text, "utf8").toString("base64");
}

describe('artist iteration model boundary', () => {
  it.each(['nai-diffusion-5-full', 'nai-diffusion-5-curated'] as const)('rejects %s before any iteration generation', async model => {
    await expect(generateArtistLabImage({ ...DEFAULT_PARAMS, model }, {}, 'target')).rejects.toThrow('目标画风自动迭代仅支持 NAI 4.5 Full');
  });
});

describe('account-aware authentication recovery', () => {
  for (const method of ['relay', 'token', 'official-login', undefined] as const) {
    for (const status of [401, 403]) {
      it(`keeps ${method ?? 'legacy'} HTTP ${status} recovery in account management`, () => {
        const message = authenticationFailureMessage(status, method);
        expect(message).toContain('API Token');
        expect(message).toContain('账户管理');
        expect(message).toContain(`HTTP ${status}`);
        expect(message).not.toContain('https://image.novelai.net');
        expect(message).not.toContain('API Key');
        expect(message.startsWith(method === 'relay' ? '中转接口' : 'NovelAI')).toBe(true);
      });
    }
  }
});

function solidPng(width: number, height: number, rgba: [number, number, number, number]) {
  const png = new PNG({ width, height });
  for (let index = 0; index < png.data.length; index += 4) {
    png.data[index] = rgba[0];
    png.data[index + 1] = rgba[1];
    png.data[index + 2] = rgba[2];
    png.data[index + 3] = rgba[3];
  }
  return png;
}

function pngPixel(png: PNG, x: number, y: number) {
  const index = (y * png.width + x) * 4;
  return {
    red: png.data[index],
    green: png.data[index + 1],
    blue: png.data[index + 2],
    alpha: png.data[index + 3],
  };
}

function setPngPixel(png: PNG, x: number, y: number, value: number) {
  const index = (y * png.width + x) * 4;
  png.data[index] = value;
  png.data[index + 1] = value;
  png.data[index + 2] = value;
  png.data[index + 3] = 255;
}

function pngChunk(type: string, data = Buffer.alloc(0)) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, "ascii");
  data.copy(chunk, 8);
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, chunk.length - 4)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 1) ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, chunk.length - 4);
  return chunk;
}

function pngWithGenerationMetadata() {
  const image = PNG.sync.write(solidPng(16, 16, [20, 40, 60, 255]));
  return Buffer.concat([
    image.subarray(0, 33),
    pngChunk("tEXt", Buffer.from("Description\u00001girl, private prompt")),
    pngChunk("iTXt", Buffer.from("Comment\u0000\u0000\u0000\u0000\u0000{\"seed\":123}")),
    pngChunk("eXIf", Buffer.from("private exif")),
    image.subarray(33),
  ]);
}

describe("streaming final image recovery", () => {
  it("keeps a completed final frame when the transport reports aborted afterwards", async () => {
    const finalImage = PNG.sync.write(solidPng(16, 16, [20, 40, 60, 255]));
    const finalFrame = frameNaiStreamMessage(encode({
      event_type: "final",
      samp_ix: 0,
      step_ix: 27,
      image: Uint8Array.from(finalImage),
    }));
    async function* interruptedAfterFinal() {
      yield finalFrame;
      const error = Object.assign(new Error("aborted"), { code: "ECONNRESET" });
      throw error;
    }
    const previews: number[] = [];

    const images = await consumeGenerateImageStream(
      interruptedAfterFinal(),
      28,
      (event) => previews.push(event.progress),
      "application/x-msgpack",
    );

    expect(images).toEqual([finalImage]);
    expect(previews).toContain(1);
  });

  it("does not hide an explicit server error that follows a final frame", async () => {
    const finalFrame = frameNaiStreamMessage(encode({
      event_type: "final",
      samp_ix: 0,
      image: Uint8Array.from(PNG.sync.write(solidPng(16, 16, [20, 40, 60, 255]))),
    }));
    const errorFrame = frameNaiStreamMessage(encode({
      event_type: "error",
      message: "aborted",
    }));
    async function* serverErrorStream() {
      yield Buffer.concat([finalFrame, errorFrame]);
    }

    await expect(consumeGenerateImageStream(
      serverErrorStream(),
      28,
      () => undefined,
      "application/x-msgpack",
    )).rejects.toThrow("aborted");
  });
});

describe("persisted generation parameter migration", () => {
  it("repairs legacy enums, invalid numbers, dimensions, and dependent flags", () => {
    const params = normalizeGenerateParams({
      ...DEFAULT_PARAMS,
      model: "retired-model" as any,
      width: 99999,
      height: 95,
      steps: 500,
      cfgScale: Number.NaN,
      cfgRescale: 4,
      sampler: "retired-sampler" as any,
      noiseSchedule: "retired-schedule",
      seed: -10,
      seedMode: "legacy" as any,
      ucPreset: 99 as any,
      smea: false,
      smeaDyn: true,
    });
    expect(params).toMatchObject({
      model: "nai-diffusion-5-full",
      width: 49152,
      height: 64,
      steps: 50,
      cfgScale: 6,
      cfgRescale: 1,
      sampler: "k_euler_ancestral",
      noiseSchedule: "karras",
      seed: 0,
      seedMode: "random",
      ucPreset: 3,
      smeaDyn: false,
    });
  });

  it("keeps Light quality and transparent background V5-only", () => {
    const legacy = normalizeGenerateParams({
      ...DEFAULT_PARAMS,
      model: "nai-diffusion-4-5-full",
      qualityPreset: "light",
      transparentBackground: true,
    });
    expect(legacy).toMatchObject({
      qualityPreset: "standard",
      transparentBackground: false,
    });
  });

  it("sanitizes a direct payload even when a caller bypasses the UI store", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        positivePrompt: "1girl",
        width: 99999,
        height: 95,
        steps: -4,
        cfgRescale: 8,
        sampler: "removed" as any,
      },
      -100,
    );
    expect(payload.parameters).toMatchObject({
      width: 49152,
      height: 64,
      steps: 1,
      cfg_rescale: 1,
      sampler: "k_euler_ancestral",
      seed: 1,
    });
  });

  it("preserves imported unsigned 32-bit NovelAI seeds through normalization and payload building", () => {
    const seed = 4_000_000_000;
    const params = normalizeGenerateParams({ ...DEFAULT_PARAMS, seed, seedMode: "fixed" });
    expect(params.seed).toBe(seed);
    expect(buildPayload({ ...params, positivePrompt: "1girl" }, seed).parameters.seed).toBe(seed);
  });

  it("extracts generation parameters for generation-workbench drops", () => {
    const metadata = extractEmbeddedGenerationMetadata(pngWithGenerationMetadata());
    expect(metadata?.imported).toMatchObject({
      positivePrompt: "1girl, private prompt",
      seed: 123,
      seedMode: "fixed",
    });
  });
});

describe("official quality and transparency controls", () => {
  it("builds the V5 Light quality preset without Standard's masterpiece tag", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        positivePrompt: "1girl",
        qualityPreset: "light",
        qualityToggle: true,
      },
      123,
    );

    expect(payload.input).toBe("1girl, very aesthetic, amazing quality, no text");
    expect(payload.input).not.toContain("masterpiece");
    expect(payload.parameters).toMatchObject({
      qualityPresetId: "light",
      tag_hint_qt: 3,
    });
  });

  it("retains the official V5 quality preset before a manual lettering directive", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        positivePrompt: "1girl, text, chinese text, Text: 末班车",
        qualityPreset: "standard",
        qualityToggle: true,
      },
      123,
    );

    expect(payload.input).toContain("Text: 末班车");
    expect(payload.input).toContain("very aesthetic, masterpiece");
    expect(payload.input).toContain("very aesthetic, masterpiece, no text Text: 末班车");
  });

  it("requests V5 straight-alpha output when Transparent BG is enabled", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        positivePrompt: "sticker",
        qualityPreset: "none",
        qualityToggle: false,
        transparentBackground: true,
      },
      123,
    );

    expect(payload.input).toBe("sticker, transparent background");
    expect(payload.parameters).toMatchObject({
      tag_hint_transparent_background: true,
      straight_alpha: true,
    });
  });
});

describe("official-style inpaint preparation and compositing", () => {
  it("submits a full-size mask quantized to the 8px grid and official infill fields", () => {
    const source = solidPng(256, 256, [220, 10, 10, 255]);
    const mask = solidPng(256, 256, [0, 0, 0, 255]);
    for (let y = 128; y < 136; y += 1) {
      for (let x = 128; x < 136; x += 1) {
        setPngPixel(mask, x, y, 255);
      }
    }
    const assets = prepareInpaintAssets(
      PNG.sync.write(source),
      PNG.sync.write(mask).toString("base64"),
    );
    const requestMask = PNG.sync.read(Buffer.from(assets.maskBase64, "base64"));
    expect([requestMask.width, requestMask.height]).toEqual([256, 256]);
    expect(requestMask.data[(128 * requestMask.width + 128) * 4]).toBe(255);
    expect(requestMask.data[(135 * requestMask.width + 135) * 4]).toBe(255);
    expect(requestMask.data[(136 * requestMask.width + 136) * 4]).toBe(0);
    expect(requestMask.data[0]).toBe(0);

    const parameters: Record<string, unknown> = { strength: 0.4 };
    applyOfficialInpaintParameters(parameters, assets, 0.8, 0.72, 123);
    expect(parameters).toMatchObject({
      add_original_image: false,
      inpaintImg2ImgStrength: 0.8,
      img2img: { strength: 0.8, color_correct: true },
      noise: 0,
      extra_noise_seed: 122,
    });
    expect(parameters.strength).toBe(0.7);

    const officialDefault: Record<string, unknown> = {};
    applyOfficialInpaintParameters(officialDefault, assets, 1, 0, 123);
    expect(officialDefault).toMatchObject({
      strength: 0.7,
      inpaintImg2ImgStrength: 1,
    });
    expect(officialDefault.img2img).toBeUndefined();
  });

  it("feathers the generated image over the source and preserves untouched pixels", () => {
    const source = solidPng(256, 256, [220, 10, 10, 255]);
    const mask = solidPng(256, 256, [0, 0, 0, 255]);
    for (let y = 128; y < 136; y += 1) {
      for (let x = 128; x < 136; x += 1) {
        setPngPixel(mask, x, y, 255);
      }
    }
    const assets = prepareInpaintAssets(
      PNG.sync.write(source),
      PNG.sync.write(mask).toString("base64"),
    );
    const generated = PNG.sync.write(solidPng(256, 256, [10, 20, 230, 255]));
    const output = PNG.sync.read(compositeInpaintBuffers([generated], assets)[0]);
    const corner = pngPixel(output, 0, 0);
    const center = pngPixel(output, 132, 132);
    expect([corner.red, corner.green, corner.blue, corner.alpha]).toEqual([
      220, 10, 10, 255,
    ]);
    expect(center.blue).toBeGreaterThan(center.red);
    expect(assets.blendAlpha[132 * assets.width + 132]).toBeGreaterThan(200);
  });

  it("resizes to the official 64-aligned request size and keeps that output size", () => {
    const source = solidPng(65, 67, [20, 30, 40, 255]);
    const mask = solidPng(65, 67, [255, 255, 255, 255]);
    const assets = prepareInpaintAssets(
      PNG.sync.write(source),
      PNG.sync.write(mask).toString("base64"),
    );
    expect([assets.width, assets.height, assets.resized]).toEqual([128, 128, true]);
    expect([PNG.sync.read(assets.sourcePng).width, PNG.sync.read(assets.sourcePng).height]).toEqual([128, 128]);
    const generated = PNG.sync.write(solidPng(128, 128, [200, 210, 220, 255]));
    const output = PNG.sync.read(compositeInpaintBuffers([generated], assets)[0]);
    expect([output.width, output.height]).toEqual([128, 128]);
  });
});

describe("NovelAI V5 Opus usage parsing", () => {
  it("uses the official image API user-data route for live allowance refresh", () => {
    const source = fs.readFileSync(new URL("./nai.ts", import.meta.url), "utf8");
    expect(source).toContain('"https://image.novelai.net"');
    expect(source).toContain('axios.get(`${imageBaseUrl}/user/data`');
  });

  it("keeps the official percentage, exhaustion flag, and refill interval", () => {
    const account = parseAccount({
      subscription: {
        tier: 3,
        active: true,
        trainingStepsLeft: { fixedTrainingStepsLeft: 10000, purchasedTrainingSteps: 25 },
        usage: { percent: 73.4, isNegative: false, timeUntilNextPercent: 6041.958 },
      },
    });
    expect(account).toMatchObject({
      tierName: "Opus",
      tierLevel: 3,
      anlasBalance: 10025,
      opusUsage: { percent: 73.4, isNegative: false, timeUntilNextPercent: 6041.958 },
    });
    expect(account.opusUsageUpdatedAt).toBeTypeOf("number");
  });

  it("does not invent usage when the official response omits it", () => {
    expect(parseAccount({ subscription: { tier: 2 } }).opusUsage).toBeUndefined();
  });

  it("accepts the wrappers observed from the official web account route", () => {
    const usage = { percent: 41.2, isNegative: false, timeUntilNextPercent: 7000 };
    expect(parseAccount({ information: { subscription: { tier: 3, usage } } }).opusUsage).toEqual(usage);
    expect(parseAccount({ data: { information: { subscription: { tier: 3, usage } } } }).opusUsage).toEqual(usage);
  });

  it("finds V5 allowance reported beside the subscription object by compatible relays", () => {
    const usage = { percent: 64.5, isNegative: false, timeUntilNextPercent: 3000 };
    expect(parseAccount({ subscription: { tier: 3 }, usage }).opusUsage).toEqual(usage);
    expect(parseAccount({ data: { subscription: { tier: 3 }, usage } }).opusUsage).toEqual(usage);
    // Subscription-local usage keeps priority over a sibling object.
    const own = { percent: 10, isNegative: false, timeUntilNextPercent: 1 };
    expect(parseAccount({ subscription: { tier: 3, usage: own }, usage }).opusUsage).toEqual(own);
  });
});

describe("paid request retry boundary", () => {
  it("retries only failures known to happen before the TLS request is sent", () => {
    expect(
      isPreflightNetworkFailure({
        code: "ECONNRESET",
        message:
          "Client network socket disconnected before secure TLS connection was established",
      }),
    ).toBe(true);
    expect(
      isPreflightNetworkFailure({
        code: "ECONNRESET",
        message: "socket hang up",
      }),
    ).toBe(false);
    expect(
      isPreflightNetworkFailure({
        message: "TLS handshake failed",
        response: { status: 500 },
      }),
    ).toBe(false);
  });
});

describe("image metadata save preference", () => {
  it("strongly re-encodes PNG and removes generation metadata", () => {
    const source = pngWithGenerationMetadata();
    const stripped = stripPngMetadata(source);

    expect(stripped.toString("latin1")).not.toContain("Description");
    expect(stripped.toString("latin1")).not.toContain("Comment");
    expect(stripped.toString("latin1")).not.toContain("private exif");
    expect(stripped.toString("latin1")).toContain("IDAT");
    expect(stripped.subarray(0, 8)).toEqual(source.subarray(0, 8));
  });

  it("uses the same preference for every save path and fails closed for non-PNG privacy exports", () => {
    const source = pngWithGenerationMetadata();
    expect(prepareImageBufferForSave(source, true)).toBe(source);
    expect(prepareImageBufferForSave(source, false).toString("latin1")).not.toContain("Description");

    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    expect(() => prepareImageBufferForSave(jpeg, false)).toThrow(/仅支持 PNG/);
    expect(prepareImageBufferForSave(jpeg, true)).toBe(jpeg);
  });
});

describe("buildGenerateImageHttpBody", () => {
  it("uploads img2img image and mask as form parts when precise references force multipart", () => {
    const payload = {
      input: "1girl",
      model: "nai-diffusion-4-5-full",
      action: "generate",
      parameters: {
        image: b64("source image bytes"),
        mask: b64("mask bytes"),
        director_reference_images: [b64("director reference bytes")],
        director_reference_images_cached: [{ cache_secret_key: "hash", data: "director_ref_0" }],
      },
    } as any;

    const result = buildGenerateImageHttpBody(payload);

    expect(result.useMultipart).toBe(true);
    expect(result.bodyHeaders["content-type"]).toContain("multipart/form-data");
    expect(result.body).toBeInstanceOf(FormData);

    const formText = (result.body as FormData).getBuffer().toString("latin1");
    expect(formText).toContain('name="request"');
    expect(formText).toContain('name="image"; filename="image"');
    expect(formText).toContain('name="mask"; filename="mask"');
    expect(formText).toContain('name="director_ref_0"; filename="blob"');
    expect(formText).toContain('"image":"image"');
    expect(formText).toContain('"mask":"mask"');
    expect(formText).toContain('"data":"director_ref_0"');
    expect(formText).not.toContain("director_reference_images\":[");
  });

  it("keeps ordinary text-to-image requests as JSON", () => {
    const payload = {
      input: "1girl",
      model: "nai-diffusion-4-5-full",
      action: "generate",
      parameters: { width: 832, height: 1216 },
    } as any;

    const result = buildGenerateImageHttpBody(payload);

    expect(result.useMultipart).toBe(false);
    expect(result.body).toBe(payload);
    expect(result.bodyHeaders["Content-Type"]).toBe("application/json");
  });
});

describe("V4 character prompt payload", () => {
  it("uses V5 Full while preserving the app's established V4.5 parameter defaults", () => {
    expect(DEFAULT_PARAMS).toMatchObject({
      model: "nai-diffusion-5-full",
      steps: 28,
      cfgScale: 6,
      sampler: "k_euler_ancestral",
      noiseSchedule: "karras",
    });
  });

  it("builds a V5 payload with V5 capabilities instead of replaying V4-only fields", () => {
    const charCaptions = Array.from({ length: 40 }, (_, index) => ({
      prompt: `character ${index + 1}`,
      negativePrompt: "",
      useCoords: false,
      x: 0.5,
      y: 0.5,
    }));
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        positivePrompt: "group",
        cfgRescale: 0.5,
        noiseSchedule: "exponential",
        variety: true,
      },
      123,
      {
        vibeImages: [],
        charCaptions,
        preciseReferences: [{
          base64: b64("precise"),
          type: "costume",
          strength: 4.25,
          fidelity: 0.5,
        }],
      },
    );
    const prompt = payload.parameters.v4_prompt as {
      caption: { char_captions: unknown[] };
    };

    expect(payload.model).toBe("nai-diffusion-5-full");
    expect(payload.parameters.params_version).toBe(4);
    expect(payload.parameters.noise_schedule).toBe("karras");
    expect(payload.parameters.dynamic_thresholding).toBe(false);
    expect(payload.parameters.skip_cfg_above_sigma).toBeNull();
    expect(payload.parameters.reference_image_multiple).toBeUndefined();
    expect(payload.parameters.director_reference_images_cached).toHaveLength(1);
    expect(payload.parameters.director_reference_strength_values).toEqual([4.25]);
    expect(payload.parameters.director_reference_secondary_strength_values).toEqual([0]);
    expect(payload.parameters.director_reference_descriptions).toMatchObject([{ caption: { base_caption: "costume" } }]);
    expect(payload.parameters.v4_negative_prompt.legacy_uc).toBe(false);
    expect(prompt.caption.char_captions).toHaveLength(32);
  });

  it("supports both V5 models and V4.5 inpainting", () => {
    expect(supportsNAIPreciseReference("nai-diffusion-4-5-full")).toBe(true);
    expect(supportsNAIPreciseReference("nai-diffusion-4-5-curated-inpainting")).toBe(true);
    expect(supportsNAIPreciseReference("nai-diffusion-5-full")).toBe(true);
    expect(supportsNAIPreciseReference("nai-diffusion-5-curated")).toBe(true);
  });

  it("rejects unsupported legacy models before processing reference images", async () => {
    await expect(
      prepareExtras({...DEFAULT_PARAMS, model: "nai-diffusion-4-full"}, {
        vibeImages: [],
        charCaptions: [],
        preciseReferences: [
          { base64: b64("precise"), type: "character", strength: 1, fidelity: 1 },
        ],
      }),
    ).rejects.toThrow(/不支持精准参考/);
  });

  it("uses the current V5 checkpoint in Furry mode and prefixes the official dataset tag once", () => {
    expect(supportsNAIModelMode("nai-diffusion-5-full", "furry")).toBe(true);
    expect(supportsNAIModelMode("nai-diffusion-5-curated", "furry")).toBe(true);
    expect(supportsNAIModelMode("nai-diffusion-3", "furry")).toBe(false);
    const furry = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "anthro wolf", qualityPreset: "none", qualityToggle: false },
      123,
      { vibeImages: [], preciseReferences: [], charCaptions: [], modelMode: "furry" },
    );
    expect(furry.model).toBe("nai-diffusion-5-full");
    expect(furry.input).toBe("fur dataset, anthro wolf");
    expect((furry.parameters.v4_prompt as any).caption.base_caption).toBe(
      "fur dataset, anthro wolf",
    );

    const alreadyTagged = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "fur dataset, anthro fox", qualityPreset: "none", qualityToggle: false },
      123,
      { vibeImages: [], preciseReferences: [], charCaptions: [], modelMode: "furry" },
    );
    expect(alreadyTagged.input.match(/fur dataset/gi)).toHaveLength(1);
  });

  it("keeps the dedicated Furry V3 prompt unchanged", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        model: "nai-diffusion-furry-3",
        positivePrompt: "anthro wolf",
        qualityPreset: "none",
        qualityToggle: false,
      },
      123,
      { vibeImages: [], preciseReferences: [], charCaptions: [], modelMode: "furry" },
    );
    expect(payload.input).toBe("anthro wolf");
  });

  it("preserves per-character negative prompts restored from NovelAI metadata", () => {
    const payload = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "forest", qualityPreset: "none", qualityToggle: false, ucPreset: 3 },
      123,
      { vibeImages: [], preciseReferences: [], charCaptions: [{
        prompt: "girl, blue hair",
        negativePrompt: "short hair, smiling",
        useCoords: false,
        x: 0.5,
        y: 0.5,
      }] },
    );
    const negative = payload.parameters.v4_negative_prompt as {
      caption: { char_captions: Array<{ char_caption: string }> };
    };
    expect(negative.caption.char_captions).toEqual([{
      char_caption: "short hair, smiling",
      centers: [{ x: 0.5, y: 0.5 }],
    }]);
  });

  it("uses Human Focus with Variety+ disabled for new-user defaults", () => {
    const payload = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "1girl", negativePrompt: "custom negative" },
      123,
      { vibeImages: [], preciseReferences: [], charCaptions: [] },
    );

    expect(DEFAULT_PARAMS.ucPreset).toBe(2);
    expect(DEFAULT_PARAMS.variety).toBe(false);
    expect(payload.parameters.uc).toContain("custom negative");
    expect(payload.parameters.uc).toContain("bad anatomy");
    expect(payload.parameters.uc).toContain("mismatched pupils");
    expect(payload.parameters.skip_cfg_above_sigma).toBeNull();
  });

  it("uses the AI-choice center when character position is unspecified", () => {
    const payload = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "2girls" },
      123,
      {
        vibeImages: [],
        preciseReferences: [],
        charCaptions: [
          { prompt: "girl, blue hair", useCoords: false, x: 0.1, y: 0.9 },
        ],
      },
    );
    const v4Prompt = payload.parameters.v4_prompt as {
      caption: { char_captions: Array<{ centers: Array<{ x: number; y: number }> }> };
      use_coords: boolean;
    };

    expect(payload.parameters.use_coords).toBe(false);
    expect(v4Prompt.use_coords).toBe(false);
    expect(v4Prompt.caption.char_captions[0].centers).toEqual([{ x: 0.5, y: 0.5 }]);
  });

  it("keeps the selected center when character position is specified", () => {
    const payload = buildPayload(
      { ...DEFAULT_PARAMS, positivePrompt: "2girls" },
      123,
      {
        vibeImages: [],
        preciseReferences: [],
        charCaptions: [
          { prompt: "girl, red hair", useCoords: true, x: 0.2, y: 0.8 },
        ],
      },
    );
    const v4Prompt = payload.parameters.v4_prompt as {
      caption: { char_captions: Array<{ centers: Array<{ x: number; y: number }> }> };
      use_coords: boolean;
    };

    expect(payload.parameters.use_coords).toBe(true);
    expect(v4Prompt.use_coords).toBe(true);
    expect(v4Prompt.caption.char_captions[0].centers).toEqual([{ x: 0.2, y: 0.8 }]);
  });
});

describe("isOfficialNaiHost (P1-14)", () => {
  it("accepts the real API/image hosts over HTTPS", () => {
    expect(isOfficialNaiHost("https://api.novelai.net")).toBe(true);
    expect(isOfficialNaiHost("https://image.novelai.net")).toBe(true);
    expect(isOfficialNaiHost("https://text.novelai.net")).toBe(true);
  });

  it("rejects a novelai.net host over plain HTTP (token would go in the clear)", () => {
    expect(isOfficialNaiHost("http://api.novelai.net")).toBe(false);
    expect(isOfficialNaiHost("http://image.novelai.net")).toBe(false);
  });

  it("rejects a lookalike host regardless of scheme", () => {
    expect(isOfficialNaiHost("https://novelai.net.attacker.com")).toBe(false);
    expect(isOfficialNaiHost("https://notnovelai.net")).toBe(false);
  });

  it("still allows loopback over plain HTTP (local dev/reverse-proxy)", () => {
    expect(isOfficialNaiHost("http://localhost:8080")).toBe(true);
    expect(isOfficialNaiHost("http://127.0.0.1:8080")).toBe(true);
  });

  it("returns false for an unparseable URL", () => {
    expect(isOfficialNaiHost("not a url")).toBe(false);
  });
});

describe("resolveUpscaleBaseUrl", () => {
  beforeEach(() => { vi.spyOn(store, "getSettings").mockImplementation(() => ({apiBaseUrl:"https://api.novelai.net", allowCustomEndpoint:true} as ReturnType<typeof store.getSettings>)); });
  afterEach(() => { vi.restoreAllMocks(); });
  it("routes the dedicated upscaler through the NovelAI image host", () => {
    expect(resolveUpscaleBaseUrl("https://image.novelai.net")).toBe(
      "https://image.novelai.net",
    );
    expect(() => resolveUpscaleBaseUrl("https://api.novelai.net")).toThrow("未发送密钥");
  });

  it("keeps an explicitly configured loopback endpoint", () => {
    expect(resolveUpscaleBaseUrl("http://127.0.0.1:9000/")).toBe(
      "http://127.0.0.1:9000",
    );
  });
});

describe("resolveUpscaleModel", () => {
  it("always uses the dedicated model used by the official upscaler", () => {
    expect(resolveUpscaleModel("nai-diffusion-5-full")).toBe("nai-diffusion-5-curated");
    expect(resolveUpscaleModel("nai-diffusion-4-5-full")).toBe("nai-diffusion-5-curated");
    expect(resolveUpscaleModel("nai-diffusion-4-5-curated")).toBe("nai-diffusion-5-curated");
    expect(resolveUpscaleModel("nai-diffusion-3")).toBe("nai-diffusion-5-curated");
    expect(resolveUpscaleModel("retired-model")).toBe("nai-diffusion-5-curated");
  });

  it("builds explicit numeric dimensions from the encoded input, not UI state", () => {
    const image = PNG.sync.write(solidPng(832, 1216, [1, 2, 3, 255]));
    expect(buildUpscalePayload(image, "nai-diffusion-4-5-full"))
      .toEqual({
        image: image.toString("base64"),
        width: 832,
        height: 1216,
        scale: 2,
        model: "nai-diffusion-5-curated",
        declared_blur_sigma: 0,
      });
  });
  it("rejects undecodable inputs before sending a paid upscale request", () => {
    expect(() => buildUpscalePayload(Buffer.from([1, 2, 3]), "nai-diffusion-5-full")).toThrow("正整数");
  });
  it("meets a strict positive-integer endpoint contract while the legacy shape does not", () => {
    const image = PNG.sync.write(solidPng(832, 1216, [1, 2, 3, 255]));
    const payload = JSON.parse(JSON.stringify(buildUpscalePayload(image, "nai-diffusion-5-full")));
    const accepts = (p: any) => [p.width, p.height].every(v => typeof v === "number" && Number.isSafeInteger(v) && v > 0);
    expect(accepts({ image: payload.image, model: payload.model, declared_blur_sigma: 0 })).toBe(false);
    expect(accepts(payload)).toBe(true);
    expect(PNG.sync.read(Buffer.from(payload.image,"base64"))).toMatchObject({width:payload.width,height:payload.height});
  });
  it("diagnoses endpoint class without echoing private URL fields", () => {
    expect(describeUpscaleRequest("https://image.novelai.net",832,1216,1)).toContain("接口=官方域名");
    expect(describeUpscaleRequest("http://127.0.0.1:9000",832,1216,1)).toContain("接口=本机代理");
    const text = describeUpscaleRequest("https://private-user:private-password@example.test/private-path?token=private-secret",832,1216,1);
    expect(text).toContain("接口=自定义");
    expect(text).toContain("正整数字段=true");
    expect(text).not.toMatch(/private|example\.test/);
  });
});

describe("resolveUpscaleOutputSize", () => {
  it("allows output up to 4096px on either edge", () => {
    expect(resolveUpscaleOutputSize(1024, 1024, 4)).toEqual({
      width: 4096,
      height: 4096,
      exceedsLimit: false,
    });
  });

  it("blocks an oversized result before the upscale request", () => {
    expect(resolveUpscaleOutputSize(832, 1216, 4)).toEqual({
      width: 3328,
      height: 4864,
      exceedsLimit: true,
    });
  });
});


describe("NovelAI stream final image validation", () => {
  for (const fixtureName of ["novelai-stream-final-fixture.json", "novelai-stream-final-additional-fixture.json"]) {
    const fixture = JSON.parse(fs.readFileSync(`mobile/test/accounttests/fixtures/${fixtureName}`, "utf8"));
    const allowed = fixture.allowedPreviewImages ?? fixture.cases.flatMap((row: any) => row.expectedImages);
    for (const row of fixture.cases) {
      it(`preserves bytes and only completes valid images: ${row.id}`, async () => {
        const body = Buffer.from(row.body, "base64");
        async function* chunks() {
          for (let i = 0; i < body.length; i += 17) yield body.subarray(i, i + 17);
        }
        const previews: {progress: number; imageDataUrl: string}[] = [];
        let error: unknown;
        let images: Buffer[] = [];
        try {
          images = await consumeGenerateImageStream(chunks(), 10,
            (event) => previews.push(event), row.contentType ?? "text/event-stream");
        } catch (caught) {
          error = caught;
        }
        expect(images.map((image) => image.toString("base64"))).toEqual(row.expectedImages);
        expect(images.length).toBe(row.expectedCount);
        expect(error !== undefined).toBe(row.expectedCount === 0);
        expect(previews.filter((event) => event.progress === 1)).toHaveLength(row.expectedCount);
        expect(previews.every((event) => allowed.includes(event.imageDataUrl.split(",")[1]))).toBe(true);
      });
    }
  }
});

describe('Effort protocol parity', () => {
  it.each(['nai-diffusion-5-full', 'nai-diffusion-5-full-inpainting'])('sends Medium %s without any custom UC and without mutating input', model => {
    const params = { ...DEFAULT_PARAMS, model, effort: 'medium' as const, steps: 37, sampler: 'k_euler' as const, cfgRescale: .4, negativePrompt: 'secret-custom-negative' };
    const before = JSON.stringify(params);
    const payload = buildPayload(params, 42, { charCaptions: [{prompt:'1girl',negativePrompt:'secret-character-negative',x:.5,y:.5,useCoords:false}] });
    expect(payload.model).toBe(model.replace('-inpainting','')+'-medium'+(model.endsWith('-inpainting')?'-inpainting':''));
    expect(payload.parameters).toMatchObject({steps:14,sampler:'k_euler_ancestral',cfg_rescale:0,ucPreset:0,n_samples:1});
    expect(JSON.stringify(payload)).not.toContain('secret-custom-negative');
    expect(JSON.stringify(payload)).not.toContain('secret-character-negative');
    expect(JSON.stringify(params)).toBe(before);
  });
});

describe("V5 automatic final Text block", () => {
  const request=(positivePrompt:string, extra:Partial<typeof DEFAULT_PARAMS>={})=>buildPayload({...DEFAULT_PARAMS,model:"nai-diffusion-5-full",positivePrompt,stylePrompt:"",...extra},42);
  it("copies literal quoted text after every generated tag, never to UC",()=>{
    const p=request('sign says "疯狂星期四v50:" and “A,  B”',{transparentBackground:true});
    expect(p.input).toBe('sign says "疯狂星期四v50:" and “A,  B”, transparent background, very aesthetic, masterpiece, no text, teXt: A,  B\n\n疯狂星期四v50:');
    expect(p.parameters.v4_prompt.caption.base_caption).toBe(p.input);
    expect(p.parameters.negative_prompt).not.toContain("疯狂星期四");
  });
  it("honors the lettering switch on retained prompts and imported sampling settings",()=>{
    const model = "nai-diffusion-5-full" as const;
    const metadataReplay = {model, parameters:{skip_cfg_below_sigma:7}};
    const raw = 'sign, sign, text "疯狂星期四v50:"';
    for (const extra of [{preservePromptText:true}, {metadataReplay}, {preservePromptText:true, metadataReplay}]) {
      const on = request(raw, {...extra, autoAppendQuotedText:true});
      const off = request(raw, {...extra, autoAppendQuotedText:false});
      expect(on.input).toBe(off.input + ", teXt: 疯狂星期四v50:");
      expect(on.parameters.v4_prompt.caption.base_caption).toBe(on.input);
      expect(off.input).not.toMatch(/\btext:/i);
      expect(on.parameters.negative_prompt).toBe(off.parameters.negative_prompt);
      expect(on.parameters.seed).toBe(off.parameters.seed);
      if (extra.preservePromptText) expect(on.input.startsWith(raw)).toBe(true);
      if (extra.metadataReplay) expect(on.parameters.skip_cfg_below_sigma).toBe(7);
      const existing = raw + " teXt: A,  B";
      expect(request(existing, {...extra, autoAppendQuotedText:true}).input)
        .toBe(request(existing, {...extra, autoAppendQuotedText:false}).input);
      expect(request(existing, extra).input.match(/text:/gi)).toHaveLength(1);
    }
  });
  it("keeps imported handwritten lettering verbatim and last, even with pipe characters",()=>{
    const model = "nai-diffusion-5-full" as const;
    const tail = "teXt: A,  A, B\n\n第二行";
    const raw = 'sign "甲", ' + tail;
    for (const autoAppendQuotedText of [true,false]) {
      for (const imported of [{preservePromptText:true}, {metadataReplay:{model,parameters:{skip_cfg_below_sigma:7}}},
        {preservePromptText:true,metadataReplay:{model,parameters:{skip_cfg_below_sigma:7}}}]) {
        const p = buildPayload({...DEFAULT_PARAMS,model,stylePrompt:"",positivePrompt:raw,transparentBackground:true,
          qualityPreset:"standard",autoAppendQuotedText,...imported},42,
          {vibeImages:[],charCaptions:[{prompt:"blue coat",negativePrompt:"",enabled:true,useCoords:false,x:0.5,y:0.5}]},"pipe");
        expect(p.input).toBe('sign "甲",, transparent background, very aesthetic, masterpiece, no text ' + tail + ' | blue coat');
        expect(p.parameters.v4_prompt.caption.base_caption).toBe(p.input);
        if (imported.metadataReplay) expect(p.parameters.skip_cfg_below_sigma).toBe(7);
      }
    }
  });
  it("does not reinterpret fullwidth punctuation or fill an empty imported marker",()=>{
    const extra = {preservePromptText:true, autoAppendQuotedText:true};
    expect(request('sign "甲", Text：乙',extra).input.endsWith("teXt: 甲")).toBe(true);
    expect(request('sign "甲", Text:',extra).input).toBe('sign "甲",, very aesthetic, masterpiece, no text Text:');
  });
  it("retains explicit casing and punctuation once, independent of the toggle",()=>{
    for(const autoAppendQuotedText of [true,false]){
      const p=request('poster "one", teXt: Other,  words:',{autoAppendQuotedText});
      expect(p.input.match(/text:/gi)).toHaveLength(1);
      expect(p.input.endsWith('teXt: Other,  words:')).toBe(true);
    }
  });
  it("keeps unpaired and empty quotes, off and older models unchanged",()=>{
    for(const s of ['no quotes','unmatched "text','two ""']) expect(request(s).input).not.toMatch(/\btext:/i);
    for(const extra of [{autoAppendQuotedText:false},{model:"nai-diffusion-4-5-full" as const}]) expect(request('poster "V50"',extra).input).not.toMatch(/\btext:/i);
  });
});

describe("official V5 base-caption differential fixtures",()=>{
  it("matches every captured output for both V5 families, including metadata replay",()=>{
    const cases=JSON.parse(fs.readFileSync("shared/test-fixtures/v5-official-lettering.json","utf8"));
    for(const v of cases)for(const model of ["nai-diffusion-5-full","nai-diffusion-5-curated"] as const)for(const replay of [false,true]){
      const p=buildPayload({...DEFAULT_PARAMS,model,stylePrompt:"",positivePrompt:v.raw,qualityPreset:v.quality,
        transparentBackground:v.transparent,autoAppendQuotedText:v.on,preservePromptText:replay,
        ...(replay?{metadataReplay:{model,parameters:{skip_cfg_below_sigma:7}}}:{})},42,
        {vibeImages:[],charCaptions:v.chars.map((c:{prompt:string;enabled:boolean;center:{x:number;y:number};useCoords:boolean})=>({...c,negativePrompt:"",...c.center}))});
      expect(p.input).toBe(v.expected);expect(p.parameters.v4_prompt.caption.base_caption).toBe(v.expected);
      if(replay)expect(p.parameters.skip_cfg_below_sigma).toBe(7);
    }
  });
});
