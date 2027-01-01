import 'dart:math';
import 'dart:isolate';
import '../inpaint/focused_inpaint.dart';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:archive/archive.dart';
import 'package:image/image.dart' as image_lib;

const int maxNaiUpscaleOutputDimension = 4096;

({int width, int height, bool exceedsLimit}) resolveUpscaleOutputSize(
  int width,
  int height,
  int scale,
) {
  final outputWidth = width * scale;
  final outputHeight = height * scale;
  return (
    width: outputWidth,
    height: outputHeight,
    exceedsLimit: outputWidth > maxNaiUpscaleOutputDimension ||
        outputHeight > maxNaiUpscaleOutputDimension,
  );
}

class PreparedImage {
  final Uint8List bytes;
  final int width;
  final int height;
  final bool resized;

  const PreparedImage({
    required this.bytes,
    required this.width,
    required this.height,
    this.resized = false,
  });
}

class PreparedDirectorImage {
  final Uint8List bytes;
  final int width;
  final int height;
  final int originalWidth;
  final int originalHeight;
  final bool resized;

  const PreparedDirectorImage({
    required this.bytes,
    required this.width,
    required this.height,
    required this.originalWidth,
    required this.originalHeight,
    required this.resized,
  });
}

class PreparedInpaintAssets {
  final Uint8List? originalImageBytes;
  final Uint8List? sourceImageBytes;
  final Uint8List? regionCoverage;
  final InpaintRegion? region;
  final Uint8List imageBytes;
  final Uint8List maskBytes;
  final Uint8List blendAlpha;
  final int width;
  final int height;
  final int originalWidth;
  final int originalHeight;
  final bool resized;
  final bool preserveOpaqueAlpha;

  const PreparedInpaintAssets({
    this.originalImageBytes,
    this.sourceImageBytes,
    this.regionCoverage,
    this.region,
    required this.imageBytes,
    required this.maskBytes,
    required this.blendAlpha,
    required this.width,
    required this.height,
    required this.originalWidth,
    required this.originalHeight,
    required this.resized,
    this.preserveOpaqueAlpha = false,
  });
}

final _transparentPromptPattern = RegExp(
  r'(?:^|[^a-z0-9])(?:transparent[\s_-]+background|has[\s_-]+alpha|alpha[\s_-]+transparency)(?=$|[^a-z0-9])',
  caseSensitive: false,
);

bool promptRequestsTransparency({
  bool transparentBackground = false,
  String positivePrompt = '',
  String stylePrompt = '',
}) {
  if (transparentBackground) return true;
  final combined = [stylePrompt, positivePrompt]
      .where((segment) => segment.isNotEmpty)
      .join(', ');
  return combined.isNotEmpty && _transparentPromptPattern.hasMatch(combined);
}

bool _hasGenuineTransparency(image_lib.Image image) {
  if (image.numChannels < 4) return false;
  for (final pixel in image) {
    if (pixel.a.toInt() < 254) return true;
  }
  return false;
}

image_lib.Image _toRgbImage(image_lib.Image source) {
  final rgb = image_lib.Image(
    width: source.width,
    height: source.height,
    numChannels: 3,
  );
  for (var y = 0; y < source.height; y++) {
    for (var x = 0; x < source.width; x++) {
      final p = source.getPixel(x, y);
      rgb.setPixelRgb(x, y, p.r.toInt(), p.g.toInt(), p.b.toInt());
    }
  }
  return rgb;
}

image_lib.Image _flattenImageOnWhiteRgb(image_lib.Image source) {
  final rgba = source.convert(
    format: image_lib.Format.uint8,
    numChannels: 4,
  );
  final rgb = image_lib.Image(
    width: rgba.width,
    height: rgba.height,
    numChannels: 3,
  );
  for (var y = 0; y < rgba.height; y++) {
    for (var x = 0; x < rgba.width; x++) {
      final p = rgba.getPixel(x, y);
      final a = p.a.toInt() / 255.0;
      if (a >= 1.0) {
        rgb.setPixelRgb(x, y, p.r.toInt(), p.g.toInt(), p.b.toInt());
      } else if (a <= 0.0) {
        rgb.setPixelRgb(x, y, 255, 255, 255);
      } else {
        final inv = 1.0 - a;
        rgb.setPixelRgb(
          x,
          y,
          (p.r.toInt() * a + 255.0 * inv).round().clamp(0, 255).toInt(),
          (p.g.toInt() * a + 255.0 * inv).round().clamp(0, 255).toInt(),
          (p.b.toInt() * a + 255.0 * inv).round().clamp(0, 255).toInt(),
        );
      }
    }
  }
  return rgb;
}

