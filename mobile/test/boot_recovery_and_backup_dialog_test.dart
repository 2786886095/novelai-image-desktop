import 'dart:convert';
import 'dart:io';

import 'package:archive/archive.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/comic/comic_controller.dart';
import 'package:novelai_mobile/main.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/screens/data_backup_settings.dart';
import 'package:novelai_mobile/services/data_backup_service.dart';
import 'package:novelai_mobile/services/legacy_backup_preferences.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/services/unified_storage.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider_platform_interface/path_provider_platform_interface.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _TestPathProvider extends PathProviderPlatform {
  _TestPathProvider(this.root);
  final String root;
  @override
  Future<String?> getApplicationDocumentsPath() async => root;
  @override
  Future<String?> getTemporaryPath() async => root;
}

class _BootFailingStorage extends Storage {
  bool failLoad = true;
  int settingsWrites = 0;
  int paramsWrites = 0;
  int charPromptWrites = 0;

  @override
  Future<String?> getToken() async => null;

  @override
  Future<AppSettings> getSettings() async {
    if (failLoad) {
      throw const OutOfMemoryError();
    }
    return AppSettings();
  }

  @override
  Future<void> setSettings(AppSettings settings) async {
    settingsWrites++;
  }

  @override
  Future<void> setParams(GenerateParams p) async {
    paramsWrites++;
  }

  @override
  Future<void> setCharacterPrompts(List<CharCaptionItem> captions) async {
    charPromptWrites++;
  }
}

