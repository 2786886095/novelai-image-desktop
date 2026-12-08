import 'dart:convert';
import 'dart:io';
import 'package:image/image.dart' as image_lib;
import 'dart:typed_data';
import 'package:archive/archive.dart' show getCrc32;

import '../models/nai_models.dart';

class ImportedGenerateParams {
  final String? model;
  final String? effort;
  final String? positivePrompt;
  final String? negativePrompt;
  final String? stylePrompt;
  final int? width;
  final int? height;
  final int? steps;
  final double? cfgScale;
  final double? cfgRescale;
  final String? sampler;
  final String? noiseSchedule;
  final int? seed;
  final bool? smea;
  final bool? smeaDyn;
  final int? ucPreset;
  final bool? qualityToggle;
  final bool? transparentBackground;
  final bool? variety;
  /// Same narrow shape as desktop `metadataReplay`; see normalizeMetadataReplay.
  final Map<String, dynamic>? metadataReplay;

  const ImportedGenerateParams({
    this.model,
    this.effort,
    this.positivePrompt,
    this.negativePrompt,
    this.stylePrompt,
    this.width,
    this.height,
    this.steps,
    this.cfgScale,
    this.cfgRescale,
    this.sampler,
    this.noiseSchedule,
    this.seed,
    this.smea,
    this.smeaDyn,
    this.ucPreset,
    this.qualityToggle,
    this.transparentBackground,
    this.variety,
    this.metadataReplay,
  });

  num? get skipCfgBelowSigma =>
      (metadataReplay?['parameters'] as Map?)?['skip_cfg_below_sigma'] as num?;

  bool get isEmpty =>
      model == null &&
      effort == null &&
      positivePrompt == null &&
      negativePrompt == null &&
      stylePrompt == null &&
      width == null &&
      height == null &&
      steps == null &&
      cfgScale == null &&
      cfgRescale == null &&
      sampler == null &&
      noiseSchedule == null &&
      seed == null &&
      smea == null &&
      smeaDyn == null &&
      ucPreset == null &&
      qualityToggle == null &&
      transparentBackground == null &&
      variety == null &&
      metadataReplay == null;

  void applyTo(GenerateParams target) {
    if (model case final value?) target.model = value;
    if (effort case final value?) target.effort = value;
    if (positivePrompt case final value?) target.positivePrompt = value;
    if (negativePrompt case final value?) target.negativePrompt = value;
    if (stylePrompt case final value?) target.stylePrompt = value;
    if (width case final value?) target.width = value;
    if (height case final value?) target.height = value;
    if (steps case final value?) target.steps = value;
    if (cfgScale case final value?) target.cfgScale = value;
    if (cfgRescale case final value?) target.cfgRescale = value;
    if (sampler case final value?) target.sampler = value;
    if (noiseSchedule case final value?) target.noiseSchedule = value;
    if (seed case final value?) {
      target
        ..seed = value
        ..seedMode = value > 0 ? 'fixed' : 'random';
    }
    if (smea case final value?) target.smea = value;
    if (smeaDyn case final value?) target.smeaDyn = value;
    if (ucPreset case final value?) target.ucPreset = value;
    if (qualityToggle case final value?) {
      target
        ..qualityToggle = value
        ..qualityPreset = value ? 'standard' : 'none';
    }
    if (transparentBackground case final value?) {
      target.transparentBackground = value;
    }
    if (variety case final value?) target.variety = value;
    if (metadataReplay case final value?) target.metadataReplay = value;
  }

  Map<String, Object> get compatibleValues => {
        if (positivePrompt != null) 'Positive prompt': positivePrompt!,
        if (negativePrompt != null) 'Negative prompt': negativePrompt!,
        if (stylePrompt != null) 'Style prompt': stylePrompt!,
        if (effort != null) 'Effort': effort!,
        if (model != null) 'Model': model!,
        if (width != null) 'Width': width!,
        if (height != null) 'Height': height!,
        if (steps != null) 'Steps': steps!,
        if (cfgScale != null) 'CFG scale': cfgScale!,
        if (cfgRescale != null) 'CFG rescale': cfgRescale!,
        if (sampler != null) 'Sampler': sampler!,
        if (noiseSchedule != null) 'Noise schedule': noiseSchedule!,
        if (seed != null) 'Seed': seed!,
        if (smea != null) 'SMEA': smea!,
        if (smeaDyn != null) 'SMEA Dyn': smeaDyn!,
        if (ucPreset != null) 'UC preset': ucPreset!,
        if (qualityToggle != null) 'Quality toggle': qualityToggle!,
        if (transparentBackground != null)
          'Transparent background': transparentBackground!,
        if (variety != null) 'Variety+': variety!,
        if (skipCfgBelowSigma != null)
          'Skip CFG below sigma': skipCfgBelowSigma!,
      };

  Map<String, Object> get compatibleValuesByKey => {
        if (positivePrompt != null) 'positivePrompt': positivePrompt!,
        if (negativePrompt != null) 'negativePrompt': negativePrompt!,
        if (stylePrompt != null) 'stylePrompt': stylePrompt!,
        if (effort != null) 'effort': effort!,
        if (model != null) 'model': model!,
        if (width != null) 'width': width!,
        if (height != null) 'height': height!,
        if (steps != null) 'steps': steps!,
        if (cfgScale != null) 'cfgScale': cfgScale!,
        if (cfgRescale != null) 'cfgRescale': cfgRescale!,
        if (sampler != null) 'sampler': sampler!,
        if (noiseSchedule != null) 'noiseSchedule': noiseSchedule!,
        if (seed != null) 'seed': seed!,
        if (smea != null) 'smea': smea!,
        if (smeaDyn != null) 'smeaDyn': smeaDyn!,
        if (ucPreset != null) 'ucPreset': ucPreset!,
        if (qualityToggle != null) 'qualityToggle': qualityToggle!,
        if (transparentBackground != null)
          'transparentBackground': transparentBackground!,
        if (variety != null) 'variety': variety!,
        if (skipCfgBelowSigma != null) 'skipCfgBelowSigma': skipCfgBelowSigma!,
      };

  ImportedGenerateParams selecting(Set<String> keys) => ImportedGenerateParams(
        model: keys.contains('model') ? model : null,
        effort: keys.contains('effort') ? effort : null,
        positivePrompt: keys.contains('positivePrompt') ? positivePrompt : null,
        negativePrompt: keys.contains('negativePrompt') ? negativePrompt : null,
        stylePrompt: keys.contains('stylePrompt') ? stylePrompt : null,
        width: keys.contains('width') ? width : null,
        height: keys.contains('height') ? height : null,
        steps: keys.contains('steps') ? steps : null,
        cfgScale: keys.contains('cfgScale') ? cfgScale : null,
        cfgRescale: keys.contains('cfgRescale') ? cfgRescale : null,
        sampler: keys.contains('sampler') ? sampler : null,
        noiseSchedule: keys.contains('noiseSchedule') ? noiseSchedule : null,
        seed: keys.contains('seed') ? seed : null,
        smea: keys.contains('smea') ? smea : null,
        smeaDyn: keys.contains('smeaDyn') ? smeaDyn : null,
        ucPreset: keys.contains('ucPreset') ? ucPreset : null,
        qualityToggle: keys.contains('qualityToggle') ? qualityToggle : null,
        transparentBackground: keys.contains('transparentBackground')
            ? transparentBackground
            : null,
        variety: keys.contains('variety') ? variety : null,
        metadataReplay: keys.contains('skipCfgBelowSigma') ? metadataReplay : null,
      );
}

const importedGenerateParamKeys = <String>{
  'model',
  'effort',
  'positivePrompt',
  'negativePrompt',
  'stylePrompt',
  'width',
  'height',
  'steps',
  'cfgScale',
  'cfgRescale',
  'sampler',
  'noiseSchedule',
  'seed',
  'smea',
  'smeaDyn',
  'ucPreset',
  'qualityToggle',
  'transparentBackground',
  'variety',
};

enum ImageMetadataKind { novelAi, stableDiffusion, comfyUi, unknown }

class ImageMetadataEntry {
  final String key;
  final String value;
  final String group;

  const ImageMetadataEntry({
    required this.key,
    required this.value,
    required this.group,
  });
}