/// Bleed nearby foreground RGB into zero-alpha (`a == 0`) pixels while keeping
/// `a == 0` intact, and fill distant zero-alpha pixels with neutral white
/// `[255, 255, 255, 0]` instead of pitch-black `[0, 0, 0, 0]`.
image_lib.Image _bleedRgbIntoZeroAlpha(
  image_lib.Image source, {
  int bleedPasses = 16,
}) {
  final rgba = source.convert(
    format: image_lib.Format.uint8,
    numChannels: 4,
  );
  final w = rgba.width;
  final h = rgba.height;
  final count = w * h;
  final origAlpha = Uint8List(count);
  final origRgb = Uint8List(count * 3);
  final workRgb = Uint8List(count * 3);
  final filled = Uint8List(count);
  var hasOpaque = false;
  var hasVisible = false;
  var hasZeroAlpha = false;
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      final p = rgba.getPixel(x, y);
      final idx = y * w + x;
      final o = idx * 3;
      final r = p.r.toInt();
      final g = p.g.toInt();
      final b = p.b.toInt();
      final a = p.a.toInt();
      origAlpha[idx] = a;
      origRgb[o] = r;
      origRgb[o + 1] = g;
      origRgb[o + 2] = b;
      workRgb[o] = r;
      workRgb[o + 1] = g;
      workRgb[o + 2] = b;
      if (a >= 250) {
        filled[idx] = 1;
        hasOpaque = true;
        hasVisible = true;
      } else if (a > 0) {
        hasVisible = true;
      } else {
        hasZeroAlpha = true;
      }
    }
  }
  if (!hasZeroAlpha) return rgba;
  if (!hasOpaque && hasVisible) {
    for (var p = 0; p < count; p++) {
      if (origAlpha[p] > 0) filled[p] = 1;
    }
  }

  if (hasOpaque || hasVisible) {
    var frontier = <int>[];
    for (var p = 0; p < count; p++) {
      if (filled[p] != 0) continue;
      final x = p % w;
      final y = p ~/ w;
      if ((x > 0 && filled[p - 1] != 0) ||
          (x + 1 < w && filled[p + 1] != 0) ||
          (y > 0 && filled[p - w] != 0) ||
          (y + 1 < h && filled[p + w] != 0)) {
        frontier.add(p);
      }
    }
    final queued = Uint8List(count);
    for (var pass = 0; pass < bleedPasses && frontier.isNotEmpty; pass++) {
      final updateIdx = <int>[];
      final updateRgb = <int>[];
      for (final p in frontier) {
        if (filled[p] != 0) continue;
        final x = p % w;
        final y = p ~/ w;
        var sumR = 0;
        var sumG = 0;
        var sumB = 0;
        var n = 0;
        if (x > 0 && filled[p - 1] != 0) {
          final o = (p - 1) * 3;
          sumR += workRgb[o];
          sumG += workRgb[o + 1];
          sumB += workRgb[o + 2];
          n++;
        }
        if (x + 1 < w && filled[p + 1] != 0) {
          final o = (p + 1) * 3;
          sumR += workRgb[o];
          sumG += workRgb[o + 1];
          sumB += workRgb[o + 2];
          n++;
        }
        if (y > 0 && filled[p - w] != 0) {
          final o = (p - w) * 3;
          sumR += workRgb[o];
          sumG += workRgb[o + 1];
          sumB += workRgb[o + 2];
          n++;
        }
        if (y + 1 < h && filled[p + w] != 0) {
          final o = (p + w) * 3;
          sumR += workRgb[o];
          sumG += workRgb[o + 1];
          sumB += workRgb[o + 2];
          n++;
        }
        if (n > 0) {
          updateIdx.add(p);
          updateRgb
            ..add((sumR / n).round())
            ..add((sumG / n).round())
            ..add((sumB / n).round());
        }
      }
      if (updateIdx.isEmpty) break;
      final nextFrontier = <int>[];
      for (var i = 0; i < updateIdx.length; i++) {
        final p = updateIdx[i];
        final o = p * 3;
        workRgb[o] = updateRgb[i * 3];
        workRgb[o + 1] = updateRgb[i * 3 + 1];
        workRgb[o + 2] = updateRgb[i * 3 + 2];
        filled[p] = 1;
        final x = p % w;
        final y = p ~/ w;
        if (x > 0 && filled[p - 1] == 0 && queued[p - 1] == 0) {
          queued[p - 1] = 1;
          nextFrontier.add(p - 1);
        }
        if (x + 1 < w && filled[p + 1] == 0 && queued[p + 1] == 0) {
          queued[p + 1] = 1;
          nextFrontier.add(p + 1);
        }
        if (y > 0 && filled[p - w] == 0 && queued[p - w] == 0) {
          queued[p - w] = 1;
          nextFrontier.add(p - w);
        }
        if (y + 1 < h && filled[p + w] == 0 && queued[p + w] == 0) {
          queued[p + w] = 1;
          nextFrontier.add(p + w);
        }
      }
      frontier = nextFrontier;
    }
  }

  final out = image_lib.Image(width: w, height: h, numChannels: 4);
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      final idx = y * w + x;
      final o = idx * 3;
      final a = origAlpha[idx];
      if (a > 0) {
        out.setPixelRgba(x, y, origRgb[o], origRgb[o + 1], origRgb[o + 2], a);
      } else if (filled[idx] != 0) {
        out.setPixelRgba(x, y, workRgb[o], workRgb[o + 1], workRgb[o + 2], 0);
      } else {
        out.setPixelRgba(x, y, 255, 255, 255, 0);
      }
    }
  }
  return out;
}

Uint8List _encodePreparedSourceImage(
  image_lib.Image normalized, {
  required bool allowTransparency,
}) {
  final uint8 = normalized.convert(
    format: image_lib.Format.uint8,
    numChannels: normalized.numChannels >= 4 ? 4 : 3,
  );
  if (!_hasGenuineTransparency(uint8)) {
    return Uint8List.fromList(image_lib.encodePng(_toRgbImage(uint8)));
  }
  if (allowTransparency) {
    return Uint8List.fromList(
      image_lib.encodePng(_bleedRgbIntoZeroAlpha(uint8)),
    );
  }
  return Uint8List.fromList(
    image_lib.encodePng(_flattenImageOnWhiteRgb(uint8)),
  );
}

Uint8List prepareSourceImageForUpload(
  Uint8List bytes,
  int width,
  int height, {
  bool allowTransparency = false,
}) {
  final source = image_lib.decodeImage(bytes, frame: 0);
  if (source == null) {
    throw const FormatException('Could not read source image');
  }
  final working = (width > 0 && height > 0 && (source.width != width || source.height != height))
      ? image_lib.copyResize(
          source,
          width: width,
          height: height,
          interpolation: image_lib.Interpolation.average,
        )
      : source;
  return _encodePreparedSourceImage(
    working,
    allowTransparency: allowTransparency,
  );
}

Future<Uint8List> prepareSourceImageForUploadAsync(
  Uint8List bytes,
  int width,
  int height, {
  bool allowTransparency = false,
}) async {
  final transferable = TransferableTypedData.fromList([bytes]);
  final result = await Isolate.run<TransferableTypedData>(() {
    final output = prepareSourceImageForUpload(
      transferable.materialize().asUint8List(),
      width,
      height,
      allowTransparency: allowTransparency,
    );
    return TransferableTypedData.fromList([output]);
  });
  return result.materialize().asUint8List();
}

