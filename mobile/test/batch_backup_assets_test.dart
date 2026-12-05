import 'dart:convert';
import 'dart:io';
import 'package:novelai_mobile/state/app_state.dart';
import 'dart:typed_data';
import 'package:novelai_mobile/services/legacy_backup_preferences.dart';
import 'package:novelai_mobile/services/unified_storage.dart';
import 'package:novelai_mobile/services/batch_backup_assets.dart';
import 'package:novelai_mobile/services/bounded_backup_archive.dart';
import 'package:novelai_mobile/services/segmented_preference_archive.dart';
import 'package:archive/archive.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:novelai_mobile/batch/batch_sources.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/data_backup_service.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'batch_source_fixture.dart';

const key = 'batch_redraw_project_v1';
const workspace = {DataBackupCategory.workspaceData};
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late SharedPreferences prefs;
  late Directory root;
  late Storage storage;
  late DataBackupService backup;
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    root = await isolateBatchSources();
    prefs = await SharedPreferences.getInstance();
    storage = Storage();
    backup = DataBackupService(storage);
  });
  final png = img.encodePng(img.Image(width: 5, height: 4));
  Future<File> fixture(Map project, Map<String, List<int>> assets) async {
    final zip = Archive();
    void add(String name, List<int> bytes) =>
        zip.addFile(ArchiveFile(name, bytes.length, bytes));
    add(
        'manifest.json',
        utf8.encode(jsonEncode({
          'format': DataBackupService.format,
          'version': 1,
          'categories': [
            {'category': 'workspaceData', 'items': 1, 'bytes': 0}
          ]
        })));
    add('data/mobile-state.json',
        utf8.encode(jsonEncode({key: jsonEncode(project)})));
    assets.forEach(add);
    return File('${root.path}/sample.naisbackup')
        .writeAsBytes(ZipEncoder().encode(zip));
  }

  Map<String, dynamic> reference(String hash, int size) =>
      {'asset': BatchBackupAssets.entry(hash), 'sha256': hash, 'bytes': size};
  Map<String, dynamic> manifest(Map ref) => {
        BatchBackupAssets.marker: 1,
        'items': [
          {'id': 'first', 'sourceAsset': ref}
        ]
      };

  test(
      'four distinct BMP originals survive lightweight automatic backup and pre-configuration rescue',
      () async {
    final config =
        await backup.createBackup({DataBackupCategory.configuration});
    final dir = await BatchSources.root();
    await dir.create(recursive: true);
    final sizes = <String, int>{};
    for (var i = 0; i < 4; i++) {
      final bytes = img.encodeBmp(img.Image(width: 1024 + i, height: 1024));
      final hash = sha256.convert(bytes).toString();
      await BatchSources.resolve(dir, hash).writeAsBytes(bytes);
      sizes[hash] = bytes.length;
    }
    expect(sizes.length, 4);
    expect(sizes.values.reduce((a, b) => a + b), greaterThan(12 << 20));
    final raw = jsonEncode({
      'items': [
        for (final e in sizes.entries)
          {'id': e.key, 'sourceId': e.key, 'sourceSize': e.value}
      ]
    });
    await prefs.setString(key, raw);
    expect((await storage.getSettings()).autoBackupIncludeImages, false);
    final historyFile = File('${(await storage.imagesDir()).path}/optional.png')
      ..writeAsBytesSync(png);
    await storage.writeHistory([
      HistoryItem(
          id: 'output',
          filePath: historyFile.path,
          date: '2026-10-01',
          createdAt: '2026-10-01',
          seed: 1,
          model: 'fixture',
          width: 5,
          height: 4,
          prompt: '')
    ]);
    final auto = (await backup.runAutomaticBackup(force: true))!;
    final result = await backup.importBackup(
        config.path, {DataBackupCategory.configuration},
        confirmConfigurationOverwrite: true);
    expect(prefs.getString(key), raw);
    for (final path in [auto.path, result.rescueBackupPath]) {
      final opened = await BoundedBackupArchive.open(path);
      try {
        var actual = 0;
        for (final e in sizes.entries) {
          final bytes = readBoundedBackupEntry(
              opened.archive.findFile(BatchBackupAssets.entry(e.key))!);
          expect(sha256.convert(bytes).toString(), e.key);
          actual += bytes.length;
        }
        expect(actual, greaterThan(12 << 20));
        final optional =
            opened.archive.findFile('assets/${sha256.convert(png)}.png');
        expect(optional != null, path != auto.path);
        printOnFailure('physical batch originals: $actual bytes');
        // Report physical bytes (unique decoded entries), not logical row sizes.
        // ignore: avoid_print
        print(
            '${path == auto.path ? 'AUTO(includeAssets=false)' : 'BEFORE-IMPORT'}: ${sizes.length} originals, $actual bytes, optional history=${optional != null}');
        expect(opened.archive.findFile('data/mobile-state.json')!.size,
            lessThan(1 << 20));
      } finally {
        opened.close();
      }
    }
    await prefs.remove(key);
    for (final id in sizes.keys) {
      await BatchSources.resolve(dir, id).delete();
    }
    expect(
        (await backup.importBackup(result.rescueBackupPath, workspace,
                confirmConfigurationOverwrite: false))
            .batchProject,
        BatchRestoreResult.restored);
    for (final id in sizes.keys) {
      expect(sha256.convert(await BatchSources.read(id, '')).toString(), id);
    }
  });

  test(
      'asset manifest strips local output aliases on restore and reopen; encrypted archive authenticates first',
      () async {
    final app = AppState();
    addTearDown(app.dispose);
    await app.batchRedraw.load();
    backup = DataBackupService(app.storage);
    final images = await app.storage.imagesDir();
    final local = File('${images.path}/existing.png')..writeAsBytesSync(png);
    final outside = File('${root.path}/existing.png')..writeAsBytesSync(png);
    final hash = sha256.convert(png).toString();
    final original = await fixture({
      BatchBackupAssets.marker: 1,
      'historyGroupId': 'foreign',
      'items': [
        for (final f in [local, outside])
          {
            'id': f == local ? 'a' : 'b',
            'status': 'done',
            'prompt': 'hello',
            'extra': 42,
            'sourceAsset': reference(hash, png.length),
            'sourcePath': f.path,
            'outputPath': f.path,
            'historyItemId': 'fake',
            'selectedCandidateId': 'fake',
            'candidates': [
              {'id': 'fake', 'outputPath': f.path}
            ]
          }
      ]
    }, {
      BatchBackupAssets.entry(hash): png
    });
    final encrypted = await SegmentedPreferenceArchive.writeFullBackup(original,
        File('${root.path}/encrypted.naisparts'), 'correct passphrase');
    await expectLater(
        backup.inspect(encrypted.path, password: 'incorrect passphrase'),
        throwsA(anything));
    expect(prefs.getString(key), isNull);
    final result = await backup.importBackup(encrypted.path, workspace,
        password: 'correct passphrase', confirmConfigurationOverwrite: false);
    expect(result.batchProject, BatchRestoreResult.restored);
    final raw = prefs.getString(key)!;
    for (final forbidden in [
      'existing.png',
      'historyGroupId',
      'sourcePath',
      'outputPath',
      'historyItemId',
      'candidates',
      'selectedCandidateId'
    ]) {
      expect(raw, isNot(contains(forbidden)));
    }
    for (final project in [
      app.batchRedraw.project,
      await Storage().getBatchRedrawProject(GenerateParams())
    ]) {
      expect(project.items.map((i) => i.id), ['a', 'b']);
      for (final item in project.items) {
        expect(item.candidates, isEmpty);
        expect(item.outputPath, isEmpty);
        expect(item.status.name, 'pending');
        expect(item.prompt, 'hello');
        expect(await File(item.sourcePath).readAsBytes(), png);
      }
    }
    expect(await app.batchRedraw.clearGeneratedResults(), false);
    expect(jsonDecode(raw)['items'][0]['extra'], 42);
    expect(await local.readAsBytes(), png);
    expect(await outside.readAsBytes(), png);
  });

  test(
      'low-memory rescue preference snapshot exports its own project and verifies managed files',
      () async {
    final dir = await BatchSources.root();
    await dir.create(recursive: true);
    final hash = sha256.convert(png).toString();
    final blob = BatchSources.resolve(dir, hash);
    await blob.writeAsBytes(png);
    final project = jsonEncode({
      'items': [
        {'id': 'snapshot', 'sourceId': hash, 'sourceSize': png.length}
      ]
    });
    final snapshot = await root.createTemp('snapshot-');
    await File('${snapshot.path}/index.tsv')
        .writeAsString('$key\tstring\tvalue-0\n');
    await File('${snapshot.path}/value-0').writeAsString(project);
    final legacy = await LegacyBackupPreferences.open(snapshot);
    Future<File> export() => UnifiedStorage.withBackupSnapshot(
        legacy,
        () => backup.createBackup(workspace,
            lowMemory: true, includeAssets: false));
    await prefs.setString(key, jsonEncode({'items': []}));
    final exported = await export();
    expect((await backup.inspect(exported.path)).batchDigest, isNotNull);
    final zip = ZipDecoder().decodeBytes(await exported.readAsBytes());
    expect(zip.findFile(BatchBackupAssets.entry(hash))!.content, png);
    await blob.writeAsBytes(List.filled(png.length, 0));
    await expectLater(export(), throwsFormatException);
    expect(prefs.getString(key), jsonEncode({'items': []}));
    expect(
        root.listSync().where((f) => f.path.contains('issue81-backup-stage-')),
        isEmpty);
  });

  test(
      'legacy inline archive restores; unmigrated preference exports without mutating it',
      () async {
    final raw = {
      'items': [
        {'id': 'old', 'base64': base64Encode(png)}
      ]
    };
    await prefs.setString(key, jsonEncode(raw));
    final file = await backup.createBackup(workspace);
    expect(prefs.getString(key), jsonEncode(raw));
    expect((await backup.inspect(file.path)).batchDigest, isNotNull);
    await prefs.remove(key);
    final old = await fixture(raw, {});
    expect(
        (await backup.importBackup(old.path, workspace,
                confirmConfigurationOverwrite: false))
            .batchProject,
        BatchRestoreResult.restored);
    expect(await BatchSources.read(sha256.convert(png).toString(), ''), png);
  });

  test(
      'malformed references, false image content, count and versions rejected before rescue',
      () async {
    final hash = sha256.convert(png).toString(),
        name = BatchBackupAssets.entry(hash);
    const garbage = [0, 1, 2, 3];
    final bad = sha256.convert(garbage).toString();
    final valid = reference(hash, png.length);
    final fixtures = <(Map, Map<String, List<int>>)>[
      (manifest(valid), {}),
      (manifest(reference(hash, png.length + 1)), {name: png}),
      (manifest(valid), {name: List.filled(png.length, 1)}),
      (manifest({...valid, 'asset': '../bad'}), {name: png}),
      (manifest(reference(bad, 4)), {BatchBackupAssets.entry(bad): garbage}),
      ({...manifest(valid), BatchBackupAssets.marker: 2}, {name: png}),
      (
        {
          BatchBackupAssets.marker: 1,
          'items': List.filled(301, {'sourceAsset': valid})
        },
        {name: png}
      ),
      (
        {
          BatchBackupAssets.marker: 1,
          'items': [
            {'sourceAsset': valid, 'sourceId': hash}
          ]
        },
        {name: png}
      ),
    ];
    final current = jsonEncode({'items': []});
    await prefs.setString(key, current);
    for (final pair in fixtures) {
      final archive = await fixture(pair.$1, pair.$2);
      await expectLater(
          backup.importBackup(archive.path, workspace,
              batchPolicy: BatchRestorePolicy.replace,
              confirmConfigurationOverwrite: false),
          throwsFormatException);
      expect(prefs.getString(key), current);
    }
    expect(
        (await backup.backupDirectory()).listSync().whereType<File>(), isEmpty);
    expect(
        root.listSync().where((f) => f.path.contains('studio-backup-import-')),
        isEmpty);
  });

  test('declared per-image and logical total caps include repeated references',
      () {
    final hash = 'a' * 64, name = BatchBackupAssets.entry(hash);
    for (final (size, count, accepted) in [
      (32 << 20, 8, true),
      (32 << 20, 9, false),
      ((32 << 20) + 1, 1, false),
      (0, 1, false)
    ]) {
      final zip = Archive()..add(ArchiveFile.noData(name)..size = size);
      final data = {
        BatchBackupAssets.marker: 1,
        'items': List.filled(count, {'sourceAsset': reference(hash, size)})
      };
      if (accepted) {
        expect(BatchBackupAssets.references(data, zip), {name: size});
      } else {
        expect(() => BatchBackupAssets.references(data, zip),
            throwsFormatException);
      }
    }
  });

  test(
      'stage rechecks digest-matching junk and oversized image geometry without installing files',
      () async {
    // BMP geometry is in the DIB header. Do not allocate the advertised raster.
    final huge =
        Uint8List.fromList(img.encodeBmp(img.Image(width: 3, height: 2)));
    ByteData.sublistView(huge)
      ..setInt32(18, 50000, Endian.little)
      ..setInt32(22, 50000, Endian.little);
    final dir = await root.createTemp('isolated-stage-');
    for (final bytes in [
      Uint8List.fromList([1, 2, 3]),
      huge
    ]) {
      final hash = sha256.convert(bytes).toString();
      final data = manifest(reference(hash, bytes.length));
      final f = await fixture(data, {BatchBackupAssets.entry(hash): bytes});
      await expectLater(
          BatchBackupAssets.stage((jsonEncode(data), f.path, dir.path)),
          throwsFormatException);
      expect(dir.listSync(), isEmpty);
    }
  });

  test(
      'large logical project exceeds old JSON limit, stores one asset and restores every row',
      () async {
    final bytes = img.encodeBmp(img.Image(width: 1024, height: 1024));
    final hash = sha256.convert(bytes).toString();
    final dir = await BatchSources.root();
    await dir.create(recursive: true);
    await BatchSources.resolve(dir, hash).writeAsBytes(bytes);
    const count = 6;
    expect(count * bytes.length * 4 ~/ 3, greaterThan(16 << 20));
    await prefs.setString(
        key,
        jsonEncode({
          'future': 42,
          'items': [
            for (var i = 0; i < count; i++)
              {
                'id': 'row$i',
                'sourceId': hash,
                'sourceSize': bytes.length,
                'extra': i
              }
          ]
        }));
    final file = await backup.createBackup(workspace,
        includeAssets: false, lowMemory: true);
    final zip = ZipDecoder().decodeBytes(await file.readAsBytes());
    final meta = jsonDecode(
            utf8.decode(zip.findFile('data/mobile-state.json')!.content))[key]
        as String;
    expect(meta.length, lessThan(4096));
    expect(meta, isNot(contains('base64')));
    expect(zip.files.where((e) => e.name.startsWith('assets/')), hasLength(1));
    expect(zip.findFile('assets/$hash.batch')!.content, bytes);
    await prefs.remove(key);
    await BatchSources.resolve(dir, hash).delete();
    final result = await backup.importBackup(file.path, workspace,
        confirmConfigurationOverwrite: false);
    expect(result.batchProject, BatchRestoreResult.restored);
    final project = await storage.getBatchRedrawProject(GenerateParams());
    expect(
        project.items.map((r) => r.id), List.generate(count, (i) => 'row$i'));
    expect(jsonDecode(prefs.getString(key)!)['items'].last['extra'], count - 1);
    expect(await BatchSources.read(hash, ''), bytes);
  });
}
