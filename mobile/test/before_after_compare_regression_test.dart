import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/screens/tools_screen.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:novelai_mobile/ui/automatic_comparison_control.dart';
import 'package:novelai_mobile/ui/before_after_compare.dart';

File _writeSolidPng(Directory dir, String name, int r, int g, int b) {
  final image = img.Image(width: 32, height: 48);
  img.fill(image, color: img.ColorRgb8(r, g, b));
  final file = File('${dir.path}/$name');
  file.writeAsBytesSync(img.encodePng(image));
  return file;
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets(
    'BeforeAfterCompare clips top before-layer accurately from 0% to 100% and resets on image change',
    (tester) async {
      final dir = Directory.systemTemp.createTempSync('nai-compare-clip-');
      addTearDown(() => dir.deleteSync(recursive: true));
      final beforeFile = _writeSolidPng(dir, 'before.png', 220, 30, 60);
      final afterFile1 = _writeSolidPng(dir, 'after1.png', 30, 100, 230);
      final afterFile2 = _writeSolidPng(dir, 'after2.png', 40, 190, 90);

      final state = AppState();
      addTearDown(state.dispose);

      Widget harness(String afterPath) => ChangeNotifierProvider.value(
            value: state,
            child: MaterialApp(
              home: Scaffold(
                body: Center(
                  child: SizedBox(
                    width: 300,
                    height: 240,
                    child: BeforeAfterCompare(
                      beforePath: beforeFile.path,
                      afterPath: afterPath,
                    ),
                  ),
                ),
              ),
            ),
          );

      await tester.pumpWidget(harness(afterFile1.path));
      await tester.pumpAndSettle();

      Rect currentClipRect() {
        final clipRender = tester.renderObject<RenderClipRect>(
          find.byKey(const ValueKey('before-after-clip')),
        );
        expect(clipRender.clipper, isNotNull);
        return clipRender.clipper!.getClip(clipRender.size);
      }

      // Initial split is strictly 50% width.
      expect(currentClipRect().width, closeTo(150, 0.5));

      final stackBox = find.byKey(const ValueKey('before-after-clip'));
      final topLeft = tester.getTopLeft(stackBox);
      final size = tester.getSize(stackBox);

      // Tap far left -> 0% clip width (100% after-image visible).
      await tester.tapAt(Offset(topLeft.dx + 1, topLeft.dy + size.height / 2));
      await tester.pumpAndSettle();
      expect(currentClipRect().width, closeTo(1, 1.5));

      // Drag to 75% -> 75% clip width.
      await tester.dragFrom(
        Offset(topLeft.dx + 1, topLeft.dy + size.height / 2),
        Offset(size.width * 0.75 - 1, 0),
      );
      await tester.pumpAndSettle();
      expect(currentClipRect().width, closeTo(size.width * 0.75, 2.0));

      // Tap far right -> ~100% clip width (100% before-image visible) and handle stays inside bounds.
      await tester.tapAt(
        Offset(topLeft.dx + size.width - 1, topLeft.dy + size.height / 2),
      );
      await tester.pumpAndSettle();
      expect(currentClipRect().width, closeTo(size.width - 1, 1.5));
      final handleRect = tester.getRect(find.byType(CircleAvatar));
      expect(handleRect.right, lessThanOrEqualTo(topLeft.dx + size.width + 0.5));
      expect(handleRect.left, greaterThanOrEqualTo(topLeft.dx - 0.5));

      // Updating afterPath resets slider back to 50%.
      await tester.pumpWidget(harness(afterFile2.path));
      await tester.pumpAndSettle();
      expect(currentClipRect().width, closeTo(150, 0.5));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Postprocess screen mounts Enhance comparison on Enhance tab and only Director comparison on Director tab',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(430, 1600);
      addTearDown(tester.view.reset);

      final state = AppState();
      addTearDown(state.dispose);

      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: state,
          child: const MaterialApp(
            home: ToolsScreen(kind: ToolPageKind.postprocess),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Default tab is Enhance: shows generate:enhance control and NOT director.
      expect(
        find.byKey(const ValueKey('auto-compare-generate:enhance')),
        findsOneWidget,
      );
      expect(
        find.byKey(const ValueKey('auto-compare-postprocess:director')),
        findsNothing,
      );

      // Switch to Director tab: shows ONLY postprocess:director (no duplicate enhance toggle).
      await tester.tap(find.text('导演工具'));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const ValueKey('auto-compare-postprocess:director')),
        findsOneWidget,
      );
      expect(
        find.byKey(const ValueKey('auto-compare-generate:enhance')),
        findsNothing,
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'AutomaticComparisonControl refuses self-comparison when before and after paths are identical',
    (tester) async {
      final dir = Directory.systemTemp.createTempSync('nai-self-compare-');
      addTearDown(() => dir.deleteSync(recursive: true));
      final sameFile = _writeSolidPng(dir, 'same.png', 100, 120, 140);

      final state = AppState();
      addTearDown(state.dispose);
      state.comparisonSurface = 'inpaint';
      state.comparisonBefore =
          WorkingImage(filePath: sameFile.path, width: 32, height: 48);
      state.comparisonAfter =
          WorkingImage(filePath: sameFile.path, width: 32, height: 48);
      state.comparisonAutoOpenPending = true;

      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: state,
          child: const MaterialApp(
            home: Scaffold(
              body: AutomaticComparisonControl(surface: 'inpaint'),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const ValueKey('manual-compare-inpaint')), findsNothing);
      expect(find.byType(BeforeAfterCompare), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
}
