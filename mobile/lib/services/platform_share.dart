import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/widgets.dart';
import 'package:share_plus/share_plus.dart';

/// Computes a valid, non-empty iOS popover anchor rect strictly within the
/// active view's coordinate space. On iOS 27+ (including iPhones) and iPads,
/// `share_plus` checks `CGRectContainsRect(controller.view.frame, origin)` and
/// `!CGRectIsEmpty(origin)` and rejects null, zero, or edge-overflowing rects
/// with a PlatformException.
Rect resolveSharePositionOrigin({
  BuildContext? context,
  Rect? explicitOrigin,
  Size? viewSizeOverride,
}) {
  final viewSize = viewSizeOverride ?? _activeLogicalViewSize(context);
  if (explicitOrigin != null) {
    final valid = _validateOrigin(explicitOrigin, viewSize);
    if (valid != null) return valid;
  }
  if (context != null && context.mounted) {
    try {
      final renderObject = context.findRenderObject();
      if (renderObject is RenderBox &&
          renderObject.attached &&
          renderObject.hasSize) {
        final rect =
            renderObject.localToGlobal(Offset.zero) & renderObject.size;
        final valid = _validateOrigin(rect, viewSize);
        if (valid != null) return valid;
      }
    } catch (_) {}
  }
  if (viewSize != null && viewSize.width >= 2 && viewSize.height >= 2) {
    final maxX = math.max(1.0, (viewSize.width - 2.0).floorToDouble());
    final maxY = math.max(1.0, (viewSize.height - 2.0).floorToDouble());
    return Rect.fromLTWH(
      (viewSize.width / 2).floorToDouble().clamp(1.0, maxX),
      (viewSize.height / 2).floorToDouble().clamp(1.0, maxY),
      1,
      1,
    );
  }
  return const Rect.fromLTWH(1, 1, 1, 1);
}

Size? _activeLogicalViewSize(BuildContext? context) {
  Size? mediaSize;
  if (context != null && context.mounted) {
    try {
      final size = MediaQuery.maybeSizeOf(context);
      if (size != null && size.width > 0 && size.height > 0) {
        mediaSize = size;
      }
    } catch (_) {}
  }
  Size? dispatcherSize;
  final view = ui.PlatformDispatcher.instance.views.firstOrNull;
  if (view != null && view.devicePixelRatio > 0) {
    final size = view.physicalSize / view.devicePixelRatio;
    if (size.width > 0 && size.height > 0) {
      dispatcherSize = size;
    }
  }
  if (mediaSize != null && dispatcherSize != null) {
    return Size(
      math.min(mediaSize.width, dispatcherSize.width),
      math.min(mediaSize.height, dispatcherSize.height),
    );
  }
  return mediaSize ?? dispatcherSize;
}

Rect? _validateOrigin(Rect rect, Size? viewSize) {
  if (!rect.left.isFinite ||
      !rect.top.isFinite ||
      !rect.width.isFinite ||
      !rect.height.isFinite ||
      rect.width <= 0 ||
      rect.height <= 0) {
    return null;
  }
  if (viewSize == null || viewSize.width <= 0 || viewSize.height <= 0) {
    return rect;
  }
  // Keep a 1pt safety inset from the right/bottom edge (floored) so IEEE-754
  // rounding or non-integer Display Zoom scaling can never push
  // (origin.x + origin.width) past UIKit's controller.view.frame.
  final safeWidth = viewSize.width >= 4
      ? (viewSize.width - 1.0).floorToDouble()
      : viewSize.width;
  final safeHeight = viewSize.height >= 4
      ? (viewSize.height - 1.0).floorToDouble()
      : viewSize.height;
  final bounds = Rect.fromLTWH(0, 0, safeWidth, safeHeight);
  final clipped = rect.intersect(bounds);
  if (clipped.width < 1.0 || clipped.height < 1.0) return null;
  return clipped;
}

/// Unified safe wrapper around `Share.shareXFiles` that guarantees a valid
/// non-zero in-bounds `sharePositionOrigin` on iOS/iPadOS.
Future<ShareResult> shareFilesSafely(
  List<XFile> files, {
  BuildContext? context,
  Rect? sharePositionOrigin,
  String? subject,
  String? text,
  List<String>? fileNameOverrides,
}) =>
    Share.shareXFiles(
      files,
      subject: subject,
      text: text,
      fileNameOverrides: fileNameOverrides,
      sharePositionOrigin: resolveSharePositionOrigin(
        context: context,
        explicitOrigin: sharePositionOrigin,
      ),
    );
