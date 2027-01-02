library;

import 'automatic_comparison.dart';
import 'custom_size_preset.dart';
export 'custom_size_preset.dart';
import 'dart:convert';
import 'package:crypto/crypto.dart';
import '../prompts/prompt_skill_legacy_fingerprints.dart';
import '../prompts/negative_prompt_library.dart';
import 'ui_typography.dart';
import '../prompts/translation.dart';

import '../agent/model_selections.dart';
import 'dart:math' as math;
import 'completion_sound.dart';

import '../agent/agent_models.dart';
import '../agent/agent_context.dart';
import '../agent/agent_provider_catalog.dart';
import '../prompts/ig5_image_prompts.dart';
import '../i18n/app_locales.dart';

class NaiOption {
  final String label;
  final String value;
  const NaiOption(this.label, this.value);
}

const appName = 'Langbai NovelAI Studio';
const appVersion = '3.5.3';

const naiModels = <NaiOption>[
  NaiOption(
      'NAI Diffusion V5 Full (Latest full model)', 'nai-diffusion-5-full'),
  NaiOption('NAI Diffusion V5 Curated (Latest curated model)',
      'nai-diffusion-5-curated'),
  NaiOption('NAI Diffusion 4.5 Full (Full model)', 'nai-diffusion-4-5-full'),
  NaiOption(
      'NAI Diffusion 4.5 Curated (Curated model)', 'nai-diffusion-4-5-curated'),
  NaiOption('NAI Diffusion 4 Full (Full model)', 'nai-diffusion-4-full'),
  NaiOption(
      'NAI Diffusion 4 Curated (Curated model)', 'nai-diffusion-4-curated'),
  NaiOption('NAI Diffusion 3 (legacy general model)', 'nai-diffusion-3'),
  NaiOption('NAI Diffusion Furry 3', 'nai-diffusion-furry-3'),
];

const naiInpaintModels = <NaiOption>[
  NaiOption('NAI Diffusion V5 Full Inpaint (Recommended)',
      'nai-diffusion-5-full-inpainting'),
  NaiOption(
      'NAI Diffusion V5 Curated Inpaint', 'nai-diffusion-5-curated-inpainting'),
  NaiOption('NAI Diffusion 4.5 Full Inpaint (Recommended)',
      'nai-diffusion-4-5-full-inpainting'),
  NaiOption('NAI Diffusion 4.5 Curated Inpaint',
      'nai-diffusion-4-5-curated-inpainting'),
  NaiOption(
      'NAI Diffusion 4 Curated Inpaint', 'nai-diffusion-4-curated-inpainting'),
  NaiOption('NAI Diffusion 4 Full Inpaint', 'nai-diffusion-4-full-inpainting'),
  NaiOption('NAI Diffusion 3 Inpaint', 'nai-diffusion-3-inpainting'),
];

const naiNoiseSchedules = <NaiOption>[
  NaiOption('Native', 'native'),
  NaiOption('Karras (common)', 'karras'),
  NaiOption('Exponential', 'exponential'),
];

const naiSamplers = <NaiOption>[
  NaiOption('Euler Ancestral (Recommended)', 'k_euler_ancestral'),
  NaiOption('Euler', 'k_euler'),
  NaiOption('DPM++ 2M', 'k_dpmpp_2m'),
  NaiOption('DPM++ 2M SDE', 'k_dpmpp_2m_sde'),
  NaiOption('DPM++ SDE', 'k_dpmpp_sde'),
  NaiOption('DPM++ 2S Ancestral', 'k_dpmpp_2s_ancestral'),
  NaiOption('DDIM', 'ddim_v3'),
];

const ucPresets = <NaiOption>[
  NaiOption('Heavy (strong negative)', '0'),
  NaiOption('Light (light negative)', '1'),
  NaiOption('Human Focus', '2'),
  NaiOption('None', '3'),
];

const directorTools = <NaiOption>[
  NaiOption('Remove background', 'bg-removal'),
  NaiOption('Extract lineart', 'lineart'),
  NaiOption('Sketch', 'sketch'),
  NaiOption('Colorize', 'colorize'),
  NaiOption('Emotion transfer', 'emotion'),
  NaiOption('Declutter', 'declutter'),
];

const emotionOptions = <NaiOption>[
  NaiOption('Neutral', 'neutral'),
  NaiOption('Happy', 'happy'),
  NaiOption('Sad', 'sad'),
  NaiOption('Angry', 'angry'),
  NaiOption('Surprised', 'surprised'),
  NaiOption('Scared', 'scared'),
  NaiOption('Disgusted', 'disgusted'),
  NaiOption('Amazed', 'amazed'),
];

class SizePreset {
  final String label;
  final int width;
  final int height;
  const SizePreset(this.label, this.width, this.height);
}

const sizePresets = <SizePreset>[
  SizePreset('Square 1024×1024', 1024, 1024),
  SizePreset('Landscape 1216×832', 1216, 832),
  SizePreset('Portrait 832×1216', 832, 1216),
  SizePreset('Portrait 1024×1536', 1024, 1536),
  SizePreset('Landscape 1536×1024', 1536, 1024),
  SizePreset('Large square 1472×1472', 1472, 1472),
  SizePreset('Wallpaper portrait 1088×1920', 1088, 1920),
  SizePreset('Wallpaper landscape 1920×1088', 1920, 1088),
  SizePreset('Small portrait 512×768', 512, 768),
  SizePreset('Small landscape 768×512', 768, 512),
  SizePreset('Small square 640×640', 640, 640),
  // Match desktop's normal pixel tier, on NovelAI's 64px dimension lattice.
  // Approximate aspect ratios always display the actual generated dimensions.
  SizePreset('1:2 704×1408', 704, 1408),
  SizePreset('2:1 1408×704', 1408, 704),
  SizePreset('1:3 576×1728', 576, 1728),
  SizePreset('3:1 1728×576', 1728, 576),
  SizePreset('21:9 1472×640', 1472, 640),
  SizePreset('9:21 640×1472', 640, 1472),
];

class GenerateParams {
  String model;
  String stylePrompt;
  String positivePrompt;
  String negativePrompt;
  int width;
  int height;
  int steps;
  double cfgScale;
  double cfgRescale;
  String sampler;
  String noiseSchedule;
  int seed;
  String seedMode;
  int ucPreset;
  String effort;
  bool autoAppendQuotedText;
  String qualityPreset;
  bool qualityToggle;
  bool transparentBackground;
  bool smea;
  bool smeaDyn;
  bool variety;
  String fileNamePrefix;
  /// Version-bound hidden sampling values read from an original NovelAI image
  /// (same shape as desktop `metadataReplay`). Never arbitrary Comment JSON.
  Map<String, dynamic>? metadataReplay;

  GenerateParams({
    this.model = 'nai-diffusion-5-full',
    this.stylePrompt = '',
    this.positivePrompt = '',
    this.negativePrompt = '',
    this.width = 832,
    this.height = 1216,
    this.steps = 28,
    this.cfgScale = 6,
    this.cfgRescale = 0,
    this.sampler = 'k_euler_ancestral',
    this.noiseSchedule = 'karras',
    this.seed = 0,
    this.seedMode = 'random',
    this.ucPreset = 2,
    this.effort = 'high',
    this.autoAppendQuotedText = true,
    this.qualityPreset = 'standard',
    this.qualityToggle = true,
    this.transparentBackground = false,
    this.smea = false,
    this.smeaDyn = false,
    this.variety = false,
    this.fileNamePrefix = '',
    this.metadataReplay,
  });

  bool get supportsMediumEffort => model.replaceFirst(RegExp(r'-inpainting$'), '').replaceFirst(RegExp(r'-medium$'), '') == 'nai-diffusion-5-full';
  bool get isMediumEffort => supportsMediumEffort && (effort == 'medium' || model.contains('-medium'));
  GenerateParams effectiveEffort() {
    final result = GenerateParams.fromJson(toJson());
    if (isMediumEffort) {
      result.model = 'nai-diffusion-5-full-medium${model.endsWith('-inpainting') ? '-inpainting' : ''}';
      result.steps = 14; result.sampler = 'k_euler_ancestral';
      result.cfgRescale = 0; result.ucPreset = 0; result.negativePrompt = '';
    } else { result.model = model; }
    return result;
  }

  bool get isV5 => model.startsWith('nai-diffusion-5');
  bool get isV4Plus =>
      model.startsWith('nai-diffusion-4') ||
      model.startsWith('nai-diffusion-5');
  bool get isV45 => model.startsWith('nai-diffusion-4-5');
  bool get supportsPreciseReference => isV45 || (isV5 && !isMediumEffort && !model.endsWith('-inpainting'));
  String get v45VibeModel => model.contains('curated')
      ? 'nai-diffusion-4-5-curated'
      : 'nai-diffusion-4-5-full';
  bool get supportsVibeTransfer => !isV5;
  bool get supportsNoiseScheduleControl => !isV5;
  bool get supportsVariety => !isV5;
  int get maxCharacterPrompts => isV5
      ? 32
      : isV4Plus
          ? 6
          : 0;

  Map<String, dynamic> toJson() => {
        'model': model,
        'stylePrompt': stylePrompt,
        'positivePrompt': positivePrompt,
        'negativePrompt': negativePrompt,
        'width': width,
        'height': height,
        'steps': steps,
        'cfgScale': cfgScale,
        'cfgRescale': cfgRescale,
        'sampler': sampler,
        'noiseSchedule': noiseSchedule,
        'seed': seed,
        'seedMode': seedMode,
        'ucPreset': ucPreset,
        'effort': effort,
        'autoAppendQuotedText': autoAppendQuotedText,
        'qualityPreset': qualityPreset,
        'qualityToggle': qualityToggle,
        'transparentBackground': transparentBackground,
        'smea': smea,
        'smeaDyn': smeaDyn,
        'variety': variety,
        'fileNamePrefix': fileNamePrefix,
        if (metadataReplay != null) 'metadataReplay': metadataReplay,
      };

