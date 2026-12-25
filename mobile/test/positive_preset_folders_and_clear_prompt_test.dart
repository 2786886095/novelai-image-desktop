import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/prompts/positive_prompt_presets.dart';
import 'package:novelai_mobile/screens/generate_screen.dart';
import 'package:novelai_mobile/screens/positive_prompt_preset_sheet.dart';
import 'package:novelai_mobile/screens/prompt/android_prompt_editor_page.dart';
import 'package:novelai_mobile/services/data_backup_service.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:novelai_mobile/ui/android/android_tokens.dart';
import 'package:novelai_mobile/ui/studio_theme.dart';
import 'package:path_provider_platform_interface/path_provider_platform_interface.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _TestPathProvider extends PathProviderPlatform {
  final String root;
  _TestPathProvider(this.root);

  @override
  Future<String?> getApplicationDocumentsPath() async => root;

  @override
  Future<String?> getTemporaryPath() async => root;
}

class _MemoryBackupStorage extends Storage {
  @override
  Future<String?> getToken() async => '';
  @override
  Future<String?> getVisionKey() async => '';
  @override
  Future<String?> getConvertKey() async => '';
  @override
  Future<String?> getAgentApiKey() async => '';
  @override
  Future<String?> getTagKey() async => '';
  @override
  Future<String?> getBaiduSecret() async => '';

  @override
  Future<void> setToken(String value) async {}
  @override
  Future<void> setVisionKey(String value) async {}
  @override
  Future<void> setConvertKey(String value) async {}
  @override
  Future<void> setAgentApiKey(String value) async {}
  @override
  Future<void> setTagKey(String value) async {}
  @override
  Future<void> setBaiduSecret(String value) async {}
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test('preset folder serialization, grouping, filtering, and folder-name search', () {
    final settings = AppSettings.fromJson({
      'positivePromptPresetGroups': ['角色1', ' 角色1 ', '空分类'],
      'positivePromptPresets': [
        {
          'id': 'p1',
          'name': '角色1-日常服',
          'group': '角色1',
          'prompt': '1girl, casual clothes',
          'createdAt': '2026-12-25T00:00:00Z',
        },
        {
          'id': 'p2',
          'name': '角色2-礼服',
          'group': '角色2',
          'prompt': '1girl, formal dress',
          'createdAt': '2026-12-25T00:00:00Z',
        },
        {
          'id': 'p3',
          'name': '通用画质',
          'prompt': 'masterpiece',
          'createdAt': '2026-12-25T00:00:00Z',
        },
      ],
    });

    expect(settings.positivePromptPresetGroups, ['角色1', '空分类', '角色2']);
    expect(settings.positivePromptPresets[0].group, '角色1');
    expect(settings.positivePromptPresets[2].toJson().containsKey('group'), isFalse);

    final grouped = groupPositivePromptPresets(
      settings.positivePromptPresets,
      settings.positivePromptPresetGroups,
    );
    expect(grouped.sections.map((s) => '${s.name}:${s.totalCount}').toList(), [
      '角色1:1',
      '空分类:0',
      '角色2:1',
    ]);
    expect(grouped.ungrouped.map((p) => p.id).toList(), ['p3']);

    final filtered = groupPositivePromptPresets(
      settings.positivePromptPresets,
      settings.positivePromptPresetGroups,
      query: '角色2',
    );
    expect(filtered.sections.map((s) => s.name).toList(), ['角色2']);
    expect(filtered.sections.single.presets.map((p) => p.id).toList(), ['p2']);
  });

