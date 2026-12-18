import 'dart:collection';
import 'image_actions_menu.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../i18n/runtime_text.dart';
import '../i18n/app_locales.dart';
import '../state/app_state.dart';
import '../services/image_clipboard.dart';
import '../i18n/image_actions_text.dart';

Future<void> showGalleryImagePreview(BuildContext context,
    {List<Widget> images = const [],
    int? imageCount,
    Widget Function(BuildContext context, int index)? imageBuilder,
    int initialIndex = 0,
    List<String>? captions,
    List<String>? imagePaths,
    ValueChanged<int>? onIndexChanged,
    Widget Function(BuildContext, int)? actionsBuilder,
    Widget Function(BuildContext, int)? footerBuilder}) async {
  final count = imageBuilder != null && (imageCount ?? 0) > 0
      ? imageCount!
      : images.length;
  if (count <= 0) return;
  await showDialog<void>(
      context: context,
      barrierColor: Colors.black,
      builder: (_) => _FullscreenImageViewer(
          images: images,
          imageCount: imageCount,
          imageBuilder: imageBuilder,
          initialIndex: initialIndex,
          language: context.read<AppState>().settings.language,
          captions: captions,
          imagePaths: imagePaths,
          onIndexChanged: onIndexChanged,
          actionsBuilder: actionsBuilder,
          footerBuilder: footerBuilder));
}

bool paintedImageContains(GlobalKey imageKey, Offset global,
    {bool requirePaintedImage = false}) {
  final root = imageKey.currentContext?.findRenderObject();
  if (root == null) return false;
  bool foundImage = false, inside = false;
  void visit(RenderObject node) {
    if (node is RenderImage && node.image != null) {
      foundImage = true;
      final source =
          Size(node.image!.width / node.scale, node.image!.height / node.scale);
      final fitted =
          applyBoxFit(node.fit ?? BoxFit.scaleDown, source, node.size);
      final alignment = node.alignment.resolve(node.textDirection);
      final rect =
          alignment.inscribe(fitted.destination, Offset.zero & node.size);
      inside = inside || rect.contains(node.globalToLocal(global));
    }
    node.visitChildren(visit);
  }

  visit(root);
  if (foundImage) return inside;
  return !requirePaintedImage &&
      root is RenderBox &&
      (Offset.zero & root.size).contains(root.globalToLocal(global));
}

Future<void> _copyImage(BuildContext context, String path) async {
  final state = context.read<AppState>();
  final messenger = ScaffoldMessenger.maybeOf(context);
  try {
    final copied = await ImageClipboard.copy(path,
        withOriginalMetadata: state.settings.copyImageMetadata);
    messenger?.showSnackBar(SnackBar(
        content: Text(imageActionsText(
            state.settings.language, copied ? 'copied' : 'unsupported'))));
  } catch (error) {
    messenger?.showSnackBar(SnackBar(content: Text('$error')));
  }
}

class _LazyGalleryList extends ListBase<Widget> {
  final int _length;
  final Widget Function(BuildContext context, int index) _builder;
  _LazyGalleryList(this._length, this._builder);

  @override
  int get length => _length;

  @override
  set length(int value) =>
      throw UnsupportedError('Lazy gallery list is read-only');

  @override
  Widget operator [](int index) =>
      Builder(builder: (context) => _builder(context, index));

  @override
  void operator []=(int index, Widget value) =>
      throw UnsupportedError('Lazy gallery list is read-only');
}

class ZoomableImage extends StatefulWidget {
  final Widget image;
  final Color? backgroundColor;
  final List<Widget>? _gallery;
  final int? galleryCount;
  final Widget Function(BuildContext context, int index)? galleryBuilder;
  final int initialIndex;
  final List<String>? imagePaths;
  final ValueChanged<int>? onIndexChanged;

  /// Opt-in for Android generation results; other image viewers stay unchanged.
  final String? imageFirstTitle;
  final double imageAspectRatio;
  final double? maxImageHeight;
  final VoidCallback? onLoad, onPaste, onClearInput;
  final Widget? overlay;
  final bool viewEnabled;

  List<Widget>? get gallery => _gallery ??
      (galleryBuilder != null && (galleryCount ?? 0) > 0
          ? _LazyGalleryList(galleryCount!, galleryBuilder!)
          : null);