  factory GenerateParams.fromJson(Map<String, dynamic> j) => GenerateParams(
        model: _stringValue(j['model'], 'nai-diffusion-5-full'),
        effort: j['effort'] == 'medium' || _stringValue(j['model'], '').contains('-medium') ? 'medium' : 'high',
        stylePrompt: _stringValue(j['stylePrompt'], ''),
        positivePrompt: _stringValue(j['positivePrompt'], ''),
        negativePrompt: _stringValue(j['negativePrompt'], ''),
        width: _intValue(j['width'], 832),
        height: _intValue(j['height'], 1216),
        steps: _intValue(j['steps'], 28),
        cfgScale: _doubleValue(j['cfgScale'], 6),
        cfgRescale: _doubleValue(j['cfgRescale'], 0),
        sampler: _stringValue(j['sampler'], 'k_euler_ancestral'),
        noiseSchedule: _stringValue(j['noiseSchedule'], 'karras'),
        seed: _intValue(j['seed'], 0),
        seedMode: _stringValue(j['seedMode'], 'random'),
        ucPreset: _intValue(j['ucPreset'], 2),
        autoAppendQuotedText: j['autoAppendQuotedText'] != false,
        qualityPreset: _qualityPresetValue(
          j['qualityPreset'],
          _boolValue(j['qualityToggle'], true) ? 'standard' : 'none',
        ),
        qualityToggle: _qualityPresetValue(
              j['qualityPreset'],
              _boolValue(j['qualityToggle'], true) ? 'standard' : 'none',
            ) !=
            'none',
        transparentBackground: _boolValue(j['transparentBackground'], false),
        smea: _boolValue(j['smea'], false),
        smeaDyn: _boolValue(j['smeaDyn'], false),
        variety: _boolValue(j['variety'], false),
        fileNamePrefix: _stringValue(j['fileNamePrefix'], ''),
        metadataReplay: normalizeMetadataReplay(j['metadataReplay']),
      ).normalized();

  /// Repairs values restored from older releases, imported metadata, or saved
  /// projects before they reach NovelAI. Persisted JSON previously bypassed the
  /// UI constraints and could keep a bad request alive until all app data was
  /// cleared.
  GenerateParams normalized({bool allowInpaintModel = false}) {
    final supportedModels = {
      ...naiModels.map((option) => option.value),
      if (allowInpaintModel) ...naiInpaintModels.map((option) => option.value),
    };
    final supportedSamplers = naiSamplers.map((option) => option.value).toSet();
    final supportedSchedules =
        naiNoiseSchedules.map((option) => option.value).toSet();
    final baseModel = model.replaceFirst(RegExp(r'-medium(?=-inpainting$|$)'), '');
    final normalizedModel =
        supportedModels.contains(baseModel) ? baseModel : 'nai-diffusion-5-full';
    final normalizedQualityPreset = qualityPreset == 'none'
        ? 'none'
        : qualityPreset == 'light' &&
                normalizedModel.startsWith('nai-diffusion-5')
            ? 'light'
            : 'standard';
    final dimensions = fitNaiImageSize(
      width,
      height,
      fallbackWidth: 832,
      fallbackHeight: 1216,
    );
    return GenerateParams(
      model: normalizedModel,
      effort: effort == 'medium' || model.contains('-medium') ? 'medium' : 'high',
      stylePrompt: stylePrompt,
      positivePrompt: positivePrompt,
      negativePrompt: negativePrompt,
      width: dimensions.$1,
      height: dimensions.$2,
      steps: steps.clamp(1, 50).toInt(),
      cfgScale: _finiteClamp(cfgScale, 0, 10, 6),
      cfgRescale: _finiteClamp(cfgRescale, 0, 1, 0),
      sampler:
          supportedSamplers.contains(sampler) ? sampler : 'k_euler_ancestral',
      noiseSchedule:
          supportedSchedules.contains(noiseSchedule) ? noiseSchedule : 'karras',
      seed: seed.clamp(0, 0xffffffff).toInt(),
      seedMode: seedMode == 'fixed' ? 'fixed' : 'random',
      ucPreset: ucPreset.clamp(0, 3).toInt(),
      autoAppendQuotedText: autoAppendQuotedText,
      qualityPreset: normalizedQualityPreset,
      qualityToggle: normalizedQualityPreset != 'none',
      transparentBackground: normalizedModel.startsWith('nai-diffusion-5') &&
          transparentBackground,
      smea: smea,
      smeaDyn: smea && smeaDyn,
      variety: variety,
      fileNamePrefix: fileNamePrefix,
      metadataReplay: normalizeMetadataReplay(metadataReplay),
    );
  }

  GenerateParams copy() => GenerateParams.fromJson(toJson());

  /// Hidden values replayed only for the exact original model at full effort.
  Map<String, dynamic> get replayParameters {
    final replay = normalizeMetadataReplay(metadataReplay);
    if (replay == null || isMediumEffort || replay['model'] != model) return const {};
    return Map<String, dynamic>.from(replay['parameters'] as Map);
  }
}

/// Narrow, version-bound replay of NovelAI hidden sampling values. Mobile
/// replays only `skip_cfg_below_sigma` (0 is a real value and is kept); values
/// outside the desktop-validated range are dropped instead of being clamped.
const _metadataReplayNumberFields = <String, (double, double)>{
  'skip_cfg_below_sigma': (0, 1000),
};

Map<String, dynamic>? normalizeMetadataReplay(Object? value) {
  if (value is! Map) return null;
  final model = value['model'];
  if (model is! String || !RegExp(r'^nai-diffusion-[a-z0-9-]{1,40}$').hasMatch(model)) return null;
  final source = value['parameters'];
  final parameters = <String, num>{};
  if (source is Map) {
    for (final entry in _metadataReplayNumberFields.entries) {
      final raw = source[entry.key];
      if (raw is num && raw.isFinite && raw >= entry.value.$1 && raw <= entry.value.$2) {
        parameters[entry.key] = raw;
      }
    }
  }
  return {'model': model, 'parameters': parameters};
}

String _stringValue(Object? value, String fallback) =>
    value is String ? value : fallback;

int _intValue(Object? value, int fallback) {
  if (value is num && value.isFinite) return value.round();
  return int.tryParse(value?.toString() ?? '') ?? fallback;
}

double _doubleValue(Object? value, double fallback) {
  final parsed = value is num
      ? value.toDouble()
      : double.tryParse(value?.toString() ?? '');
  return parsed != null && parsed.isFinite ? parsed : fallback;
}

bool _boolValue(Object? value, bool fallback) =>
    value is bool ? value : fallback;

String _qualityPresetValue(Object? value, String fallback) =>
    value == 'standard' || value == 'light' || value == 'none'
        ? value.toString()
        : fallback;

const naiDimensionStep = 64;
const naiMinDimension = 64;
const naiMaxPixelArea = 3145728;
const naiMaxDimension = naiMaxPixelArea ~/ naiMinDimension;

int snapNaiDimension(int value, [int fallback = 1024]) {
  final source = value > 0 ? value : (fallback > 0 ? fallback : 1024);
  return ((source / naiDimensionStep).round() * naiDimensionStep)
      .clamp(naiMinDimension, naiMaxDimension)
      .toInt();
}

int maxNaiDimensionFor(int pairedDimension) {
  final paired = snapNaiDimension(pairedDimension, naiMinDimension);
  return math.max(
    naiMinDimension,
    (naiMaxPixelArea ~/ paired ~/ naiDimensionStep) * naiDimensionStep,
  );
}

int snapNaiDimensionWithinArea(
  int value,
  int pairedDimension, [
  int fallback = 1024,
]) {
  return math.min(
    snapNaiDimension(value, fallback),
    maxNaiDimensionFor(pairedDimension),
  );
}

(int, int) fitNaiImageSize(
  int width,
  int height, {
  int fallbackWidth = 832,
  int fallbackHeight = 1216,
}) {
  final snappedWidth = snapNaiDimension(width, fallbackWidth);
  final snappedHeight = snapNaiDimension(height, fallbackHeight);
  if (snappedWidth * snappedHeight <= naiMaxPixelArea) {
    return (snappedWidth, snappedHeight);
  }
  final scale = math.sqrt(
    naiMaxPixelArea / (snappedWidth * snappedHeight),
  );
  return (
    math.max(
      naiMinDimension,
      (snappedWidth * scale / naiDimensionStep).floor() * naiDimensionStep,
    ),
    math.max(
      naiMinDimension,
      (snappedHeight * scale / naiDimensionStep).floor() * naiDimensionStep,
    ),
  );
}

(int, int) adaptiveNaiImageSize(
  int width,
  int height, {
  int fallbackWidth = 832,
  int fallbackHeight = 1216,
}) =>
    fitNaiImageSize(
      width,
      height,
      fallbackWidth: fallbackWidth,
      fallbackHeight: fallbackHeight,
    );

({int width, int height, bool exceedsLimit}) resolveNaiEnhanceOutputSize(
  int width,
  int height,
  int scale, {
  int fallbackWidth = 832,
  int fallbackHeight = 1216,
}) {
  final safeScale = math.max(1, scale);
  final outputWidth = snapNaiDimension(width * safeScale, fallbackWidth);
  final outputHeight = snapNaiDimension(height * safeScale, fallbackHeight);
  return (
    width: outputWidth,
    height: outputHeight,
    exceedsLimit: outputWidth * outputHeight > naiMaxPixelArea,
  );
}

double _finiteClamp(
    double value, double minimum, double maximum, double fallback) {
  if (!value.isFinite) return fallback;
  return value.clamp(minimum, maximum).toDouble();
}

List<Map<String, dynamic>> normalizeCharacterPromptPresets(dynamic raw) {
  if (raw is! List) return [];
  final seen = <String>{};
  final result = <Map<String, dynamic>>[];
  for (final p in raw.whereType<Map>()) {
    final id = p['id'];
    if (id is! String ||
        id.isEmpty ||
        seen.contains(id) ||
        p['name'] is! String ||
        p['captions'] is! List) continue;
    seen.add(id);
    result.add({
      'id': id,
      'name': p['name'],
      'createdAt': p['createdAt'] is String ? p['createdAt'] : '',
      'captions': (p['captions'] as List)
          .whereType<Map>()
          .take(32)
          .map((c) =>
              CharCaptionItem.fromJson(Map<String, dynamic>.from(c)).toJson())
          .toList()
    });
  }
  return result;
}

