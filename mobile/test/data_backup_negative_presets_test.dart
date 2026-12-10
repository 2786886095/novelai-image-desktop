import 'dart:convert';
import 'dart:io';

import 'package:archive/archive.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/prompts/template_library.dart';
import 'package:novelai_mobile/services/data_backup_service.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:path_provider_platform_interface/path_provider_platform_interface.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Paths extends PathProviderPlatform {
  final String path;
  _Paths(this.path);
  @override
  Future<String?> getApplicationDocumentsPath() async => path;
  @override
  Future<String?> getApplicationSupportPath() async => path;
  @override
  Future<String?> getTemporaryPath() async => path;
}

class _Storage extends Storage {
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
}

Future<File> _writeArchive(Directory dir, String name, Map<String, Object> files) async {
  final archive = Archive();
  for (final entry in files.entries) {
    final bytes = utf8.encode(jsonEncode(entry.value));
    archive.addFile(ArchiveFile(entry.key, bytes.length, bytes));
  }
  final file = File('${dir.path}${Platform.pathSeparator}$name');
  await file.writeAsBytes(ZipEncoder().encode(archive));
  return file;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory dir;
  late _Storage storage;
  late MobileTemplateLibrary library;
  late DataBackupService service;

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('negative-backup-test-');
    PathProviderPlatform.instance = _Paths(dir.path);
    SharedPreferences.setMockInitialValues({});
    storage = _Storage();
    library = MobileTemplateLibrary(directoryProvider: () async => dir);
    await library.load();
    service = DataBackupService(storage, templateLibrary: library);
    final initial = AppSettings()
      ..negativePromptPresets = [
        {
          'id': 'local-neg-1',
          'name': '本机常用',
          'prompt': '2.0::worst quality, lowres,\nbad hands',
          'createdAt': '2026-12-01T00:00:00Z',
        },
      ];
    await storage.setSettings(initial);
  });

  tearDown(() async {
    library.dispose();
    await dir.delete(recursive: true);
  });

  test('exports negativePromptPresets in promptPresets and excludes it from configuration', () async {
    final backup = await service.createBackup(
      {DataBackupCategory.configuration, DataBackupCategory.promptPresets},
      includeAssets: false,
      internal: true,
    );
    final zip = ZipDecoder().decodeBytes(await File(backup.path).readAsBytes());
    final promptPresets = jsonDecode(
      utf8.decode(zip.findFile('data/prompt-presets.json')!.content as List<int>),
    ) as Map<String, dynamic>;
    final configuration = jsonDecode(
      utf8.decode(zip.findFile('data/configuration.json')!.content as List<int>),
    ) as Map<String, dynamic>;
    final mobileConfig = jsonDecode(
      utf8.decode(zip.findFile('data/mobile-configuration.json')!.content as List<int>),
    ) as Map<String, dynamic>;

    expect(promptPresets['negativePromptPresets'], [
      {
        'id': 'local-neg-1',
        'name': '本机常用',
        'prompt': '2.0::worst quality, lowres,\nbad hands',
        'createdAt': '2026-12-01T00:00:00Z',
      },
    ]);
    expect(configuration.containsKey('negativePromptPresets'), isFalse);
    expect((mobileConfig['settings'] as Map).containsKey('negativePromptPresets'), isFalse);
  });

  test('merges negativePromptPresets non-destructively, bounds renamed names to 100 chars, and is idempotent', () async {
    final longName = 'N' * 100;
    final seeded = await storage.getSettings();
    seeded.negativePromptPresets.add({
      'id': 'long-existing',
      'name': longName,
      'prompt': 'existing long prompt',
      'createdAt': '2026-12-01T00:00:00Z',
    });
    await storage.setSettings(seeded);

    final archive = await _writeArchive(dir, 'merge-neg.naisbackup', {
      'manifest.json': {
        'format': DataBackupService.format,
        'version': DataBackupService.formatVersion,
        'categories': [
          {'category': 'promptPresets', 'items': 3, 'bytes': 0},
        ],
      },
      'data/prompt-presets.json': {
        'negativePromptPresets': [
          {
            'id': 'local-neg-1',
            'name': '本机常用',
            'prompt': '2.0::worst quality, lowres,\nbad hands',
            'createdAt': '2026-12-01T00:00:00Z',
          },
          {
            'id': 'long-incoming',
            'name': longName,
            'prompt': '1.8::bad anatomy,\nblurry',
            'createdAt': '2026-12-02T00:00:00Z',
          },
          {
            'id': 'same-name-diff-prompt',
            'name': '本机常用',
            'prompt': 'extra fingers, watermark',
            'createdAt': '2026-12-03T00:00:00Z',
          },
        ],
      },
    });

    final first = await service.importBackup(
      archive.path,
      {DataBackupCategory.promptPresets},
      confirmConfigurationOverwrite: false,
    );
    expect(first.imported, 2);
    expect(first.skipped, 1);
    expect(first.renamed, 2);

    final afterFirst = await storage.getSettings();
    expect(afterFirst.negativePromptPresets, hasLength(4));
    expect(afterFirst.negativePromptPresets.every((p) => p['name']!.length <= 100), isTrue);
    expect(
      afterFirst.negativePromptPresets.firstWhere((p) => p['id'] == 'long-incoming')['prompt'],
      '1.8::bad anatomy,\nblurry',
    );
    expect(
      afterFirst.negativePromptPresets.firstWhere((p) => p['id'] == 'same-name-diff-prompt')['name'],
      '本机常用 (1)',
    );

    final second = await service.importBackup(
      archive.path,
      {DataBackupCategory.promptPresets},
      confirmConfigurationOverwrite: false,
    );
    expect(second.imported, 0);
    expect((await storage.getSettings()).negativePromptPresets, hasLength(4));
  });

  test('configuration-only import preserves local negativePromptPresets and legacy backup merges via promptPresets', () async {
    final archive = await _writeArchive(dir, 'legacy-neg.naisbackup', {
      'manifest.json': {
        'format': DataBackupService.format,
        'version': DataBackupService.formatVersion,
        'categories': [
          {'category': 'configuration', 'items': 2, 'bytes': 0},
          {'category': 'promptPresets', 'items': 0, 'bytes': 0},
        ],
      },
      'data/configuration.json': {
        'language': 'en-US',
        'negativePromptPresets': [
          {
            'id': 'legacy-neg',
            'name': '旧备份负面词',
            'prompt': 'ugly, deformed',
            'createdAt': '2026-10-08T00:00:00Z',
          },
        ],
      },
      'data/prompt-presets.json': {
        'stylePromptPresets': const [],
      },
    });

    await service.importBackup(
      archive.path,
      {DataBackupCategory.configuration},
      confirmConfigurationOverwrite: true,
    );
    final afterConfig = await storage.getSettings();
    expect(afterConfig.language, 'en-US');
    expect(afterConfig.negativePromptPresets.map((p) => p['id']).toList(), ['local-neg-1']);

    await service.importBackup(
      archive.path,
      {DataBackupCategory.promptPresets},
      confirmConfigurationOverwrite: false,
    );
    final afterPresets = await storage.getSettings();
    expect(afterPresets.negativePromptPresets.map((p) => p['id']).toList(), [
      'local-neg-1',
      'legacy-neg',
    ]);
  });
}