class ImageMetadataReport {
  final ImageMetadataKind kind;
  final String software;
  final ImportedGenerateParams imported;
  final List<CharCaptionItem> characterCaptions;
  final List<ImageMetadataEntry> entries;
  final Map<String, String> rawMetadata;
  final String rawText;
  final List<String> warnings;

  const ImageMetadataReport({
    required this.kind,
    required this.software,
    required this.imported,
    this.characterCaptions = const [],
    required this.entries,
    required this.rawMetadata,
    required this.rawText,
    this.warnings = const [],
  });
}

// Bound decompressed text separately from encoded image size.
const _maxMetadataBytes = 8 * 1024 * 1024;

class _MetadataSink extends ByteConversionSinkBase {
  final BytesBuilder bytes = BytesBuilder(copy: false);
  @override
  void add(List<int> chunk) {
    if (bytes.length + chunk.length > _maxMetadataBytes) {
      throw const FormatException('Image metadata is too large');
    }
    bytes.add(chunk);
  }

  @override
  void close() {}
}

Uint8List _inflateMetadata(List<int> bytes, {bool gzip = false}) {
  final sink = _MetadataSink();
  final decoder =
      (gzip ? GZipCodec().decoder : ZLibDecoder()).startChunkedConversion(sink);
  // Small input chunks bound expansion before the output sink can stop it.
  for (var i = 0; i < bytes.length; i += 256) {
    decoder.add(bytes.sublist(i, (i + 256).clamp(0, bytes.length)));
  }
  decoder.close();
  return sink.bytes.takeBytes();
}

Map<String, String> parsePngTextMetadata(Uint8List bytes) {
  const signature = <int>[137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 8) return {};
  for (var i = 0; i < 8; i++) {
    if (bytes[i] != signature[i]) return {};
  }
  final data = ByteData.sublistView(bytes);
  final result = <String, String>{};
  var offset = 8;
  while (offset + 12 <= bytes.length) {
    final length = data.getUint32(offset);
    if (length > bytes.length - offset - 12) break;
    final type = latin1.decode(bytes.sublist(offset + 4, offset + 8));
    if (type == 'IEND') break;
    try {
      if (length <= _maxMetadataBytes) {
        final chunk =
            Uint8List.sublistView(bytes, offset + 8, offset + 8 + length);
        if (type == 'eXIf') {
          result.addAll(_readTiffMetadata(chunk, 0));
        } else if (type == 'tEXt' || type == 'zTXt' || type == 'iTXt') {
          final end = chunk.indexOf(0);
          if (end > 0 && end <= 79) {
            final key = latin1.decode(chunk.sublist(0, end));
            List<int>? text;
            if (type == 'tEXt') text = chunk.sublist(end + 1);
            if (type == 'zTXt' &&
                end + 2 < chunk.length &&
                chunk[end + 1] == 0) {
              text = _inflateMetadata(chunk.sublist(end + 2));
            }
            if (type == 'iTXt' &&
                end + 3 < chunk.length &&
                chunk[end + 2] == 0) {
              final languageEnd = chunk.indexOf(0, end + 3);
              final translatedEnd =
                  languageEnd < 0 ? -1 : chunk.indexOf(0, languageEnd + 1);
              if (translatedEnd >= 0 && chunk[end + 1] <= 1) {
                final payload = chunk.sublist(translatedEnd + 1);
                text =
                    chunk[end + 1] == 1 ? _inflateMetadata(payload) : payload;
              }
            }
            if (text != null) {
              if (type == 'iTXt') {
                result[key] = utf8.decode(text, allowMalformed: true);
              } else {
                try { result[key] = utf8.decode(text); }
                catch (_) { result[key] = latin1.decode(text); }
              }
            }
          }
        }
      }
    } catch (_) {
      // One malformed optional chunk must not hide other usable metadata.
    }
    offset += 12 + length;
  }
  return result;
}

Map<String, String> _readStealthMetadata(Uint8List bytes) {
  if (bytes.length < 33 ||
      bytes.length > 64 * 1024 * 1024) return {};
  final isPng = const [137, 80, 78, 71, 13, 10, 26, 10]
      .asMap().entries.every((e) => bytes[e.key] == e.value);
  final isWebp = latin1.decode(bytes.sublist(0, 4)) == 'RIFF' &&
      latin1.decode(bytes.sublist(8, 12)) == 'WEBP';
  if (!isPng && !isWebp) return {};
  try {
    final image_lib.Decoder decoder =
        isPng ? image_lib.PngDecoder(maxPixels: 16 * 1024 * 1024)
              : (image_lib.WebPDecoder()..maxPixels = 16 * 1024 * 1024);
    // Optional PNG text/ICC metadata is already handled separately.
    final input = isPng ? _metadataPixelPng(bytes) : bytes;
    final info = decoder.startDecode(input);
    if (info == null ||
        info.width * info.height > 16 * 1024 * 1024 ||
        info.width * info.height < 152) return {};
    // WebP inverse palette transforms mutate the decoder info object.
    final expectedWidth = info.width, expectedHeight = info.height;
    final image = decoder.decodeFrame(0);
    if (image == null || image.width != expectedWidth || image.height != expectedHeight) return {};
    var cursor = 0;
    final capacity = image.width * image.height;
    int readByte() {
      if (cursor + 8 > capacity) {
        throw const FormatException('Truncated stealth metadata');
      }
      var value = 0;
      for (var i = 0; i < 8; i++, cursor++) {
        final pixel = image.getPixel(cursor ~/ image.height, cursor % image.height);
        var alpha = (image.numChannels == 2 && !image.hasPalette ? pixel[1] : pixel.a).toInt();
        // Official Pillow conversion to RGBA uses the high byte for 16-bit PNG.
        if (image.format == image_lib.Format.uint16 && !image.hasPalette) alpha >>= 8;
        value = (value << 1) | (alpha & 1);
      }
      return value;
    }

    final signature =
        String.fromCharCodes(List.generate(15, (_) => readByte()));
    if (signature != 'stealth_pngcomp' && signature != 'stealth_pnginfo') {
      return {};
    }
    var bits = 0;
    for (var i = 0; i < 4; i++) {
      bits = (bits << 8) | readByte();
    }
    if (bits <= 0 ||
        bits % 8 != 0 ||
        bits > capacity - cursor ||
        bits ~/ 8 > _maxMetadataBytes) return {};
    final payload = List.generate(bits ~/ 8, (_) => readByte());
    final text = utf8.decode(signature == 'stealth_pngcomp'
        ? _inflateMetadata(payload, gzip: true)
        : payload);
    final decoded = jsonDecode(text);
    if (decoded is! Map) return {};
    return decoded.map((key, value) =>
        MapEntry(key.toString(), value is String ? value : jsonEncode(value)));
  } catch (_) {
    return {};
  }
}

Uint8List _metadataPixelPng(Uint8List bytes) {
  final data = ByteData.sublistView(bytes);
  final output = BytesBuilder(copy: false)..add(bytes.sublist(0, 8));
  const keep = {'IHDR', 'IDAT', 'IEND', 'PLTE', 'tRNS'};
  var offset = 8;
  while (offset + 12 <= bytes.length) {
    final length = data.getUint32(offset, Endian.big), end = offset + length + 12;
    if (end > bytes.length) throw const FormatException('Truncated PNG pixels');
    final type = latin1.decode(bytes.sublist(offset + 4, offset + 8));
    if (keep.contains(type)) output.add(bytes.sublist(offset, end));
    offset = end;
    if (type == 'IEND') return output.takeBytes();
  }
  throw const FormatException('Incomplete PNG pixels');
}

bool _hasUsableGenerationMetadata(Map<String, String> metadata) {
  if (metadata['parameters']?.trim().isNotEmpty == true) return true;
  for (final key in ['Comment', 'comment', 'prompt', 'workflow']) {
    try {
      final value = jsonDecode(metadata[key] ?? '');
      if ((value is Map || (key == 'workflow' && value is List)) && value.isNotEmpty) return true;
    } catch (_) {}
  }
  return false;
}