class CharCaptionItem {
  static double _coordinate(dynamic value) =>
      value is num && value.isFinite ? value.clamp(0, 1).toDouble() : 0.5;
  bool enabled;
  String name;
  String prompt;
  String negativePrompt;
  bool useCoords;
  double x;
  double y;
  CharCaptionItem(
      {this.enabled = true,
       this.name = '',
      this.prompt = '',
      this.negativePrompt = '',
      this.useCoords = false,
      this.x = 0.5,
      this.y = 0.5});

  Map<String, dynamic> toJson() => {
        'enabled': enabled,
        if(name.trim().isNotEmpty) 'name': name.trim().substring(0,name.trim().length.clamp(0,64)),
        'prompt': prompt,
        'negativePrompt': negativePrompt,
        'useCoords': useCoords,
        'x': x,
        'y': y
      };
  factory CharCaptionItem.fromJson(Map<String, dynamic> j) => CharCaptionItem(
        enabled: j['enabled'] != false,
        name: j['name'] is String ? (j['name'] as String).trim().substring(0,(j['name'] as String).trim().length.clamp(0,64)) : '',
        prompt: j['prompt'] is String ? j['prompt'] : '',
        negativePrompt:
            j['negativePrompt'] is String ? j['negativePrompt'] : '',
        useCoords: j['useCoords'] == true,
        x: _coordinate(j['x']),
        y: _coordinate(j['y']),
      );
}

class VibeEncoding {
  final String model;
  final double infoExtracted;
  final String encoding;
  const VibeEncoding(
      {required this.model,
      required this.infoExtracted,
      required this.encoding});
  Map<String, dynamic> toJson() =>
      {'model': model, 'infoExtracted': infoExtracted, 'encoding': encoding};
  factory VibeEncoding.fromJson(Map<String, dynamic> json) => VibeEncoding(
      model: json['model'] as String,
      infoExtracted: (json['infoExtracted'] as num).toDouble(),
      encoding: json['encoding'] as String);
}

class VibeTransferItem {
  final List<VibeEncoding> encodings;
  final String name;
  String? matchingEncoding(String model) {
    for (final e in encodings) {
      if (e.model == model && (e.infoExtracted - infoExtracted).abs() < 1e-8) {
        return e.encoding;
      }
    }
    return null;
  }

  void validateModel(String model) {
    if (base64.isEmpty && matchingEncoding(model) == null) {
      throw StateError(
          'Vibe encoding has no original image. Select its model and extraction value: ${encodings.map((e) => '${e.model} (${e.infoExtracted})').join(', ')}');
    }
  }

  final String base64;
  final double infoExtracted;
  final double strength;
  final String sourcePath;
  const VibeTransferItem({
    required this.base64,
    this.infoExtracted = 1,
    this.strength = 1,
    this.sourcePath = '',
    this.encodings = const [],
    this.name = '',
  });
  Map<String, dynamic> toJson() => {
        'base64': base64,
        'infoExtracted': infoExtracted,
        'strength': strength,
        'sourcePath': sourcePath,
        'name': name,
        'encodings': encodings.map((e) => e.toJson()).toList(),
      };
  VibeTransferItem copyWith({double? infoExtracted, double? strength}) =>
      VibeTransferItem(
        base64: base64,
        infoExtracted: infoExtracted ?? this.infoExtracted,
        strength: strength ?? this.strength,
        sourcePath: sourcePath,
        encodings: encodings,
        name: name,
      );

  factory VibeTransferItem.fromJson(Map<String, dynamic> json) =>
      VibeTransferItem(
        base64: json['base64']?.toString() ?? '',
        infoExtracted: (json['infoExtracted'] as num?)?.toDouble() ?? 1,
        strength: (json['strength'] as num?)?.toDouble() ?? 1,
        sourcePath: json['sourcePath']?.toString() ?? '',
        name: json['name']?.toString() ?? '',
        encodings: (json['encodings'] as List? ?? [])
            .map((e) => VibeEncoding.fromJson(Map<String, dynamic>.from(e)))
            .toList(),
      );
}

class PreciseReferenceItem {
  final String base64;
  final String type;
  final double strength;
  final double fidelity;
  final double informationExtracted;
  final String sourcePath;
  final int width;
  final int height;

  const PreciseReferenceItem({
    required this.base64,
    // Default to character-only: "character&style" copies the reference's
    // rendering style (a prime cause of unwanted texture/halftone bleed when
    // the art style is meant to come from the prompt's artist tags instead).
    // Matches desktop's src/App.tsx handlePreciseFile default.
    this.type = 'character',
    this.strength = 1,
    this.fidelity = 1,
    this.informationExtracted = 1,
    this.sourcePath = '',
    this.width = 0,
    this.height = 0,
  });

  Map<String, dynamic> toJson() => {
        'base64': base64,
        'type': type,
        'strength': strength,
        'fidelity': fidelity,
        'informationExtracted': informationExtracted,
        'sourcePath': sourcePath,
        'width': width,
        'height': height,
      };

  PreciseReferenceItem copyWith({
    String? type,
    double? strength,
    double? fidelity,
    double? informationExtracted,
  }) =>
      PreciseReferenceItem(
        base64: base64,
        type: type ?? this.type,
        strength: strength ?? this.strength,
        fidelity: fidelity ?? this.fidelity,
        informationExtracted: informationExtracted ?? this.informationExtracted,
        sourcePath: sourcePath,
        width: width,
        height: height,
      );

  factory PreciseReferenceItem.fromJson(Map<String, dynamic> json) =>
      PreciseReferenceItem(
        base64: json['base64']?.toString() ?? '',
        type: json['type']?.toString() ?? 'character',
        strength: (json['strength'] as num?)?.toDouble() ?? 1,
        fidelity: (json['fidelity'] as num?)?.toDouble() ?? 1,
        informationExtracted:
            (json['informationExtracted'] as num?)?.toDouble() ?? 1,
        sourcePath: json['sourcePath']?.toString() ?? '',
        width: (json['width'] as num?)?.toInt() ?? 0,
        height: (json['height'] as num?)?.toInt() ?? 0,
      );
}

class GenerateExtras {
  List<VibeTransferItem> vibeImages;
  List<CharCaptionItem> charCaptions;
  List<PreciseReferenceItem> preciseReferences;
  GenerateExtras({
    List<VibeTransferItem>? vibeImages,
    List<CharCaptionItem>? charCaptions,
    List<PreciseReferenceItem>? preciseReferences,
  })  : vibeImages = vibeImages ?? [],
        charCaptions = charCaptions ?? [],
        preciseReferences = preciseReferences ?? [];

  Map<String, dynamic> toJson() => {
        'vibeImages': vibeImages.map((e) => e.toJson()).toList(),
        'charCaptions': charCaptions.map((e) => e.toJson()).toList(),
        'preciseReferences': preciseReferences.map((e) => e.toJson()).toList(),
      };

  GenerateExtras copy() => GenerateExtras(
        vibeImages: vibeImages
            .map((item) => VibeTransferItem(
                  base64: item.base64,
                  infoExtracted: item.infoExtracted,
                  strength: item.strength,
                  encodings: List.of(item.encodings),
                  name: item.name,
                  sourcePath: item.sourcePath,
                ))
            .toList(),
        charCaptions: charCaptions
            .map((item) => CharCaptionItem(
                  enabled: item.enabled,
                  name: item.name,
                  prompt: item.prompt,
                  negativePrompt: item.negativePrompt,
                  useCoords: item.useCoords,
                  x: item.x,
                  y: item.y,
                ))
            .toList(),
        preciseReferences: preciseReferences
            .map((item) => PreciseReferenceItem(
                  base64: item.base64,
                  type: item.type,
                  strength: item.strength,
                  fidelity: item.fidelity,
                  informationExtracted: item.informationExtracted,
                  sourcePath: item.sourcePath,
                  width: item.width,
                  height: item.height,
                ))
            .toList(),
      );
}

class GenerationQueueJob {
  final String id;
  final GenerateParams params;
  final GenerateExtras extras;
  int quotedAnlas;
  bool quotePending;
  final String historyGroupId;
  final DateTime addedAt;

  GenerationQueueJob({
    required this.id,
    required this.params,
    required this.extras,
    required this.quotedAnlas,
    this.quotePending = false,
    this.historyGroupId = '',
    required this.addedAt,
  });

  String get label {
    final value = params.positivePrompt.trim();
    return value.isEmpty
        ? '(no prompt)'
        : value.substring(0, value.length > 60 ? 60 : value.length);
  }
}

class GenerationQueueProgress {
  final int done;
  final int failed;
  final int total;

  const GenerationQueueProgress({
    this.done = 0,
    this.failed = 0,
    this.total = 0,
  });

  GenerationQueueProgress copyWith({int? done, int? failed, int? total}) =>
      GenerationQueueProgress(
        done: done ?? this.done,
        failed: failed ?? this.failed,
        total: total ?? this.total,
      );
}

const naiEnhancePresets = <({double strength, double noise})>[
  (strength: 0.2, noise: 0),
  (strength: 0.4, noise: 0),
  (strength: 0.5, noise: 0),
  (strength: 0.6, noise: 0),
  (strength: 0.7, noise: 0.1),
];

class I2IParams {
  final int? enhanceMagnitude;
  double get requestNoise => enhanceMagnitude == null ? 0 : naiEnhancePresets[enhanceMagnitude! - 1].noise;

  I2IParams.enhance(int magnitude, {required this.upscaledEnhance, required this.extraNoiseSeed})
      : enhanceMagnitude = magnitude,
        strength = naiEnhancePresets[magnitude - 1].strength,
        noise = naiEnhancePresets[magnitude - 1].noise;
  I2IParams._({
    required this.enhanceMagnitude,
    required this.upscaledEnhance,
    required this.strength,
    required this.noise,
    required this.extraNoiseSeed,
  });
  bool upscaledEnhance;
  double strength;
  double noise;
  int extraNoiseSeed;
  I2IParams(
      {this.upscaledEnhance = false,
      this.strength = 0.7,
      this.noise = 0,
      this.extraNoiseSeed = 0}) : enhanceMagnitude = null;

  I2IParams copy() => I2IParams._(
        enhanceMagnitude: enhanceMagnitude,
        upscaledEnhance: upscaledEnhance,
        strength: strength,
        noise: noise,
        extraNoiseSeed: extraNoiseSeed,
      );
}