  const ZoomableImage({
    super.key,
    required this.image,
    this.backgroundColor,
    List<Widget>? gallery,
    this.galleryCount,
    this.galleryBuilder,
    this.initialIndex = 0,
    this.imagePaths,
    this.onIndexChanged,
    this.imageFirstTitle,
    this.imageAspectRatio = 1,
    this.maxImageHeight,
    this.onLoad,
    this.onPaste,
    this.onClearInput,
    this.overlay,
    this.viewEnabled = true,
  }) : _gallery = gallery;

  @override
  State<ZoomableImage> createState() => _ZoomableImageState();
}

class _ZoomableImageState extends State<ZoomableImage> {
  final controller = TransformationController();
  double scale = 1;
  final imageKey = GlobalKey();
  Offset? doubleTapPosition;
  late int index;
  int get _imageCount {
    if (widget.galleryBuilder != null && (widget.galleryCount ?? 0) > 0) {
      return widget.galleryCount!;
    }
    return widget.gallery?.isNotEmpty == true ? widget.gallery!.length : 1;
  }

  Widget _imageAt(BuildContext context, int i) {
    if (widget.galleryBuilder != null && (widget.galleryCount ?? 0) > 0) {
      return widget.galleryBuilder!(context, i);
    }
    return widget.gallery?.isNotEmpty == true ? widget.gallery![i] : widget.image;
  }

  @override
  void initState() {
    super.initState();
    index = widget.initialIndex.clamp(0, _imageCount - 1);
  }