void main() {
  testWidgets(
      'encrypted backup password dialog requires 12 chars (not 128), hides misleading /128 counter, and toggles visibility',
      (tester) async {
    String? returned;
    await tester.pumpWidget(MaterialApp(
      home: Builder(
        builder: (context) => Scaffold(
          body: TextButton(
            onPressed: () async {
              returned = await showEncryptedBackupPasswordDialog(
                context,
                language: 'zh-CN',
                title: '加密分段备份',
                description: '包含所选类别及普通备份支持的文件，可用原密码在本页导入。',
                requireConfirmation: true,
                confirmLabel: '导出',
                cancelLabel: '取消',
              );
            },
            child: const Text('open'),
          ),
        ),
      ),
    ));

    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();

    expect(find.text('备份密码（至少 12 位）'), findsOneWidget);
    expect(find.textContaining('无需填满 128 位'), findsOneWidget);
    expect(find.text('0/128'), findsNothing);

    final pwdField = find.byKey(const ValueKey('backup-password-input'));
    final confirmField = find.byKey(const ValueKey('backup-password-confirm'));
    final submitBtn = find.byKey(const ValueKey('backup-password-submit'));

    expect(tester.widget<FilledButton>(submitBtn).onPressed, isNull);
    expect(tester.widget<TextField>(pwdField).obscureText, isTrue);

    // Toggle visibility works.
    await tester.tap(find.byKey(const ValueKey('backup-password-toggle-visibility')));
    await tester.pump();
    expect(tester.widget<TextField>(pwdField).obscureText, isFalse);

    // 8 chars: still disabled with clear remaining count.
    await tester.enterText(pwdField, '12345678');
    await tester.pump();
    expect(find.textContaining('还差 4 位'), findsOneWidget);
    expect(find.text('8/128'), findsNothing);
    expect(tester.widget<FilledButton>(submitBtn).onPressed, isNull);

    // 12 chars + mismatched confirmation: shows mismatch error.
    await tester.enterText(pwdField, '123456789012');
    await tester.enterText(confirmField, '123456789013');
    await tester.pump();
    expect(find.textContaining('密码长度已满足'), findsOneWidget);
    expect(find.text('两次输入的密码不一致'), findsOneWidget);
    expect(tester.widget<FilledButton>(submitBtn).onPressed, isNull);

    // Matching 12-char password enables export immediately (no need for 128 chars).
    await tester.enterText(confirmField, '123456789012');
    await tester.pump();
    expect(find.text('两次输入的密码不一致'), findsNothing);
    expect(tester.widget<FilledButton>(submitBtn).onPressed, isNotNull);

    await tester.tap(submitBtn);
    await tester.pumpAndSettle();
    expect(returned, '123456789012');
  });

  test('AppState guards disk writes after boot read failure and recovers cleanly on retry',
      () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({});
    final storage = _BootFailingStorage();
    final state = AppState(storage: storage);
    addTearDown(state.dispose);

    await state.load();
    expect(state.booted, isTrue);
    expect(state.bootReadFailed, isTrue);
    expect(state.bootReadError, isNotNull);

    // Attempted edits while bootReadFailed must NOT overwrite storage with blank defaults.
    state.setParam((p) => p.positivePrompt = 'blank overwrite attempt');
    await state.setSettings((s) => s.language = 'en-US');
    state.markCharacterChanged();
    state.setBatchIntervalSeconds(5);
    await state.persistToolState();
    expect(storage.settingsWrites, 0);
    expect(storage.paramsWrites, 0);
    expect(storage.charPromptWrites, 0);

    // Once storage recovers and load() succeeds, normal persistence resumes.
    storage.failLoad = false;
    await state.load();
    expect(state.bootReadFailed, isFalse);
    expect(state.bootReadError, isNull);
    await state.setSettings((s) => s.theme = 'dark');
    expect(storage.settingsWrites, greaterThan(0));
  });

  testWidgets('BootReadFailureBanner renders reassurance, actions, and diagnostics dialog',
      (tester) async {
    var retried = 0;
    var openedSettings = 0;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: BootReadFailureBanner(
          language: 'zh-CN',
          errorSummary: 'OutOfMemoryError',
          onRetry: () async => retried++,
          onOpenSettings: () => openedSettings++,
          loadDiagnostics: () async => {
            'prefsXmlBytes': 177864712,
            'prefsBakBytes': 0,
            'privateKvCount': 3,
            'offloadError': 'sample-offload-error',
          },
        ),
      ),
    ));

    expect(find.byKey(const ValueKey('boot-read-failure-banner')), findsOneWidget);
    expect(find.textContaining('原数据未删除'), findsOneWidget);
    expect(find.textContaining('请勿卸载或清除应用数据'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('boot-read-failed-retry')));
    await tester.tap(find.byKey(const ValueKey('boot-read-failed-settings')));
    expect(retried, 1);
    expect(openedSettings, 1);

    await tester.tap(find.byKey(const ValueKey('boot-read-failed-details')));
    await tester.pumpAndSettle();
    expect(find.textContaining('177864712'), findsOneWidget);
    expect(find.textContaining('sample-offload-error'), findsOneWidget);
  });

  test('Storage does not swallow missing private_kv FileSystemException into empty settings or history',
      () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    final temp = await Directory.systemTemp.createTemp('storage-fatal-test-');
    addTearDown(() async {
      UnifiedStorage.privateKvDir = null;
      if (await temp.exists()) await temp.delete(recursive: true);
    });
    UnifiedStorage.privateKvDir = Directory(p.join(temp.path, 'private_kv'));
    final settingsSentinel =
        '${UnifiedStorage.privateKvPrefix}${UnifiedStorage.privateKvId('app_settings')}';
    final historySentinel =
        '${UnifiedStorage.privateKvPrefix}${UnifiedStorage.privateKvId('history_index_v2')}';
    final refSentinel =
        '${UnifiedStorage.privateKvPrefix}${UnifiedStorage.privateKvId('reference_preset_library_v1')}';
    final charSentinel =
        '${UnifiedStorage.privateKvPrefix}${UnifiedStorage.privateKvId('character_prompts_v1')}';
    SharedPreferences.setMockInitialValues({
      'app_settings': settingsSentinel,
      'history_index_v2': historySentinel,
      'reference_preset_library_v1': refSentinel,
      'character_prompts_v1': charSentinel,
    });
    final storage = Storage();
    await expectLater(storage.getSettings(), throwsA(isA<FileSystemException>()));
    await expectLater(storage.getHistory(), throwsA(isA<FileSystemException>()));
    await expectLater(
        storage.getReferencePresetLibrary(), throwsA(isA<FileSystemException>()));
    await expectLater(
        storage.getCharacterPrompts(), throwsA(isA<FileSystemException>()));
  });

  test('Storage central boot-failure write guard blocks direct writes but permits runExplicitRestore',
      () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({});
    final storage = Storage()..protectExistingDataOnBootFailure = true;

    expect(() => storage.setSettings(AppSettings()), throwsStateError);
    await expectLater(storage.setParams(GenerateParams()), throwsStateError);
    await expectLater(storage.writeHistory(const []), throwsStateError);
    await expectLater(storage.writeGroups(const []), throwsStateError);
    expect(() => storage.setCharacterPrompts(const []), throwsStateError);

    // Explicit restore bypasses the accidental-write guard.
    await storage.runExplicitRestore(() async {
      await storage.setParams(GenerateParams()..positivePrompt = 'restored');
      await storage.writeGroups(const []);
    });
    final restored = await storage.getParams();
    expect(restored.positivePrompt, 'restored');
  });

  test('Storage read-side repair skips write-back while protectExistingDataOnBootFailure is true',
      () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({
      'reference_preset_library_v1': jsonEncode({
        'groups': ['Default'],
        'presets': [
          {
            'id': 'missing-ref',
            'name': 'Missing File',
            'kind': 'vibe',
            'group': 'Default',
            'filePath': '/nonexistent/path/missing.png',
            'createdAt': '2026-12-01T00:00:00Z',
          }
        ],
      }),
    });
    final storage = Storage()..protectExistingDataOnBootFailure = true;

    // Neither getParams (missing gen_params) nor getReferencePresetLibrary (pruning missing file)
    // may throw StateError when boot-failure protection is active (e.g. during rescue backup export).
    final params = await storage.getParams();
    expect(params, isA<GenerateParams>());
    final refs = await storage.getReferencePresetLibrary();
    expect(refs.presets, isEmpty);
    final raw = (await SharedPreferences.getInstance())
        .getString('reference_preset_library_v1');
    expect(raw, contains('missing-ref'));
  });

  test('DataBackupService skips disposable caches and reads authoritative UnifiedStorage dataKeys',
      () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    final temp = await Directory.systemTemp.createTemp('backup-round3-test-');
    final unifiedDir = Directory(p.join(temp.path, 'LangbaiStudio'));
    final dataDir = Directory(p.join(unifiedDir.path, 'data'));
    final prevPathProvider = PathProviderPlatform.instance;
    addTearDown(() async {
      UnifiedStorage.active = null;
      PathProviderPlatform.instance = prevPathProvider;
      if (await temp.exists()) await temp.delete(recursive: true);
    });
    PathProviderPlatform.instance = _TestPathProvider(temp.path);
    await dataDir.create(recursive: true);
    await Directory(p.join(unifiedDir.path, 'presets')).create(recursive: true);
    await File(p.join(unifiedDir.path, 'presets', 'prompt-presets.json'))
        .writeAsString('{}');
    await File(p.join(unifiedDir.path, 'storage-manifest.json'))
        .writeAsString(jsonEncode({'format': 1, 'files': []}));

    // Seed stale SharedPreferences + disposable online caches.
    SharedPreferences.setMockInitialValues({
      'artist_lab_popular_pool_v2': '[{"id":1,"name":"cached_artist","postCount":100}]',
      'artist_identity_index_v1': '{"version":1,"artists":[]}',
      'comic_project_agent_backup_v1': '{"title":"undo-copy"}',
      'japanese_comic_project_backup_v1': '{"title":"jp-undo-copy"}',
      'comic_project_v2': jsonEncode({'title': 'STALE_PRE_MIGRATION'}),
      'custom_user_note': 'keep-me',
    });

    // Write authoritative post-migration data into UnifiedStorage.
    await File(p.join(dataDir.path, 'comic-project.json'))
        .writeAsString(jsonEncode({'title': 'LIVE_UNIFIED_COMIC'}));
    await File(p.join(dataDir.path, 'japanese-comic-project-backup.json'))
        .writeAsString('{"title":"jp-undo-copy"}');
    await File(p.join(dataDir.path, 'character-prompts.json'))
        .writeAsString(jsonEncode([{'name': 'Hero', 'prompt': '1girl'}]));
    UnifiedStorage.active = unifiedDir;

    final prefs = await UnifiedStorage.preferences();
    expect(prefs.containsKey('character_prompts_v1'), isTrue);
    expect(prefs.getKeys(), contains('character_prompts_v1'));
    expect(prefs.get('comic_project_v2'), contains('LIVE_UNIFIED_COMIC'));

    final service = DataBackupService(Storage());
    final backupFile = await service.createBackup(
      {DataBackupCategory.workspaceData},
      includeAssets: false,
      lowMemory: true,
    );
    final zip = ZipDecoder().decodeBytes(await backupFile.readAsBytes());
    final state = jsonDecode(
        utf8.decode(zip.findFile('data/mobile-state.json')!.content as List<int>)) as Map;

    // Disposable online artist caches must NOT bloat mobile-state.json,
    // while explicit comic backups remain preserved.
    expect(state.containsKey('artist_lab_popular_pool_v2'), isFalse);
    expect(state.containsKey('artist_identity_index_v1'), isFalse);
    expect(state['comic_project_agent_backup_v1'], '{"title":"undo-copy"}');
    expect(state['japanese_comic_project_backup_v1'], '{"title":"jp-undo-copy"}');

    // Real user workspace data (including UnifiedStorage files) must be exported accurately.
    expect(state['custom_user_note'], 'keep-me');
    expect(state['comic_project_v2'], contains('LIVE_UNIFIED_COMIC'));
    expect(state['comic_project_v2'], isNot(contains('STALE_PRE_MIGRATION')));
    expect(state['character_prompts_v1'], contains('Hero'));
  });

  test('LegacyBackupPreferences parses double scalar records cleanly', () async {
    final temp = await Directory.systemTemp.createTemp('legacy-double-test-');
    addTearDown(() async {
      if (await temp.exists()) await temp.delete(recursive: true);
    });
    await File(p.join(temp.path, 'index.tsv')).writeAsString(
      'weight_ratio\tdouble\t0.75\nlegacy_float\tfloat\t1.5\n',
    );
    final prefs = await LegacyBackupPreferences.open(temp);
    expect(prefs.get('weight_ratio'), 0.75);
    expect(prefs.get('legacy_float'), 1.5);
  });

  test('ComicController blocks createNewProject and autosave writes when loadError is set',
      () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({
      'comic_project_v2': '{broken-json',
    });
    final app = AppState(storage: Storage());
    addTearDown(app.dispose);
    final comic = ComicController(app);
    addTearDown(comic.dispose);

    await comic.load();
    expect(comic.loadError, isNotNull);
    final initialTitle = comic.project.title;
    comic.project.title = 'ShouldNotBeReset';
    comic.createNewProject();
    // createNewProject must be a no-op when loadError != null so the user cannot think it reset.
    expect(comic.project.title, 'ShouldNotBeReset');
    expect(
      (await SharedPreferences.getInstance()).getString('comic_project_v2'),
      '{broken-json',
    );
    expect(initialTitle, isNotEmpty);
  });
}
