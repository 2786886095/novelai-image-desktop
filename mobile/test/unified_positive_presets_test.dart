import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/prompts/positive_prompt_presets.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:novelai_mobile/screens/positive_prompt_preset_sheet.dart';

class _RecordingPresetStorage extends Storage {
  String? lastPresetId;
  String? lastSourcePath;
  String? lastSourceName;

  @override
  Future<StylePromptPreviewImage?> copyStylePromptPreviewImage({
    required String presetId,
    required String sourcePath,
    required String sourceName,
  }) async {
    lastPresetId = presetId;
    lastSourcePath = sourcePath;
    lastSourceName = sourceName;
    return StylePromptPreviewImage(
      id: 'copied-from-history',
      name: sourceName,
      filePath: sourcePath,
      createdAt: '2026-12-18T00:00:00Z',
    );
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  test(
      'legacy roles migrate into positive presets once, deletion does not resurrect them',
      () {
    final settings = AppSettings.fromJson({
      'characterPromptPresets': [
        {
          'id': 'old',
          'name': 'Team',
          'createdAt': 'then',
          'captions': [
            {
              'prompt': 'alice',
              'negativePrompt': 'hat',
              'x': 0,
              'y': 1,
              'useCoords': true
            },
            {
              'prompt': '',
              'negativePrompt': '',
              'x': .5,
              'y': 0,
              'useCoords': false
            }
          ]
        }
      ]
    });
    expect(settings.characterPromptPresets, isEmpty);
    final item = settings.positivePromptPresets.single;
    expect(item.captions.length, 2);
    expect(item.captions[0].x, 0);
    expect(item.captions[0].negativePrompt, 'hat');
    expect(item.captions[1].prompt, '');
    final restored = AppSettings.fromJson(settings.toJson());
    expect(restored.positivePromptPresets.length, 1);
    restored.positivePromptPresets.clear();
    expect(
        AppSettings.fromJson(restored.toJson()).positivePromptPresets, isEmpty);
  });
  testWidgets(
      'applying a saved role restores its fields without replacing global text',
      (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(1000, 1400);
    addTearDown(tester.view.reset);
    final s = AppState();
    addTearDown(s.dispose);
    s.settings.language = 'en-US';
    s.settings.positivePromptPresets = [
      PositivePromptPreset(
          id: 'role',
          name: 'Alice',
          prompt: 'alice',
          createdAt: 'now',
          captions: [
            CharCaptionItem(
                prompt: 'alice',
                negativePrompt: 'hat',
                x: 0,
                y: 1,
                useCoords: true)
          ])
    ];
    var text = 'unchanged';
    await tester.pumpWidget(ChangeNotifierProvider.value(
        value: s,
        child: MaterialApp(
            home: Scaffold(
                body: PositivePromptPresetButton(
                    currentPrompt: text, onApply: (v) => text = v)))));
    await tester.tap(find.text('Prompt presets'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Alice').first);
    await tester.pumpAndSettle();
    final apply = find.text('Apply · 1');
    await tester.ensureVisible(apply);
    await tester.tap(apply);
    await tester.pumpAndSettle();
    expect(s.extras.charCaptions.single.prompt, 'alice');
    expect(s.extras.charCaptions.single.negativePrompt, 'hat');
    expect(s.extras.charCaptions.single.x, 0);
    expect(text, 'unchanged');
  });

  testWidgets(
      'positive prompt preset reference images can be imported directly from history',
      (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(1000, 1400);
    addTearDown(tester.view.reset);

    final storage = _RecordingPresetStorage();
    final s = AppState(storage: storage);
    addTearDown(s.dispose);
    s.settings.language = 'zh-CN';
    s.settings.positivePromptPresets = [
      PositivePromptPreset(
        id: 'p1',
        name: '构图预设',
        prompt: '1girl, outdoors',
        createdAt: '2026-12-18T00:00:00Z',
      ),
    ];
    s.history = [
      HistoryItem(
        id: 'hist-item-1',
        filePath: '/mock/history/hist1.png',
        date: '2026-12-18',
        createdAt: '2026-12-18T00:00:00Z',
        seed: 42,
        model: 'nai-diffusion-4-5-full',
        width: 832,
        height: 1216,
        prompt: '1girl, outdoors',
        params: const {},
      ),
    ];

    await tester.pumpWidget(ChangeNotifierProvider.value(
      value: s,
      child: MaterialApp(
        home: Scaffold(
          body: PositivePromptPresetButton(
            currentPrompt: '1girl',
            onApply: (_) {},
          ),
        ),
      ),
    ));

    await tester.tap(find.text('正面预设'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('详情'));
    await tester.pumpAndSettle();

    final refTile = find.byKey(const ValueKey('positive-preset-reference-p1'));
    await tester.ensureVisible(refTile);
    await tester.tap(refTile);
    await tester.pumpAndSettle();

    final chooseBtn =
        find.byKey(const ValueKey('positive-preset-choose-history-image'));
    expect(chooseBtn, findsOneWidget);
    await tester.ensureVisible(chooseBtn);
    await tester.tap(chooseBtn);
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
    final historyItemTile = find.descendant(
      of: find.byType(GridView),
      matching: find.byType(InkWell),
    );
    expect(historyItemTile, findsOneWidget);
    await tester.tap(historyItemTile);
    await tester.pumpAndSettle();

    expect(storage.lastPresetId, positivePromptPresetStorageId('p1'));
    expect(storage.lastSourcePath, '/mock/history/hist1.png');
    expect(storage.lastSourceName, 'hist-item-1');
    expect(s.settings.positivePromptPresets.single.previewImages, hasLength(1));
    expect(
      s.settings.positivePromptPresets.single.previewImages.single.id,
      'copied-from-history',
    );
  });
}
