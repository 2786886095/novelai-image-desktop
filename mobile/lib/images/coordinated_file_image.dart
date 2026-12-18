import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../services/platform_share.dart';

import 'image_file_access.dart';

class _ImageAccessEpoch extends ValueNotifier<int> with WidgetsBindingObserver {
  _ImageAccessEpoch() : super(0) { WidgetsBinding.instance.addObserver(this); }
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) value++;
  }
}
_ImageAccessEpoch? _epoch;
_ImageAccessEpoch get _accessEpoch => _epoch ??= _ImageAccessEpoch();

/// The original provider URL is the identity. No sandbox materialization path
/// is substituted into history. Every new epoch reads through NSFileCoordinator.
class CoordinatedImageProvider extends ImageProvider<CoordinatedImageProvider> {
  final String path;
  final double scale;
  final int epoch;
  final ImageFileReader reader;
  CoordinatedImageProvider(this.path, {this.scale = 1, this.epoch = 0, ImageFileReader? reader})
      : reader = reader ?? ImageFiles.reader;
  @override
  Future<CoordinatedImageProvider> obtainKey(ImageConfiguration configuration) => SynchronousFuture(this);
  @override
  ImageStreamCompleter loadImage(CoordinatedImageProvider key, ImageDecoderCallback decode) =>
      MultiFrameImageStreamCompleter(codec: _load(decode), scale: scale,
        informationCollector: () => [ErrorDescription('Coordinated image read failed; original history was retained')]);
  Future<ui.Codec> _load(ImageDecoderCallback decode) async {
    try {
      final bytes = await reader.read(path);
      return await decode(await ui.ImmutableBuffer.fromUint8List(bytes));
    } catch (_) {
      // Failed entries must be retryable after a real permission/network fix.
      PaintingBinding.instance.imageCache.evict(this);
      rethrow;
    }
  }
  @override
  bool operator ==(Object other) => other is CoordinatedImageProvider &&
      other.path == path && other.scale == scale && other.epoch == epoch && identical(other.reader, reader);
  @override
  int get hashCode => Object.hash(path, scale, epoch, identityHashCode(reader));
}

@visibleForTesting
int maxTrackedImagePaths = 4096;
final Map<String, Set<ImageProvider<Object>>> _trackedImageProviders = {};

void _recordImageProvider(String path, ImageProvider<Object> provider) {
  final existing =
      _trackedImageProviders.remove(path) ?? <ImageProvider<Object>>{};
  existing.add(provider);
  while (_trackedImageProviders.length >= maxTrackedImagePaths) {
    // Evict dropped LRU path from ImageCache as well so no live cached
    // provider/ResizeImage variant can ever outlive its tracking entry.
    final oldest = _trackedImageProviders.keys.first;
    evictImageFileCache(oldest);
  }
  _trackedImageProviders[path] = existing;
}

@visibleForTesting
void recordTrackedImageProviderForTest(
        String path, ImageProvider<Object> provider) =>
    _recordImageProvider(path, provider);

@visibleForTesting
void clearTrackedImageProvidersForTest() => _trackedImageProviders.clear();

@visibleForTesting
bool? forceIosImageProviderForTest;

@visibleForTesting
void bumpImageAccessEpochForTest() => _accessEpoch.value++;

ImageProvider<Object> _buildImageFileProvider(File file, {double scale = 1}) {
  final useCoordinated = forceIosImageProviderForTest ?? Platform.isIOS;
  return useCoordinated
      ? CoordinatedImageProvider(file.path, scale: scale, epoch: _accessEpoch.value)
      : FileImage(file, scale: scale);
}

/// Evicts the current base [_buildImageFileProvider] entry AND every tracked
/// [ImageProvider] (including [ResizeImage] variants, prior iOS resume epochs,
/// and custom [ImageFileReader] instances) for [path] from Flutter's image cache
/// safely (no-op in headless unit tests without an initialized [PaintingBinding]).
void evictImageFileCache(String path, {double scale = 1}) {
  final tracked = _trackedImageProviders.remove(path);
  final toEvict = <ImageProvider<Object>>{
    _buildImageFileProvider(File(path), scale: scale),
    ...?tracked,
  };
  for (final provider in toEvict) {
    unawaited(
      Future<bool>.sync(() => provider.evict()).catchError((Object _) => false),
    );
  }
}

