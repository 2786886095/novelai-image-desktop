import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as image_lib;
import 'package:novelai_mobile/images/image_processing.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/nai_api.dart';

int _pngColorType(Uint8List bytes) => bytes[25];

Uint8List _encodeRgba(
  int width,
  int height,
  (int, int, int, int) Function(int x, int y) fill,
) {
  final img = image_lib.Image(width: width, height: height, numChannels: 4);
  for (var y = 0; y < height; y++) {
    for (var x = 0; x < width; x++) {
      final (r, g, b, a) = fill(x, y);
      img.setPixelRgba(x, y, r, g, b, a);
    }
  }
  return Uint8List.fromList(image_lib.encodePng(img));
}

(int, int, int, int) _pixelAt(image_lib.Image img, int x, int y) {
  final p = img.getPixel(x, y);
  return (p.r.toInt(), p.g.toInt(), p.b.toInt(), p.a.toInt());
}

void main() {
  final api = NaiApi();
  final settings = AppSettings();

  group('V5 straight_alpha default & transparency prompt detection', () {
    test('defaults straight_alpha to true on V5 generate and inpainting even when Transparent BG is off', () async {
      final genPayload = await api.buildPayload(
        'unused',
        settings,
        GenerateParams(
          model: 'nai-diffusion-5-full',
          positivePrompt: '1girl',
          transparentBackground: false,
        ),
        123,
        GenerateExtras(),
      );
      final genParams = genPayload['parameters'] as Map<String, dynamic>;
      expect(genParams['straight_alpha'], isTrue);
      expect(genParams['tag_hint_transparent_background'], isFalse);

      final infillPayload = await api.buildPayload(
        'unused',
        settings,
        GenerateParams(
          model: 'nai-diffusion-5-full-inpainting',
          positivePrompt: 'transparent_background, 1girl',
          transparentBackground: false,
        ),
        123,
        GenerateExtras(),
      );
      final infillParams = infillPayload['parameters'] as Map<String, dynamic>;
      expect(infillParams['straight_alpha'], isTrue);
      expect(infillParams['tag_hint_transparent_background'], isFalse);
    });

    test('preserves straight_alpha=true alongside valid metadataReplay numeric fields', () async {
      final payload = await api.buildPayload(
        'unused',
        settings,
        GenerateParams(
          model: 'nai-diffusion-5-full',
          positivePrompt: '1girl',
          transparentBackground: false,
          metadataReplay: {
            'model': 'nai-diffusion-5-full',
            'parameters': {'skip_cfg_below_sigma': 0},
          },
        ),
        123,
        GenerateExtras(),
      );
      final p = payload['parameters'] as Map<String, dynamic>;
      expect(p['straight_alpha'], isTrue);
      expect(p['skip_cfg_below_sigma'], 0);
    });

    test('omits straight_alpha on non-V5 models', () async {
      final payload = await api.buildPayload(
        'unused',
        settings,
        GenerateParams(
          model: 'nai-diffusion-4-5-full',
          positivePrompt: '1girl',
        ),
        123,
        GenerateExtras(),
      );
      final p = payload['parameters'] as Map<String, dynamic>;
      expect(p.containsKey('straight_alpha'), isFalse);
      expect(p.containsKey('tag_hint_transparent_background'), isFalse);
    });

    test('detects transparency prompt tags across underscores, spaces, and punctuation', () {
      expect(promptRequestsTransparency(transparentBackground: true), isTrue);
      expect(
        promptRequestsTransparency(positivePrompt: 'transparent_background, 1girl'),
        isTrue,
      );
      expect(
        promptRequestsTransparency(positivePrompt: '1girl，2::transparent background::'),
        isTrue,
      );
      expect(promptRequestsTransparency(positivePrompt: 'sprite, has alpha'), isTrue);
      expect(promptRequestsTransparency(stylePrompt: 'alpha_transparency'), isTrue);
      expect(promptRequestsTransparency(positivePrompt: '1girl, white shirt'), isFalse);
    });

    test('sanitizes numeric weight closers so trailing digits (e.g. 0.5::reverse:1999::) do not explode V4/V5 weights', () async {
      expect(
        sanitizeNovelAiNumericWeightClosers(
          'transparent_background, 0.5::reverse:1999::, white shirt',
        ),
        'transparent_background, 0.5::reverse:1999 ::, white shirt',
      );
      expect(
        sanitizeNovelAiNumericWeightClosers('1.2::year 2026::, 1girl'),
        '1.2::year 2026 ::, 1girl',
      );
      expect(
        sanitizeNovelAiNumericWeightClosers('2::persona 5::, 0.8::school::'),
        '2::persona 5 ::, 0.8::school::',
      );
      expect(
        sanitizeNovelAiNumericWeightClosers('1.5::year 2026::2::art::'),
        '1.5::year 2026 ::2::art::',
      );
      // Preserves valid spaced closers and intentional chained/unclosed weights
      expect(
        sanitizeNovelAiNumericWeightClosers('0.5::reverse:1999 ::, white shirt'),
        '0.5::reverse:1999 ::, white shirt',
      );
      expect(
        sanitizeNovelAiNumericWeightClosers('1.5::cat, 0.8::dog::'),
        '1.5::cat, 0.8::dog::',
      );

      final payload = await api.buildPayload(
        'unused',
        settings,
        GenerateParams(
          model: 'nai-diffusion-5-full-inpainting',
          positivePrompt: '0.5::reverse:1999::, white shirt',
          negativePrompt: '1.2::year 2020::, bad hands',
          qualityPreset: 'none',
          qualityToggle: false,
          ucPreset: 3,
        ),
        123,
        GenerateExtras(
          charCaptions: [
            CharCaptionItem(
              prompt: '0.8::persona 5::, 1girl',
              negativePrompt: '1.5::c004::, hat',
            ),
          ],
        ),
      );
      expect(payload['input'], '0.5::reverse:1999 ::, white shirt');
      final p = payload['parameters'] as Map<String, dynamic>;
      expect(p['uc'], '1.2::year 2020 ::, bad hands');
      final v4Pos = p['v4_prompt'] as Map<String, dynamic>;
      final v4Neg = p['v4_negative_prompt'] as Map<String, dynamic>;
      expect(
        ((v4Pos['caption'] as Map)['char_captions'] as List).first['char_caption'],
        '0.8::persona 5 ::, 1girl',
      );
      expect(
        ((v4Neg['caption'] as Map)['char_captions'] as List).first['char_caption'],
        '1.5::c004 ::, hat',
      );
    });
  });

  group('V5 stealth-alpha scrubbing, RGB/RGBA upload encoding, and premultiplied compositing', () {
    test('scrubs stealth alpha (254->255) and encodes opaque images and binary masks as RGB PNG', () async {
      final stealthOpaque = _encodeRgba(
        256,
        256,
        (x, y) => (120, 160, 200, (x + y).isEven ? 254 : 255),
      );
      final mask = _encodeRgba(
        256,
        256,
        (x, y) => x >= 112 && x < 144 && y >= 112 && y < 144
            ? (255, 255, 255, 255)
            : (0, 0, 0, 0),
      );

      final prepared = prepareInpaintAssets(
        stealthOpaque,
        mask,
        targetWidth: 256,
        targetHeight: 256,
        allowTransparency: false,
      );
      final asyncPrepared = await prepareInpaintAssetsAsync(
        stealthOpaque,
        mask,
        targetWidth: 256,
        targetHeight: 256,
        allowTransparency: false,
      );
      expect(asyncPrepared.imageBytes, prepared.imageBytes);
      expect(asyncPrepared.maskBytes, prepared.maskBytes);
      expect(asyncPrepared.preserveOpaqueAlpha, isTrue);

      expect(_pngColorType(prepared.imageBytes), 2); // 3-channel RGB
      expect(_pngColorType(prepared.maskBytes), 2); // 3-channel RGB
      expect(prepared.preserveOpaqueAlpha, isTrue);

      final i2iUpload = await prepareSourceImageForUploadAsync(
        stealthOpaque,
        256,
        256,
        allowTransparency: false,
      );
      expect(_pngColorType(i2iUpload), 2);

      // Even if V5 returns semi-transparent noise (<255) inside the mask,
      // opaque base images stay alpha=255 when transparency was not requested.
      final noisyGenerated = _encodeRgba(256, 256, (_, __) => (200, 100, 50, 220));
      final composited = image_lib.decodePng(
        compositeInpaintResult(noisyGenerated, prepared),
      )!;
      expect(_pixelAt(composited, 128, 128).$4, 255);
      expect(_pixelAt(composited, 0, 0), (120, 160, 200, 255));
    });

    test('flattens transparent source onto white RGB when allowTransparency is false while keeping unmasked alpha', () {
      final transparentSource = _encodeRgba(
        256,
        256,
        (x, y) => x >= 104 && x < 152 && y >= 104 && y < 152
            ? (220, 140, 100, 255)
            : (0, 0, 0, 0),
      );
      final mask = _encodeRgba(
        256,
        256,
        (x, y) => x >= 112 && x < 144 && y >= 112 && y < 144
            ? (255, 255, 255, 255)
            : (0, 0, 0, 0),
      );

      final prepared = prepareInpaintAssets(
        transparentSource,
        mask,
        targetWidth: 256,
        targetHeight: 256,
        allowTransparency: false,
      );
      expect(_pngColorType(prepared.imageBytes), 2); // Flattened RGB
      final decodedUpload = image_lib.decodePng(prepared.imageBytes)!;
      expect(_pixelAt(decodedUpload, 0, 0), (255, 255, 255, 255));
      expect(_pixelAt(decodedUpload, 128, 128), (220, 140, 100, 255));

      final generated = _encodeRgba(256, 256, (_, __) => (80, 180, 240, 255));
      final composited = image_lib.decodePng(
        compositeInpaintResult(generated, prepared),
      )!;
      expect(_pixelAt(composited, 0, 0), (0, 0, 0, 0));
      expect(_pixelAt(composited, 128, 128), (80, 180, 240, 255));
    });

    test('keeps RGBA for V5 transparent upload and bleeds opaque RGB past premultiplied low-alpha rims', () {
      final transparentSource = _encodeRgba(
        128,
        128,
        (x, y) {
          if (x >= 48 && x < 80 && y >= 48 && y < 80) {
            return (220, 140, 100, 255);
          }
          if (x == 47 && y >= 48 && y < 80) return (0, 0, 0, 1);
          return (0, 0, 0, 0);
        },
      );
      final mask = _encodeRgba(
        128,
        128,
        (x, y) => x >= 48 && x < 80 && y >= 48 && y < 80
            ? (255, 255, 255, 255)
            : (0, 0, 0, 0),
      );

      final prepared = prepareInpaintAssets(
        transparentSource,
        mask,
        targetWidth: 128,
        targetHeight: 128,
        allowTransparency: true,
      );
      expect(_pngColorType(prepared.imageBytes), 6); // RGBA preserved
      expect(_pngColorType(prepared.maskBytes), 2); // Mask stays RGB

      final decodedUpload = image_lib.decodePng(prepared.imageBytes)!;
      expect(_pixelAt(decodedUpload, 47, 64), (0, 0, 0, 1));
      expect(_pixelAt(decodedUpload, 46, 64), (220, 140, 100, 0));
      expect(_pixelAt(decodedUpload, 0, 0), (255, 255, 255, 0));
      expect(_pixelAt(decodedUpload, 64, 64), (220, 140, 100, 255));
    });

    test('composites feathered boundaries over transparent pixels in premultiplied alpha with zero dark halo', () async {
      final transparentSource = _encodeRgba(256, 256, (_, __) => (0, 0, 0, 0));
      final mask = _encodeRgba(
        256,
        256,
        (x, y) => x >= 112 && x < 144 && y >= 112 && y < 144
            ? (255, 255, 255, 255)
            : (0, 0, 0, 0),
      );
      final prepared = prepareInpaintAssets(
        transparentSource,
        mask,
        targetWidth: 256,
        targetHeight: 256,
        allowTransparency: true,
      );
      final generated = _encodeRgba(256, 256, (_, __) => (255, 80, 10, 255));
      final syncBytes = compositeInpaintResult(generated, prepared);
      final asyncBytes = await compositeInpaintResultAsync(generated, prepared);
      expect(asyncBytes, syncBytes);

      final composited = image_lib.decodePng(syncBytes)!;
      var checkedFeathered = 0;
      for (var y = 0; y < 256; y++) {
        for (var x = 0; x < 256; x++) {
          final blend = prepared.blendAlpha[y * 256 + x];
          final (r, g, b, a) = _pixelAt(composited, x, y);
          if (blend == 0) {
            expect((r, g, b, a), (0, 0, 0, 0));
          } else if (blend > 0 && blend < 255) {
            expect((r, g, b), (255, 80, 10));
            expect(a, blend);
            checkedFeathered++;
          }
        }
      }
      expect(checkedFeathered, greaterThan(100));
    });
  });
}