Map<String, String> parseImageTextMetadata(Uint8List bytes) {
  final png = parsePngTextMetadata(bytes);
  if (!_hasUsableGenerationMetadata(png)) {
    final stealth = _readStealthMetadata(bytes);
    if (stealth.isNotEmpty) {
      return _normalizeImageMetadata({...png, ...stealth});
    }
  }
  if (png.isNotEmpty) return _normalizeImageMetadata(png);
  final jpeg = _parseJpegMetadata(bytes);
  if (jpeg.isNotEmpty) return _normalizeImageMetadata(jpeg);
  return _normalizeImageMetadata(_parseWebpMetadata(bytes));
}

// EXIF UserComment often contains the same NovelAI JSON as PNG Comment.
Map<String, String> _normalizeImageMetadata(Map<String, String> metadata) {
  if (metadata.containsKey('Comment')) return metadata;
  for (final key in ['UserComment', 'XPComment', 'ImageDescription']) {
    try {
      final value = jsonDecode(metadata[key] ?? '');
      if (value is! Map) continue;
      if (value['Comment'] != null) {
        return {
          ...value.map((k, v) =>
              MapEntry(k.toString(), v is String ? v : jsonEncode(v))),
          ...metadata
        };
      }
      if (value['prompt'] is String || value['v4_prompt'] is Map) {
        return {...metadata, 'Comment': jsonEncode(value)};
      }
    } catch (_) {}
  }
  return metadata;
}

Map<String, String> _parseJpegMetadata(Uint8List bytes) {
  if (bytes.length < 4 || bytes[0] != 0xff || bytes[1] != 0xd8) return {};
  var offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] != 0xff) {
      offset++;
      continue;
    }
    final marker = bytes[offset + 1];
    if (marker == 0xda || marker == 0xd9) break;
    if (marker == 0x00 ||
        marker == 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    final length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (length < 2 || offset + 2 + length > bytes.length) break;
    if (marker == 0xe1 &&
        length >= 8 &&
        latin1.decode(bytes.sublist(offset + 4, offset + 10)) ==
            'Exif\u0000\u0000') {
      return _readTiffMetadata(
          Uint8List.sublistView(bytes, offset + 10, offset + 2 + length), 0);
    }
    offset += 2 + length;
  }
  return {};
}

Map<String, String> _parseWebpMetadata(Uint8List bytes) {
  if (bytes.length < 12 ||
      latin1.decode(bytes.sublist(0, 4)) != 'RIFF' ||
      latin1.decode(bytes.sublist(8, 12)) != 'WEBP') {
    return {};
  }
  final data = ByteData.sublistView(bytes);
  final end = data.getUint32(4, Endian.little) + 8;
  if (end < 12 || end > bytes.length) return {};
  final result = <String, String>{};
  var offset = 12;
  while (offset + 8 <= end) {
    final type = latin1.decode(bytes.sublist(offset, offset + 4));
    final length = data.getUint32(offset + 4, Endian.little);
    final start = offset + 8;
    if (start + length > end) break;
    if (type == 'EXIF' && length <= _maxMetadataBytes) {
      final hasPrefix = length >= 6 &&
          latin1.decode(bytes.sublist(start, start + 6)) == 'Exif\u0000\u0000';
      final exif = _normalizeImageMetadata(_readTiffMetadata(
          Uint8List.sublistView(
              bytes, start + (hasPrefix ? 6 : 0), start + length),
          0));
      result.addAll(exif);
      // Official NovelAI WebP maps EXIF Software to Source.
      if (exif.containsKey('Comment')) {
        if (!result.containsKey('Source') && exif.containsKey('Software')) {
          result['Source'] = exif['Software']!;
        }
        if (!result.containsKey('Description') && exif.containsKey('ImageDescription')) {
          result['Description'] = exif['ImageDescription']!;
        }
      }
    }
    offset = start + length + (length.isOdd ? 1 : 0);
  }
  return result;
}

Map<String, String> _readTiffMetadata(Uint8List bytes, int tiffStart) {
  if (tiffStart < 0 || tiffStart + 8 > bytes.length) return {};
  final byteOrder = latin1.decode(bytes.sublist(tiffStart, tiffStart + 2));
  final little = byteOrder == 'II';
  if (!little && byteOrder != 'MM') return {};
  final data = ByteData.sublistView(bytes);
  int u16(int offset) => data.getUint16(
        offset,
        little ? Endian.little : Endian.big,
      );
  int u32(int offset) => data.getUint32(
        offset,
        little ? Endian.little : Endian.big,
      );
  if (u16(tiffStart + 2) != 42) return {};

  final result = <String, String>{};
  final visited = <int>{};

  Uint8List? readValue(int entry, int type, int count) {
    final unit = switch (type) {
      1 || 2 || 7 => 1,
      3 => 2,
      4 => 4,
      _ => 0,
    };
    if (unit == 0 || count <= 0 || count > 16000000) return null;
    final size = unit * count;
    final start = size <= 4 ? entry + 8 : tiffStart + u32(entry + 8);
    if (start < 0 || start + size > bytes.length) return null;
    return Uint8List.sublistView(bytes, start, start + size);
  }

  String decodeAscii(Uint8List value) {
    final zero = value.indexOf(0);
    return utf8
        .decode(zero >= 0 ? value.sublist(0, zero) : value,
            allowMalformed: true)
        .trim();
  }

  String decodeUtf16(Uint8List value, {required bool littleEndian}) {
    final units = <int>[];
    for (var index = 0; index + 1 < value.length; index += 2) {
      final unit = littleEndian
          ? value[index] | (value[index + 1] << 8)
          : (value[index] << 8) | value[index + 1];
      if (unit != 0) units.add(unit);
    }
    return String.fromCharCodes(units).trim();
  }

  String decodeUserComment(Uint8List value) {
    if (value.length <= 8) return '';
    final marker = latin1.decode(value.sublist(0, 8), allowInvalid: true);
    var payload = Uint8List.sublistView(value, 8);
    if (marker.startsWith('ASCII')) return decodeAscii(payload);
    if (marker.startsWith('UNICODE')) {
      if (payload.length >= 2 && payload[0] == 0xff && payload[1] == 0xfe) {
        payload = Uint8List.sublistView(payload, 2);
        return decodeUtf16(payload, littleEndian: true);
      }
      if (payload.length >= 2 && payload[0] == 0xfe && payload[1] == 0xff) {
        payload = Uint8List.sublistView(payload, 2);
      }
      return decodeUtf16(payload, littleEndian: false);
    }
    return decodeAscii(value);
  }

  void visitIfd(int relativeOffset) {
    final ifd = tiffStart + relativeOffset;
    if (relativeOffset <= 0 ||
        visited.contains(ifd) ||
        visited.length >= 64 ||
        ifd + 2 > bytes.length) {
      return;
    }
    visited.add(ifd);
    final count = u16(ifd);
    if (count > 4096 || ifd + 2 + count * 12 > bytes.length) return;
    for (var index = 0; index < count; index++) {
      final entry = ifd + 2 + index * 12;
      final tag = u16(entry);
      final type = u16(entry + 2);
      final valueCount = u32(entry + 4);
      if (tag == 0x8769 || tag == 0x8825) {
        visitIfd(u32(entry + 8));
        continue;
      }
      final value = readValue(entry, type, valueCount);
      if (value == null) continue;
      if (tag == 0x010e) result['ImageDescription'] = decodeAscii(value);
      if (tag == 0x010d) result['Title'] = decodeAscii(value);
      if (tag == 0x0131) result['Software'] = decodeAscii(value);
      if (tag == 0x013b) result['Artist'] = decodeAscii(value);
      if (tag == 0x8298) result['Copyright'] = decodeAscii(value);
      if (tag == 0x9286) result['UserComment'] = decodeUserComment(value);
      if (tag == 0x9c9c) {
        result['XPComment'] = decodeUtf16(value, littleEndian: true);
      }
    }
  }

  visitIfd(u32(tiffStart + 4));
  for (final value in [
    result['UserComment'],
    result['XPComment'],
    result['ImageDescription'],
  ]) {
    if (value != null &&
        RegExp(r'(^|\n)Steps:\s*\d+', multiLine: true).hasMatch(value)) {
      result['parameters'] = value;
      break;
    }
  }
  return result;
}

