import 'dart:convert';
import 'dart:io';

import 'package:archive/archive.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:novelai_mobile/batch/batch_backup_restore.dart';
import 'package:novelai_mobile/batch/batch_redraw_models.dart';
import 'package:novelai_mobile/batch/batch_sources.dart';
import 'package:novelai_mobile/services/batch_backup_assets.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';

import 'batch_source_fixture.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory temp, images;
  late AppState app;
  final png = img.encodePng(img.Image(width: 9, height: 7));
  const share = MethodChannel('dev.fluttercommunity.plus/share');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  late List<Archive> shared;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    temp = await isolateBatchSources();
    app = AppState();
    addTearDown(app.dispose);
    images = await app.storage.imagesDir();
    await app.batchRedraw.load();
    shared = [];
    messenger.setMockMethodCallHandler(share, (call) async {
      final archive = File((call.arguments['paths'] as List).single);
      shared.add(ZipDecoder().decodeBytes(await archive.readAsBytes()));
      return 'selected';
    });
    addTearDown(() => messenger.setMockMethodCallHandler(share, null));
  });

  void addOutput(String path, {bool candidate = false}) {
    final item = BatchRedrawItem(
        id: 'i${app.batchRedraw.project.items.length}',
        name: 'original.png',
        base64: base64Encode(png),
        prompt: 'preserve');
    if (candidate) {
      item.addCandidate(BatchRedrawCandidate(
          id: 'chosen',
          historyItemId: 'old',
          outputPath: path,
          createdAt: 'today'));
    } else {
      item.outputPath = path;
    }
    app.batchRedraw.project.items.add(item);
  }

  Future<void> directoryAlias(Link link, Directory target) async {
    if (Platform.isWindows) {
      // A junction exercises a real reparse point without administrator privileges.
      final created = await Process.run('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        r'New-Item -ItemType Junction -Path $env:BATCH_TEST_LINK -Target $env:BATCH_TEST_TARGET -ErrorAction Stop | Out-Null'
      ], environment: {
        'BATCH_TEST_LINK': link.path,
        'BATCH_TEST_TARGET': target.path
      });
      expect(created.exitCode, 0, reason: created.stderr.toString());
    } else {
      await link.create(target.path);
    }
  }

  test(
      'restored editor AND persisted manifest discard foreign result paths, even ones inside the managed root',
      () async {
    final foreign = File(p.join(temp.path, 'unrelated.png'))
      ..writeAsBytesSync(png);
    final local = File(p.join(images.path, 'unrelated.png'))
      ..writeAsBytesSync(png);
    final backup = jsonEncode({
      'schemaVersion': 2,
      'items': [
        for (final path in [foreign.path, local.path])
          {
            'id': path == foreign.path ? 'a' : 'b',
            'name': '原图',
            'prompt': '保留我',
            'base64': base64Encode(png),
            'outputPath': path,
            'status': 'done',
            'selectedCandidateId': 'fake',
            'candidates': [
              {'id': 'fake', 'historyItemId': 'not-owned', 'outputPath': path}
            ],
            'futureField': 27,
          }
      ],
    });
    final plan = await app.storage
        .prepareBatchRestore(backup, BatchRestorePolicy.replace);
    try {
      await plan.commit();
    } finally {
      await plan.release();
    }
    final manifest = (await SharedPreferences.getInstance())
        .getString('batch_redraw_project_v1')!;
    expect(manifest, isNot(contains('unrelated.png')));
    expect(jsonDecode(manifest)['items'][0]['futureField'], 27);
    for (final project in [
      app.batchRedraw.project,
      await app.storage.getBatchRedrawProject(GenerateParams())
    ]) {
      expect(project.items.map((i) => i.id), ['a', 'b']);
      for (final item in project.items) {
        expect(item.candidates, isEmpty);
        expect(item.selectedCandidateId, isNull);
        expect(item.outputPath, isEmpty);
        expect(item.status, BatchItemStatus.pending);
        expect(item.prompt, '保留我');
        expect(await File(item.sourcePath).readAsBytes(), png);
      }
    }
    expect(await app.batchRedraw.clearGeneratedResults(), false);
    expect(await foreign.readAsBytes(), png);
    expect(await local.readAsBytes(), png);
  });

  test('asset ZIP stage trusts the verified original, not manifest outputs',
      () async {
    final digest = sha256.convert(png).toString();
    final entry = BatchBackupAssets.entry(digest);
    final zip = Archive()..addFile(ArchiveFile(entry, png.length, png));
    final backup = File(p.join(temp.path, 'original.zip'))
      ..writeAsBytesSync(ZipEncoder().encode(zip));
    final stage = Directory(p.join(temp.path, 'stage'))..createSync();
    final foreign = File(p.join(temp.path, 'unrelated.png'))
      ..writeAsBytesSync([19]);
    final raw = jsonEncode({
      BatchBackupAssets.marker: 1,
      'historyGroupId': 'foreign-group',
      'items': [
        {
          'id': 'row',
          'prompt': 'keep',
          'status': 'generating',
          'sourceAsset': {
            'asset': entry,
            'bytes': png.length,
            'sha256': digest
          },
          'sourcePath': foreign.path,
          'outputPath': foreign.path,
          'historyItemId': 'foreign-item',
          'selectedCandidateId': 'fake',
          'candidates': [
            {
              'id': 'fake',
              'historyItemId': 'foreign-item',
              'outputPath': foreign.path
            }
          ],
          'futureField': 27,
        }
      ],
    });
    final staged =
        await BatchBackupAssets.stage((raw, backup.path, stage.path));
    final manifest = jsonDecode(staged.manifest);
    expect(manifest, isNot(contains('historyGroupId')));
    final row = manifest['items'].single as Map;
    for (final key in [
      'sourcePath',
      'outputPath',
      'historyItemId',
      'selectedCandidateId',
      'candidates'
    ]) {
      expect(row.containsKey(key), isFalse, reason: key);
    }
    expect(row['futureField'], 27);
    expect(row['sourceSize'], png.length);
    expect(row['status'], 'pending');
    for (final project in [
      staged.project,
      BatchRedrawProject.fromJson(manifest, GenerateParams(),
          trustOutputs: true)
    ]) {
      final item = project.items.single;
      expect(item.sourceId, digest);
      expect(item.prompt, 'keep');
      expect(item.outputPath, isEmpty);
      expect(item.candidates, isEmpty);
      expect(item.selectedCandidateId, isNull);
      expect(item.status, BatchItemStatus.pending);
    }
    expect(await BatchSources.resolve(stage, digest).readAsBytes(), png);
    expect(await foreign.readAsBytes(), [19]);
  });

  test(
      'ZIP keeps original numbers and bytes when selected old results are missing',
      () async {
    final current = File(p.join(images.path, 'selected.png'))
      ..writeAsBytesSync(png);
    addOutput(p.join(images.path, 'gone', 'old.png'), candidate: true);
    addOutput(current.path);
    addOutput(p.join(images.path, 'old.png'));
    await app.batchRedraw.exportZip();
    final zip = shared.single;
    expect(zip.files.map((e) => e.name).where((s) => s.startsWith('images/')),
        ['images/002.png']);
    expect(zip.findFile('images/002.png')!.content, png);
    expect(zip.findFile('project.batch.json'), isNotNull);
  });

  test(
      'ZIP accepts an alias above the managed root, never links at or below it',
      () async {
    final physical = Directory(p.join(temp.path, 'private-var'))..createSync();
    final alias = Link(p.join(temp.path, 'var'));
    await directoryAlias(alias, physical);
    final root = Directory(p.join(alias.path, 'managed'))..createSync();
    final outside = Directory(p.join(temp.path, 'external'))..createSync();
    File(p.join(outside.path, 'other.png')).writeAsBytesSync(png);
    final insideLink = Link(p.join(root.path, 'redirect'));
    await directoryAlias(insideLink, outside);
    File(p.join(root.path, 'owned.png')).writeAsBytesSync(png);

    final settings = await app.storage.getSettings();
    settings.imageOutputDir = root.path;
    await app.storage.setSettings(settings);
    addOutput(p.join(insideLink.path, 'other.png'));
    addOutput(p.join(root.path, 'owned.png'));
    await app.batchRedraw.exportZip();
    expect(
        shared.single.files
            .where((f) => f.name.startsWith('images/'))
            .map((f) => f.name),
        ['images/002.png']);
    expect(shared.single.findFile('images/002.png')!.content, png);

    // Making the link itself the configured root must not authorize its target.
    settings.imageOutputDir = insideLink.path;
    await app.storage.setSettings(settings);
    await expectLater(app.batchRedraw.exportZip(), throwsStateError);
    expect(shared, hasLength(1));
  });

  test('no usable selected result never shares a prompts-only ZIP', () async {
    addOutput('');
    addOutput(p.join(images.path, 'lost.png'));
    await expectLater(
        app.batchRedraw.exportZip(),
        throwsA(isA<StateError>()
            .having((e) => e.message, 'reason', contains('没有可导出'))));
    expect(shared, isEmpty);
  });

  test(
      'ZIP excludes outside, traversal and linked paths while keeping a regular managed output',
      () async {
    final outside = Directory(p.join(temp.path, 'outside'))..createSync();
    final secret = File(p.join(outside.path, 'secret.png'))
      ..writeAsBytesSync(png);
    final link = Link(p.join(images.path, 'alias'));
    await directoryAlias(link, outside);
    addOutput(secret.path);
    addOutput(p.join(images.path, '..', 'outside', 'secret.png'));
    addOutput(p.join(link.path, 'secret.png'));
    if (!Platform.isWindows) {
      final fileLink = Link(p.join(images.path, 'leaf.png'));
      await fileLink.create(secret.path);
      addOutput(fileLink.path);
    }
    final regular = File(p.join(images.path, 'ok.png'))..writeAsBytesSync(png);
    addOutput(regular.path);
    final index =
        app.batchRedraw.project.items.length.toString().padLeft(3, '0');
    await app.batchRedraw.exportZip();
    expect(
        shared.single.files
            .map((f) => f.name)
            .where((s) => s.startsWith('images/')),
        ['images/$index.png']);
    expect(await secret.readAsBytes(), png);
  });
}
