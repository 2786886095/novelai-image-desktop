import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:novelai_mobile/batch/batch_redraw_models.dart';
import 'package:novelai_mobile/batch/batch_sources.dart';
import 'package:novelai_mobile/comic/comic_asset_store.dart';
import 'package:novelai_mobile/comic/comic_models.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/data_backup_service.dart';
import 'package:novelai_mobile/services/project_archive.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'batch_source_fixture.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const key = 'batch_redraw_project_v1';
  final png = img.encodePng(img.Image(width: 9, height: 7));
  final webp = img.encodeWebP(img.Image(width: 8, height: 6));
  late Directory root;
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    root = await isolateBatchSources();
  });

  test(
      'old project migrates without losing bytes, fields, selected candidate or order',
      () async {
    final prefs = await SharedPreferences.getInstance();
    final legacy = {
      'futureMetadata': 42,
      'items': [
        for (final id in ['b', 'a'])
          {
            'id': id,
            'name': 'picked.jpg',
            'prompt': 'prompt $id',
            'base64': base64Encode(webp),
            'futureField': 'preserve',
            'selectedCandidateId': 'second',
            'candidates': [
              for (final c in ['first', 'second'])
                {'id': c, 'outputPath': '$c.png'}
            ]
          }
      ]
    };
    await prefs.setString(key, jsonEncode(legacy));
    final s = Storage();
    final project = await s.getBatchRedrawProject(GenerateParams());
    expect(project.items.map((i) => i.id), ['b', 'a']);
    expect(project.items.first.selectedCandidate?.id, 'second');
    final raw = prefs.getString(key)!;
    expect(raw, isNot(contains(base64Encode(webp))));
    expect(jsonDecode(raw)['items'][0]['futureField'], 'preserve');
    expect(jsonDecode(raw)['futureMetadata'], 42);
    expect((await BatchSources.root()).listSync(), hasLength(1));
    final restart = await Storage().getBatchRedrawProject(GenerateParams());
    expect(restart.items.first.base64, isEmpty);
    expect(File(restart.items.first.sourcePath).readAsBytesSync(), webp);
    final data = await File('${root.path}/portable.json').create();
    await BatchSources.writePortable(data, restart);
    final portable = BatchRedrawProject.fromJson(
        jsonDecode(await data.readAsString()), GenerateParams());
    expect(base64Decode(portable.items.last.base64), webp);
    expect(portable.items.last.sourceId, isEmpty);
    expect(portable.items.last.candidates, isEmpty);
    final backup = await DataBackupService(s)
        .createBackup({DataBackupCategory.workspaceData});
    final zip = ZipDecoder().decodeBytes(await backup.readAsBytes());
    final value = jsonDecode(
        utf8.decode(zip.findFile('data/mobile-state.json')!.content))[key];
    final ref = jsonDecode(value)['items'][0]['sourceAsset'];
    expect(zip.findFile(ref['asset'])!.content, webp);
    expect(ref['sha256'], sha256.convert(webp).toString());
    expect(value, isNot(contains(base64Encode(webp))));
    final legacyPortable = await data.readAsString();
    expect(value, isNot(contains('sourceId')));
    await prefs.remove(key);
    await (await BatchSources.root()).delete(recursive: true);
    expect(await s.restoreBatchBackup(legacyPortable), isTrue);
    expect(prefs.getString(key), isNot(contains(base64Encode(webp))));
    expect(await s.restoreBatchBackup(legacyPortable), isFalse);
    expect(
        File((await s.getBatchRedrawProject(GenerateParams()))
                .items
                .first
                .sourcePath)
            .readAsBytesSync(),
        webp);
  });

  test('failed legacy migration leaves original preference untouched',
      () async {
    final prefs = await SharedPreferences.getInstance(),
        raw = jsonEncode({
          'items': [
            {'id': 'a', 'base64': base64Encode(png)},
            {'id': 'b', 'base64': 'bad!'}
          ]
        });
    await prefs.setString(key, raw);
    await expectLater(Storage().getBatchRedrawProject(GenerateParams()),
        throwsFormatException);
    expect(prefs.getString(key), raw);
  });

  test(
      'reject per-file, total and count overflow before accepting source; reject external ids',
      () async {
    for (final budget in [
      (1, BatchSources.maxImage + 1, 0),
      (9, 1, BatchSources.maxTotal + 1),
      (301, 1, 1)
    ]) {
      expect(() => BatchSources.checkBudget(budget.$1, budget.$2, budget.$3),
          throwsFormatException);
    }
    final outside = File('${root.path}/outside')..writeAsBytesSync(png);
    final p = BatchRedrawProject.fromJson({
      'items': [
        {'sourceId': outside.path, 'sourceSize': png.length}
      ]
    }, GenerateParams());
    expect(p.items, isEmpty);
    await expectLater(
        BatchSources.read('../outside', ''), throwsFormatException);
    expect(await outside.readAsBytes(), png);
  });

  test(
      'batch uses owned original after picker removal; ZIP bytes, portable JSON, share cleanup',
      () async {
    final app = AppState();
    addTearDown(app.dispose);
    final c = app.batchRedraw;
    await c.load();
    final picked = File('${root.path}/source.jpeg')..writeAsBytesSync(png);
    expect(await c.addImages([picked.path]), isNull);
    await picked.delete();
    await c.flush();
    final item = c.project.items.single;
    expect(item.base64, isEmpty);
    expect(await BatchSources.read(item.sourceId, ''), png);
    final out = File('${(await app.storage.imagesDir()).path}/wrong.png')..writeAsBytesSync(webp);
    item.outputPath = out.path;
    String? shared;
    const channel = MethodChannel('dev.fluttercommunity.plus/share');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      shared = (call.arguments['paths'] as List).single as String;
      final zip = ZipDecoder().decodeBytes(await File(shared!).readAsBytes());
      expect(zip.findFile('images/001.webp')!.content, webp);
      final data =
          jsonDecode(utf8.decode(zip.findFile('project.batch.json')!.content));
      expect(data['items'][0]['base64'], base64Encode(png));
      expect(data['items'][0].containsKey('sourceId'), false);
      return 'selected';
    });
    addTearDown(() => TestDefaultBinaryMessengerBinding
        .instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null));
    await c.exportZip();
    expect(shared, isNotNull);
    expect(await File(shared!).parent.exists(), false);
    await out.writeAsString('bad');
    await expectLater(c.exportZip(), throwsStateError);
    expect(
        root.listSync().where((f) => f.path.contains('batch-zip-')), isEmpty);
    expect(await File(item.sourcePath).exists(), true);
  });

  test('comic keeps PNG and WebP bytes and mapping despite swapped filenames',
      () async {
    final project = ComicProject.empty(GenerateParams());
    final originals = [png, webp];
    for (var i = 0; i < 2; i++) {
      final file = File('${root.path}/wrong$i.${i == 0 ? 'webp' : 'png'}')
        ..writeAsBytesSync(originals[i]);
      project.panels.add(ComicPanel(
          id: 'p$i',
          index: i + 1,
          title: 't',
          prompt: 'x',
          candidates: [
            ComicCandidate(
                id: 'chosen',
                historyItemId: 'h',
                outputPath: file.path,
                createdAt: 'now')
          ]));
    }
    final r = await ComicAssetStore(root: () async => root)
        .exportSelected(project, {}, () {}, shareResult: false);
    final zip =
        ZipDecoder().decodeBytes(await File(r['filePath']).readAsBytes());
    final mapping =
        jsonDecode(utf8.decode(zip.findFile('images.json')!.content)) as List;
    expect(
        mapping.map((v) => v['file']), ['images/001.png', 'images/002.webp']);
    for (var i = 0; i < 2; i++) {
      expect(zip.findFile(mapping[i]['file'])!.content, originals[i]);
      expect(mapping[i]['sha256'], sha256.convert(originals[i]).toString());
    }
  });

  test('late oversized picker file leaves no partial import or managed copy',
      () async {
    final app = AppState();
    addTearDown(app.dispose);
    await app.batchRedraw.load();
    final first = File('${root.path}/picked.png')..writeAsBytesSync(png);
    final large = File('${root.path}/huge.png');
    final handle = large.openSync(mode: FileMode.write);
    try {
      handle.truncateSync(BatchSources.maxImage + 1);
    } finally {
      handle.closeSync();
    }
    expect(
        await app.batchRedraw.addImages([first.path, large.path]), isNotNull);
    expect(app.batchRedraw.project.items, isEmpty);
    expect((await BatchSources.root()).listSync(), isEmpty);
    expect(await first.readAsBytes(), png);
  });

  test('multi-chunk readback rejects changed stored payload', () async {
    final bytes = Uint8List.fromList(List.generate(200000, (i) => i % 251));
    final src = File('${root.path}/source')..writeAsBytesSync(bytes);
    await ProjectArchive.build(root, [], {}, {'payload': src.path},
        check: () {});
    final f = File('${root.path}/archive.zip');
    final changed = await f.readAsBytes();
    changed[4096] ^= 0xff;
    await f.writeAsBytes(changed);
    await expectLater(
        ProjectArchive.verify(
            f, {'payload': (bytes.length, sha256.convert(bytes).toString())}),
        throwsStateError);
  });
}
