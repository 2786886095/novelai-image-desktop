import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/services/platform_share.dart';

void main() {
  test('resolveSharePositionOrigin always returns a non-zero in-bounds rect', () {
    const iphoneSize = Size(402, 874);

    final fallback = resolveSharePositionOrigin(viewSizeOverride: iphoneSize);
    expect(fallback.width, greaterThan(0));
    expect(fallback.height, greaterThan(0));
    expect(fallback.left, greaterThanOrEqualTo(0));
    expect(fallback.top, greaterThanOrEqualTo(0));
    expect(fallback.right, lessThanOrEqualTo(iphoneSize.width));
    expect(fallback.bottom, lessThanOrEqualTo(iphoneSize.height));

    for (final bad in [
      Rect.zero,
      const Rect.fromLTWH(10, 10, 0, 20),
      const Rect.fromLTWH(10, 10, 20, 0),
      const Rect.fromLTWH(-100, -100, 20, 20),
      const Rect.fromLTWH(500, 900, 20, 20),
      const Rect.fromLTWH(double.nan, 10, 20, 20),
    ]) {
      final resolved = resolveSharePositionOrigin(
        explicitOrigin: bad,
        viewSizeOverride: iphoneSize,
      );
      expect(resolved.width, greaterThan(0), reason: 'bad=$bad');
      expect(resolved.height, greaterThan(0), reason: 'bad=$bad');
      expect(resolved.left, greaterThanOrEqualTo(0), reason: 'bad=$bad');
      expect(resolved.top, greaterThanOrEqualTo(0), reason: 'bad=$bad');
      expect(resolved.right, lessThanOrEqualTo(iphoneSize.width),
          reason: 'bad=$bad');
      expect(resolved.bottom, lessThanOrEqualTo(iphoneSize.height),
          reason: 'bad=$bad');
    }

    final clipped = resolveSharePositionOrigin(
      explicitOrigin: const Rect.fromLTWH(380, 850, 100, 100),
      viewSizeOverride: iphoneSize,
    );
    expect(clipped, const Rect.fromLTWH(380, 850, 21, 23));

    // Full-screen widget on fractional Display Zoom size stays strictly inside
    // UIKit's integer frame so CGRectContainsRect never rejects due to rounding.
    const fractionalSize = Size(375.3333, 812.6667);
    final fullScreen = resolveSharePositionOrigin(
      explicitOrigin: Offset.zero & fractionalSize,
      viewSizeOverride: fractionalSize,
    );
    expect(fullScreen.left, 0);
    expect(fullScreen.top, 0);
    expect(fullScreen.right, lessThanOrEqualTo(374));
    expect(fullScreen.bottom, lessThanOrEqualTo(811));
    expect(fullScreen.width, greaterThanOrEqualTo(1));
    expect(fullScreen.height, greaterThanOrEqualTo(1));

    final valid = resolveSharePositionOrigin(
      explicitOrigin: const Rect.fromLTWH(20, 40, 80, 36),
      viewSizeOverride: iphoneSize,
    );
    expect(valid, const Rect.fromLTWH(20, 40, 80, 36));
  });

  testWidgets(
      'resolveSharePositionOrigin safely falls back when BuildContext is unmounted',
      (tester) async {
    tester.view.physicalSize = const Size(402, 874);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    BuildContext? staleContext;
    await tester.pumpWidget(MaterialApp(
      home: Builder(builder: (ctx) {
        staleContext = ctx;
        return const SizedBox.shrink();
      }),
    ));
    expect(staleContext, isNotNull);
    await tester.pumpWidget(const SizedBox.shrink());
    expect(staleContext!.mounted, isFalse);

    final resolved = resolveSharePositionOrigin(context: staleContext);
    expect(resolved.width, greaterThanOrEqualTo(1));
    expect(resolved.height, greaterThanOrEqualTo(1));
    expect(resolved.left, greaterThanOrEqualTo(0));
    expect(resolved.top, greaterThanOrEqualTo(0));
    expect(resolved.right, lessThan(402));
    expect(resolved.bottom, lessThan(874));
  });

  testWidgets('resolveSharePositionOrigin anchors to mounted widget bounds',
      (tester) async {
    tester.view.physicalSize = const Size(402, 874);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    Rect? captured;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: Center(
          child: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () {
                captured = resolveSharePositionOrigin(context: context);
              },
              child: const Text('Share'),
            ),
          ),
        ),
      ),
    ));

    await tester.tap(find.text('Share'));
    expect(captured, isNotNull);
    expect(captured!.width, greaterThan(0));
    expect(captured!.height, greaterThan(0));
    expect(captured!.left, greaterThanOrEqualTo(0));
    expect(captured!.right, lessThanOrEqualTo(402));
    expect(captured!.bottom, lessThanOrEqualTo(874));
  });

  test('all lib/ share calls route through shareFilesSafely (Issue #102 guard)',
      () {
    final libDir = Directory('lib');
    final directShareRe = RegExp(r'\bShare\.share(?:XFiles|Uri)?\s*\(');
    final offenders = <String>[];
    for (final entity in libDir.listSync(recursive: true)) {
      if (entity is! File || !entity.path.endsWith('.dart')) continue;
      final norm = entity.path.replaceAll('\\', '/');
      if (norm.endsWith('/services/platform_share.dart')) continue;
      final content = entity.readAsStringSync();
      if (directShareRe.hasMatch(content)) {
        offenders.add(norm);
      }
    }
    expect(offenders, isEmpty,
        reason:
            'Use shareFilesSafely() so iOS 27+/iPadOS always gets a valid sharePositionOrigin');
  });
}