class AugmentOptions {
  double defry;
  String colorizePrompt;
  String emotion;
  double emotionLevel;
  AugmentOptions(
      {this.defry = 0,
      this.colorizePrompt = '',
      this.emotion = 'happy',
      this.emotionLevel = 0});
}

class WorkingImage {
  final String filePath;
  final int width;
  final int height;
  const WorkingImage({required this.filePath, this.width = 0, this.height = 0});
}

class AccountSummary {
  final bool hasToken;
  final String? tierName;
  final int? tierLevel;
  final int? anlasBalance;
  final String? expiresAt;
  final bool? hasActiveSubscription;
  final OpusGenerationUsage? opusUsage;
  final int? opusUsageUpdatedAt;
  final bool stale;
  const AccountSummary({
    this.hasToken = false,
    this.tierName,
    this.tierLevel,
    this.anlasBalance,
    this.expiresAt,
    this.hasActiveSubscription,
    this.opusUsage,
    this.opusUsageUpdatedAt,
    this.stale = false,
  });

  AccountSummary copyWith({bool? stale}) => AccountSummary(
        hasToken: hasToken,
        tierName: tierName,
        tierLevel: tierLevel,
        anlasBalance: anlasBalance,
        expiresAt: expiresAt,
        hasActiveSubscription: hasActiveSubscription,
        opusUsage: opusUsage,
        opusUsageUpdatedAt: opusUsageUpdatedAt,
        stale: stale ?? this.stale,
      );
}

class OpusGenerationUsage {
  final double percent;
  final bool isNegative;
  final double timeUntilNextPercent;
  const OpusGenerationUsage({
    required this.percent,
    required this.isNegative,
    required this.timeUntilNextPercent,
  });
}

class TokenStatus {
  final bool valid;
  final String message;
  final AccountSummary? account;
  const TokenStatus({required this.valid, required this.message, this.account});
}

class HistoryGroup {
  final String id;
  final String name;
  final String createdAt;
  const HistoryGroup(
      {required this.id, required this.name, required this.createdAt});

  Map<String, dynamic> toJson() =>
      {'id': id, 'name': name, 'createdAt': createdAt};
  factory HistoryGroup.fromJson(Map<String, dynamic> j) => HistoryGroup(
      id: j['id'], name: j['name'] ?? '', createdAt: j['createdAt'] ?? '');
}

class HistoryItem {
  final String id;
  final String filePath;
  final String date;
  final String createdAt;
  final int seed;
  final String model;
  final int width;
  final int height;
  final String prompt;
  final String feature;
  final String? groupId;
  final Map<String, dynamic> params;

  HistoryItem({
    required this.id,
    required this.filePath,
    required this.date,
    required this.createdAt,
    required this.seed,
    required this.model,
    required this.width,
    required this.height,
    required this.prompt,
    this.feature = 't2i',
    this.groupId,
    Map<String, dynamic>? params,
  }) : params = params ?? {};

  Map<String, dynamic> toJson() => {
        'id': id,
        'filePath': filePath,
        'date': date,
        'createdAt': createdAt,
        'seed': seed,
        'model': model,
        'width': width,
        'height': height,
        'prompt': prompt,
        'feature': feature,
        'groupId': groupId,
        'params': params,
      };

  factory HistoryItem.fromJson(Map<String, dynamic> j) => HistoryItem(
        id: j['id'],
        filePath: j['filePath'],
        date: j['date'],
        createdAt: j['createdAt'],
        seed: j['seed'] ?? 0,
        model: j['model'] ?? '',
        width: j['width'] ?? 0,
        height: j['height'] ?? 0,
        prompt: j['prompt'] ?? '',
        feature: j['feature'] ?? 't2i',
        groupId: j['groupId'],
        params:
            (j['params'] is Map) ? Map<String, dynamic>.from(j['params']) : {},
      );
}

class AppSettings {
  String _imageProvider;
  Map<String, dynamic> _compatibleImage;
  // Selected relay routing is a runtime overlay only; never writes account Key or overrides
  // independent image service preferences on disk.
  String? relayImageProtocol;
  Map<String, dynamic>? relayImageConfig;
  String get imageProvider => relayImageProtocol == 'openai-images' ? 'openai-images'
      : relayImageProtocol == null ? _imageProvider : 'novelai';
  set imageProvider(String value) => _imageProvider = value;
  Map<String, dynamic> get compatibleImage => relayImageConfig ?? _compatibleImage;
  set compatibleImage(Map<String, dynamic> value) => _compatibleImage = value;
  Map<String, dynamic> openAIEdit;
  CompletionSound completionSound;
  bool persistI2IParams;
  Map<String, dynamic> lastGenerationState;
  bool reduceMotion;
  String apiBaseUrl;
  String imageBaseUrl;
  bool allowCustomEndpoint;
  String visionApiUrl;
  String visionApiModel;
  String convertApiUrl;
  String convertApiModel;
  // Character Tavern provider configuration. The secret key is kept in secure
  // storage; desktop and mobile both call the selected provider directly.
  String agentApiProtocol;
  String agentApiBaseUrl;
  String agentApiModel;
  List<Map<String, dynamic>> savedAgentModels;
  String agentReasoningEffort;
  String agentProviderName;
  int agentContextWindow;
  int agentMaxOutputTokens;
  bool agentAutoCompact;
  double agentAutoCompactThreshold;
  bool agentVisionEnabled;
  bool autoComplete;
  String tagServerUrl;
  String tagServerType;
  String tagServerTool;
  String tagServerRelatedTool;
  String tagServerArtistTool;
  bool tagServerEnabled;
  bool mcpForCapsule;
  bool mcpForReverse;
  bool mcpForConvert;
  String language;
  UiTypography uiTypography;
  Map<String,bool> automaticComparison;
  String theme;
  String modelMode;
  String proxyMode;
  String proxyUrl;
  bool proxyForNai;
  bool proxyForMcp;
  bool proxyForAi;
  bool proxyForUpdate;
  bool proxyForTranslate;
  String updateSource;
  String translateProvider;
  String translateTargetLanguage;
  String translateSourceLanguage;
  bool translateRealtime;
  String baiduAppId;
  int historyRetentionDays;
  int aitagCacheRetentionDays;
  bool keepImageMetadata;
  /// Saved NovelAI generation container: 'png' (default) or lossless 'webp'.
  String imageOutputFormat;
  bool copyImageMetadata;
  bool saveToGallery;
  bool streamPreviewEnabled;
  // Custom base folder for saved originals. Empty = app documents/images.
  // Images are organised as <base>/<date>/<group>/ like the desktop client.
  String imageOutputDir;
  String onlineGalleryDownloadDir;
  // Custom folder for automatic and import-rescue backups. Empty = app
  // documents/backups. This device path is never replaced by an import.
  String backupDir;
  String activeHistoryGroupId;
  String generationGroupId;
  bool lockStylePrompt;
  bool lockNegativePrompt;
  String savedStylePrompt;
  String savedNegativePrompt;
  String imageNameTemplate;
  List<PromptShortcutTemplate> promptShortcuts;
  List<StylePromptPreset> stylePromptPresets;
  String stylePromptPresetSort;
  List<Map<String, dynamic>> characterPromptPresets;
  List<String> stylePromptPresetGroups;
  List<Map<String,String>> negativePromptPresets;
  List<PositivePromptPreset> positivePromptPresets;
  List<String> positivePromptPresetGroups;
  List<CustomSizePreset> customSizePresets;
  String reversePromptSkillVersion;
  String convertPromptSkillVersion;
  String promptAssistantSkillVersion;
  String promptAssistantTemplateVersion;
  Map<String, String> reversePromptTemplatesV2;
  Map<String, String> convertPromptTemplatesV2;
  String promptOptimizeTemplateV2;
  String promptAssistantTemplateV2;
  Map<String, String> reversePromptTemplates;
  Map<String, String> reversePromptTemplatesV45;
  Map<String, String> convertPromptTemplatesV45;
  Map<String, String> comicAnalyzePromptTemplates;
  String convertPromptTemplateVersion;
  String agentPromptTemplateMode;
  Map<String, String> convertPromptTemplates;
  String promptAssistantMode;
  String promptOptimizeTemplate;
  String promptAssistantTemplate;
  bool promptCodexEnhanceEnabled;
  bool promptCodexAdultEnabled;
  bool promptRuleAutoRepairEnabled;
  bool reverseConvertDshEnabled;
  String reverseConvertDshMode;
  List<TavernSamplerPreset> reverseConvertPromptPresets;
  String reverseConvertPromptPresetId;
  String convertSystemPromptPresetId;
  String reverseSystemPromptPresetId;
  String comicPromptTemplate;
  // Last-used tool selections, persisted so they survive an app restart
  // (mirrors the desktop "last generation state").
  String reversePromptMode;
  String reversePromptTemplateVersion;
  String convertPromptMode;
  String convertPromptTarget;
  String inpaintModel;
  double inpaintStrength;
  double inpaintNoise;
  // Independent from the main generate/i2i positivePrompt — inpaint must not
  // inherit it automatically.
  String inpaintPositivePrompt;
  int upscaleScale;
  String directorTool;
  double augmentDefry;
  String augmentColorizePrompt;
  String augmentEmotion;
  double augmentEmotionLevel;
  // Per-tool opt-out for restoring last-used params across restarts.
  // All default true (today's behavior); turning one off means that tool
  // falls back to hardcoded defaults on next launch.
  bool persistGenerateParams;
  int batchIntervalSeconds;
  bool persistInpaintParams;
  bool persistUpscaleParams;
  bool persistDirectorParams;
  // Cross-device archive and local safety-copy policy. Manual exports use the
  // native Save As flow; automatic copies use backupDir or the app default.
  bool autoBackupEnabled;
  int autoBackupIntervalHours;
  int autoBackupRetentionCount;
  bool autoBackupIncludeImages;
  int autoBackupAssetPolicyVersion;