  @override
  void didUpdateWidget(ZoomableImage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialIndex != widget.initialIndex ||
        oldWidget.imagePaths?.elementAtOrNull(oldWidget.initialIndex) !=
            widget.imagePaths?.elementAtOrNull(widget.initialIndex)) {
      index = widget.initialIndex.clamp(0, _imageCount - 1);
      controller.value = Matrix4.identity();
      scale = 1;
    } else {
      index = index.clamp(0, _imageCount - 1);
    }
  }

  void move(int next) {
    if (next < 0 || next >= _imageCount) return;
    setState(() {
      index = next;
      controller.value = Matrix4.identity();
      scale = 1;
    });
    widget.onIndexChanged?.call(next);
  }

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  void _syncScale() {
    final next = controller.value.getMaxScaleOnAxis();
    if ((next - scale).abs() > 0.005) setState(() => scale = next);
  }

  void _reset() {
    controller.value = Matrix4.identity();
    setState(() => scale = 1);
  }

  void _openFullscreen() {
    final language = context.read<AppState>().settings.language;
    showDialog<void>(
      context: context,
      barrierColor: Colors.black,
      builder: (_) => _FullscreenImageViewer(
          images: widget.galleryBuilder != null && (widget.galleryCount ?? 0) > 0
              ? const <Widget>[]
              : (widget.gallery?.isNotEmpty == true ? widget.gallery! : [widget.image]),
          imageCount: widget.galleryBuilder != null && (widget.galleryCount ?? 0) > 0
              ? widget.galleryCount
              : null,
          imageBuilder: widget.galleryBuilder,
          initialIndex: index,
          imagePaths: widget.imagePaths,
          onIndexChanged: move,
          language: language),
    );
  }

  Widget _imageViewport() => ColoredBox(
        color: widget.backgroundColor ?? Colors.transparent,
        child: LayoutBuilder(
          builder: (context, constraints) => GestureDetector(
            // Double-tap opens the full-screen viewer; pinch still zooms
            // here in place.
            onLongPressStart: (details) {
              if (widget.imagePaths != null &&
                  index < widget.imagePaths!.length &&
                  paintedImageContains(imageKey, details.globalPosition,
                      requirePaintedImage: true)) {
                showLocalImageActions(context, widget.imagePaths![index]);
              }
            },
            onSecondaryTapUp: (details) {
              if (widget.imagePaths != null &&
                  index < widget.imagePaths!.length &&
                  paintedImageContains(imageKey, details.globalPosition,
                      requirePaintedImage: true)) {
                showLocalImageActions(context, widget.imagePaths![index]);
              }
            },
            onDoubleTapDown: (details) =>
                doubleTapPosition = details.globalPosition,
            onDoubleTap: () {
              if (widget.viewEnabled &&
                  doubleTapPosition != null &&
                  paintedImageContains(imageKey, doubleTapPosition!)) {
                _openFullscreen();
              }
            },
            child: InteractiveViewer(
              transformationController: controller,
              minScale: 1,
              maxScale: 8,
              panEnabled: scale > 1.001,
              scaleEnabled: true,
              trackpadScrollCausesScale: true,
              onInteractionUpdate: (_) => _syncScale(),
              onInteractionEnd: (_) => _syncScale(),
              child: SizedBox(
                key: imageKey,
                width: constraints.maxWidth,
                height: constraints.maxHeight,
                child: _imageAt(context, index),
              ),
            ),
          ),
        ),
      );

  String _clearInputLabel(String language) => switch (language) {
        'zh-TW' => '移除參考圖 · 切回文生圖',
        'en-US' => 'Remove · Text to Image',
        'ja-JP' => '画像を削除・テキスト生成へ',
        'ko-KR' => '이미지 제거 · 텍스트 생성',
        _ => '移除参考图 · 切回文生图',
      };

  String _i2iModeBadge(String language) => switch (language) {
        'zh-TW' => '圖生圖參考圖已載入',
        'en-US' => 'Image-to-Image input loaded',
        'ja-JP' => '画像から生成の入力画像',
        'ko-KR' => '이미지 생성 입력 불러옴',
        _ => '图生图参考图已载入',
      };

  Widget _imageFirst(BuildContext context, String language) {
    final text = generateScreenTextFor(language);
    final ratio =
        widget.imageAspectRatio.isFinite && widget.imageAspectRatio > 0
            ? widget.imageAspectRatio
            : 1.0;
    return Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 48),
                  child: Row(
                      key: const ValueKey('result-image-toolbar'),
                      children: [
                        Expanded(
                            child: Tooltip(
                                message: widget.imageFirstTitle!,
                                child: Text(widget.imageFirstTitle!,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: Theme.of(context)
                                        .textTheme
                                        .labelLarge))),
                        if (_imageCount > 1) ...[
                          IconButton(
                              key: const ValueKey('preview-previous'),
                              tooltip: MaterialLocalizations.of(context)
                                  .previousPageTooltip,
                              onPressed:
                                  index > 0 ? () => move(index - 1) : null,
                              icon: const Icon(Icons.chevron_left)),
                          ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 60),
                              child: Text('${index + 1}/$_imageCount',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis)),
                          IconButton(
                              key: const ValueKey('preview-next'),
                              tooltip: MaterialLocalizations.of(context)
                                  .nextPageTooltip,
                              onPressed: index + 1 < _imageCount
                                  ? () => move(index + 1)
                                  : null,
                              icon: const Icon(Icons.chevron_right)),
                        ],
                        IconButton(
                            tooltip: runtimeTextFor(language, 'ui.fullscreen'),
                            onPressed:
                                widget.viewEnabled ? _openFullscreen : null,
                            icon: const Icon(Icons.fullscreen)),
                        PopupMenuButton<String>(
                            key: const ValueKey('result-image-tools'),
                            position: PopupMenuPosition.under,
                            offset: const Offset(0, 4),
                            tooltip: MaterialLocalizations.of(context)
                                .showMenuTooltip,
                            icon: const Icon(Icons.more_horiz),
                            onSelected: (action) {
                              if ((action == 'load' ||
                                      action == 'paste' ||
                                      action == 'clear') &&
                                  context.read<AppState>().busy) return;
                              switch (action) {
                                case 'load':
                                  widget.onLoad?.call();
                                case 'paste':
                                  widget.onPaste?.call();
                                case 'clear':
                                  widget.onClearInput?.call();
                                case 'copy':
                                  _copyImage(
                                      context, widget.imagePaths![index]);
                                case 'reset':
                                  _reset();
                              }
                            },
                            itemBuilder: (context) {
                              PopupMenuItem<String> item(
                                      String value,
                                      IconData icon,
                                      String label,
                                      bool enabled) =>
                                  PopupMenuItem(
                                      value: value,
                                      enabled: enabled,
                                      child: Row(children: [
                                        Icon(icon, size: 20),
                                        const SizedBox(width: 12),
                                        Flexible(child: Text(label))
                                      ]));
                              return [
                                item('load', Icons.image_outlined,
                                    text.loadImage, widget.onLoad != null),
                                item(
                                    'paste',
                                    Icons.content_paste,
                                    imageActionsText(language, 'paste'),
                                    widget.onPaste != null),
                                if (widget.imagePaths != null &&
                                    index < widget.imagePaths!.length)
                                  item('copy', Icons.copy,
                                      imageActionsText(language, 'copy'), true),
                                item(
                                    'reset',
                                    Icons.fit_screen,
                                    '${(scale * 100).round()}% · ${runtimeTextFor(language, 'ui.resetZoom')}',
                                    scale != 1),
                                if (widget.onClearInput != null)
                                  item('clear', Icons.delete_outline,
                                      _clearInputLabel(language), true),
                              ];
                            }),
                      ]))),
          if (widget.onClearInput != null)
            Container(
              key: const ValueKey('android-workbench-clear-bar'),
              padding: const EdgeInsets.fromLTRB(12, 6, 12, 8),
              color: Theme.of(context)
                  .colorScheme
                  .surfaceContainerHighest
                  .withOpacity(.55),
              child: Wrap(
                spacing: 8,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                alignment: WrapAlignment.spaceBetween,
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.photo_library_outlined,
                          size: 16,
                          color: Theme.of(context).colorScheme.primary),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          _i2iModeBadge(language),
                          style: Theme.of(context).textTheme.labelMedium,
                        ),
                      ),
                    ],
                  ),
                  FilledButton.tonalIcon(
                    key: const ValueKey('android-clear-workbench'),
                    style: FilledButton.styleFrom(
                      visualDensity: VisualDensity.compact,
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    onPressed: widget.onClearInput,
                    icon: const Icon(Icons.delete_outline, size: 18),
                    label: Text(_clearInputLabel(language)),
                  ),
                ],
              ),
            ),
          LayoutBuilder(builder: (context, constraints) {
            final naturalHeight = constraints.maxWidth / ratio;
            final height = widget.maxImageHeight == null
                ? naturalHeight
                : naturalHeight.clamp(1.0, widget.maxImageHeight!);
            return SizedBox(
                key: const ValueKey('result-image-stage'),
                height: height,
                child: Stack(fit: StackFit.expand, children: [
                  _imageViewport(),
                  if (widget.overlay != null) widget.overlay!,
                ]));
          }),
        ]);
  }

  @override
  Widget build(BuildContext context) {
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    String t(String key) => runtimeTextFor(language, key);
    if (widget.imageFirstTitle != null) return _imageFirst(context, language);
    return Column(
      children: [
        SizedBox(
          height: 36,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                if (_imageCount > 1) ...[
                  IconButton(
                      key: const ValueKey('preview-previous'),
                      onPressed: index > 0 ? () => move(index - 1) : null,
                      icon: const Icon(Icons.chevron_left, size: 20)),
                  Text('${index + 1}/$_imageCount'),
                  IconButton(
                      key: const ValueKey('preview-next'),
                      onPressed: index + 1 < _imageCount
                          ? () => move(index + 1)
                          : null,
                      icon: const Icon(Icons.chevron_right, size: 20)),
                ],
                if (widget.imagePaths != null &&
                    index < widget.imagePaths!.length)
                  IconButton(
                      tooltip: imageActionsText(language, 'copy'),
                      visualDensity: VisualDensity.compact,
                      onPressed: () =>
                          _copyImage(context, widget.imagePaths![index]),
                      icon: const Icon(Icons.copy, size: 19)),
                Text('${(scale * 100).round()}%'),
                IconButton(
                  tooltip: t('ui.fullscreen'),
                  visualDensity: VisualDensity.compact,
                  onPressed: _openFullscreen,
                  icon: const Icon(Icons.fullscreen, size: 20),
                ),
                IconButton(
                  tooltip: t('ui.resetZoom'),
                  visualDensity: VisualDensity.compact,
                  onPressed: scale == 1 ? null : _reset,
                  icon: const Icon(Icons.fit_screen, size: 19),
                ),
              ],
            ),
          ),
        ),
        Expanded(child: _imageViewport()),
      ],
    );
  }
}

