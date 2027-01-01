import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { DEFAULT_PARAMS } from "../../src/types";
import { compositeFocusedPatch, prepareFocusedInpaintInput } from "./focused-inpaint";
import {
  buildPayload,
  compositeInpaintBuffers,
  prepareInpaintAssets,
  prepareSourceImageForNaiUpload,
  promptRequestsTransparency,
  sanitizeNovelAiNumericWeightClosers,
} from "./nai";

function pngColorType(buf: Buffer): number {
  // PNG signature (8) + IHDR length (4) + "IHDR" (4) + width (4) + height (4) + bitDepth (1) = offset 25
  return buf[25];
}

function makePng(
  width: number,
  height: number,
  fill: (x: number, y: number) => [number, number, number, number],
): PNG {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = fill(x, y);
      const o = (y * width + x) * 4;
      png.data[o] = r;
      png.data[o + 1] = g;
      png.data[o + 2] = b;
      png.data[o + 3] = a;
    }
  }
  return png;
}

function pixelAt(png: PNG, x: number, y: number): [number, number, number, number] {
  const o = (y * png.width + x) * 4;
  return [png.data[o], png.data[o + 1], png.data[o + 2], png.data[o + 3]];
}

describe("V5 straight_alpha default and transparency detection", () => {
  it("defaults straight_alpha to true on V5 generate and infill even when Transparent BG is off", () => {
    const genPayload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        model: "nai-diffusion-5-full",
        positivePrompt: "1girl",
        transparentBackground: false,
      },
      123,
    );
    expect(genPayload.parameters.straight_alpha).toBe(true);
    expect(genPayload.parameters.tag_hint_transparent_background).toBe(false);

    const infillPayload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        model: "nai-diffusion-5-full-inpainting",
        positivePrompt: "transparent_background, 1girl",
        transparentBackground: false,
      },
      123,
    );
    expect(infillPayload.parameters.straight_alpha).toBe(true);
    expect(infillPayload.parameters.tag_hint_transparent_background).toBe(false);
  });

  it("still allows explicit metadataReplay to replay legacy straight_alpha=false on exact model match", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        model: "nai-diffusion-5-full",
        positivePrompt: "1girl",
        transparentBackground: false,
        metadataReplay: {
          model: "nai-diffusion-5-full",
          parameters: { straight_alpha: false },
        },
      },
      123,
    );
    expect(payload.parameters.straight_alpha).toBe(false);
  });

  it("omits straight_alpha on non-V5 models", () => {
    const v45 = buildPayload(
      {
        ...DEFAULT_PARAMS,
        model: "nai-diffusion-4-5-full",
        positivePrompt: "1girl",
      },
      123,
    );
    expect(v45.parameters.straight_alpha).toBeUndefined();
    expect(v45.parameters.tag_hint_transparent_background).toBeUndefined();
  });

  it("detects explicit transparency prompt tags including underscores and punctuation", () => {
    expect(promptRequestsTransparency({ transparentBackground: true })).toBe(true);
    expect(promptRequestsTransparency({ positivePrompt: "transparent_background, 1girl" })).toBe(true);
    expect(promptRequestsTransparency({ positivePrompt: "1girl，2::transparent background::" })).toBe(true);
    expect(promptRequestsTransparency({ positivePrompt: "sprite, has alpha" })).toBe(true);
    expect(promptRequestsTransparency({ stylePrompt: "alpha_transparency" })).toBe(true);
    expect(promptRequestsTransparency({ positivePrompt: "1girl, white shirt" })).toBe(false);
  });
});