  AppSettings({
    String imageProvider = 'novelai',
    Map<String, dynamic> compatibleImage = const {},
    this.openAIEdit = const {},
    this.completionSound = const CompletionSound(),
    this.persistI2IParams = true,
    this.lastGenerationState = const {},
    this.reduceMotion = false,
    this.apiBaseUrl = 'https://api.novelai.net',
    this.imageBaseUrl = 'https://image.novelai.net',
    this.allowCustomEndpoint = true,
    this.visionApiUrl = 'https://api.openai.com/v1',
    this.visionApiModel = 'gpt-4o',
    this.convertApiUrl = 'https://api.openai.com/v1',
    this.convertApiModel = 'gpt-4o-mini',
    this.agentApiProtocol = 'openai-responses',
    this.agentApiBaseUrl = 'https://api.deepseek.com',
    this.agentApiModel = 'deepseek-v4-flash',
    this.savedAgentModels = const [],
    this.agentReasoningEffort = 'auto',
    this.agentProviderName = 'DeepSeek',
    this.agentContextWindow = defaultAgentContextWindow,
    this.agentMaxOutputTokens = defaultAgentMaxOutputTokens,
    this.agentAutoCompact = true,
    this.agentAutoCompactThreshold = defaultAgentCompactThreshold,
    this.agentVisionEnabled = true,
    this.autoComplete = true,
    this.tagServerUrl = '',
    this.tagServerType = 'rest',
    this.tagServerTool = 'search_tags',
    this.tagServerRelatedTool = '',
    this.tagServerArtistTool = '',
    this.tagServerEnabled = false,
    this.mcpForCapsule = false,
    this.mcpForReverse = false,
    this.mcpForConvert = false,
    this.language = 'zh-CN',
    this.uiTypography = const UiTypography(),
    Map<String,bool>? automaticComparison,
    this.theme = 'system',
    this.modelMode = 'anime',
    this.proxyMode = 'auto',
    this.proxyUrl = '',
    this.proxyForNai = true,
    this.proxyForMcp = true,
    this.proxyForAi = true,
    this.proxyForUpdate = true,
    this.proxyForTranslate = true,
    this.updateSource = 'github',
    this.translateProvider = 'google',
    this.translateTargetLanguage = 'system',
    this.translateSourceLanguage = 'auto',
    this.translateRealtime = false,
    this.baiduAppId = '',
    this.historyRetentionDays = 365,
    this.aitagCacheRetentionDays = 30,
    this.keepImageMetadata = true,
    this.imageOutputFormat = 'png',
    this.copyImageMetadata = false,
    this.saveToGallery = true,
    this.streamPreviewEnabled = true,
    this.imageOutputDir = '',
    this.onlineGalleryDownloadDir = '',
    this.backupDir = '',
    this.activeHistoryGroupId = '',
    this.generationGroupId = '',
    this.lockStylePrompt = false,
    this.lockNegativePrompt = false,
    this.savedStylePrompt = '',
    this.savedNegativePrompt = '',
    this.imageNameTemplate = '{date}_{seq}_{model}',
    List<PromptShortcutTemplate>? promptShortcuts,
    List<StylePromptPreset>? stylePromptPresets,
    this.stylePromptPresetSort = "default",
    List<Map<String, dynamic>>? characterPromptPresets,
    List<String>? stylePromptPresetGroups,
    List<Map<String,String>>? negativePromptPresets,
    List<PositivePromptPreset>? positivePromptPresets,
    List<String>? positivePromptPresetGroups,
    List<CustomSizePreset>? customSizePresets,
    String? reversePromptSkillVersion,
    String? convertPromptSkillVersion,
    String? promptAssistantSkillVersion,
    String? promptAssistantTemplateVersion,
    Map<String, String>? reversePromptTemplatesV2,
    Map<String, String>? convertPromptTemplatesV2,
    this.promptOptimizeTemplateV2 = '',
    this.promptAssistantTemplateV2 = '',
    Map<String, String>? reversePromptTemplates,
    Map<String, String>? reversePromptTemplatesV45,
    Map<String, String>? convertPromptTemplatesV45,
    Map<String, String>? comicAnalyzePromptTemplates,
    this.convertPromptTemplateVersion = 'v5',
    this.agentPromptTemplateMode = 'mixed',
    Map<String, String>? convertPromptTemplates,
    this.promptAssistantMode = 'mixed',
    this.promptOptimizeTemplate = '',
    this.promptAssistantTemplate = '',
    this.promptCodexEnhanceEnabled = true,
    this.promptCodexAdultEnabled = true,
    this.promptRuleAutoRepairEnabled = false,
    this.reverseConvertDshEnabled = true,
    this.reverseConvertDshMode = 'focused',
    List<TavernSamplerPreset>? reverseConvertPromptPresets,
    String? reverseConvertPromptPresetId,
    String? convertSystemPromptPresetId,
    String? reverseSystemPromptPresetId,
    this.comicPromptTemplate = '',
    this.reversePromptMode = 'tags',
    this.reversePromptTemplateVersion = 'v5',
    this.convertPromptMode = 'natural',
    this.convertPromptTarget = 'image',
    this.inpaintModel = 'nai-diffusion-5-full-inpainting',
    this.inpaintStrength = 1,
    this.inpaintNoise = 0,
    this.inpaintPositivePrompt = '',
    this.upscaleScale = 2,
    this.directorTool = 'bg-removal',
    this.augmentDefry = 0,
    this.augmentColorizePrompt = '',
    this.augmentEmotion = 'happy',
    this.augmentEmotionLevel = 0,
    this.persistGenerateParams = true,
    this.batchIntervalSeconds = 0,
    this.persistInpaintParams = true,
    this.persistUpscaleParams = true,
    this.persistDirectorParams = true,
    this.autoBackupEnabled = true,
    this.autoBackupIntervalHours = 24,
    this.autoBackupRetentionCount = 7,
    this.autoBackupIncludeImages = false,
    this.autoBackupAssetPolicyVersion = 1,
  })  : _imageProvider = imageProvider, _compatibleImage = compatibleImage,
        reversePromptSkillVersion = normalizePromptSkillVersion(reversePromptSkillVersion,
            model: reversePromptTemplateVersion, legacy: [reversePromptTemplates,reversePromptTemplatesV45]),
        convertPromptSkillVersion = normalizePromptSkillVersion(convertPromptSkillVersion,
            model: convertPromptTemplateVersion, legacy: [convertPromptTemplates,convertPromptTemplatesV45]),
        promptAssistantSkillVersion = normalizePromptSkillVersion(promptAssistantSkillVersion, allowV3:false,
            model: promptAssistantTemplateVersion ?? convertPromptTemplateVersion,
            legacy: [convertPromptTemplates,convertPromptTemplatesV45,promptOptimizeTemplate,promptAssistantTemplate]),
        promptAssistantTemplateVersion = promptAssistantTemplateVersion ?? convertPromptTemplateVersion,
        reversePromptTemplatesV2 = reversePromptTemplatesV2 ?? {},
        convertPromptTemplatesV2 = convertPromptTemplatesV2 ?? {},
        automaticComparison=normalizeAutomaticComparison(automaticComparison), reverseConvertPromptPresets =
            normalizeImageSystemPresets(reverseConvertPromptPresets),
        reverseConvertPromptPresetId = reverseConvertPromptPresetId ?? 'builtin-ig5-convert',
        convertSystemPromptPresetId = convertSystemPromptPresetId ?? '',
        reverseSystemPromptPresetId = reverseSystemPromptPresetId ?? '',
        reversePromptTemplates = reversePromptTemplates ?? {},
        reversePromptTemplatesV45 = reversePromptTemplatesV45 ?? {},
        convertPromptTemplatesV45 = convertPromptTemplatesV45 ?? {},
        comicAnalyzePromptTemplates = comicAnalyzePromptTemplates ?? {},
        convertPromptTemplates = convertPromptTemplates ?? {},
        promptShortcuts = promptShortcuts ?? [],
        stylePromptPresets = stylePromptPresets ?? [],
        characterPromptPresets = [],
        stylePromptPresetGroups = stylePromptPresetGroups ?? ['Default'],
        negativePromptPresets = normalizeNegativePromptPresets(negativePromptPresets),
        positivePromptPresets = mergeLegacyPositivePresets(
            positivePromptPresets ?? [], characterPromptPresets ?? []),
        positivePromptPresetGroups =
            _normalizePositivePresetGroups(positivePromptPresetGroups, positivePromptPresets ?? const []),
        customSizePresets = normalizeCustomSizePresets(customSizePresets) {
    this.convertSystemPromptPresetId = resolveImageSystemPresetId(this.reverseConvertPromptPresets, convertSystemPromptPresetId, reverseConvertPromptPresetId, 'convert');
    this.reverseSystemPromptPresetId = resolveImageSystemPresetId(this.reverseConvertPromptPresets, reverseSystemPromptPresetId, reverseConvertPromptPresetId, 'reverse');
  }

  bool get darkMode => theme == 'dark';