/// Full-screen image viewer (lightbox): black backdrop, pinch / pan to zoom,
/// and a close button.
class _FullscreenImageViewer extends StatefulWidget {
  final List<Widget> images;
  final int? imageCount;
  final Widget Function(BuildContext context, int index)? imageBuilder;
  final int initialIndex;
  final Object? language;
  final List<String>? captions;
  final List<String>? imagePaths;
  final ValueChanged<int>? onIndexChanged;
  final Widget Function(BuildContext, int)? actionsBuilder;
  final Widget Function(BuildContext, int)? footerBuilder;
  const _FullscreenImageViewer(
      {required this.images,
      this.imageCount,
      this.imageBuilder,
      required this.initialIndex,
      required this.language,
      this.captions,
      this.imagePaths,
      this.onIndexChanged,
      this.actionsBuilder,
      this.footerBuilder});
  @override
  State<_FullscreenImageViewer> createState() => _FullscreenImageViewerState();
}

class _FullscreenImageViewerState extends State<_FullscreenImageViewer> {
  late int index;
  final controller = TransformationController();
  final imageKey = GlobalKey();
  int get _total => widget.imageBuilder != null && (widget.imageCount ?? 0) > 0
      ? widget.imageCount!
      : widget.images.length;
  Widget _imageAt(BuildContext context, int i) =>
      widget.imageBuilder != null && (widget.imageCount ?? 0) > 0
          ? widget.imageBuilder!(context, i)
          : widget.images[i];

