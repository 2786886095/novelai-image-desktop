import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/images/metadata_recovery.dart';
import 'package:novelai_mobile/images/official_metadata_assets.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/screens/generate_screen.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:novelai_mobile/ui/android/android_tokens.dart';
import 'package:novelai_mobile/ui/studio_theme.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    MetadataRecoveryReader.clearSharedCacheForTesting();
  });

  test('reuseHistoryParams restores saved character prompts and positions',
      () async {
    final state = AppState();
    addTearDown(state.dispose);

    final savedParams = GenerateParams(
      model: 'nai-diffusion-5-full',
      stylePrompt: 'artist:alpha',
      positivePrompt: '2girls, sunlit classroom',
      negativePrompt: 'lowres',
      seed: 123456,
      width: 832,
      height: 1216,
    );
    final savedCaptions = [
      CharCaptionItem(
        name: 'Alice',
        prompt: '1girl, blonde hair, school uniform',
        negativePrompt: 'glasses',
        useCoords: true,
        x: 0.2,
        y: 0.4,
      ),
      CharCaptionItem(
        name: 'Bob',
        prompt: '1boy, black hair',
        negativePrompt: 'hat',
        useCoords: true,
        x: 0.8,
        y: 0.6,
      ),
    ];

    final item = HistoryItem(
      id: 'h-chars',
      filePath: '',
      date: '2026-12-08',
      createdAt: '2026-12-08T00:00:00Z',
      seed: 123456,
      model: 'nai-diffusion-5-full',
      width: 832,
      height: 1216,
      prompt: savedParams.positivePrompt,
      params: {
        ...savedParams.toJson(),
        'charCaptions': savedCaptions.map((e) => e.toJson()).toList(),
      },
    );

    await state.reuseHistoryParams(item);

    expect(state.params.stylePrompt, 'artist:alpha');
    expect(state.params.positivePrompt, '2girls, sunlit classroom');
    expect(state.params.seed, 123456);
    expect(state.extras.charCaptions, hasLength(2));
    expect(state.extras.charCaptions[0].name, 'Alice');
    expect(state.extras.charCaptions[0].prompt,
        '1girl, blonde hair, school uniform');
    expect(state.extras.charCaptions[0].negativePrompt, 'glasses');
    expect(state.extras.charCaptions[0].useCoords, isTrue);
    expect(state.extras.charCaptions[0].x, closeTo(0.2, 1e-6));
    expect(state.extras.charCaptions[0].y, closeTo(0.4, 1e-6));
    expect(state.extras.charCaptions[1].name, 'Bob');
    expect(state.extras.charCaptions[1].x, closeTo(0.8, 1e-6));
    expect(state.extras.charCaptions[1].y, closeTo(0.6, 1e-6));

    // Reusing a record with explicit empty charCaptions clears previous characters.
    final emptyCharsItem = HistoryItem(
      id: 'h-empty',
      filePath: '',
      date: '2026-12-08',
      createdAt: '2026-12-08T00:01:00Z',
      seed: 654321,
      model: 'nai-diffusion-5-full',
      width: 832,
      height: 1216,
      prompt: 'scenery, mountains',
      params: {
        ...GenerateParams(
          model: 'nai-diffusion-5-full',
          positivePrompt: 'scenery, mountains',
        ).toJson(),
        'charCaptions': const <Object>[],
      },
    );
    await state.reuseHistoryParams(emptyCharsItem);
    expect(state.extras.charCaptions, isEmpty);
  });

  test('reuseHistoryParams falls back to embedded PNG metadata for legacy items',
      () async {
    final state = AppState();
    addTearDown(state.dispose);

    final fixturePath =
        '${Directory.current.parent.path}/shared/official-image-metadata-fixtures/png-text-plus-stealth.png';
    final legacyItem = HistoryItem(
      id: 'h-legacy',
      filePath: fixturePath,
      date: '2026-12-08',
      createdAt: '2026-12-08T00:00:00Z',
      seed: 424242,
      model: 'nai-diffusion-5-full',
      width: 64,
      height: 128,
      prompt: 'blue sky, 白色衣服',
      params: GenerateParams(
        model: 'nai-diffusion-5-full',
        positivePrompt: 'blue sky, 白色衣服',
      ).toJson(),
    );

    await state.reuseHistoryParams(legacyItem);

    expect(state.extras.charCaptions, hasLength(1));
    expect(state.extras.charCaptions.first.prompt, isNotEmpty);
  });

  for (final size in [const Size(320, 640), const Size(390, 844)]) {
    testWidgets(
        'Android GenerateScreen shows visible img2img clear buttons at $size',
        (tester) async {
      final previous = debugDefaultTargetPlatformOverride;
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      try {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);

        final fixturePath =
            '${Directory.current.parent.path}/shared/official-image-metadata-fixtures/png-text-plus-stealth.png';
        final state = AppState();
        state.settings.autoComplete = false;
        state.workbenchImage =
            WorkingImage(filePath: fixturePath, width: 64, height: 128);
        state.i2iOriginalImage = state.workbenchImage;
        addTearDown(state.dispose);

        await tester.pumpWidget(ChangeNotifierProvider.value(
          value: state,
          child: MaterialApp(
            theme: androidStudioTheme(StudioTheme.light()),
            home: const GenerateScreen(),
          ),
        ));
        await tester.pump();

        // Top preview card exposes a directly tappable clear button without opening "..." menu.
        final topClear = find.byKey(const ValueKey('android-clear-workbench'));
        expect(topClear, findsOneWidget);
        expect(tester.takeException(), isNull);

        await tester.ensureVisible(topClear);
        await tester.tap(topClear);
        await tester.pump();

        expect(state.workbenchImage, isNull);
        expect(state.i2iOriginalImage, isNull);
        expect(find.byKey(const ValueKey('android-clear-workbench')),
            findsNothing);
        expect(tester.takeException(), isNull);
      } finally {
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        debugDefaultTargetPlatformOverride = previous;
      }
    });
  }

  testWidgets('i2i controls expose visible remove and switch-to-t2i button',
      (tester) async {
    final previous = debugDefaultTargetPlatformOverride;
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    try {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);

      final fixturePath =
          '${Directory.current.parent.path}/shared/official-image-metadata-fixtures/png-text-plus-stealth.png';
      final state = AppState();
      state.settings.autoComplete = false;
      state.workbenchImage =
          WorkingImage(filePath: fixturePath, width: 64, height: 128);
      state.i2iOriginalImage = state.workbenchImage;
      addTearDown(state.dispose);

      await tester.pumpWidget(ChangeNotifierProvider.value(
        value: state,
        child: MaterialApp(
          theme: StudioTheme.light(),
          home: const GenerateScreen(),
        ),
      ));
      await tester.pump();

      final clearBtn = find.byKey(const ValueKey('i2i-clear-workbench'));
      final mainScroll = find.descendant(
        of: find.byKey(const ValueKey('generate-single-layout')),
        matching: find.byType(Scrollable),
      ).first;
      await tester.scrollUntilVisible(clearBtn, 300, scrollable: mainScroll);
      await Scrollable.ensureVisible(
        tester.element(clearBtn),
        alignment: 0.35,
      );
      await tester.pumpAndSettle();
      expect(clearBtn, findsOneWidget);
      expect(find.byKey(const ValueKey('i2i-replace-workbench')),
          findsOneWidget);

      await tester.tap(clearBtn);
      await tester.pump();

      expect(state.workbenchImage, isNull);
      expect(find.byKey(const ValueKey('i2i-clear-workbench')), findsNothing);
      expect(tester.takeException(), isNull);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      debugDefaultTargetPlatformOverride = previous;
    }
  });

  test('MetadataRecoveryReader rejects and removes tampered disk cache files',
      () async {
    final tempDir = await Directory.systemTemp.createTemp('meta-cache-test-');
    addTearDown(() => tempDir.delete(recursive: true));
    final first = officialMetadataAssets.first;
    final cacheFile = File(
        '${tempDir.path}${Platform.pathSeparator}${first.id}-${first.sha256.substring(0, 16)}.bin');
    await cacheFile.writeAsBytes(Uint8List(first.bytes));

    var fetches = 0;
    final reader = MetadataRecoveryReader(
      cacheDirProvider: () async => tempDir,
      fetchAsset: (id) async {
        fetches++;
        throw const MetadataRecoveryFailure('asset_download_failed');
      },
    );
    final png = File(
            '${Directory.current.parent.path}/shared/official-image-metadata-fixtures/png-text-plus-stealth.png')
        .readAsBytesSync();
    await expectLater(
      reader.read(png, mode: MetadataRecoveryMode.online),
      throwsA(isA<MetadataRecoveryFailure>()
          .having((e) => e.code, 'code', 'asset_download_failed')),
    );
    expect(fetches, 1);
    expect(await cacheFile.exists(), isFalse);
  });
}
