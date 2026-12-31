import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:novelai_mobile/inpaint/inpaint_size.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:novelai_mobile/ui/custom_size_presets.dart';
import 'package:novelai_mobile/ui/inpaint_size_controls.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('CustomSizePreset model and persistence', () {
    test('normalizes valid 64px NAI sizes, drops invalid/oversized entries, and deduplicates', () {
      final list = normalizeCustomSizePresets([
        {'id': 'a', 'name': '  立绘  竖图 ', 'width': 896, 'height': 1152, 'createdAt': '2026-12-31T00:00:00Z'},
        {'id': 'dup', 'name': '重复', 'width': 896, 'height': 1152},
        {'id': 'bad-step', 'name': '未对齐', 'width': 800, 'height': 1200},
        {'id': 'bad-area', 'name': '超上限', 'width': 2048, 'height': 2048},
        {'id': '', 'name': '', 'width': 1344, 'height': 768},
      ]);

      expect(list.length, 2);
      expect(list[0].id, 'a');
      expect(list[0].name, '立绘 竖图');
      expect(list[0].displayLabel, '立绘 竖图 · 896×1152');
      expect(list[1].id, 'size-1344x768');
      expect(list[1].displayLabel, '1344×768');
    });

    test('upsert snaps dimensions, renames, merges edit collisions, removes, and enforces 48 limit', () {
      final added = upsertCustomSizePreset(
        const [],
        name: '封面',
        width: 1000,
        height: 1500,
        idFactory: () => 'p1',
        now: '2026-12-31T00:00:00Z',
      );
      expect(added.status, UpsertCustomSizePresetStatus.added);
      expect(added.preset!.width, 1024);
      expect(added.preset!.height, 1472);

      final dup = upsertCustomSizePreset(
        added.presets,
        name: '封面',
        width: 1024,
        height: 1472,
      );
      expect(dup.status, UpsertCustomSizePresetStatus.duplicate);

      final renamed = upsertCustomSizePreset(
        added.presets,
        name: '竖版海报',
        width: 1024,
        height: 1472,
      );
      expect(renamed.status, UpsertCustomSizePresetStatus.updated);
      expect(renamed.presets.single.name, '竖版海报');

      final added2 = upsertCustomSizePreset(
        renamed.presets,
        width: 1408,
        height: 960,
        idFactory: () => 'p2',
      );
      expect(added2.presets.length, 2);

      final merged = upsertCustomSizePreset(
        added2.presets,
        editId: 'p2',
        name: '合并海报',
        width: 1024,
        height: 1472,
      );
      expect(merged.status, UpsertCustomSizePresetStatus.updated);
      expect(merged.presets.length, 1);
      expect(merged.presets.single.name, '合并海报');

      final removed = removeCustomSizePreset(merged.presets, merged.presets.single.id);
      expect(removed, isEmpty);

      final full = <CustomSizePreset>[
        for (var i = 0; i < maxCustomSizePresets; i++)
          CustomSizePreset(
            id: 'p-$i',
            name: '',
            width: 64 * ((i % 12) + 1),
            height: 64 * ((i ~/ 12) + 1),
            createdAt: '2026-12-31T00:00:00Z',
          ),
      ];
      final overLimit = upsertCustomSizePreset(full, width: 1024, height: 1024);
      expect(overLimit.status, UpsertCustomSizePresetStatus.limit);
    });

    test('AppSettings JSON round-trip and AppState persist customSizePresets', () async {
      final original = AppSettings(
        customSizePresets: const [
          CustomSizePreset(
            id: 's1',
            name: '漫画格',
            width: 960,
            height: 1280,
            createdAt: '2026-12-31T00:00:00Z',
          ),
        ],
      );
      final restored = AppSettings.fromJson(original.toJson());
      expect(restored.customSizePresets.length, 1);
      expect(restored.customSizePresets.single.name, '漫画格');
      expect(restored.customSizePresets.single.width, 960);
      expect(restored.customSizePresets.single.height, 1280);

      final state = AppState();
      addTearDown(state.dispose);
      final saved = await state.saveCustomSizePreset(
        name: '常用竖图',
        width: 896,
        height: 1152,
      );
      expect(saved.status, UpsertCustomSizePresetStatus.added);
      expect(state.settings.customSizePresets.length, 1);
      final fromDisk = await state.storage.getSettings();
      expect(fromDisk.customSizePresets.length, 1);
      expect(fromDisk.customSizePresets.single.name, '常用竖图');

      await state.deleteCustomSizePreset(saved.preset!.id);
      expect(state.settings.customSizePresets, isEmpty);
      expect((await state.storage.getSettings()).customSizePresets, isEmpty);
    });

    test('provides localized labels for all five languages', () {
      for (final lang in ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR']) {
        final text = customSizePresetTextFor(lang);
        expect(text.sectionTitle, isNotEmpty);
        expect(text.saveCurrent, isNotEmpty);
        expect(text.savedToast, contains('{label}'));
        expect(text.exceedsMaxHint, contains('{max}'));
      }
    });
  });

  group('CustomSizePresetsSection widget interactions', () {
    testWidgets('saves, applies, edits, and deletes custom size presets', (tester) async {
      var presets = <CustomSizePreset>[];
      var selectedWidth = 896;
      var selectedHeight = 1152;

      await tester.pumpWidget(MaterialApp(
        home: Scaffold(
          body: StatefulBuilder(
            builder: (context, setState) => Padding(
              padding: const EdgeInsets.all(16),
              child: CustomSizePresetsSection(
                currentWidth: selectedWidth,
                currentHeight: selectedHeight,
                language: 'zh-CN',
                presets: presets,
                onSelect: (w, h) => setState(() {
                  selectedWidth = w;
                  selectedHeight = h;
                }),
                onSave: ({editId, name = '', required width, required height}) async {
                  final res = upsertCustomSizePreset(
                    presets,
                    editId: editId,
                    name: name,
                    width: width,
                    height: height,
                  );
                  setState(() => presets = res.presets);
                  return res;
                },
                onDelete: (id) async {
                  setState(() => presets = removeCustomSizePreset(presets, id));
                },
              ),
            ),
          ),
        ),
      ));

      await tester.tap(find.byKey(const ValueKey('custom-size-save-trigger')));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('custom-size-name-input')),
        '立绘竖图',
      );
      await tester.tap(find.byKey(const ValueKey('custom-size-confirm-save')));
      await tester.pumpAndSettle();

      expect(presets.length, 1);
      expect(find.text('立绘竖图 · 896×1152'), findsOneWidget);

      final savedId = presets.single.id;
      await tester.tap(find.byKey(ValueKey('custom-size-edit-$savedId')));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const ValueKey('custom-size-name-input')),
        '封面图',
      );
      await tester.enterText(
        find.byKey(const ValueKey('custom-size-width-input')),
        '1024',
      );
      await tester.enterText(
        find.byKey(const ValueKey('custom-size-height-input')),
        '1536',
      );
      await tester.tap(find.byKey(const ValueKey('custom-size-confirm-save')));
      await tester.pumpAndSettle();

      expect(find.text('封面图 · 1024×1536'), findsOneWidget);

      await tester.tap(find.byKey(ValueKey('custom-size-apply-$savedId')));
      await tester.pumpAndSettle();
      expect((selectedWidth, selectedHeight), (1024, 1536));

      await tester.tap(find.byKey(ValueKey('custom-size-delete-$savedId')));
      await tester.pumpAndSettle();
      expect(presets, isEmpty);
      expect(find.text('封面图 · 1024×1536'), findsNothing);
    });

    testWidgets('InpaintSizeControls disables custom presets exceeding 1600px maxDimension', (tester) async {
      InpaintSize custom = (width: 832, height: 1216);
      final presets = <CustomSizePreset>[
        const CustomSizePreset(
          id: 'ok',
          name: '重绘竖图',
          width: 896,
          height: 1152,
          createdAt: '2026-12-31T00:00:00Z',
        ),
        const CustomSizePreset(
          id: 'big',
          name: '超宽壁纸',
          width: 1920,
          height: 1088,
          createdAt: '2026-12-31T00:00:00Z',
        ),
      ];

      await tester.pumpWidget(MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: StatefulBuilder(
              builder: (context, setState) => Padding(
                padding: const EdgeInsets.all(12),
                child: InpaintSizeControls(
                  mode: 'custom',
                  language: 'zh-CN',
                  custom: custom,
                  source: (width: 896, height: 1152),
                  customSizePresets: presets,
                  onMode: (_) {},
                  onSize: (next) => setState(() => custom = next),
                  onSaveCustomSizePreset: ({editId, name = '', required width, required height}) async =>
                      upsertCustomSizePreset(presets, editId: editId, name: name, width: width, height: height),
                  onDeleteCustomSizePreset: (_) async {},
                ),
              ),
            ),
          ),
        ),
      ));

      // Oversized preset is disabled and does not change size on tap.
      await tester.tap(find.byKey(const ValueKey('custom-size-apply-big')));
      await tester.pump();
      expect(custom, (width: 832, height: 1216));

      // Valid <=1600 preset applies cleanly.
      await tester.tap(find.byKey(const ValueKey('custom-size-apply-ok')));
      await tester.pump();
      expect(custom, (width: 896, height: 1152));
    });
  });
}