  Map<String, dynamic> toJson() => {
        'apiBaseUrl': apiBaseUrl,
        'imageProvider': _imageProvider,
        'compatibleImage': _compatibleImage,
        'openAIEdit': openAIEdit,
        'imageBaseUrl': imageBaseUrl,
        'allowCustomEndpoint': allowCustomEndpoint,
        'visionApiUrl': visionApiUrl,
        'visionApiModel': visionApiModel,
        'convertApiUrl': convertApiUrl,
        'convertApiModel': convertApiModel,
        'agentApiProtocol': agentApiProtocol,
        'agentApiBaseUrl': agentApiBaseUrl,
        'agentApiModel': agentApiModel,
        'savedAgentModels': savedAgentModels,
        'agentReasoningEffort': agentReasoningEffort,
        'agentProviderName': agentProviderName,
        'agentContextWindow': agentContextWindow,
        'agentMaxOutputTokens': agentMaxOutputTokens,
        'agentAutoCompact': agentAutoCompact,
        'agentAutoCompactThreshold': agentAutoCompactThreshold,
        'agentVisionEnabled': agentVisionEnabled,
        'autoComplete': autoComplete,
        'tagServerUrl': tagServerUrl,
        'tagServerType': tagServerType,
        'tagServerTool': tagServerTool,
        'tagServerRelatedTool': tagServerRelatedTool,
        'tagServerArtistTool': tagServerArtistTool,
        'tagServerEnabled': tagServerEnabled,
        'mcpForCapsule': mcpForCapsule,
        'mcpForReverse': mcpForReverse,
        'mcpForConvert': mcpForConvert,
        'language': normalizeAppLocaleCode(language),
        'uiTypography': uiTypography.toJson(),
        'automaticComparison': normalizeAutomaticComparison(automaticComparison),
        'theme': theme,
        'modelMode': modelMode,
        'proxyMode': proxyMode,
        'proxyUrl': proxyUrl,
        'proxyForNai': proxyForNai,
        'proxyForMcp': proxyForMcp,
        'proxyForAi': proxyForAi,
        'proxyForUpdate': proxyForUpdate,
        'proxyForTranslate': proxyForTranslate,
        'updateSource': updateSource,
        'translateProvider': translateProvider,
        'translateTargetLanguage': translateTargetLanguage,
        'translateSourceLanguage': translateSourceLanguage,
        'translateRealtime': translateRealtime,
        'baiduAppId': baiduAppId,
        'historyRetentionDays': historyRetentionDays,
        'aitagCacheRetentionDays': aitagCacheRetentionDays,
        'keepImageMetadata': keepImageMetadata,
        'imageOutputFormat': imageOutputFormat,
        'copyImageMetadata': copyImageMetadata,
        'saveToGallery': saveToGallery,
        'streamPreviewEnabled': streamPreviewEnabled,
        'imageOutputDir': imageOutputDir,
        'onlineGalleryDownloadDir': onlineGalleryDownloadDir,
        'backupDir': backupDir,
        'activeHistoryGroupId': activeHistoryGroupId,
        'generationGroupId': generationGroupId,
        'lockStylePrompt': lockStylePrompt,
        'lockNegativePrompt': lockNegativePrompt,
        'savedStylePrompt': savedStylePrompt,
        'savedNegativePrompt': savedNegativePrompt,
        'imageNameTemplate': imageNameTemplate,
        'promptShortcuts':
            promptShortcuts.map((item) => item.toJson()).toList(),
        'characterPromptPresets': characterPromptPresets,
        'stylePromptPresetSort': stylePromptPresetSort,
        'stylePromptPresets':
            stylePromptPresets.map((item) => item.toJson()).toList(),
        'stylePromptPresetGroups': stylePromptPresetGroups,
        'negativePromptPresets': negativePromptPresets,
        'positivePromptPresets':
            positivePromptPresets.map((item) => item.toJson()).toList(),
        'positivePromptPresetGroups': positivePromptPresetGroups,
        'customSizePresets':
            customSizePresets.map((item) => item.toJson()).toList(),
        'reversePromptSkillVersion': reversePromptSkillVersion,
        'convertPromptSkillVersion': convertPromptSkillVersion,
        'promptAssistantSkillVersion': promptAssistantSkillVersion,
        'promptAssistantTemplateVersion': promptAssistantTemplateVersion,
        'reversePromptTemplatesV2': reversePromptTemplatesV2,
        'convertPromptTemplatesV2': convertPromptTemplatesV2,
        'promptOptimizeTemplateV2': promptOptimizeTemplateV2,
        'promptAssistantTemplateV2': promptAssistantTemplateV2,
        'reversePromptTemplates': reversePromptTemplates,
        'reversePromptTemplatesV45': reversePromptTemplatesV45,
        'convertPromptTemplatesV45': convertPromptTemplatesV45,
        'comicAnalyzePromptTemplates': comicAnalyzePromptTemplates,
        'convertPromptTemplateVersion': convertPromptTemplateVersion,
        'agentPromptTemplateMode': agentPromptTemplateMode,
        'convertPromptTemplates': convertPromptTemplates,
        'promptAssistantMode': promptAssistantMode,
        'promptOptimizeTemplate': promptOptimizeTemplate,
        'promptAssistantTemplate': promptAssistantTemplate,
        'promptCodexEnhanceEnabled': promptCodexEnhanceEnabled,
        'promptCodexAdultEnabled': promptCodexAdultEnabled,
        'promptRuleAutoRepairEnabled': promptRuleAutoRepairEnabled,
        'reverseConvertDshEnabled': reverseConvertDshEnabled,
        'reverseConvertDshMode': reverseConvertDshMode,
        'reverseConvertPromptPresets':
            reverseConvertPromptPresets.map((item) => item.toJson()).toList(),
        'reverseConvertPromptPresetId': reverseConvertPromptPresetId,
        'convertSystemPromptPresetId': convertSystemPromptPresetId,
        'reverseSystemPromptPresetId': reverseSystemPromptPresetId,
        'comicPromptTemplate': comicPromptTemplate,
        'reversePromptMode': reversePromptMode,
        'reversePromptTemplateVersion': reversePromptTemplateVersion,
        'convertPromptMode': convertPromptMode,
        'convertPromptTarget': convertPromptTarget,
        'inpaintModel': inpaintModel,
        'inpaintStrength': inpaintStrength,
        'inpaintNoise': inpaintNoise,
        'inpaintPositivePrompt': inpaintPositivePrompt,
        'upscaleScale': upscaleScale,
        'directorTool': directorTool,
        'augmentDefry': augmentDefry,
        'augmentColorizePrompt': augmentColorizePrompt,
        'completionSound': completionSound.toJson(),
        'persistI2IParams': persistI2IParams,
        'lastGenerationState': lastGenerationState,
        'reduceMotion': reduceMotion,
        'augmentEmotion': augmentEmotion,
        'augmentEmotionLevel': augmentEmotionLevel,
        'persistGenerateParams': persistGenerateParams,
        'batchIntervalSeconds': batchIntervalSeconds,
        'persistInpaintParams': persistInpaintParams,
        'persistUpscaleParams': persistUpscaleParams,
        'persistDirectorParams': persistDirectorParams,
        'autoBackupEnabled': autoBackupEnabled,
        'autoBackupIntervalHours': autoBackupIntervalHours,
        'autoBackupRetentionCount': autoBackupRetentionCount,
        'autoBackupIncludeImages': autoBackupIncludeImages,
        'autoBackupAssetPolicyVersion': autoBackupAssetPolicyVersion,
      };