  test('AppState creates, renames, moves, and deletes preset folders without losing presets', () async {
    final state = AppState();
    addTearDown(state.dispose);

    expect(await state.addPositivePromptPresetGroup('角色1'), isTrue);
    expect(await state.addPositivePromptPresetGroup('角色1'), isFalse);

    final saved = await state.savePositivePromptPreset(
      name: '造型1',
      prompt: '1girl, red ribbon',
      group: '角色1',
    );
    expect(saved.group, '角色1');

    expect(await state.renamePositivePromptPresetGroup('角色1', '芙宁娜'), isTrue);
    expect(state.settings.positivePromptPresetGroups, ['芙宁娜']);
    expect(state.settings.positivePromptPresets.single.group, '芙宁娜');

    await state.movePositivePromptPreset(saved.id, '');
    expect(state.settings.positivePromptPresets.single.group, '');

    await state.movePositivePromptPreset(saved.id, '芙宁娜');
    expect(state.settings.positivePromptPresets.single.group, '芙宁娜');

    await state.removePositivePromptPresetGroup('芙宁娜');
    expect(state.settings.positivePromptPresetGroups, isEmpty);
    expect(state.settings.positivePromptPresets, hasLength(1));
    expect(state.settings.positivePromptPresets.single.group, '');
  });