const int _inpaintGridSize = 8;
const int _inpaintBlendDilateCells = 4;
const int _inpaintBlendBlurRadius = 20;
const int _inpaintBlendBlurPasses = 2;

bool isWebpImage(Uint8List bytes) =>
    bytes.length >= 12 &&
    String.fromCharCodes(bytes.sublist(0, 4)) == 'RIFF' &&
    String.fromCharCodes(bytes.sublist(8, 12)) == 'WEBP';

bool isNovelAiNativeImage(Uint8List bytes) {
  const png = [137, 80, 78, 71, 13, 10, 26, 10];
  return (bytes.length >= 8 &&
          List.generate(8, (i) => bytes[i] == png[i]).every((v) => v)) ||
      (bytes.length >= 3 &&
          bytes[0] == 255 && bytes[1] == 216 && bytes[2] == 255) ||
      isWebpImage(bytes);
}

const _nativeResponseBytes = 128 * 1024 * 1024;
const _nativeImageLimit = 32 * 1024 * 1024;
FormatException _invalidNativeImage() =>
    const FormatException('服务未返回有效图片；为避免重复扣费，未自动重发请求。');

class _NativeInflateOutput extends OutputMemoryStream {
  final int limit;
  _NativeInflateOutput(this.limit);
  void _check(int count) {
    if (count < 0 || length + count > limit) throw _invalidNativeImage();
  }
  @override
  void writeByte(int value) {
    _check(1);
    super.writeByte(value);
  }
  @override
  void writeBytes(List<int> bytes, {int? length}) {
    _check(length ?? bytes.length);
    super.writeBytes(bytes, length: length);
  }
  @override
  void writeStream(InputStream stream) {
    _check(stream.length);
    super.writeStream(stream);
  }
  @override
  void writeBackReference(int distance, int count) {
    _check(count);
    if (distance <= 0 || distance > length) throw _invalidNativeImage();
    super.writeBackReference(distance, count);
  }
}

List<Uint8List> _nativeZipImages(Uint8List bytes) {
  if (bytes.length < 4 || bytes[0] != 80 || bytes[1] != 75 ||
      bytes[2] != 3 || bytes[3] != 4) throw _invalidNativeImage();
  final directory = ZipDirectory()..read(InputMemoryStream(bytes));
  if (directory.fileHeaders.length > 1024) throw _invalidNativeImage();
  final images = <Uint8List>[];
  var total = 0;
  for (final header in directory.fileHeaders) {
    if (header.filename.endsWith('/')) continue;
    final file = header.file;
    final raw = file == null ? null : InputMemoryStream(file.getRawContent());
    if (file == null || raw == null ||
        (file.flags & 1) != 0 || (header.generalPurposeBitFlag & 1) != 0 ||
        (((header.externalFileAttributes) >> 16) & 0xf000) == 0xa000 ||
        (header.compressionMethod != ZipFile.zipCompressionStore &&
            header.compressionMethod != ZipFile.zipCompressionDeflate) ||
        (header.uncompressedSize) < 0 ||
        header.uncompressedSize > _nativeImageLimit) {
      throw _invalidNativeImage();
    }
    final remaining = min(_nativeImageLimit, _nativeResponseBytes - total);
    final output = _NativeInflateOutput(remaining);
    if (header.compressionMethod == ZipFile.zipCompressionDeflate) {
      Inflate.stream(raw, output: output);
    } else {
      output.writeStream(raw);
    }
    total += output.length;
    if (output.length != header.uncompressedSize) throw _invalidNativeImage();
    final content = Uint8List.fromList(output.getBytes());
    if (isNovelAiNativeImage(content)) {
      images.add(content);
    } else if (RegExp(r'\.(png|jpe?g|webp)$', caseSensitive: false)
        .hasMatch(header.filename)) {
      throw _invalidNativeImage();
    }
  }
  if (images.isEmpty) throw _invalidNativeImage();
  return images;
}

Future<List<Uint8List>> _nativeZipImagesInWorker(Uint8List bytes) =>
    Isolate.run(() => _nativeZipImages(bytes));

/// Strict final-response decoding shared by both current and legacy image paths.
/// The ZIP worker only closes over bytes, never a cancellation/account callback.
Future<List<Uint8List>> decodeNovelAiNativeResponse(Uint8List bytes, {
  void Function()? checkCancelled,
}) async {
  try {
    checkCancelled?.call();
    if (bytes.isEmpty || bytes.length > _nativeResponseBytes) {
      throw _invalidNativeImage();
    }
    final images = isNovelAiNativeImage(bytes)
        ? [bytes]
        // ZIP inflation must not block the UI isolate. No credentials enter
        // this worker, and its actual output is bounded, not just ZIP headers.
        : await _nativeZipImagesInWorker(bytes);
    for (final image in images) {
      checkCancelled?.call();
      await validateNovelAiNativeImage(image);
      checkCancelled?.call();
    }
    return images; // Preserve original bytes and embedded metadata.
  } catch (_) {
    checkCancelled?.call();
    throw _invalidNativeImage(); // Do not echo decoder or remote content.
  }
}

Future<void> validateNovelAiNativeImage(Uint8List bytes) async {
  if (!isNovelAiNativeImage(bytes) || bytes.length > 32 * 1024 * 1024) {
    throw const FormatException('服务未返回有效图片；未自动重发请求。');
  }
  ui.ImmutableBuffer? buffer;
  ui.ImageDescriptor? descriptor;
  ui.Codec? codec;
  ui.Image? image;
  try {
    // Use the same engine as Image.memory (including valid VP8L WebP), not a
    // filename or a pure-Dart decoder which rejects some valid WebP images.
    buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
    descriptor = await ui.ImageDescriptor.encoded(buffer);
    if (descriptor.width <= 0 || descriptor.height <= 0 ||
        descriptor.width * descriptor.height > 64 * 1024 * 1024) {
      throw const FormatException('服务未返回有效图片；未自动重发请求。');
    }
    codec = await descriptor.instantiateCodec(targetWidth: 1, targetHeight: 1);
    image = (await codec.getNextFrame()).image;
  } finally {
    image?.dispose();
    codec?.dispose();
    descriptor?.dispose();
    buffer?.dispose();
  }
}