  @override
  void initState() {
    super.initState();
    index = widget.initialIndex.clamp(0, _total - 1);
  }

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  void move(int delta) {
    final next = index + delta;
    if (next < 0 || next >= _total) return;
    setState(() {
      index = next;
      controller.value = Matrix4.identity();
    });
    widget.onIndexChanged?.call(index);
  }

  @override
  Widget build(BuildContext context) {
    return Dialog.fullscreen(
        backgroundColor: Colors.black,
        child: Focus(
            autofocus: true,
            onKeyEvent: (_, event) {
              if (event is! KeyDownEvent) return KeyEventResult.ignored;
              if (event.logicalKey == LogicalKeyboardKey.escape) {
                Navigator.pop(context);
                return KeyEventResult.handled;
              }
              if (event.logicalKey == LogicalKeyboardKey.arrowRight ||
                  event.logicalKey == LogicalKeyboardKey.arrowDown) {
                move(1);
                return KeyEventResult.handled;
              }
              if (event.logicalKey == LogicalKeyboardKey.arrowLeft ||
                  event.logicalKey == LogicalKeyboardKey.arrowUp) {
                move(-1);
                return KeyEventResult.handled;
              }
              return KeyEventResult.ignored;
            },
            child: Stack(fit: StackFit.expand, children: [
              GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTapUp: (details) {
                    if (!paintedImageContains(
                        imageKey, details.globalPosition)) {
                      Navigator.pop(context);
                    }
                  },
                  child: InteractiveViewer(
                      transformationController: controller,
                      minScale: 1,
                      maxScale: 10,
                      child: Center(
                          child: SizedBox(
                              key: imageKey, child: _imageAt(context, index))))),
              if (widget.captions != null && index < widget.captions!.length)
                Positioned(
                    top: 8,
                    left: 16,
                    right: widget.actionsBuilder == null ? 64 : 120,
                    child: SafeArea(
                        child: Text(widget.captions![index],
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(color: Colors.white)))),
              Positioned(
                  top: 8,
                  right: 8,
                  child: SafeArea(
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                    if (widget.imagePaths != null &&
                        index < widget.imagePaths!.length)
                      IconButton.filledTonal(
                          tooltip: imageActionsText(widget.language, 'copy'),
                          icon: const Icon(Icons.copy),
                          onPressed: () =>
                              _copyImage(context, widget.imagePaths![index])),
                    if (widget.actionsBuilder != null)
                      widget.actionsBuilder!(context, index),
                    IconButton.filledTonal(
                        tooltip:
                            mobileUiTextFor(widget.language, 'common.close'),
                        onPressed: () => Navigator.pop(context),
                        icon: const Icon(Icons.close))
                  ]))),
              if (widget.footerBuilder != null)
                Positioned(
                    left: 16,
                    right: 16,
                    bottom: 72,
                    child: SafeArea(
                        child: Center(
                            child: widget.footerBuilder!(context, index)))),
              if (_total > 1)
                Positioned(
                    left: 8,
                    right: 8,
                    bottom: 8,
                    child: SafeArea(
                        child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                          IconButton.filledTonal(
                              tooltip: const {
                                    'zh-CN': '上一张',
                                    'zh-TW': '上一張',
                                    'ja-JP': '前へ',
                                    'ko-KR': '이전'
                                  }[widget.language] ??
                                  'Previous',
                              onPressed: index > 0 ? () => move(-1) : null,
                              icon: const Icon(Icons.chevron_left)),
                          Padding(
                              padding:
                                  const EdgeInsets.symmetric(horizontal: 12),
                              child: Text(
                                  '${index + 1} / $_total',
                                  style: const TextStyle(color: Colors.white))),
                          IconButton.filledTonal(
                              tooltip: const {
                                    'zh-CN': '下一张',
                                    'zh-TW': '下一張',
                                    'ja-JP': '次へ',
                                    'ko-KR': '다음'
                                  }[widget.language] ??
                                  'Next',
                              onPressed: index + 1 < _total
                                  ? () => move(1)
                                  : null,
                              icon: const Icon(Icons.chevron_right)),
                        ]))),
            ])));
  }
}