ImageProvider<Object> imageFileProvider(File file, {double scale = 1}) {
  final provider = _buildImageFileProvider(file, scale: scale);
  _recordImageProvider(file.path, provider);
  return provider;
}

/// A drop-in file widget: original FileImage semantics outside iOS; coordinated
/// bytes on iOS. Resume changes the cache key and disables gapless stale pixels.
Widget imageFile(File file, {Key? key, double scale = 1, double? width, double? height,
    BoxFit? fit, int? cacheWidth, int? cacheHeight, FilterQuality filterQuality = FilterQuality.medium,
    bool gaplessPlayback = false, ImageErrorWidgetBuilder? errorBuilder}) {
  if (!Platform.isIOS) {
    final provider = ResizeImage.resizeIfNeeded(
      cacheWidth,
      cacheHeight,
      FileImage(file, scale: scale),
    );
    _recordImageProvider(file.path, provider);
    return Image.file(file, key: key, scale: scale, width: width, height: height, fit: fit,
      cacheWidth: cacheWidth, cacheHeight: cacheHeight, filterQuality: filterQuality,
      gaplessPlayback: gaplessPlayback, errorBuilder: errorBuilder ?? (c,e,s) => imageAccessErrorWidget(c,e,s));
  }
  return CoordinatedFileImage(file.path, key: key, scale: scale,
    width: width, height: height, fit: fit, cacheWidth: cacheWidth, cacheHeight: cacheHeight,
    filterQuality: filterQuality, errorBuilder: errorBuilder);
}

class CoordinatedFileImage extends StatelessWidget {
  final String path;
  final double scale;
  final double? width, height;
  final BoxFit? fit;
  final int? cacheWidth, cacheHeight;
  final FilterQuality filterQuality;
  final ImageErrorWidgetBuilder? errorBuilder;
  final ImageFileReader? reader;
  const CoordinatedFileImage(this.path, {super.key, this.scale = 1,
    this.width, this.height, this.fit, this.cacheWidth, this.cacheHeight,
    this.filterQuality = FilterQuality.medium, this.errorBuilder, this.reader});
  @override
  Widget build(BuildContext context) => ValueListenableBuilder<int>(valueListenable: _accessEpoch,
    builder: (context, epoch, _) {
      final provider = ResizeImage.resizeIfNeeded(
        cacheWidth,
        cacheHeight,
        CoordinatedImageProvider(path, scale: scale, epoch: epoch, reader: reader),
      );
      _recordImageProvider(path, provider);
      return Image(
        key: ValueKey((path, epoch)),
        image: provider,
        width: width, height: height, fit: fit, filterQuality: filterQuality,
        gaplessPlayback: false,
        errorBuilder: (context, error, stack) => imageAccessErrorWidget(context, error, stack,
          child: errorBuilder?.call(context, error, stack)));
    });
}

Widget imageAccessErrorWidget(BuildContext context, Object error, StackTrace? stack, {Widget? child}) {
  final message = switch (Localizations.maybeLocaleOf(context)?.languageCode) {
    'zh' => '图片暂不可用，请联网或重新选择输出目录；原路径与历史记录已保留。',
    'ja' => '画像を読み込めません。接続または出力フォルダーを再選択してください。履歴は保持されています。',
    'ko' => '이미지를 읽을 수 없습니다. 연결하거나 출력 폴더를 다시 선택하세요. 기록은 보존됩니다.',
    _ => 'Image unavailable. Reconnect or reselect its output folder. Original path and history are retained.'
  };
  return Tooltip(message: message, child: Semantics(label: message,
    child: child ?? const Center(child: Icon(Icons.broken_image_outlined))));

}

/// Explicit export error stays visible; failed access never becomes a stale
/// cached image share. This does not assert the recipient saved the image.
Future<void> shareImageFile(BuildContext context, String path, {String? text}) async {
  final messenger = ScaffoldMessenger.maybeOf(context);
  final origin = resolveSharePositionOrigin(context: context);
  try {
    await shareFilesSafely(
      [await ImageFiles.forSharing(path)],
      sharePositionOrigin: origin,
      text: text,
    );
  } catch (error) {
    messenger?.showSnackBar(SnackBar(content: Text('$error')));
  }
}