/// Static generation endpoints receive PNG while the imported WebP stays intact.
Future<Uint8List> processingImageBytes(Uint8List bytes) async {
  if (!isWebpImage(bytes)) return bytes;
  if (bytes.length > 32 * 1024 * 1024) {
    throw const FormatException('Image exceeds 32 MB');
  }
  // The bundled pure-Dart decoder rejects some valid VP8L images. Use the
  // same engine codec as Image.memory, without changing the imported original.
  ui.ImmutableBuffer? buffer;
  ui.ImageDescriptor? descriptor;
  ui.Codec? codec;
  ui.Image? image;
  try {
    buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
    descriptor = await ui.ImageDescriptor.encoded(buffer);
    if (descriptor.width * descriptor.height > 64 * 1024 * 1024) {
      throw const FormatException('Image exceeds 64 megapixels');
    }
    codec = await descriptor.instantiateCodec();
    image = (await codec.getNextFrame()).image;
    final output = await image.toByteData(format: ui.ImageByteFormat.png);
    if (output == null) throw const FormatException('Could not encode WebP');
    return output.buffer
        .asUint8List(output.offsetInBytes, output.lengthInBytes);
  } catch (_) {
    throw const FormatException('Invalid or oversized WebP');
  } finally {
    image?.dispose();
    codec?.dispose();
    descriptor?.dispose();
    buffer?.dispose();
  }
}

(int, int) decodeImageDimensions(Uint8List bytes) {
  if (bytes.length >= 24 &&
      bytes[0] == 0x89 &&
      bytes[1] == 0x50 &&
      bytes[2] == 0x4E &&
      bytes[3] == 0x47 &&
      bytes[4] == 0x0D &&
      bytes[5] == 0x0A &&
      bytes[6] == 0x1A &&
      bytes[7] == 0x0A &&
      bytes[12] == 0x49 &&
      bytes[13] == 0x48 &&
      bytes[14] == 0x44 &&
      bytes[15] == 0x52) {
    final bd = ByteData.sublistView(bytes, 16, 24);
    return (bd.getUint32(0, Endian.big), bd.getUint32(4, Endian.big));
  }
  try {
    final decoder = image_lib.findDecoderForData(bytes);
    if (decoder != null) {
      final info = decoder.startDecode(bytes);
      if (info != null && info.width > 0 && info.height > 0) {
        var width = info.width;
        var height = info.height;
        // Match full JPEG decoding (which bakes EXIF orientation): orientations
        // 5..8 transpose/rotate 90° or 270°, swapping display width and height.
        if (decoder is image_lib.JpegDecoder) {
          final exif = image_lib.decodeJpgExif(bytes);
          final orientation = exif?.imageIfd.orientation;
          if (orientation != null && orientation >= 5 && orientation <= 8) {
            final swapped = width;
            width = height;
            height = swapped;
          }
        }
        return (width, height);
      }
    }
  } catch (_) {}
  return (0, 0);
}

PreparedImage prepareImageWithinPixels(
  Uint8List bytes, {
  int maxPixels = 1024 * 1024,
}) {
  final source = image_lib.decodeImage(bytes, frame: 0);
  if (source == null) throw const FormatException('Could not read image data');
  final pixels = source.width * source.height;
  if (pixels <= maxPixels) {
    return PreparedImage(
      bytes: bytes,
      width: source.width,
      height: source.height,
    );
  }
  final ratio = sqrt(maxPixels / pixels);
  final width = max(1, (source.width * ratio).floor());
  final height = max(1, (source.height * ratio).floor());
  final resized = image_lib.copyResize(
    source,
    width: width,
    height: height,
    interpolation: image_lib.Interpolation.average,
  );
  return PreparedImage(
    bytes: Uint8List.fromList(image_lib.encodePng(resized)),
    width: width,
    height: height,
    resized: true,
  );
}

PreparedDirectorImage prepareDirectorImage(
  Uint8List bytes, {
  int maxPixels = 1024 * 1024,
}) {
  final source = image_lib.decodeImage(bytes, frame: 0);
  if (source == null) {
    throw const FormatException('Could not read postprocess image');
  }
  final originalWidth = source.width;
  final originalHeight = source.height;
  final pixels = originalWidth * originalHeight;
  final resized = pixels > maxPixels;
  final ratio = resized ? sqrt(maxPixels / pixels) : 1.0;
  final width = max(1, (originalWidth * ratio).floor());
  final height = max(1, (originalHeight * ratio).floor());
  final working = resized
      ? image_lib.copyResize(
          source,
          width: width,
          height: height,
          interpolation: image_lib.Interpolation.average,
        )
      : source;

  // Director endpoints are substantially more stable with an opaque PNG.
  final flattened = image_lib.Image(width: width, height: height)
    ..clear(image_lib.ColorRgb8(255, 255, 255));
  image_lib.compositeImage(flattened, working);
  return PreparedDirectorImage(
    bytes: Uint8List.fromList(image_lib.encodePng(flattened)),
    width: width,
    height: height,
    originalWidth: originalWidth,
    originalHeight: originalHeight,
    resized: resized,
  );
}

