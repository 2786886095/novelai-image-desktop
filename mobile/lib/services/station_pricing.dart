import 'dart:convert';
import '../models/nai_models.dart';
import 'nai_api.dart';

/// The read-only station price route validates raster/encoding slots; prices
/// depend on their counts, not the user's pixels. Never call encode-vibe here.
Map<String, dynamic> stationPricePayload(
    GenerateParams params, GenerateExtras extras,
    {I2IParams? image}) {
  final p = params.normalized().effectiveEffort();
  validateNaiReferenceExtras(p, extras);
  const pixel =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4AWMAAQAABQABNtCI3QAAAABJRU5ErkJggg==';
  final refs = extras.preciseReferences, vibes = extras.vibeImages;
  return {
    'input': 'quote',
    'model': p.model,
    'action': image == null ? 'generate' : 'img2img',
    'parameters': {
      'width': p.width,
      'height': p.height,
      'steps': p.steps,
      'scale': p.cfgScale,
      'n_samples': 1,
      'sampler': p.sampler,
      if (!p.isV4Plus) ...{'sm': p.smea, 'sm_dyn': p.smea && p.smeaDyn},
      if (image != null) ...{
        'image': pixel,
        'strength': image.strength.clamp(0, 1),
        'noise': image.requestNoise,
        if (p.isV5 && image.upscaledEnhance) 'upscaled_enhance': true
      },
      if (refs.isNotEmpty) ...{
        'director_reference_images': [for (final _ in refs) pixel],
        'director_reference_strength_values': [
          for (final r in refs) r.strength.clamp(0, p.isV5 ? 5 : 1)
        ],
        'director_reference_secondary_strength_values': [
          for (final r in refs) p.isV5 ? 0 : 1 - r.fidelity.clamp(0, 1)
        ],
        'director_reference_information_extracted': [for (final _ in refs) 1],
        'director_reference_descriptions': [
          for (final r in refs)
            {
              'caption': {'base_caption': r.type, 'char_captions': []},
              'legacy_uc': false
            }
        ]
      },
      if (vibes.isNotEmpty) ...{
        'reference_image_multiple': [
          for (final _ in vibes) base64Encode(List.filled(100, 0))
        ],
        'reference_information_extracted_multiple': [
          for (final r in vibes) r.infoExtracted.clamp(0, 1)
        ],
        'reference_strength_multiple': [
          for (final r in vibes) r.strength.clamp(0, 1)
        ]
      }
    }
  };
}