  testWidgets('positive preset sheet creates folder, stacks presets, toggles collapse, and moves preset', (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(1000, 1400);
    addTearDown(tester.view.reset);

    final state = AppState();
    addTearDown(state.dispose);
    state.settings.language = 'zh-CN';
    state.settings.positivePromptPresets = [
      PositivePromptPreset(
        id: 'p1',
        name: '造型A',
        prompt: '1girl, blue dress',
        createdAt: '2026-12-25T00:00:00Z',
      ),
    ];

    await tester.pumpWidget(ChangeNotifierProvider.value(
      value: state,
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

    // Create folder "角色1"
    await tester.tap(find.byKey(const ValueKey('positive-preset-new-folder')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const ValueKey('positive-preset-folder-name-input')),
      '角色1',
    );
    await tester.tap(find.byKey(const ValueKey('positive-preset-folder-name-confirm')));
    await tester.pumpAndSettle();

    expect(state.settings.positivePromptPresetGroups, ['角色1']);
    expect(find.byKey(const ValueKey('positive-preset-folder-角色1')), findsOneWidget);

    // Open details and move preset p1 into "角色1" via detail dropdown
    await tester.tap(find.text('详情'));
    await tester.pumpAndSettle();
    final dropdown = find.byKey(const ValueKey('positive-preset-detail-folder-p1'));
    expect(dropdown, findsOneWidget);
    await tester.tap(dropdown);
    await tester.pumpAndSettle();
    await tester.tap(find.text('角色1').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('返回预设列表'));
    await tester.pumpAndSettle();

    expect(state.settings.positivePromptPresets.single.group, '角色1');
    expect(find.byKey(const ValueKey('positive-preset-row-p1')), findsOneWidget);

    // Collapse folder "角色1" -> preset row collapses away; tap again -> expands back
    final folderToggle = find.descendant(
      of: find.byKey(const ValueKey('positive-preset-folder-角色1')),
      matching: find.byType(InkWell),
    ).first;
    await tester.tap(folderToggle);
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('positive-preset-row-p1')), findsNothing);

    await tester.tap(folderToggle);
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('positive-preset-row-p1')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('inline PromptEditor one-click clear empties prompt and supports SnackBar undo', (tester) async {
    final previous = debugDefaultTargetPlatformOverride;
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(430, 932);
    addTearDown(tester.view.reset);

    final state = AppState();
    state.settings.language = 'zh-CN';
    state.settings.autoComplete = false;
    addTearDown(state.dispose);

    String prompt = '1girl, blue sky, masterpiece';
    try {
      await tester.pumpWidget(ChangeNotifierProvider.value(
        value: state,
        child: MaterialApp(
          home: Scaffold(
            body: StatefulBuilder(
              builder: (context, setState) => PromptEditor(
                label: '正面提示词',
                value: prompt,
                onChanged: (next) => setState(() => prompt = next),
              ),
            ),
          ),
        ),
      ));
      await tester.pump();

      final clearBtn = find.byKey(const ValueKey('prompt-clear-button'));
      expect(clearBtn, findsOneWidget);
      await tester.tap(clearBtn);
      await tester.pumpAndSettle();
      expect(prompt, '');
      expect(find.text('撤销'), findsOneWidget);

      await tester.tap(find.text('撤销'));
      await tester.pumpAndSettle();
      expect(prompt, '1girl, blue sky, masterpiece');
      expect(tester.takeException(), isNull);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      debugDefaultTargetPlatformOverride = previous;
    }
  });

  testWidgets('AndroidPromptEditorPage one-click clear empties prompt and AppBar undo restores it', (tester) async {
    final controller = TextEditingController(text: '1girl, starry night');
    final revision = ValueNotifier<int>(0);
    addTearDown(controller.dispose);
    addTearDown(revision.dispose);
    String latest = controller.text;

    await tester.pumpWidget(MaterialApp(
      theme: androidStudioTheme(StudioTheme.light()),
      home: AndroidPromptEditorPage(
        controller: controller,
        label: '正面提示词',
        language: 'zh-CN',
        snapshot: controller.text,
        onChanged: (v) => latest = v,
        revision: revision,
        ownerAlive: () => true,
        onRevert: (snapshot) {
          controller.text = snapshot;
          return true;
        },
        tools: () => const [],
      ),
    ));
    await tester.pumpAndSettle();

    final clearBtn = find.byKey(const ValueKey('android-editor-clear'));
    expect(clearBtn, findsOneWidget);
    await tester.tap(clearBtn);
    await tester.pump();
    expect(controller.text, '');
    expect(latest, '');

    await tester.tap(find.byIcon(Icons.undo));
    await tester.pump();
    expect(controller.text, '1girl, starry night');
    expect(latest, '1girl, starry night');
    expect(tester.takeException(), isNull);
  });

  test('DataBackupService preserves positivePromptPresetGroups and preset folder assignments', () async {
    final root = Directory.systemTemp.createTempSync('preset-folder-backup-');
    addTearDown(() {
      if (root.existsSync()) root.deleteSync(recursive: true);
    });
    PathProviderPlatform.instance = _TestPathProvider(root.path);
    final storage = _MemoryBackupStorage();
    final service = DataBackupService(storage);

    final settings = await storage.getSettings();
    settings.positivePromptPresetGroups = ['角色1', '空分类'];
    settings.positivePromptPresets = [
      PositivePromptPreset(
        id: 'p1',
        name: '造型1',
        group: '角色1',
        prompt: '1girl, witch hat',
        createdAt: '2026-12-25T00:00:00Z',
      ),
      PositivePromptPreset(
        id: 'p2',
        name: '未分类项',
        prompt: '1girl, solo',
        createdAt: '2026-12-25T00:00:00Z',
      ),
    ];
    await storage.setSettings(settings);

    final archive = await service.createBackup({DataBackupCategory.promptPresets});

    // Clear and restore
    final empty = await storage.getSettings();
    empty.positivePromptPresetGroups = [];
    empty.positivePromptPresets = [];
    await storage.setSettings(empty);

    await service.importBackup(
      archive.path,
      {DataBackupCategory.promptPresets},
      confirmConfigurationOverwrite: false,
    );
    final restored = await storage.getSettings();
    expect(restored.positivePromptPresetGroups, ['角色1', '空分类']);
    expect(
      restored.positivePromptPresets.map((p) => '${p.name}|${p.group}').toList(),
      ['造型1|角色1', '未分类项|'],
    );

    // Repeat restore idempotently
    await service.importBackup(
      archive.path,
      {DataBackupCategory.promptPresets},
      confirmConfigurationOverwrite: false,
    );
    final afterRepeat = await storage.getSettings();
    expect(afterRepeat.positivePromptPresets, hasLength(2));
    expect(afterRepeat.positivePromptPresetGroups, ['角色1', '空分类']);
  });
}