/// Worker-isolate version of [prepareDirectorImage] so postprocess input
/// decode, resize, alpha-flatten, and PNG encode stay off the UI isolate.
Future<PreparedDirectorImage> prepareDirectorImageAsync(
  Uint8List bytes, {
  int maxPixels = 1024 * 1024,
}) async {
  final transferable = TransferableTypedData.fromList([bytes]);
  final result = await Isolate.run<
      (TransferableTypedData, int, int, int, int, bool)>(() {
    final prepared = prepareDirectorImage(
      transferable.materialize().asUint8List(),
      maxPixels: maxPixels,
    );
    return (
      TransferableTypedData.fromList([prepared.bytes]),
      prepared.width,
      prepared.height,
      prepared.originalWidth,
      prepared.originalHeight,
      prepared.resized,
    );
  });
  return PreparedDirectorImage(
    bytes: result.$1.materialize().asUint8List(),
    width: result.$2,
    height: result.$3,
    originalWidth: result.$4,
    originalHeight: result.$5,
    resized: result.$6,
  );
}

(int, int) _directorReferenceSize(int width, int height, bool v5) {
  if (v5) {
    final aspect = log(width / height);
    var best = (1024, 1024);
    var distance = aspect.abs();
    for (var long = 1088; long <= 4096; long += 64) {
      final short = (1048576 ~/ long ~/ 64) * 64;
      final candidate = width >= height ? (long, short) : (short, long);
      final delta = (aspect - log(candidate.$1 / candidate.$2)).abs();
      if (delta < distance) { best = candidate; distance = delta; }
    }
    return best;
  }
  const sizes = <(int, int)>[(1024, 1536), (1472, 1472), (1536, 1024)];
  final aspect = width / height;
  var target = sizes.first;
  var best = double.infinity;
  for (final size in sizes) {
    final distance = (aspect - size.$1 / size.$2).abs();
    if (distance < best) {
      best = distance;
      target = size;
    }
  }
  return target;
}

/// Fits the entire reference on the model's canvas, with opaque white padding.
Uint8List prepareDirectorReferenceImage(Uint8List bytes, {bool v5 = false}) {
  final source = image_lib.decodeImage(bytes, frame: 0);
  if (source == null) {
    throw const FormatException('Could not read precise reference image');
  }
  final (targetWidth, targetHeight) = _directorReferenceSize(source.width, source.height, v5);
  final scale = min(targetWidth / source.width, targetHeight / source.height);
  final fitWidth = max(1, (source.width * scale).round());
  final fitHeight = max(1, (source.height * scale).round());
  final fitted = image_lib.copyResize(
    source,
    width: fitWidth,
    height: fitHeight,
    interpolation: image_lib.Interpolation.cubic,
  );
  // Opaque RGB canvas (3 channels, no alpha) padded white, source centered.
  final canvas = image_lib.Image(
    width: targetWidth,
    height: targetHeight,
    numChannels: 3,
  )..clear(image_lib.ColorRgb8(255, 255, 255));
  image_lib.compositeImage(
    canvas,
    fitted,
    dstX: ((targetWidth - fitWidth) / 2).round(),
    dstY: ((targetHeight - fitHeight) / 2).round(),
  );
  return Uint8List.fromList(image_lib.encodePng(canvas));
}

/// Worker-isolate version of [prepareDirectorReferenceImage] so cubic resizing
/// and PNG encoding for precise reference images never block the UI isolate.
Future<Uint8List> prepareDirectorReferenceImageAsync(
  Uint8List bytes, {
  bool v5 = false,
}) async {
  final transferable = TransferableTypedData.fromList([bytes]);
  final result = await Isolate.run<TransferableTypedData>(() {
    final output = prepareDirectorReferenceImage(
      transferable.materialize().asUint8List(),
      v5: v5,
    );
    return TransferableTypedData.fromList([output]);
  });
  return result.materialize().asUint8List();
}

Uint8List resizeImageToSize(Uint8List bytes, int width, int height) {
  final source = image_lib.decodeImage(bytes, frame: 0);
  if (source == null) {
    throw const FormatException('Could not read source image');
  }
  if (width <= 0 || height <= 0) return bytes;
  if (source.width == width && source.height == height) return bytes;
  final resized = image_lib.copyResize(
    source,
    width: width,
    height: height,
    interpolation: image_lib.Interpolation.average,
  );
  return Uint8List.fromList(image_lib.encodePng(resized));
}

/// Worker-isolate version of [resizeImageToSize] so large images (e.g. 4096×4096)
/// do not stall the UI thread during decode/resize/PNG re-encode.
Future<Uint8List> resizeImageToSizeAsync(
  Uint8List bytes,
  int width,
  int height,
) async {
  final transferable = TransferableTypedData.fromList([bytes]);
  final result = await Isolate.run<TransferableTypedData>(() {
    final input = transferable.materialize().asUint8List();
    final output = resizeImageToSize(input, width, height);
    return TransferableTypedData.fromList([output]);
  });
  return result.materialize().asUint8List();
}

/// Worker-isolate version of [prepareInpaintAssets] for large canvas/mask crops,
/// resizing, and feathered blend-alpha generation.
Future<PreparedInpaintAssets> prepareInpaintAssetsAsync(
  Uint8List imageBytes,
  Uint8List maskBytes, {
  int? targetWidth,
  int? targetHeight,
  InpaintRegion? region,
  bool allowTransparency = false,
}) async {
  final imgTransfer = TransferableTypedData.fromList([imageBytes]);
  final maskTransfer = TransferableTypedData.fromList([maskBytes]);
  return Isolate.run<PreparedInpaintAssets>(() {
    return prepareInpaintAssets(
      imgTransfer.materialize().asUint8List(),
      maskTransfer.materialize().asUint8List(),
      targetWidth: targetWidth,
      targetHeight: targetHeight,
      region: region,
      allowTransparency: allowTransparency,
    );
  });
}