Uint8List stripPngMetadata(Uint8List bytes) {
  const signature = <int>[137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 8) throw const FormatException('Privacy export requires PNG');
  for (var index = 0; index < signature.length; index++) {
    if (bytes[index] != signature[index]) throw const FormatException('Privacy export requires PNG');
  }
  // This synchronous privacy API accepts PNG only. Callers must not save
  // unsupported original bytes while presenting them as privacy-cleaned.
  if (bytes.length > 64 * 1024 * 1024) {
    throw const FormatException('PNG exceeds the metadata privacy size limit');
  }
  const pixelTypes = {'IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'};
  final data = ByteData.sublistView(bytes);
  final output = BytesBuilder(copy: false)..add(bytes.sublist(0, 8));
  final compressed = <Uint8List>[];
  var offset = 8, width = 0, height = 0, depth = 0, color = 0, interlace = 0;
  var seenHeader = false, seenPalette = false, seenData = false, seenTransparency = false;
  var paletteEntries = 0;
  var dataEnded = false, seenEnd = false;
  while (offset + 12 <= bytes.length) {
    final length = data.getUint32(offset, Endian.big);
    final end = offset + 12 + length;
    if (length > 0x7fffffff || end > bytes.length) {
      throw const FormatException('Truncated PNG chunk');
    }
    for (var i = offset + 4; i < offset + 8; i++) {
      if (!((bytes[i] >= 65 && bytes[i] <= 90) ||
          (bytes[i] >= 97 && bytes[i] <= 122))) {
        throw const FormatException('Invalid PNG chunk type');
      }
    }
    if ((bytes[offset + 6] & 32) != 0 ||
        getCrc32(Uint8List.sublistView(bytes, offset + 4, end - 4)) !=
            data.getUint32(end - 4, Endian.big)) {
      throw const FormatException('Invalid PNG chunk checksum or reserved bit');
    }
    final type = ascii.decode(bytes.sublist(offset + 4, offset + 8));
    if (!seenHeader && type != 'IHDR') {
      throw const FormatException('PNG must begin with IHDR');
    }
    if (type == 'IHDR') {
      if (seenHeader || length != 13) {
        throw const FormatException('Invalid or duplicate PNG IHDR');
      }
      seenHeader = true;
      width = data.getUint32(offset + 8);
      height = data.getUint32(offset + 12);
      depth = bytes[offset + 16];
      color = bytes[offset + 17];
      interlace = bytes[offset + 20];
      final depths = <int, Set<int>>{
        0: {1, 2, 4, 8, 16}, 2: {8, 16}, 3: {1, 2, 4, 8},
        4: {8, 16}, 6: {8, 16}
      };
      if (width == 0 || height == 0 || width * height > 16 * 1024 * 1024 ||
          depths[color]?.contains(depth) != true ||
          bytes[offset + 18] != 0 || bytes[offset + 19] != 0 || interlace > 1) {
        throw const FormatException('Unsupported PNG dimensions or pixel format');
      }
    } else if (type == 'PLTE') {
      if (seenPalette || seenData || length == 0 || length > 768 ||
          length % 3 != 0 || color == 0 || color == 4 ||
          (color == 3 && length ~/ 3 > (1 << depth))) {
        throw const FormatException('Invalid PNG palette');
      }
      seenPalette = true;
      paletteEntries = length ~/ 3;
    } else if (type == 'tRNS') {
      if (seenTransparency || seenData ||
          (color == 0 ? length != 2 : color == 2 ? length != 6 :
           color == 3 ? !seenPalette || length == 0 || length > paletteEntries : true)) {
        throw const FormatException('Invalid PNG transparency');
      }
      seenTransparency = true;
    } else if (type == 'IDAT') {
      if (dataEnded || (color == 3 && !seenPalette)) {
        throw const FormatException('Invalid PNG image data order');
      }
      seenData = true;
      compressed.add(Uint8List.sublistView(bytes, offset + 8, end - 4));
    } else if (type == 'IEND') {
      if (length != 0 || !seenData) {
        throw const FormatException('Invalid PNG IEND');
      }
      seenEnd = true;
    } else {
      if (seenData) dataEnded = true;
      // Do not silently sanitize just the first frame of an animated PNG.
      if (type == 'acTL' || type == 'fcTL' || type == 'fdAT' ||
          (bytes[offset + 4] & 32) == 0) {
        throw const FormatException('Unsupported PNG chunk for privacy export');
      }
    }
    if (pixelTypes.contains(type)) output.add(bytes.sublist(offset, end));
    offset = end;
    if (type == 'IEND') break;
  }
  if (!seenEnd) throw const FormatException('Incomplete PNG');
  // IEND is the image boundary: never retain a trailing metadata/payload stream.
  final stripped = output.takeBytes();
  final channels = <int, int>{0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[color]!;
  final passes = <(int, int)>[];
  void pass(int x, int y, int dx, int dy) {
    if (width <= x || height <= y) return;
    final columns = (width - x + dx - 1) ~/ dx;
    final rows = (height - y + dy - 1) ~/ dy;
    passes.add(((columns * channels * depth + 7) ~/ 8, rows));
  }
  if (interlace == 0) {
    pass(0, 0, 1, 1);
  } else {
    for (final p in const [(0,0,8,8), (4,0,8,8), (0,4,4,8),
      (2,0,4,4), (0,2,2,4), (1,0,2,2), (0,1,1,2)]) {
      pass(p.$1, p.$2, p.$3, p.$4);
    }
  }
  try {
    final sink = _PngPrivacyPixelSink(passes);
    final inflate = ZLibDecoder().startChunkedConversion(sink);
    for (final chunk in compressed) {
      for (var i = 0; i < chunk.length; i += 4096) {
        inflate.add(Uint8List.sublistView(chunk, i, (i + 4096).clamp(0, chunk.length)));
      }
    }
    inflate.close();
    final decoder = image_lib.PngDecoder(maxPixels: 16 * 1024 * 1024);
    final info = decoder.startDecode(_metadataPixelPng(stripped));
    final pixels = info == null ? null : decoder.decodeFrame(0);
    if (pixels == null || pixels.width != width || pixels.height != height) {
      throw const FormatException('PNG pixels cannot be verified');
    }
    if (color == 3 && pixels.any((pixel) => pixel.index >= paletteEntries)) {
      throw const FormatException('PNG pixel references a missing palette entry');
    }
    final is16 = depth == 16;
    if (is16 && pixels.format != image_lib.Format.uint16) {
      throw const FormatException('16-bit PNG precision could not be preserved');
    }
    final clean = image_lib.Image(width: width, height: height,
        format: is16 ? image_lib.Format.uint16 : image_lib.Format.uint8,
        numChannels: 4);
    final maximum = is16 ? 65535 : 255;
    // Read the native channels, never carrying text, EXIF, ICC, XMP, custom
    // chunks, palette metadata or any other source object into the fresh PNG.
    List<int> rgba(image_lib.Pixel pixel) {
      if (!pixels.hasPalette && pixels.numChannels <= 2) {
        var gray = pixel[0].toInt();
        if (depth < 8) gray = (gray * 255 / ((1 << depth) - 1)).round();
        return [gray, gray, gray,
          pixels.numChannels == 2 ? pixel[1].toInt() : maximum];
      }
      return [pixel.r.toInt(),pixel.g.toInt(),pixel.b.toInt(),pixel.a.toInt()];
    }
    final opaque = pixels.every((pixel) =>
        rgba(pixel)[3] >= (is16 ? 254 * 257 : 254));
    // No signature/length recognition is involved. Reset every RGB and alpha
    // carrier bit even when a header is damaged or the payload is unfamiliar.
    for (final pixel in pixels) {
      final values = rgba(pixel);
      clean.setPixelRgba(pixel.x, pixel.y,
          is16 ? _privacyEven16(values[0]) : values[0] & 254,
          is16 ? _privacyEven16(values[1]) : values[1] & 254,
          is16 ? _privacyEven16(values[2]) : values[2] & 254,
          opaque ? maximum : is16 ? _privacyEven16(values[3]) : values[3] & 254);
    }
    return image_lib.encodePng(clean);
  } on FormatException {
    rethrow;
  } catch (_) {
    throw const FormatException('PNG pixels could not be sanitized safely');
  }
}

// Preserve 16-bit sample detail while neutralizing native LSB, Pillow high-byte
// LSB, and round(sample/257) LSB. Pick the closest valid native sample, not an
// 8-bit sample multiplied by 257. Each 8-bit interpretation changes by <= 1.
int _privacyEven16(int value) {
  final high = value >> 8, rounded = (value / 257).round();
  var best = -1, distance = 65536;
  for (final h in [high & 254, (high & 254) + 2]) {
    if (h > 254 || (h - high).abs() > 1 || (h - rounded).abs() > 1) continue;
    final low = (256 * h > 257 * h - 128 ? 256 * h : 257 * h - 128);
    final upper = (256 * h + 255 < 257 * h + 128 ? 256 * h + 255 : 257 * h + 128);
    final lowEven = ((low + 1) ~/ 2) * 2, upperEven = (upper ~/ 2) * 2;
    final candidate = (value & 65534).clamp(lowEven, upperEven);
    final delta = (candidate - value).abs();
    if (delta < distance || (delta == distance && candidate < best)) {
      best = candidate; distance = delta;
    }
  }
  if (best < 0) throw const FormatException('16-bit PNG sample cannot be cleaned safely');
  return best;
}

// Bound decompression by exact PNG scanline geometry without allocating the
// inflated image. Also reject incomplete/extra rows and invalid filter bytes.
class _PngPrivacyPixelSink extends ByteConversionSinkBase {
  final List<(int, int)> passes;
  var pass = 0, row = 0, remaining = 0;
  _PngPrivacyPixelSink(this.passes);
  @override
  void add(List<int> chunk) {
    var cursor = 0;
    while (cursor < chunk.length) {
      if (pass >= passes.length) throw const FormatException('Extra PNG pixel data');
      if (remaining == 0) {
        if (chunk[cursor++] > 4) throw const FormatException('Invalid PNG filter');
        remaining = passes[pass].$1;
      }
      final count = remaining < chunk.length - cursor ? remaining : chunk.length - cursor;
      cursor += count;
      remaining -= count;
      if (remaining == 0 && ++row == passes[pass].$2) { pass++; row = 0; }
    }
  }
  @override
  void close() {
    if (pass != passes.length || remaining != 0) {
      throw const FormatException('Truncated PNG pixel data');
    }
  }
}

ImportedGenerateParams parseImportedGenerateParams(
  Map<String, String> metadata,
) {
  Map<String, dynamic> comment = const {};
  try {
    final decoded = jsonDecode(metadata['Comment'] ?? '{}');
    if (decoded is Map) comment = Map<String, dynamic>.from(decoded);
  } catch (_) {
    comment = const {};
  }
  final samplerValues = naiSamplers.map((item) => item.value).toSet();
  final modelCandidate = comment['model'] is String
      ? comment['model'] as String
      : metadata['Source'];
  final v4Prompt = _mapValue(comment['v4_prompt']);
  final v4PromptCaption = _mapValue(v4Prompt?['caption']);
  final v4Negative = _mapValue(comment['v4_negative_prompt']);
  final v4NegativeCaption = _mapValue(v4Negative?['caption']);
  final prompt = _nonEmpty(v4PromptCaption?['base_caption']?.toString()) ??
      metadata['Description'] ??
      (comment['prompt'] is String ? comment['prompt'] as String : null);
  final negativePrompt =
      _nonEmpty(v4NegativeCaption?['base_caption']?.toString()) ??
          (comment['uc'] is String ? _nonEmpty(comment['uc'] as String) : null);
  final isNovelAi = '${metadata['Software'] ?? ''} ${metadata['Source'] ?? ''}'
          .toLowerCase()
          .contains('novelai') ||
      v4Prompt != null;

  return ImportedGenerateParams(
    model: _naiModel(modelCandidate),
    effort: _naiModel(modelCandidate) != null ? modelCandidate.toString().contains('-medium') ? 'medium' : 'high' : null,
    positivePrompt: _nonEmpty(prompt),
    negativePrompt: negativePrompt,
    stylePrompt: isNovelAi ? '' : null,
    width: _intValue(comment['width']),
    height: _intValue(comment['height']),
    steps: _intValue(comment['steps']),
    cfgScale: _doubleValue(comment['scale']),
    cfgRescale: _doubleValue(comment['cfg_rescale']),
    sampler: comment['sampler'] is String &&
            samplerValues.contains(comment['sampler'])
        ? comment['sampler'] as String
        : null,
    noiseSchedule: comment['noise_schedule'] is String
        ? comment['noise_schedule'] as String
        : null,
    seed: _intValue(comment['seed']),
    smea: comment['sm'] is bool ? comment['sm'] as bool : null,
    smeaDyn: comment['sm_dyn'] is bool ? comment['sm_dyn'] as bool : null,
    ucPreset: isNovelAi ? 3 : null,
    qualityToggle: isNovelAi ? false : null,
    transparentBackground:
        isNovelAi && comment['tag_hint_transparent_background'] == true
            ? true
            : null,
    variety: isNovelAi ? comment['skip_cfg_above_sigma'] == 58 : null,
    metadataReplay: isNovelAi && _naiModel(modelCandidate) != null
        ? normalizeMetadataReplay(
            {'model': _naiModel(modelCandidate), 'parameters': comment})
        : null,
  );
}

Map<String, dynamic>? _mapValue(Object? value) =>
    value is Map ? Map<String, dynamic>.from(value) : null;

String? _naiModel(Object? value) {
  if (value is! String) return null;
  final base = value.replaceFirst(RegExp(r'-medium(?=-inpainting$|$)'), '');
  if (naiModels.any((item) => item.value == base)) return base;
  final name = value.toLowerCase();
  if (name.contains('furry') && name.contains('v3')) {
    return 'nai-diffusion-furry-3';
  }
  if (name.contains('v5')) {
    return name.contains('curated')
        ? 'nai-diffusion-5-curated'
        : 'nai-diffusion-5-full';
  }
  if (name.contains('v4.5') || name.contains('v4 5')) {
    return name.contains('curated')
        ? 'nai-diffusion-4-5-curated'
        : 'nai-diffusion-4-5-full';
  }
  if (name.contains('v4')) {
    return name.contains('curated')
        ? 'nai-diffusion-4-curated'
        : 'nai-diffusion-4-full';
  }
  if (name.contains('v3')) return 'nai-diffusion-3';
  return null;
}

List<CharCaptionItem> parseNovelAiCharacterCaptions(
    Map<String, String> metadata) {
  Map<String, dynamic> comment = const {};
  try {
    final decoded =
        jsonDecode(metadata['Comment'] ?? metadata['comment'] ?? '{}');
    if (decoded is Map) comment = Map<String, dynamic>.from(decoded);
  } catch (_) {
    return const [];
  }
  final prompt = _mapValue(comment['v4_prompt']);
  final caption = _mapValue(prompt?['caption']);
  final negative = _mapValue(comment['v4_negative_prompt']);
  final negativeCaption = _mapValue(negative?['caption']);
  final positives = caption?['char_captions'] is List
      ? caption!['char_captions'] as List
      : const [];
  final negatives = negativeCaption?['char_captions'] is List
      ? negativeCaption!['char_captions'] as List
      : const [];
  final useCoords = prompt?['use_coords'] == true ||
      (prompt?['use_coords'] == null && comment['use_coords'] == true);
  final output = <CharCaptionItem>[];
  for (var index = 0; index < positives.length && output.length < 32; index++) {
    final item = _mapValue(positives[index]);
    final value = _nonEmpty(item?['char_caption']?.toString());
    if (value == null) continue;
    final negativeItem =
        index < negatives.length ? _mapValue(negatives[index]) : null;
    final centers =
        item?['centers'] is List ? item!['centers'] as List : const [];
    final center = centers.isNotEmpty ? _mapValue(centers.first) : null;
    output.add(CharCaptionItem(
      prompt: value,
      negativePrompt:
          _nonEmpty(negativeItem?['char_caption']?.toString()) ?? '',
      useCoords: useCoords,
      x: _doubleValue(center?['x']) ?? 0.5,
      y: _doubleValue(center?['y']) ?? 0.5,
    ));
  }
  return output;
}

String? _nonEmpty(String? value) {
  final normalized = value?.trim();
  return normalized == null || normalized.isEmpty ? null : normalized;
}

int? _intValue(Object? value) {
  if (value is num && value.isFinite) return value.round();
  if (value is String) return double.tryParse(value.trim())?.round();
  return null;
}

double? _doubleValue(Object? value) {
  if (value is num && value.isFinite) return value.toDouble();
  if (value is String) return double.tryParse(value.trim());
  return null;
}

String? _textValue(Object? value) {
  if (value is! String || value.trim().isEmpty) return null;
  return value.trim();
}

String? _naiSampler(Object? value) {
  final text = _textValue(value);
  if (text == null) return null;
  if (naiSamplers.any((item) => item.value == text)) return text;
  final normalized = text
      .toLowerCase()
      .replaceAll(RegExp(r'[._-]+'), ' ')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
  return const {
    'euler a': 'k_euler_ancestral',
    'euler ancestral': 'k_euler_ancestral',
    'euler': 'k_euler',
    'dpm++ 2m': 'k_dpmpp_2m',
    'dpmpp 2m': 'k_dpmpp_2m',
    'dpm++ 2m sde': 'k_dpmpp_2m_sde',
    'dpmpp 2m sde': 'k_dpmpp_2m_sde',
    'dpm++ sde': 'k_dpmpp_sde',
    'dpmpp sde': 'k_dpmpp_sde',
    'dpm++ 2s a': 'k_dpmpp_2s_ancestral',
    'dpm++ 2s ancestral': 'k_dpmpp_2s_ancestral',
    'ddim': 'ddim_v3',
    'ddim v3': 'ddim_v3',
  }[normalized];
}

String? _naiScheduler(Object? value) {
  final text = _textValue(value)?.toLowerCase();
  if (text == null) return null;
  if (text.contains('karras')) return 'karras';
  if (text.contains('exponential')) return 'exponential';
  if (text == 'normal' || text == 'simple' || text == 'native') {
    return 'native';
  }
  return null;
}

class _StableDiffusionInfo {
  final String? prompt;
  final String? negativePrompt;
  final Map<String, String> parameters;

  const _StableDiffusionInfo({
    required this.prompt,
    required this.negativePrompt,
    required this.parameters,
  });
}

_StableDiffusionInfo _parseStableDiffusionParameters(String text) {
  final normalized = text.replaceAll(RegExp(r'\r\n?'), '\n').trim();
  final markers = RegExp(r'(^|\n)Steps:\s*', multiLine: true)
      .allMatches(normalized)
      .toList();
  if (markers.isEmpty) {
    return const _StableDiffusionInfo(
        prompt: null, negativePrompt: null, parameters: {});
  }
  final marker = markers.last;
  final markerStart = marker.start;
  final parameterStart =
      markerStart + (marker.group(0)?.startsWith('\n') == true ? 1 : 0);
  final promptBlock = normalized.substring(0, markerStart).trim();
  final parameterText = normalized.substring(parameterStart).trim();
  const negativeMarker = '\nNegative prompt:';
  final negativeAt = promptBlock.lastIndexOf(negativeMarker);
  final prompt =
      (negativeAt >= 0 ? promptBlock.substring(0, negativeAt) : promptBlock)
          .trim();
  final negative = negativeAt >= 0
      ? promptBlock.substring(negativeAt + negativeMarker.length).trim()
      : '';

  final values = <String, String>{};
  final matches = RegExp(
    r'(?:^|,\s)([A-Za-z][A-Za-z0-9 +_./()%-]*?):\s',
  ).allMatches(parameterText).toList();
  for (var index = 0; index < matches.length; index++) {
    final match = matches[index];
    final key = match.group(1)!.trim();
    final end = index + 1 < matches.length
        ? matches[index + 1].start
        : parameterText.length;
    values[key] = parameterText
        .substring(match.end, end)
        .replaceFirst(RegExp(r',\s*$'), '')
        .trim();
  }
  return _StableDiffusionInfo(
    prompt: prompt.isEmpty ? null : prompt,
    negativePrompt: negative.isEmpty ? null : negative,
    parameters: values,
  );
}

ImportedGenerateParams _importedFromStableDiffusion(_StableDiffusionInfo info) {
  final p = info.parameters;
  final size = RegExp(r'(\d+)\s*[x×]\s*(\d+)', caseSensitive: false)
      .firstMatch(p['Size'] ?? '');
  final scheduler = p['Scheduler'] ?? p['Schedule type'];
  return ImportedGenerateParams(
    positivePrompt: info.prompt,
    negativePrompt: info.negativePrompt,
    steps: _intValue(p['Steps']),
    cfgScale: _doubleValue(p['CFG scale'] ?? p['CFG']),
    seed: _intValue(p['Seed']),
    width: size == null ? _intValue(p['Width']) : int.parse(size.group(1)!),
    height: size == null ? _intValue(p['Height']) : int.parse(size.group(2)!),
    sampler: _naiSampler(p['Sampler']),
    noiseSchedule: _naiScheduler(scheduler),
  );
}

Map<String, dynamic>? _jsonMap(String? value) {
  if (value == null || value.isEmpty) return null;
  try {
    final decoded = jsonDecode(value);
    return decoded is Map ? Map<String, dynamic>.from(decoded) : null;
  } catch (_) {
    return null;
  }
}

Object? _jsonValue(String? value) {
  if (value == null || value.isEmpty) return null;
  try {
    return jsonDecode(value);
  } catch (_) {
    return null;
  }
}

const _comfyWidgetKeys = <String, List<String>>{
  'KSampler': [
    'Seed',
    'Seed mode',
    'Steps',
    'CFG scale',
    'Sampler',
    'Scheduler',
    'Denoise'
  ],
  'KSamplerAdvanced': [
    'Add noise',
    'Noise seed',
    'Seed mode',
    'Steps',
    'CFG scale',
    'Sampler',
    'Scheduler',
    'Start step',
    'End step',
    'Return with leftover noise'
  ],
  'CheckpointLoaderSimple': ['Model'],
  'CheckpointLoader': ['Model', 'Config'],
  'UNETLoader': ['Model', 'Weight dtype'],
  'VAELoader': ['VAE'],
  'CLIPLoader': ['CLIP model', 'CLIP type', 'Device'],
  'DualCLIPLoader': ['CLIP model 1', 'CLIP model 2', 'CLIP type', 'Device'],
  'CLIPTextEncode': ['Prompt'],
  'EmptyLatentImage': ['Width', 'Height', 'Batch size'],
  'EmptySD3LatentImage': ['Width', 'Height', 'Batch size'],
  'LatentUpscaleBy': ['Upscale method', 'Upscale scale'],
  'LatentUpscale': ['Upscale method', 'Width', 'Height', 'Crop'],
  'LoraLoader': ['LoRA', 'LoRA model strength', 'LoRA CLIP strength'],
  'LoraLoaderModelOnly': ['LoRA', 'LoRA model strength'],
  'ControlNetLoader': ['ControlNet model'],
  'LoadImage': ['Input image', 'Upload mode'],
  'SaveImage': ['Filename prefix'],
  'PreviewImage': [],
  'FluxGuidance': ['Guidance'],
  'CFGGuider': ['CFG scale'],
  'BasicScheduler': ['Scheduler', 'Steps', 'Denoise'],
  'RandomNoise': ['Seed', 'Seed mode'],
};

ImportedGenerateParams _mergeImported(
  ImportedGenerateParams primary,
  ImportedGenerateParams fallback,
) =>
    ImportedGenerateParams(
      model: primary.model ?? fallback.model,
      effort: primary.effort ?? fallback.effort,
      positivePrompt: primary.positivePrompt ?? fallback.positivePrompt,
      negativePrompt: primary.negativePrompt ?? fallback.negativePrompt,
      width: primary.width ?? fallback.width,
      height: primary.height ?? fallback.height,
      steps: primary.steps ?? fallback.steps,
      cfgScale: primary.cfgScale ?? fallback.cfgScale,
      cfgRescale: primary.cfgRescale ?? fallback.cfgRescale,
      sampler: primary.sampler ?? fallback.sampler,
      noiseSchedule: primary.noiseSchedule ?? fallback.noiseSchedule,
      seed: primary.seed ?? fallback.seed,
      smea: primary.smea ?? fallback.smea,
      smeaDyn: primary.smeaDyn ?? fallback.smeaDyn,
    );

({ImportedGenerateParams imported, List<ImageMetadataEntry> entries})
    _inspectComfyWorkflow(String? value) {
  final decoded = _jsonValue(value);
  final rawNodes = decoded is List
      ? decoded
      : decoded is Map && decoded['nodes'] is List
          ? decoded['nodes'] as List
          : const [];
  final entries = <ImageMetadataEntry>[];
  var imported = const ImportedGenerateParams();
  void add(String key, Object? raw, String type, Object? id) {
    if (raw == null || raw == '') return;
    final group = RegExp(r'model|vae|clip|lora|controlnet|dtype|config',
                caseSensitive: false)
            .hasMatch(key)
        ? 'model'
        : RegExp(r'width|height|size|upscale|crop|image', caseSensitive: false)
                .hasMatch(key)
            ? 'image'
            : 'generation';
    final text = raw is String ? raw : _metadataValue(raw);
    entries.add(ImageMetadataEntry(
      key: key,
      value: rawNodes.length > 1 ? '[$type #${id ?? '?'}] $text' : text,
      group: group,
    ));
  }

  for (final rawNode in rawNodes) {
    if (rawNode is! Map) continue;
    final node = Map<String, dynamic>.from(rawNode);
    if (_intValue(node['mode']) == 4) continue;
    final type = _textValue(node['type']) ?? 'ComfyUI node';
    final widgets = node['widgets_values'] is List
        ? node['widgets_values'] as List
        : const [];
    final known = _comfyWidgetKeys[type];
    if (known != null) {
      for (var index = 0; index < known.length; index++) {
        add(known[index], index < widgets.length ? widgets[index] : null, type,
            node['id']);
      }
    } else if (node['inputs'] is List) {
      var widgetIndex = 0;
      for (final rawInput in node['inputs'] as List) {
        if (rawInput is! Map || rawInput['widget'] == null) continue;
        if (rawInput['link'] != null) continue;
        add(
            '$type · ${rawInput['label'] ?? rawInput['name'] ?? 'Value ${widgetIndex + 1}'}',
            widgetIndex < widgets.length ? widgets[widgetIndex] : null,
            type,
            node['id']);
        widgetIndex++;
      }
    }
    if (type == 'KSampler') {
      imported = _mergeImported(
        ImportedGenerateParams(
          seed: widgets.isNotEmpty ? _intValue(widgets[0]) : null,
          steps: widgets.length > 2 ? _intValue(widgets[2]) : null,
          cfgScale: widgets.length > 3 ? _doubleValue(widgets[3]) : null,
          sampler:
              widgets.length > 4 ? _naiSampler(_textValue(widgets[4])) : null,
          noiseSchedule:
              widgets.length > 5 ? _naiScheduler(_textValue(widgets[5])) : null,
        ),
        imported,
      );
    } else if (type == 'EmptyLatentImage' || type == 'EmptySD3LatentImage') {
      imported = _mergeImported(
          ImportedGenerateParams(
            width: widgets.isNotEmpty ? _intValue(widgets[0]) : null,
            height: widgets.length > 1 ? _intValue(widgets[1]) : null,
          ),
          imported);
    } else if (type == 'CLIPTextEncode' && imported.positivePrompt == null) {
      imported = _mergeImported(
          ImportedGenerateParams(
              positivePrompt:
                  widgets.isNotEmpty ? _textValue(widgets[0]) : null),
          imported);
    }
  }
  final seen = <String>{};
  return (
    imported: imported,
    entries: entries
        .where((entry) => seen.add('${entry.key}\u0000${entry.value}'))
        .toList(),
  );
}

String? _referenceId(Object? value) {
  if (value is! List || value.isEmpty) return null;
  final id = value.first;
  return id is String || id is num ? id.toString() : null;
}

Map<String, dynamic>? _comfyNode(
  Map<String, dynamic> prompt,
  String id,
) {
  final value = prompt[id];
  return value is Map ? Map<String, dynamic>.from(value) : null;
}

Map<String, dynamic>? _findComfyUpstream(
  Map<String, dynamic> prompt,
  Object? start,
  bool Function(Map<String, dynamic>) predicate,
) {
  final first = _referenceId(start);
  if (first == null) return null;
  final queue = <String>[first];
  final seen = <String>{};
  while (queue.isNotEmpty) {
    final id = queue.removeAt(0);
    if (!seen.add(id)) continue;
    final node = _comfyNode(prompt, id);
    if (node == null) continue;
    if (predicate(node)) return node;
    final inputs = node['inputs'];
    if (inputs is! Map) continue;
    for (final value in inputs.values) {
      final next = _referenceId(value);
      if (next != null) queue.add(next);
    }
  }
  return null;
}

String? _comfyClass(Map<String, dynamic> node) =>
    _textValue(node['class_type']);

Map<String, dynamic> _comfyInputs(Map<String, dynamic>? node) {
  final value = node?['inputs'];
  return value is Map ? Map<String, dynamic>.from(value) : {};
}

String? _comfyText(Map<String, dynamic> prompt, Object? reference) {
  final node = _findComfyUpstream(prompt, reference, (candidate) {
    final inputs = _comfyInputs(candidate);
    return (_comfyClass(candidate) ?? '').contains('CLIPTextEncode') ||
        inputs['text'] is String;
  });
  return _textValue(_comfyInputs(node)['text']);
}

({
  ImportedGenerateParams imported,
  List<ImageMetadataEntry> entries,
  List<String> warnings
}) _inspectComfy(Map<String, String> metadata) {
  final workflow = _inspectComfyWorkflow(metadata['workflow']);
  final prompt = _jsonMap(metadata['prompt']);
  if (prompt == null) {
    return (
      imported: workflow.imported,
      entries: workflow.entries,
      warnings: const [
        'ComfyUI prompt JSON is missing or malformed; the raw workflow is still available.'
      ],
    );
  }
  Map<String, dynamic>? sampler;
  for (final entry in prompt.entries) {
    final node = entry.value is Map
        ? Map<String, dynamic>.from(entry.value as Map)
        : null;
    if (node != null && (_comfyClass(node) ?? '').contains('KSampler')) {
      sampler = node;
      break;
    }
  }
  if (sampler == null) {
    return (
      imported: workflow.imported,
      entries: workflow.entries,
      warnings: const [
        'No compatible ComfyUI KSampler node was found; view the raw workflow for all node data.'
      ],
    );
  }
  final inputs = _comfyInputs(sampler);
  final latent = _findComfyUpstream(prompt, inputs['latent_image'], (node) {
    final values = _comfyInputs(node);
    return _intValue(values['width']) != null &&
        _intValue(values['height']) != null;
  });
  final checkpoint = _findComfyUpstream(prompt, inputs['model'], (node) {
    final values = _comfyInputs(node);
    return values['ckpt_name'] is String ||
        (_comfyClass(node) ?? '').contains('CheckpointLoader');
  });
  final latentInputs = _comfyInputs(latent);
  final checkpointInputs = _comfyInputs(checkpoint);
  final positive = _comfyText(prompt, inputs['positive']);
  final negative = _comfyText(prompt, inputs['negative']);
  final samplerName = _textValue(inputs['sampler_name']);
  final scheduler = _textValue(inputs['scheduler']);
  final model = _textValue(checkpointInputs['ckpt_name']);

  final entries = <ImageMetadataEntry>[
    if (positive != null)
      ImageMetadataEntry(
          key: 'Positive prompt', value: positive, group: 'generation'),
    if (negative != null)
      ImageMetadataEntry(
          key: 'Negative prompt', value: negative, group: 'generation'),
    if (_intValue(inputs['seed']) case final value?)
      ImageMetadataEntry(
          key: 'Seed', value: value.toString(), group: 'generation'),
    if (_intValue(inputs['steps']) case final value?)
      ImageMetadataEntry(
          key: 'Steps', value: value.toString(), group: 'generation'),
    if (_doubleValue(inputs['cfg']) case final value?)
      ImageMetadataEntry(
          key: 'CFG scale', value: value.toString(), group: 'generation'),
    if (samplerName != null)
      ImageMetadataEntry(
          key: 'Sampler', value: samplerName, group: 'generation'),
    if (scheduler != null)
      ImageMetadataEntry(
          key: 'Scheduler', value: scheduler, group: 'generation'),
    if (_doubleValue(inputs['denoise']) case final value?)
      ImageMetadataEntry(
          key: 'Denoise', value: value.toString(), group: 'generation'),
    if (_intValue(latentInputs['width']) case final value?)
      ImageMetadataEntry(key: 'Width', value: value.toString(), group: 'image'),
    if (_intValue(latentInputs['height']) case final value?)
      ImageMetadataEntry(
          key: 'Height', value: value.toString(), group: 'image'),
    if (model != null)
      ImageMetadataEntry(key: 'Model', value: model, group: 'model'),
  ];

  final promptImported = ImportedGenerateParams(
    positivePrompt: positive,
    negativePrompt: negative,
    steps: _intValue(inputs['steps']),
    cfgScale: _doubleValue(inputs['cfg']),
    seed: _intValue(inputs['seed']),
    width: _intValue(latentInputs['width']),
    height: _intValue(latentInputs['height']),
    sampler: _naiSampler(samplerName),
    noiseSchedule: _naiScheduler(scheduler),
  );
  final seen = <String>{};
  return (
    imported: _mergeImported(promptImported, workflow.imported),
    entries: [...entries, ...workflow.entries]
        .where((entry) => seen.add('${entry.key}\u0000${entry.value}'))
        .toList(),
    warnings: const [],
  );
}

String _rawMetadataText(Map<String, String> metadata) => metadata.entries
    .map((entry) => '${entry.key}\n${entry.value}')
    .join('\n\n');

String _metadataValue(Object? value) {
  if (value is String) return value;
  if (value == null) return 'null';
  if (value is Map || value is List) {
    const encoder = JsonEncoder.withIndent('  ');
    return encoder.convert(value);
  }
  return value.toString();
}

/// A NovelAI-signed image with a structured generation Comment. A coexisting
/// A1111-style `parameters` summary has no character prompts or exact flags,
/// so it must not outrank the structured NovelAI data.
bool _hasNovelAiGenerationComment(Map<String, String> metadata) {
  final signature =
      '${metadata['Software'] ?? metadata['software'] ?? ''} ${metadata['Source'] ?? metadata['source'] ?? ''}';
  Map? comment;
  try {
    final decoded = jsonDecode(metadata['Comment'] ?? metadata['comment'] ?? '');
    if (decoded is Map) comment = decoded;
  } catch (_) {
    return false;
  }
  if (comment == null) return false;
  final hasPrompt = comment['prompt'] is String || comment['v4_prompt'] is Map;
  final hasGeneration = ['steps', 'seed', 'sampler'].any(comment.containsKey);
  return hasPrompt &&
      hasGeneration &&
      (signature.toLowerCase().contains('novelai') || comment['v4_prompt'] is Map);
}

ImageMetadataReport inspectImageMetadata(Map<String, String> metadata) {
  final lower = <String, String>{
    for (final entry in metadata.entries) entry.key.toLowerCase(): entry.value,
  };
  final software = metadata['Software'] ?? metadata['software'] ?? '';
  final parameters = lower['parameters'];
  final novelAiComment = _hasNovelAiGenerationComment(metadata);
  if (!novelAiComment &&
      parameters != null &&
      RegExp(r'(^|\n)Steps:\s*\d+', multiLine: true).hasMatch(parameters)) {
    final sd = _parseStableDiffusionParameters(parameters);
    final imported = _importedFromStableDiffusion(sd);
    final entries = <ImageMetadataEntry>[
      if (sd.prompt != null)
        ImageMetadataEntry(
            key: 'Positive prompt', value: sd.prompt!, group: 'generation'),
      if (sd.negativePrompt != null)
        ImageMetadataEntry(
            key: 'Negative prompt',
            value: sd.negativePrompt!,
            group: 'generation'),
      ...sd.parameters.entries.map((entry) => ImageMetadataEntry(
            key: entry.key,
            value: entry.value,
            group: RegExp(r'model|vae|lora|checkpoint', caseSensitive: false)
                    .hasMatch(entry.key)
                ? 'model'
                : RegExp(r'size|width|height', caseSensitive: false)
                        .hasMatch(entry.key)
                    ? 'image'
                    : 'generation',
          )),
    ];
    final warnings = <String>[];
    if (sd.parameters['Sampler'] != null && imported.sampler == null) {
      warnings.add(
          'Sampler “${sd.parameters['Sampler']}” is not available in NovelAI and will remain view-only.');
    }
    if (sd.parameters['Model'] != null || sd.parameters['Model hash'] != null) {
      warnings.add(
          'Stable Diffusion checkpoints cannot be selected in NovelAI; model fields are view-only.');
    }
    return ImageMetadataReport(
      kind: ImageMetadataKind.stableDiffusion,
      software: software.isEmpty ? 'Stable Diffusion WebUI' : software,
      imported: imported,
      entries: entries,
      rawMetadata: metadata,
      rawText: parameters,
      warnings: warnings,
    );
  }

  if (!novelAiComment &&
      (lower.containsKey('prompt') || lower.containsKey('workflow'))) {
    final comfy = _inspectComfy({
      ...metadata,
      'prompt': lower['prompt'] ?? '',
      'workflow': lower['workflow'] ?? '',
    });
    return ImageMetadataReport(
      kind: ImageMetadataKind.comfyUi,
      software: software.isEmpty ? 'ComfyUI' : software,
      imported: comfy.imported,
      entries: comfy.entries,
      rawMetadata: metadata,
      rawText: _rawMetadataText(metadata),
      warnings: comfy.warnings,
    );
  }

  Map<String, dynamic> comment = {};
  final warnings = <String>[];
  try {
    final decoded =
        jsonDecode(metadata['Comment'] ?? metadata['comment'] ?? '{}');
    if (decoded is Map) comment = Map<String, dynamic>.from(decoded);
  } catch (_) {
    warnings.add('NovelAI Comment JSON is malformed.');
  }
  final description = metadata['Description'] ?? metadata['description'];
  final source = metadata['Source'] ?? metadata['source'];
  final looksNovelAi = software.toLowerCase().contains('novelai') ||
      description != null ||
      metadata.containsKey('Comment') ||
      RegExp(r'stable diffusion (xl|nai)', caseSensitive: false)
          .hasMatch(source ?? '');
  if (looksNovelAi) {
    final normalized = {
      ...metadata,
      if (description != null) 'Description': description,
      'Comment': metadata['Comment'] ?? metadata['comment'] ?? '{}',
      if (source != null) 'Source': source,
    };
    return ImageMetadataReport(
      kind: ImageMetadataKind.novelAi,
      software: software.isEmpty ? 'NovelAI' : software,
      imported: parseImportedGenerateParams(normalized),
      characterCaptions: parseNovelAiCharacterCaptions(normalized),
      entries: [
        if (description != null)
          ImageMetadataEntry(
              key: 'Description', value: description, group: 'generation'),
        if (source != null)
          ImageMetadataEntry(key: 'Source', value: source, group: 'model'),
        ...comment.entries.map((entry) => ImageMetadataEntry(
              key: entry.key,
              value: _metadataValue(entry.value),
              group:
                  RegExp(r'model|source|lora|reference', caseSensitive: false)
                          .hasMatch(entry.key)
                      ? 'model'
                      : RegExp(r'width|height', caseSensitive: false)
                              .hasMatch(entry.key)
                          ? 'image'
                          : 'generation',
            )),
        // Keep a coexisting SD-style summary visible instead of discarding it.
        if (novelAiComment && parameters != null)
          ImageMetadataEntry(key: 'parameters', value: parameters, group: 'raw'),
      ],
      rawMetadata: metadata,
      rawText: _rawMetadataText(metadata),
      warnings: warnings,
    );
  }

  return ImageMetadataReport(
    kind: ImageMetadataKind.unknown,
    software: software.isEmpty ? 'Unknown' : software,
    imported: const ImportedGenerateParams(),
    entries: metadata.entries
        .map((entry) => ImageMetadataEntry(
            key: entry.key, value: entry.value, group: 'raw'))
        .toList(),
    rawMetadata: metadata,
    rawText: _rawMetadataText(metadata),
    warnings: [
      if (metadata.isEmpty)
        'No supported embedded generation metadata was found.'
      else
        'Embedded metadata was found, but its generator format is not recognized.'
    ],
  );
}