describe("V4/V5 numeric weight closer sanitizer (prevents 1999:: weight explosion)", () => {
  it("inserts a space before closing :: when a weighted tag ends with digits", () => {
    expect(
      sanitizeNovelAiNumericWeightClosers(
        "transparent_background, 0.5::reverse:1999::, white shirt",
      ),
    ).toBe("transparent_background, 0.5::reverse:1999 ::, white shirt");
    expect(
      sanitizeNovelAiNumericWeightClosers("1.2::year 2026::, 1girl"),
    ).toBe("1.2::year 2026 ::, 1girl");
    expect(
      sanitizeNovelAiNumericWeightClosers("2::persona 5::, 0.8::school::"),
    ).toBe("2::persona 5 ::, 0.8::school::");
    expect(
      sanitizeNovelAiNumericWeightClosers("0.8::artist:foo123::, smile"),
    ).toBe("0.8::artist:foo123 ::, smile");
    expect(
      sanitizeNovelAiNumericWeightClosers("1.5::year 2026::2::art::"),
    ).toBe("1.5::year 2026 ::2::art::");
    expect(
      sanitizeNovelAiNumericWeightClosers("::reverse:1999::, 1girl"),
    ).toBe("::reverse:1999 ::, 1girl");
  });

  it("preserves already-spaced closers, chained valid weights, and unclosed low weights", () => {
    expect(
      sanitizeNovelAiNumericWeightClosers("0.5::reverse:1999 ::, white shirt"),
    ).toBe("0.5::reverse:1999 ::, white shirt");
    expect(
      sanitizeNovelAiNumericWeightClosers("1.5::chromatic::2::wuthering_waves::"),
    ).toBe("1.5::chromatic::2::wuthering_waves::");
    expect(
      sanitizeNovelAiNumericWeightClosers("1.5::cat, 0.8::dog::"),
    ).toBe("1.5::cat, 0.8::dog::");
    expect(
      sanitizeNovelAiNumericWeightClosers("1girl, reverse:1999, year 2026"),
    ).toBe("1girl, reverse:1999, year 2026");
  });

  it("automatically sanitizes base, negative, and character captions inside buildPayload on V4/V5", () => {
    const payload = buildPayload(
      {
        ...DEFAULT_PARAMS,
        model: "nai-diffusion-5-full-inpainting",
        positivePrompt: "0.5::reverse:1999::, white shirt",
        negativePrompt: "1.2::year 2020::, bad hands",
        qualityPreset: "none",
        qualityToggle: false,
        ucPreset: 3,
      },
      123,
      {
        vibeImages: [],
        charCaptions: [
          {
            id: "c1",
            prompt: "0.8::persona 5::, 1girl",
            negativePrompt: "1.5::c004::, hat",
            useCoords: false,
            x: 0.5,
            y: 0.5,
          },
        ],
      },
    );
    expect(payload.input).toBe("0.5::reverse:1999 ::, white shirt");
    expect(payload.parameters.uc).toBe("1.2::year 2020 ::, bad hands");
    const v4Pos = payload.parameters.v4_prompt as any;
    const v4Neg = payload.parameters.v4_negative_prompt as any;
    expect(v4Pos.caption.char_captions[0].char_caption).toBe("0.8::persona 5 ::, 1girl");
    expect(v4Neg.caption.char_captions[0].char_caption).toBe("1.5::c004 ::, hat");
  });
});