PreparedInpaintAssets prepareInpaintAssets(
  Uint8List imageBytes,
  Uint8List maskBytes, {
  int? targetWidth,
  int? targetHeight,
  InpaintRegion? region,
  bool allowTransparency = false,
}) {
  var source = image_lib.decodeImage(imageBytes, frame: 0);
  var mask = image_lib.decodeImage(maskBytes, frame: 0);
  if (source == null) {
    throw const FormatException('Could not read inpaint source image');
  }
  if (mask == null) {
    throw const FormatException('Could not read inpaint mask');
  }
  final originalWidth=source.width,originalHeight=source.height;
  final originalHasTransparency = _hasGenuineTransparency(
    source.convert(
      format: image_lib.Format.uint8,
      numChannels: source.numChannels >= 4 ? 4 : 3,
    ),
  );
  if(region!=null){
    final plan=focusedInpaintPlan(region,source.width,source.height);
    if(plan.region!=region)throw const FormatException('Selection changed or exceeds the focused area limit.');
    if(mask.width!=source.width||mask.height!=source.height)throw const FormatException('Mask must match original dimensions.');
    targetWidth=plan.size.width;targetHeight=plan.size.height;
    source=image_lib.copyCrop(source,x:region.x,y:region.y,width:region.width,height:region.height);
    mask=image_lib.copyCrop(mask,x:region.x,y:region.y,width:region.width,height:region.height);
  }
  final requestedWidth = targetWidth ?? source.width;
  final requestedHeight = targetHeight ?? source.height;
  if (requestedWidth <= 0 || requestedHeight <= 0) {
    throw const FormatException("Invalid inpaint output size");
  }
  final width = max(64, (requestedWidth / 64).ceil() * 64);
  final height = max(64, (requestedHeight / 64).ceil() * 64);
  if (region==null && (width > 1600 || height > 1600)) {
    throw FormatException(
      'Inpaint output ${width}x$height exceeds the NovelAI limit; select dimensions within 1600x1600.',
    );
  }
  final resized = width != source.width || height != source.height;
  final normalizedImage = resized
      ? image_lib.copyResize(
          source,
          width: width,
          height: height,
          interpolation: image_lib.Interpolation.cubic,
        )
      : source;
  final normalizedUint8 = normalizedImage.convert(
    format: image_lib.Format.uint8,
    numChannels: normalizedImage.numChannels >= 4 ? 4 : 3,
  );
  final normalizedHasTransparency = _hasGenuineTransparency(normalizedUint8);
  final uploadBytes = _encodePreparedSourceImage(
    normalizedUint8,
    allowTransparency: allowTransparency,
  );
  final compositingSourceBytes = normalizedHasTransparency
      ? Uint8List.fromList(image_lib.encodePng(normalizedUint8))
      : uploadBytes;

  // Match the current NovelAI frontend's two-stage path: quantize on the
  // model's 1/8 grid, then expand that binary grid back to full request size
  // with nearest-neighbour sampling before upload. Uploading the tiny latent
  // image itself can make the API reinterpret the mask and produce large flat
  // blobs or unrelated content. A separately dilated/feathered alpha is used
  // only for compositing the response over the source.
  final latentWidth = width ~/ _inpaintGridSize;
  final latentHeight = height ~/ _inpaintGridSize;
  final selected = Uint8List(latentWidth * latentHeight);
  var any = false;
  var usesAlpha = false;
  for (var y = 0; y < mask.height && !usesAlpha; y++) {
    for (var x = 0; x < mask.width; x++) {
      if (mask.getPixel(x, y).a.toInt() != 255) {
        usesAlpha = true;
        break;
      }
    }
  }
  final regionCoverage = region == null ? null : Uint8List(mask.width * mask.height);
  if (regionCoverage != null) {
    for (final pixel in mask) {
      regionCoverage[pixel.y * mask.width + pixel.x] =
          (usesAlpha ? pixel.a : max(pixel.r, max(pixel.g,pixel.b))).toInt();
    }
  }
  for (var cellY = 0; cellY < latentHeight; cellY++) {
    for (var cellX = 0; cellX < latentWidth; cellX++) {
      // Match the official editor: nearest-resize to the 1/8 latent grid and
      // threshold alpha at 155. Brightness remains a compatibility fallback
      // for masks exported by older builds with fully opaque black pixels.
      final sourceX = min(
        mask.width - 1,
        (((cellX + 0.5) * mask.width) / latentWidth).floor(),
      );
      final sourceY = min(
        mask.height - 1,
        (((cellY + 0.5) * mask.height) / latentHeight).floor(),
      );
      final pixel = mask.getPixel(sourceX, sourceY);
      final alpha = pixel.a.toInt();
      final brightest =
          max(pixel.r.toInt(), max(pixel.g.toInt(), pixel.b.toInt()));
      final active = usesAlpha ? alpha > 155 : alpha > 0 && brightest > 155;
      final index = cellY * latentWidth + cellX;
      selected[index] = active ? 1 : 0;
      any = any || active;
    }
  }
  if (!any) throw const FormatException('Inpaint mask is empty');

  final requestMask = image_lib.Image(
    width: width,
    height: height,
    numChannels: 3,
  );
  for (var y = 0; y < height; y++) {
    final cellY = min(latentHeight - 1, y ~/ _inpaintGridSize);
    for (var x = 0; x < width; x++) {
      final cellX = min(latentWidth - 1, x ~/ _inpaintGridSize);
      final value = selected[cellY * latentWidth + cellX] == 0 ? 0 : 255;
      requestMask.setPixelRgb(x, y, value, value, value);
    }
  }

  return PreparedInpaintAssets(
    imageBytes: uploadBytes,
    sourceImageBytes: compositingSourceBytes,
    maskBytes: Uint8List.fromList(image_lib.encodePng(requestMask)),
    blendAlpha: _buildInpaintBlendAlpha(
      selected,
      latentWidth,
      latentHeight,
      width,
      height,
    ),
    width: width,
    height: height,
    originalWidth: originalWidth,
    originalHeight: originalHeight,
    regionCoverage: regionCoverage,
    originalImageBytes: region==null?null:Uint8List.fromList(imageBytes),
    region: region,
    resized: resized,
    preserveOpaqueAlpha: !originalHasTransparency && !allowTransparency,
  );
}