  factory AppSettings.fromJson(Map<String, dynamic> j) => AppSettings(
        imageProvider:
            j['imageProvider'] == 'openai-images' ? 'openai-images' : 'novelai',
        compatibleImage: j['compatibleImage'] is Map
            ? Map<String, dynamic>.from(j['compatibleImage'])
            : {},
        openAIEdit: j['openAIEdit'] is Map ? Map<String,dynamic>.from(j['openAIEdit']) : {},
        apiBaseUrl: j['apiBaseUrl'] ?? 'https://api.novelai.net',
        imageBaseUrl: j['imageBaseUrl'] ?? 'https://image.novelai.net',
        allowCustomEndpoint: j['allowCustomEndpoint'] ?? true,
        visionApiUrl: j['visionApiUrl'] ?? 'https://api.openai.com/v1',
        visionApiModel: j['visionApiModel'] ?? 'gpt-4o',
        convertApiUrl: j['convertApiUrl'] ?? 'https://api.openai.com/v1',
        convertApiModel: j['convertApiModel'] ?? 'gpt-4o-mini',
        agentApiProtocol: normalizeAgentProtocol(j['agentApiProtocol']),
        agentApiBaseUrl:
            _stringValue(j['agentApiBaseUrl'], 'https://api.deepseek.com'),
        agentApiModel: _stringValue(j['agentApiModel'], 'deepseek-v4-flash'),
        savedAgentModels: normalizeSavedAgentModels(j['savedAgentModels']),
        agentReasoningEffort: agentEffort(j['agentReasoningEffort']),
        agentProviderName: _stringValue(j['agentProviderName'], 'DeepSeek'),
        agentContextWindow: _intValue(
          j['agentContextWindow'],
          defaultAgentContextWindow,
        ).clamp(8192, 2000000).toInt(),
        agentMaxOutputTokens: _intValue(
          j['agentMaxOutputTokens'],
          defaultAgentMaxOutputTokens,
        ).clamp(256, 131072).toInt(),
        agentAutoCompact: j['agentAutoCompact'] ?? true,
        agentAutoCompactThreshold: adaptiveAgentCompactThreshold(
          j['agentContextWindow'] ?? defaultAgentContextWindow,
          j['agentMaxOutputTokens'] ?? defaultAgentMaxOutputTokens,
        ),
        agentVisionEnabled: j['agentVisionEnabled'] ?? true,
        autoComplete: j['autoComplete'] ?? true,
        tagServerUrl: j['tagServerUrl'] ?? '',
        tagServerType: j['tagServerType'] ?? 'rest',
        tagServerTool: j['tagServerTool'] ?? 'search_tags',
        tagServerRelatedTool: j['tagServerRelatedTool'] ?? '',
        tagServerArtistTool: j['tagServerArtistTool'] ?? '',
        tagServerEnabled: j['tagServerEnabled'] ??
            (j['tagServerUrl']?.toString().trim().isNotEmpty ?? false),
        mcpForCapsule: j['mcpForCapsule'] ?? false,
        mcpForReverse: j['mcpForReverse'] ?? false,
        mcpForConvert: j['mcpForConvert'] ?? false,
        language: normalizeAppLocaleCode(j['language']),
        uiTypography: UiTypography.fromJson(j['uiTypography']),
        automaticComparison: normalizeAutomaticComparison(j['automaticComparison']),
        theme: j['theme'] ?? ((j['darkMode'] ?? false) ? 'dark' : 'system'),
        modelMode: j['modelMode'] ?? 'anime',
        proxyMode: j['proxyMode'] ?? 'auto',
        proxyUrl: j['proxyUrl'] ?? '',
        proxyForNai: j['proxyForNai'] ?? true,
        proxyForMcp: j['proxyForMcp'] ?? true,
        proxyForAi: j['proxyForAi'] ?? true,
        proxyForUpdate: j['proxyForUpdate'] ?? true,
        proxyForTranslate: j['proxyForTranslate'] ?? true,
        updateSource: j['updateSource'] == 'cnb' ? 'cnb' : 'github',
        translateProvider: j['translateProvider'] ?? 'google',
        translateTargetLanguage:
            normalizeTranslationPreference(j['translateTargetLanguage']),
        translateSourceLanguage:
            normalizeTranslationSource(j['translateSourceLanguage']),
        translateRealtime: j['translateRealtime'] == true,
        baiduAppId: j['baiduAppId'] ?? '',
        historyRetentionDays: j['historyRetentionDays'] ?? 365,
        aitagCacheRetentionDays: j['aitagCacheRetentionDays'] ?? 30,
        keepImageMetadata: j['keepImageMetadata'] ?? true,
        imageOutputFormat: j['imageOutputFormat'] == 'webp' ? 'webp' : 'png',
        copyImageMetadata: j['copyImageMetadata'] == true,
        saveToGallery: j['saveToGallery'] ?? true,
        streamPreviewEnabled: j['streamPreviewEnabled'] ?? true,
        imageOutputDir: j['imageOutputDir'] ?? '',
        onlineGalleryDownloadDir: j['onlineGalleryDownloadDir'] ?? '',
        backupDir: j['backupDir'] ?? '',
        activeHistoryGroupId: j['activeHistoryGroupId'] ?? '',
        generationGroupId: j['generationGroupId'] ?? '',
        lockStylePrompt: j['lockStylePrompt'] ?? false,
        lockNegativePrompt: j['lockNegativePrompt'] ?? false,
        savedStylePrompt: j['savedStylePrompt'] ?? '',
        savedNegativePrompt: j['savedNegativePrompt'] ?? '',
        imageNameTemplate: j['imageNameTemplate'] ?? '{date}_{seq}_{model}',
        promptShortcuts: (j['promptShortcuts'] as List?)
                ?.whereType<Map>()
                .map((item) => PromptShortcutTemplate.fromJson(
                    Map<String, dynamic>.from(item)))
                .toList() ??
            [],
        characterPromptPresets:
            normalizeCharacterPromptPresets(j['characterPromptPresets']),
        stylePromptPresetSort:
            j['stylePromptPresetSort']?.toString() ?? 'default',
        stylePromptPresets: (j['stylePromptPresets'] as List?)
                ?.whereType<Map>()
                .map((item) =>
                    StylePromptPreset.fromJson(Map<String, dynamic>.from(item)))
                .toList() ??
            [],
        stylePromptPresetGroups: {
          'Default',
          ...((j['stylePromptPresetGroups'] as List?) ?? const [])
              .map((item) => item.toString().trim())
              .where((item) => item.isNotEmpty),
        }.toList(),
        negativePromptPresets: normalizeNegativePromptPresets(j['negativePromptPresets']),
        positivePromptPresets: (j['positivePromptPresets'] as List?)
                ?.whereType<Map>()
                .map((item) => PositivePromptPreset.fromJson(
                    Map<String, dynamic>.from(item)))
                .where((item) =>
                    item.id.isNotEmpty &&
                    (item.prompt.trim().isNotEmpty || item.captions.isNotEmpty))
                .toList() ??
            [],
        positivePromptPresetGroups: ((j['positivePromptPresetGroups'] as List?) ?? const [])
            .map((item) => item.toString().replaceAll(RegExp(r'\s+'), ' ').trim())
            .where((item) => item.isNotEmpty)
            .toList(),
        customSizePresets: normalizeCustomSizePresets(j['customSizePresets']),
        reversePromptSkillVersion: _optionalPromptSkillVersion(j['reversePromptSkillVersion']),
        convertPromptSkillVersion: _optionalPromptSkillVersion(j['convertPromptSkillVersion']),
        promptAssistantSkillVersion: _optionalPromptSkillVersion(j['promptAssistantSkillVersion']),
        promptAssistantTemplateVersion: j['promptAssistantTemplateVersion'] == 'v4.5' ? 'v4.5' :
            j['promptAssistantTemplateVersion'] == 'v5' ? 'v5' : null,
        reversePromptTemplatesV2: _stringMap(j['reversePromptTemplatesV2']),
        convertPromptTemplatesV2: _stringMap(j['convertPromptTemplatesV2']),
        promptOptimizeTemplateV2: _stringValue(j['promptOptimizeTemplateV2'], ''),
        promptAssistantTemplateV2: _stringValue(j['promptAssistantTemplateV2'], ''),
        reversePromptTemplates: _stringMap(j['reversePromptTemplates']),
        reversePromptTemplatesV45: _stringMap(j['reversePromptTemplatesV45']),
        convertPromptTemplatesV45: _stringMap(j['convertPromptTemplatesV45']),
        comicAnalyzePromptTemplates:
            _stringMap(j['comicAnalyzePromptTemplates']),
        convertPromptTemplateVersion:
            j['convertPromptTemplateVersion'] == 'v4.5' ? 'v4.5' : 'v5',
        agentPromptTemplateMode:
            ['mixed', 'tags', 'natural'].contains(j['agentPromptTemplateMode'])
                ? j['agentPromptTemplateMode']
                : 'mixed',
        convertPromptTemplates: _stringMap(j['convertPromptTemplates']),
        promptAssistantMode: j['promptAssistantMode'] is String &&
                ['mixed', 'tags', 'natural'].contains(j['promptAssistantMode'])
            ? j['promptAssistantMode']
            : 'mixed',
        promptOptimizeTemplate: j['promptOptimizeTemplate'] is String
            ? j['promptOptimizeTemplate']
            : '',
        promptAssistantTemplate: j['promptAssistantTemplate'] is String
            ? j['promptAssistantTemplate']
            : '',
        promptCodexEnhanceEnabled: j['promptCodexEnhanceEnabled'] ?? true,
        promptCodexAdultEnabled: j['promptCodexAdultEnabled'] ?? true,
        promptRuleAutoRepairEnabled: j['promptRuleAutoRepairEnabled'] ?? false,
        reverseConvertDshEnabled: j['reverseConvertDshEnabled'] ?? true,
        reverseConvertDshMode:
            j['reverseConvertDshMode'] == 'strict' ? 'strict' : 'focused',
        reverseConvertPromptPresets:
            j.containsKey('reverseConvertPromptPresets')
                ? (j['reverseConvertPromptPresets'] as List? ?? const [])
                    .whereType<Map>()
                    .map((item) => TavernSamplerPreset.fromJson(
                        Map<String, dynamic>.from(item)))
                    .where((item) =>
                        item.id.isNotEmpty &&
                        item.name.trim().isNotEmpty &&
                        (item.systemPrompt.trim().isNotEmpty ||
                            item.jailbreakPrompt.trim().isNotEmpty))
                    .toList()
                : null,
        reverseConvertPromptPresetId:
            j['reverseConvertPromptPresetId'] is String
                ? _stringValue(j['reverseConvertPromptPresetId'], '')
                : null,
        convertSystemPromptPresetId: j['convertSystemPromptPresetId'] is String ? j['convertSystemPromptPresetId'] : null,
        reverseSystemPromptPresetId: j['reverseSystemPromptPresetId'] is String ? j['reverseSystemPromptPresetId'] : null,
        comicPromptTemplate: j['comicPromptTemplate'] ?? '',
        reversePromptMode: j['reversePromptMode'] ?? 'tags',
        reversePromptTemplateVersion:
            j['reversePromptTemplateVersion'] == 'v4.5' ? 'v4.5' : 'v5',
        convertPromptMode: j['convertPromptMode'] ?? 'natural',
        convertPromptTarget: j['convertPromptTarget'] == 'comic' ? 'comic' : 'image',
        inpaintModel: _supportedOptionValue(j['inpaintModel'], naiInpaintModels,
            'nai-diffusion-5-full-inpainting'),
        inpaintStrength:
            _finiteClamp(_doubleValue(j['inpaintStrength'], 1), 0, 1, 1),
        inpaintNoise:
            _finiteClamp(_doubleValue(j['inpaintNoise'], 0), 0, 0.99, 0),
        inpaintPositivePrompt: _stringValue(j['inpaintPositivePrompt'], ''),
        upscaleScale: [0, 2, 4].contains(_intValue(j['upscaleScale'], 2))
            ? _intValue(j['upscaleScale'], 2)
            : 2,
        directorTool: _supportedOptionValue(
            j['directorTool'], directorTools, 'bg-removal'),
        augmentDefry: _finiteClamp(_doubleValue(j['augmentDefry'], 0), 0, 5, 0),
        augmentColorizePrompt: _stringValue(j['augmentColorizePrompt'], ''),
        completionSound: CompletionSound.fromJson(j['completionSound']),
        persistI2IParams: j['persistI2IParams'] != false,
        lastGenerationState: j['lastGenerationState'] is Map
            ? Map<String, dynamic>.from(j['lastGenerationState'])
            : {},
        reduceMotion: j['reduceMotion'] == true,
        augmentEmotion:
            _supportedOptionValue(j['augmentEmotion'], emotionOptions, 'happy'),
        augmentEmotionLevel:
            _finiteClamp(_doubleValue(j['augmentEmotionLevel'], 0), 0, 5, 0),
        persistGenerateParams: j['persistGenerateParams'] ?? true,
        batchIntervalSeconds:
            _intValue(j['batchIntervalSeconds'], 0).clamp(0, 3600).toInt(),
        persistInpaintParams: j['persistInpaintParams'] ?? true,
        persistUpscaleParams: j['persistUpscaleParams'] ?? true,
        persistDirectorParams: j['persistDirectorParams'] ?? true,
        autoBackupEnabled: j['autoBackupEnabled'] ?? true,
        autoBackupIntervalHours:
            _intValue(j['autoBackupIntervalHours'], 24).clamp(1, 720).toInt(),
        autoBackupRetentionCount:
            _intValue(j['autoBackupRetentionCount'], 7).clamp(1, 100).toInt(),
        // Builds before policy v1 silently opted every user into compressing
        // the whole image library 20 seconds after launch. Migrate that old
        // default to metadata-only once; a later explicit toggle is retained.
        autoBackupIncludeImages:
            _intValue(j['autoBackupAssetPolicyVersion'], 0) >= 1
                ? (j['autoBackupIncludeImages'] ?? false)
                : false,
        autoBackupAssetPolicyVersion: 1,
      );
}

String _supportedOptionValue(
  Object? value,
  List<NaiOption> options,
  String fallback,
) {
  final candidate = _stringValue(value, fallback);
  return options.any((option) => option.value == candidate)
      ? candidate
      : fallback;
}