describe("V5 stealth-alpha scrubbing, RGB/RGBA upload encoding, and premultiplied compositing", () => {
  it("scrubs stealth-alpha LSBs (254->255) and encodes opaque images and binary masks as 3-channel RGB PNG", () => {
    const stealthOpaque = makePng(256, 256, (x, y) => [
      120,
      160,
      200,
      (x + y) % 2 === 0 ? 254 : 255,
    ]);
    const mask = makePng(256, 256, (x, y) =>
      x >= 112 && x < 144 && y >= 112 && y < 144 ? [255, 255, 255, 255] : [0, 0, 0, 0],
    );

    const assets = prepareInpaintAssets(
      PNG.sync.write(stealthOpaque),
      PNG.sync.write(mask).toString("base64"),
      {
        width: 256,
        height: 256,
        model: "nai-diffusion-5-full-inpainting",
        positivePrompt: "1girl, white shirt",
        transparentBackground: false,
      },
    );

    const uploadImgBuf = Buffer.from(assets.imageBase64, "base64");
    const uploadMaskBuf = Buffer.from(assets.maskBase64, "base64");
    expect(pngColorType(uploadImgBuf)).toBe(2); // 3-channel RGB
    expect(pngColorType(uploadMaskBuf)).toBe(2); // 3-channel RGB
    expect(assets.preserveOpaqueAlpha).toBe(true);

    const decodedUpload = PNG.sync.read(uploadImgBuf);
    expect(pixelAt(decodedUpload, 0, 0)).toEqual([120, 160, 200, 255]);

    // Also verify img2img upload helper scrubs stealth alpha to RGB PNG
    const i2iUpload = prepareSourceImageForNaiUpload(
      PNG.sync.write(stealthOpaque),
      256,
      256,
      { model: "nai-diffusion-5-full", positivePrompt: "1girl" },
    );
    expect(pngColorType(i2iUpload)).toBe(2);

    // Even if V5 straight_alpha returns slight alpha noise (<255) on an opaque base,
    // compositing keeps alpha locked to 255 when transparent output was not requested.
    const noisyGenerated = PNG.sync.write(makePng(256, 256, () => [200, 100, 50, 220]));
    const composited = PNG.sync.read(compositeInpaintBuffers([noisyGenerated], assets)[0]);
    expect(pixelAt(composited, 128, 128)[3]).toBe(255);
    expect(pixelAt(composited, 0, 0)).toEqual([120, 160, 200, 255]);
  });

  it("allows alpha output through when Transparent BG is explicitly enabled on an opaque V5 base", () => {
    const opaque = makePng(128, 128, () => [40, 80, 120, 255]);
    const mask = makePng(128, 128, (x, y) =>
      x >= 32 && x < 96 && y >= 32 && y < 96 ? [255, 255, 255, 255] : [0, 0, 0, 0],
    );
    const assets = prepareInpaintAssets(
      PNG.sync.write(opaque),
      PNG.sync.write(mask).toString("base64"),
      {
        width: 128,
        height: 128,
        model: "nai-diffusion-5-full-inpainting",
        positivePrompt: "sticker",
        transparentBackground: true,
      },
    );
    expect(assets.preserveOpaqueAlpha).toBe(false);
    const generated = PNG.sync.write(makePng(128, 128, () => [200, 150, 100, 0]));
    const composited = PNG.sync.read(compositeInpaintBuffers([generated], assets)[0]);
    expect(pixelAt(composited, 64, 64)[3]).toBe(0);
  });

  it("flattens transparent sources to white RGB when non-V5 or transparency is off, while preserving unmasked alpha", () => {
    const transparentSource = makePng(256, 256, (x, y) =>
      x >= 104 && x < 152 && y >= 104 && y < 152 ? [220, 140, 100, 255] : [0, 0, 0, 0],
    );
    const mask = makePng(256, 256, (x, y) =>
      x >= 112 && x < 144 && y >= 112 && y < 144 ? [255, 255, 255, 255] : [0, 0, 0, 0],
    );

    const assets = prepareInpaintAssets(
      PNG.sync.write(transparentSource),
      PNG.sync.write(mask).toString("base64"),
      {
        width: 256,
        height: 256,
        model: "nai-diffusion-5-full-inpainting",
        positivePrompt: "1girl, sunny beach",
        transparentBackground: false,
      },
    );

    const uploadImgBuf = Buffer.from(assets.imageBase64, "base64");
    expect(pngColorType(uploadImgBuf)).toBe(2); // Flattened 3-channel RGB
    const decodedUpload = PNG.sync.read(uploadImgBuf);
    expect(pixelAt(decodedUpload, 0, 0)).toEqual([255, 255, 255, 255]); // Flattened on white
    expect(pixelAt(decodedUpload, 128, 128)).toEqual([220, 140, 100, 255]);

    // Local sourcePng retains the original transparency outside the 72px feather zone
    const generated = PNG.sync.write(makePng(256, 256, () => [80, 180, 240, 255]));
    const composited = PNG.sync.read(compositeInpaintBuffers([generated], assets)[0]);
    expect(pixelAt(composited, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(pixelAt(composited, 128, 128)).toEqual([80, 180, 240, 255]);
  });

  it("keeps RGBA on V5 transparent inpaint and bleeds opaque RGB past premultiplied low-alpha rims into zero-alpha pixels", () => {
    const transparentSource = makePng(128, 128, (x, y) => {
      if (x >= 48 && x < 80 && y >= 48 && y < 80) return [220, 140, 100, 255];
      // Simulate a legacy straight_alpha=false premultiplied black edge pixel (a=1)
      if (x === 47 && y >= 48 && y < 80) return [0, 0, 0, 1];
      return [0, 0, 0, 0];
    });
    const mask = makePng(128, 128, (x, y) =>
      x >= 48 && x < 80 && y >= 48 && y < 80 ? [255, 255, 255, 255] : [0, 0, 0, 0],
    );

    const assets = prepareInpaintAssets(
      PNG.sync.write(transparentSource),
      PNG.sync.write(mask).toString("base64"),
      {
        width: 128,
        height: 128,
        model: "nai-diffusion-5-full-inpainting",
        positivePrompt: "transparent_background, 1girl, white shirt",
        transparentBackground: false,
      },
    );

    const uploadImgBuf = Buffer.from(assets.imageBase64, "base64");
    expect(pngColorType(uploadImgBuf)).toBe(6); // RGBA preserved for V5 transparent prompt
    expect(pngColorType(Buffer.from(assets.maskBase64, "base64"))).toBe(2); // Mask stays 3-channel RGB

    const decodedUpload = PNG.sync.read(uploadImgBuf);
    // Low-alpha visible edge pixel stays untouched, while the zero-alpha pixel outside
    // it receives opaque foreground RGB [220,140,100,0] instead of bleeding [0,0,0] black!
    expect(pixelAt(decodedUpload, 47, 64)).toEqual([0, 0, 0, 1]);
    expect(pixelAt(decodedUpload, 46, 64)).toEqual([220, 140, 100, 0]);
    // Distant zero-alpha pixel (>16px away) gets neutral white [255,255,255,0]
    expect(pixelAt(decodedUpload, 0, 0)).toEqual([255, 255, 255, 0]);
    // Visible opaque pixel stays bit-identical
    expect(pixelAt(decodedUpload, 64, 64)).toEqual([220, 140, 100, 255]);
  });

  it("composites feathered edges over transparent pixels in premultiplied alpha with zero dark halo", () => {
    // Fully transparent source ([0, 0, 0, 0]) with a centered mask
    const transparentSource = makePng(256, 256, () => [0, 0, 0, 0]);
    const mask = makePng(256, 256, (x, y) =>
      x >= 112 && x < 144 && y >= 112 && y < 144 ? [255, 255, 255, 255] : [0, 0, 0, 0],
    );
    const assets = prepareInpaintAssets(
      PNG.sync.write(transparentSource),
      PNG.sync.write(mask).toString("base64"),
      {
        width: 256,
        height: 256,
        model: "nai-diffusion-5-full-inpainting",
        positivePrompt: "transparent_background, 1girl",
      },
    );

    const generated = PNG.sync.write(makePng(256, 256, () => [255, 80, 10, 255]));
    const composited = PNG.sync.read(compositeInpaintBuffers([generated], assets)[0]);

    let checkedFeathered = 0;
    for (let y = 0; y < 256; y += 1) {
      for (let x = 0; x < 256; x += 1) {
        const blend = assets.blendAlpha[y * 256 + x];
        const [r, g, b, a] = pixelAt(composited, x, y);
        if (blend === 0) {
          expect([r, g, b, a]).toEqual([0, 0, 0, 0]);
        } else if (blend > 0 && blend < 255) {
          // Straight-alpha output must keep pure foreground RGB [255, 80, 10]
          // instead of multiplying RGB by blend/255 (which produced dark halos).
          expect([r, g, b]).toEqual([255, 80, 10]);
          expect(a).toBe(blend);
          checkedFeathered += 1;
        }
      }
    }
    expect(checkedFeathered).toBeGreaterThan(100);
  });

  it("keeps focused inpaint opaque when preserveOpaqueAlpha is true", () => {
    const source = makePng(128, 128, () => [30, 60, 90, 255]);
    const mask = makePng(128, 128, (x, y) =>
      x >= 32 && x < 96 && y >= 32 && y < 96 ? [255, 255, 255, 255] : [0, 0, 0, 0],
    );
    const input = prepareFocusedInpaintInput(
      PNG.sync.write(source),
      PNG.sync.write(mask),
      { x: 16, y: 16, width: 96, height: 96 },
    );
    const noisyPatch = PNG.sync.write(makePng(96, 96, () => [200, 180, 160, 210]));
    const passthrough = (buf: Buffer) => buf;
    const locked = PNG.sync.read(compositeFocusedPatch(noisyPatch, input, passthrough, true));
    expect(pixelAt(locked, 64, 64)).toEqual([200, 180, 160, 255]);
    const unlocked = PNG.sync.read(compositeFocusedPatch(noisyPatch, input, passthrough, false));
    expect(pixelAt(unlocked, 64, 64)).toEqual([200, 180, 160, 210]);
  });
});