Uint8List _dilateLatentMask(
  Uint8List source,
  int width,
  int height,
  int radius,
) {
  final output = Uint8List(source.length);
  for (var y = 0; y < height; y++) {
    for (var x = 0; x < width; x++) {
      var active = false;
      for (var dy = -radius; dy <= radius && !active; dy++) {
        final sourceY = y + dy;
        if (sourceY < 0 || sourceY >= height) continue;
        for (var dx = -radius; dx <= radius; dx++) {
          final sourceX = x + dx;
          if (sourceX >= 0 &&
              sourceX < width &&
              source[sourceY * width + sourceX] != 0) {
            active = true;
            break;
          }
        }
      }
      output[y * width + x] = active ? 1 : 0;
    }
  }
  return output;
}

Uint8List _officialBoxBlurAlpha(
  Uint8List source,
  int width,
  int height,
  int radius,
) {
  final horizontal = Int32List(source.length);
  final output = Uint8List(source.length);
  for (var y = 0; y < height; y++) {
    final row = y * width;
    var sum = source[row] * radius;
    for (var x = 0; x <= radius && x < width; x++) {
      sum += source[row + x];
    }
    for (var x = 0; x < width; x++) {
      horizontal[row + x] = sum;
      final removeX = max(0, x - radius);
      final addX = min(width - 1, x + radius + 1);
      sum -= source[row + removeX];
      sum += source[row + addX];
    }
  }
  for (var x = 0; x < width; x++) {
    var sum = horizontal[x] * radius;
    for (var y = 0; y <= radius && y < height; y++) {
      sum += horizontal[y * width + x];
    }
    for (var y = 0; y < height; y++) {
      output[y * width + x] = ((sum * 39) >> 16).clamp(0, 255).toInt();
      final removeY = max(0, y - radius);
      final addY = min(height - 1, y + radius + 1);
      sum -= horizontal[removeY * width + x];
      sum += horizontal[addY * width + x];
    }
  }
  return output;
}

Uint8List _buildInpaintBlendAlpha(
  Uint8List latentMask,
  int latentWidth,
  int latentHeight,
  int width,
  int height,
) {
  final dilated = _dilateLatentMask(
    latentMask,
    latentWidth,
    latentHeight,
    _inpaintBlendDilateCells,
  );
  var alpha = Uint8List(width * height);
  for (var y = 0; y < height; y++) {
    final cellY = min(latentHeight - 1, y ~/ _inpaintGridSize);
    for (var x = 0; x < width; x++) {
      final cellX = min(latentWidth - 1, x ~/ _inpaintGridSize);
      alpha[y * width + x] =
          dilated[cellY * latentWidth + cellX] == 0 ? 0 : 255;
    }
  }
  for (var pass = 0; pass < _inpaintBlendBlurPasses; pass++) {
    alpha = _officialBoxBlurAlpha(
      alpha,
      width,
      height,
      _inpaintBlendBlurRadius,
    );
  }
  return alpha;
}

Uint8List compositeInpaintResult(
  Uint8List generatedBytes,
  PreparedInpaintAssets prepared,
) {
  var generated = image_lib.decodeImage(generatedBytes, frame: 0);
  if (generated == null) throw const FormatException('Could not decode inpaint response');
  final region=prepared.region;
  if (region!=null) {
    final sourceImage=image_lib.decodeImage(prepared.originalImageBytes!,frame:0);
    final coverage=prepared.regionCoverage;
    if(sourceImage==null || coverage==null || coverage.length!=region.width*region.height) {
      throw const FormatException('Incomplete focused inpaint canvas');
    }
    final output=sourceImage.convert(numChannels:4);
    final channelMax=output.maxChannelValue;
    // Resample the generated patch in premultiplied alpha; never resize or
    // blend the original canvas. Exact zero coverage means no pixel write.
    for(var y=0;y<region.height;y++){
      for(var x=0;x<region.width;x++){
        final weight=coverage[y*region.width+x]/255;
        if(weight==0)continue;
        final fx=((x+0.5)*generated.width/region.width-0.5).clamp(0.0,generated.width-1.0);
        final fy=((y+0.5)*generated.height/region.height-0.5).clamp(0.0,generated.height-1.0);
        final ix=fx.floor(),iy=fy.floor(),dx=fx-ix,dy=fy-iy;
        final dest=output.getPixel(region.x+x,region.y+y);
        final destA = prepared.preserveOpaqueAlpha ? 1.0 : dest.aNormalized;
        var a=(1-weight)*destA;
        var r=a*dest.rNormalized,g=a*dest.gNormalized,b=a*dest.bNormalized;
        for(var j=0;j<2;j++){
          for(var i=0;i<2;i++){
            final p=generated.getPixel(min(ix+i,generated.width-1),min(iy+j,generated.height-1));
            final patchA = prepared.preserveOpaqueAlpha ? 1.0 : p.aNormalized;
            final fraction=weight*(i==0?1-dx:dx)*(j==0?1-dy:dy)*patchA;
            a+=fraction;r+=fraction*p.rNormalized;g+=fraction*p.gNormalized;b+=fraction*p.bNormalized;
          }
        }
        final outAlpha = prepared.preserveOpaqueAlpha
            ? channelMax.round()
            : (channelMax * a).round().clamp(0, channelMax.round());
        output.setPixelRgba(region.x+x,region.y+y,a==0?0:(channelMax*r/a).round(),
          a==0?0:(channelMax*g/a).round(),a==0?0:(channelMax*b/a).round(),outAlpha);
      }
    }
    return _copyPngMetadataChunks(generatedBytes,Uint8List.fromList(image_lib.encodePng(output)));
  }

  final rawSource =
      image_lib.decodeImage(prepared.sourceImageBytes ?? prepared.imageBytes);
  if (rawSource == null) {
    throw const FormatException('Could not decode inpaint response');
  }
  if (generated.width != prepared.width ||
      generated.height != prepared.height) {
    generated = image_lib.copyResize(
      generated,
      width: prepared.width,
      height: prepared.height,
      interpolation: image_lib.Interpolation.cubic,
    );
  }
  final source = rawSource.convert(
    format: image_lib.Format.uint8,
    numChannels: 4,
  );
  final genRgba = generated.convert(
    format: image_lib.Format.uint8,
    numChannels: 4,
  );
  final forceOpaque = prepared.preserveOpaqueAlpha;

  final composited = image_lib.Image(
    width: prepared.width,
    height: prepared.height,
    numChannels: 4,
  );
  for (var y = 0; y < prepared.height; y++) {
    for (var x = 0; x < prepared.width; x++) {
      final index = y * prepared.width + x;
      final blendByte = prepared.blendAlpha[index];
      if (blendByte == 0) {
        final s = source.getPixel(x, y);
        composited.setPixelRgba(
          x,
          y,
          s.r.toInt(),
          s.g.toInt(),
          s.b.toInt(),
          forceOpaque ? 255 : s.a.toInt(),
        );
        continue;
      }
      if (blendByte == 255) {
        final g = genRgba.getPixel(x, y);
        composited.setPixelRgba(
          x,
          y,
          g.r.toInt(),
          g.g.toInt(),
          g.b.toInt(),
          forceOpaque ? 255 : g.a.toInt(),
        );
        continue;
      }
      final g = genRgba.getPixel(x, y);
      final s = source.getPixel(x, y);
      final w = blendByte / 255.0;
      final invW = 1.0 - w;
      final genA = forceOpaque ? 1.0 : g.a.toInt() / 255.0;
      final srcA = forceOpaque ? 1.0 : s.a.toInt() / 255.0;
      final genWeight = w * genA;
      final srcWeight = invW * srcA;
      final outA = genWeight + srcWeight;
      if (outA <= 0) {
        composited.setPixelRgba(x, y, 0, 0, 0, 0);
      } else {
        composited.setPixelRgba(
          x,
          y,
          ((g.r.toInt() * genWeight + s.r.toInt() * srcWeight) / outA)
              .round()
              .clamp(0, 255)
              .toInt(),
          ((g.g.toInt() * genWeight + s.g.toInt() * srcWeight) / outA)
              .round()
              .clamp(0, 255)
              .toInt(),
          ((g.b.toInt() * genWeight + s.b.toInt() * srcWeight) / outA)
              .round()
              .clamp(0, 255)
              .toInt(),
          forceOpaque ? 255 : (outA.clamp(0.0, 1.0) * 255.0).round().toInt(),
        );
      }
    }
  }

  final encoded = Uint8List.fromList(image_lib.encodePng(composited));
  return _copyPngMetadataChunks(generatedBytes, encoded);
}