class PromptShortcutTemplate {
  final String id;
  String name;
  String prefix;
  String suffix;
  String negativePrompt;

  PromptShortcutTemplate({
    required this.id,
    required this.name,
    this.prefix = '',
    this.suffix = '',
    this.negativePrompt = '',
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'prefix': prefix,
        'suffix': suffix,
        'negativePrompt': negativePrompt,
      };

  factory PromptShortcutTemplate.fromJson(Map<String, dynamic> json) =>
      PromptShortcutTemplate(
        id: json['id']?.toString() ?? '',
        name: json['name']?.toString() ?? '',
        prefix: json['prefix']?.toString() ?? '',
        suffix: json['suffix']?.toString() ?? '',
        negativePrompt: json['negativePrompt']?.toString() ?? '',
      );
}

class StylePromptPreset {
  String? coverImageId;
  int get coverIndex {
    if (previewImages.isEmpty) return -1;
    final index = previewImages.indexWhere((im) => im.id == coverImageId);
    return index < 0 ? 0 : index;
  }

  double rating;
  int usageCount;
  int sortOrder;
  final String id;
  String name;
  String prompt;
  String group;
  String createdAt;
  List<StylePromptPreviewImage> previewImages;

  StylePromptPreset({
    this.coverImageId,
    this.rating = 0,
    this.usageCount = 0,
    this.sortOrder = 9007199254740991,
    required this.id,
    required this.name,
    required this.prompt,
    this.group = 'Default',
    required this.createdAt,
    List<StylePromptPreviewImage>? previewImages,
  }) : previewImages = previewImages ?? [];

  Map<String, dynamic> toJson() => {
        'coverImageId': coverIndex < 0 ? null : previewImages[coverIndex].id,
        'rating': rating,
        'usageCount': usageCount,
        'sortOrder': sortOrder,
        'id': id,
        'name': name,
        'prompt': prompt,
        'group': group,
        'createdAt': createdAt,
        'previewImages': previewImages.map((item) => item.toJson()).toList(),
      };

  factory StylePromptPreset.fromJson(Map<String, dynamic> json) =>
      StylePromptPreset(
        coverImageId: json['coverImageId'] is String
            ? json['coverImageId'] as String
            : null,
        rating: (json['rating'] is num && (json['rating'] as num).isFinite
            ? (json['rating'] as num).clamp(0, 5).toDouble()
            : 0.0),
        usageCount:
            json['usageCount'] is num && (json['usageCount'] as num).isFinite
                ? (json['usageCount'] as num).clamp(0, 9007199254740991).toInt()
                : 0,
        sortOrder:
            json['sortOrder'] is num && (json['sortOrder'] as num).isFinite
                ? (json['sortOrder'] as num).clamp(0, 9007199254740991).toInt()
                : 9007199254740991,
        id: json['id']?.toString() ?? '',
        name: json['name']?.toString() ?? '',
        prompt: json['prompt']?.toString() ?? '',
        group: json['group']?.toString().trim().isNotEmpty == true
            ? json['group'].toString().trim()
            : 'Default',
        createdAt: json['createdAt']?.toString() ?? '',
        previewImages: (json['previewImages'] as List?)
                ?.whereType<Map>()
                .map((item) => StylePromptPreviewImage.fromJson(
                    Map<String, dynamic>.from(item)))
                .take(9)
                .toList() ??
            [],
      );
}

List<String> _normalizePositivePresetGroups(
  List<String>? savedGroups,
  List<PositivePromptPreset> presets,
) {
  final result = <String>[];
  final seen = <String>{};
  void add(String raw) {
    final clean = raw.replaceAll(RegExp(r'\s+'), ' ').trim();
    if (clean.isEmpty) return;
    final bounded = clean.length > 60 ? clean.substring(0, 60) : clean;
    final key = bounded.toLowerCase();
    if (seen.add(key)) result.add(bounded);
  }

  for (final group in savedGroups ?? const <String>[]) {
    add(group);
  }
  for (final preset in presets) {
    add(preset.group);
  }
  return result;
}

class PositivePromptPreset {
  List<CharCaptionItem> captions;
  final String id;
  String name;
  String group;
  String prompt;
  String createdAt;
  List<StylePromptPreviewImage> previewImages;

  PositivePromptPreset({
    required this.id,
    required this.name,
    this.group = '',
    required this.prompt,
    required this.createdAt,
    List<CharCaptionItem>? captions,
    List<StylePromptPreviewImage>? previewImages,
  })  : captions = captions ?? [],
        previewImages = previewImages ?? [];

  Map<String, dynamic> toJson() => {
        'captions': captions.map((c) => c.toJson()).toList(),
        'id': id,
        'name': name,
        if (group.trim().isNotEmpty) 'group': group.trim(),
        'prompt': prompt,
        'createdAt': createdAt,
        'previewImages': previewImages.map((item) => item.toJson()).toList(),
      };

  factory PositivePromptPreset.fromJson(Map<String, dynamic> json) {
    final rawGroup =
        (json['group']?.toString() ?? '').replaceAll(RegExp(r'\s+'), ' ').trim();
    return PositivePromptPreset(
      captions: (json['captions'] as List?)
              ?.whereType<Map>()
              .map((c) =>
                  CharCaptionItem.fromJson(Map<String, dynamic>.from(c)))
              .toList() ??
          [],
      id: json['id']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      group: rawGroup.length > 60 ? rawGroup.substring(0, 60) : rawGroup,
      prompt: json['prompt']?.toString() ?? '',
      createdAt: json['createdAt']?.toString() ?? '',
      previewImages: (json['previewImages'] as List?)
              ?.whereType<Map>()
              .map((item) => StylePromptPreviewImage.fromJson(
                  Map<String, dynamic>.from(item)))
              .take(3)
              .toList() ??
          [],
    );
  }
}

class StylePromptPreviewImage {
  final String id;
  final String name;
  final String filePath;
  final String createdAt;

  const StylePromptPreviewImage({
    required this.id,
    required this.name,
    required this.filePath,
    required this.createdAt,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'filePath': filePath,
        'createdAt': createdAt,
      };

  factory StylePromptPreviewImage.fromJson(Map<String, dynamic> json) =>
      StylePromptPreviewImage(
        id: json['id']?.toString() ?? '',
        name: json['name']?.toString() ?? '',
        filePath: json['filePath']?.toString() ?? '',
        createdAt: json['createdAt']?.toString() ?? '',
      );
}

Map<String, String> _stringMap(dynamic value) {
  if (value is! Map) return {};
  return value.map(
    (key, value) => MapEntry(key.toString(), value?.toString() ?? ''),
  );
}

enum ReversePromptMode { tags, natural, mixed }

enum ReversePromptScope { full, character, object, scene }

extension ReversePromptScopeLabel on ReversePromptScope {
  String get value => name;
  String get label => switch (this) {
        ReversePromptScope.full => 'Whole image',
        ReversePromptScope.character => 'Character',
        ReversePromptScope.object => 'Object',
        ReversePromptScope.scene => 'Scene',
      };
}

extension ReversePromptModeLabel on ReversePromptMode {
  String get value => switch (this) {
        ReversePromptMode.tags => 'tags',
        ReversePromptMode.natural => 'natural',
        ReversePromptMode.mixed => 'mixed'
      };
  String get label => switch (this) {
        ReversePromptMode.tags => 'Tags',
        ReversePromptMode.natural => 'Natural language',
        ReversePromptMode.mixed => 'Mixed'
      };
}

class GenerateResult {
  final bool ok;
  final String message;
  final List<HistoryItem> items;
  const GenerateResult(
      {required this.ok, required this.message, this.items = const []});
}

class SingleImageResult {
  final bool ok;
  final String message;
  final HistoryItem? item;
  const SingleImageResult({required this.ok, required this.message, this.item});
}

class AiCallLogEntry {
  final String id;
  final DateTime time;
  final String label;
  final String api;
  final String model;
  final String systemPrompt;
  final String userText;
  final bool ok;
  final String response;

  const AiCallLogEntry({
    required this.id,
    required this.time,
    required this.label,
    required this.api,
    required this.model,
    required this.systemPrompt,
    required this.userText,
    required this.ok,
    required this.response,
  });
}

List<PositivePromptPreset> mergeLegacyPositivePresets(
    List<PositivePromptPreset> presets, List<Map<String, dynamic>> legacy) {
  final next = [...presets];
  for (final item in normalizeCharacterPromptPresets(legacy)) {
    var id = 'character-${item['id']}';
    while (next.any((p) => p.id == id)) {
      id += '-imported';
    }
    final base = '${item['name']}';
    var name = base;
    var suffix = 1;
    while (next.any((p) => p.name.toLowerCase() == name.toLowerCase())) {
      name = '$base (${suffix++})';
    }
    final captions = (item['captions'] as List)
        .map((c) => CharCaptionItem.fromJson(Map<String, dynamic>.from(c)))
        .toList();
    next.add(PositivePromptPreset(
        id: id,
        name: name,
        prompt: captions.map((c) => c.prompt).join('\n'),
        captions: captions,
        createdAt: '${item['createdAt']}'));
  }
  return next;
}

({int width, int height}) maxNaiEnhanceSize(int width, int height) {
  final factor = math.min(2.0, math.sqrt(naiMaxPixelArea / (width * height)));
  return (width: (width * factor).floor(), height: (height * factor).floor());
}

// Editions are separate from the target NovelAI generation model. Never move
// user-authored legacy bodies into the new edition or overwrite their slots.
String? _optionalPromptSkillVersion(dynamic value) =>
    value == '1.0.0' || value == '2.0.0' || value == '3.0.0' ? value as String : null;
String normalizePromptSkillVersion(String? value,
    {required String model, List<dynamic> legacy = const [], bool allowV3 = true}) {
  if (model == 'v4.5') return '1.0.0';
  if (value == '3.0.0' && allowV3) return value!;
  if (value == '1.0.0' || value == '2.0.0') return value!;
  bool hasBody(dynamic item) => item is Map
      ? item.values.any(hasBody)
      : item is String && item.trim().isNotEmpty && !shippedPromptSkillFingerprints.contains(sha256.convert(utf8.encode(item.trim().replaceAll('\r\n','\n'))).toString());
  return legacy.any(hasBody) ? '1.0.0' : '2.0.0';
}