/// Worker-isolate version of [compositeInpaintResult] so per-pixel alpha
/// blending and PNG re-encoding of large outputs never block the UI isolate.
Future<Uint8List> compositeInpaintResultAsync(
  Uint8List generatedBytes,
  PreparedInpaintAssets prepared,
) async {
  final genTransfer = TransferableTypedData.fromList([generatedBytes]);
  final result = await Isolate.run<TransferableTypedData>(() {
    final output = compositeInpaintResult(
      genTransfer.materialize().asUint8List(),
      prepared,
    );
    return TransferableTypedData.fromList([output]);
  });
  return result.materialize().asUint8List();
}

const _pngSignature = <int>[137, 80, 78, 71, 13, 10, 26, 10];
const _pngMetadataChunkTypes = <String>{'tEXt', 'iTXt', 'zTXt', 'eXIf'};

bool _isPng(Uint8List bytes) {
  if (bytes.length < _pngSignature.length) return false;
  for (var index = 0; index < _pngSignature.length; index++) {
    if (bytes[index] != _pngSignature[index]) return false;
  }
  return true;
}

int _readPngUint32(Uint8List bytes, int offset) =>
    ByteData.sublistView(bytes, offset, offset + 4).getUint32(0);

String _pngChunkType(Uint8List bytes, int offset) =>
    String.fromCharCodes(bytes.sublist(offset + 4, offset + 8));

Uint8List _copyPngMetadataChunks(Uint8List source, Uint8List target) {
  if (!_isPng(source) || !_isPng(target)) return target;
  final metadata = <Uint8List>[];
  var sourceOffset = 8;
  while (sourceOffset + 12 <= source.length) {
    final length = _readPngUint32(source, sourceOffset);
    final type = _pngChunkType(source, sourceOffset);
    final end = sourceOffset + 12 + length;
    if (end > source.length) break;
    if (_pngMetadataChunkTypes.contains(type)) {
      metadata.add(Uint8List.sublistView(source, sourceOffset, end));
    }
    sourceOffset = end;
    if (type == 'IEND') break;
  }
  if (metadata.isEmpty) return target;

  var insertAt = 8;
  while (insertAt + 12 <= target.length) {
    final length = _readPngUint32(target, insertAt);
    final type = _pngChunkType(target, insertAt);
    if (type == 'IDAT' || type == 'IEND') break;
    final end = insertAt + 12 + length;
    if (end > target.length) return target;
    insertAt = end;
  }
  final builder = BytesBuilder(copy: false)
    ..add(Uint8List.sublistView(target, 0, insertAt));
  for (final chunk in metadata) {
    builder.add(chunk);
  }
  builder.add(Uint8List.sublistView(target, insertAt));
  return builder.toBytes();
}

Uint8List cropImageToSize(Uint8List bytes, int width, int height) {
  final source = image_lib.decodeImage(bytes, frame: 0);
  if (source == null || source.width < width || source.height < height) {
    return bytes;
  }
  if (source.width == width && source.height == height) return bytes;
  final cropped = image_lib.copyCrop(
    source,
    x: 0,
    y: 0,
    width: width,
    height: height,
  );
  return Uint8List.fromList(image_lib.encodePng(cropped));
}
