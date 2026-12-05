import 'dart:convert';
import 'dart:io';
import 'package:archive/archive.dart';
import 'package:fake_async/fake_async.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:novelai_mobile/agent/backup_tools.dart';
import 'package:novelai_mobile/batch/batch_redraw_models.dart';
import 'package:novelai_mobile/batch/batch_sources.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/data_backup_service.dart';
import 'package:novelai_mobile/services/segmented_preference_archive.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/services/unified_storage.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'batch_source_fixture.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_platform_interface.dart';

class _RefuseCommit extends InMemorySharedPreferencesStore {
  _RefuseCommit(String original)
      : super.withData({'flutter.batch_redraw_project_v1': original});
  @override
  Future<bool> setValue(String type, String key, Object value) async =>
      key == 'flutter.batch_redraw_project_v1'
          ? false
          : super.setValue(type, key, value);
}

const batchKey = 'batch_redraw_project_v1';
const workspace = {DataBackupCategory.workspaceData};
const password = 'isolated sample password';
BatchRedrawProject project(String name) =>
    BatchRedrawProject(groupName: name, items: [
      BatchRedrawItem(
          id: 'row',
          name: 'sample.png',
          base64: base64Encode(img.encodePng(img.Image(width: 3, height: 2))),
          prompt: name)
    ]);
Future<File> backupWithConflict(
    Storage storage, Directory root, bool segmented) async {
  await storage.setBatchRedrawProject(project('incoming'));
  final zip = await DataBackupService(storage).createBackup(workspace);
  await storage.setBatchRedrawProject(project('local'));
  return segmented
      ? await SegmentedPreferenceArchive.writeFullBackup(
          zip, File('${root.path}/input.naisparts'), password)
      : zip;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory root;
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    root = await isolateBatchSources();
  });

  test('idle batch gate does not retain the previous editor event loop',
      () async {
    final s = Storage();
    var read = false;
    fakeAsync((clock) {
      s.getBatchRedrawProject(GenerateParams()).then((_) {
        read = true;
      });
      clock.flushMicrotasks();
    });
    expect(read, true);
    // The first caller's event loop has stopped. A completed gate tied to
    // that loop must not hold a later read or write hostage.
    await s
        .getBatchRedrawProject(GenerateParams())
        .timeout(const Duration(seconds: 2));
  });
  for (final segmented in [false, true]) {
    test(
        '${segmented ? "segmented" : "full"}: keep, explicit replace, rescue and active editor',
        () async {
      final app = AppState();
      addTearDown(app.dispose);
      final s = app.storage,
          service = DataBackupService(s),
          file = await backupWithConflict(s, root, segmented);
      final pw = segmented ? password : null;
      final c = app.batchRedraw;
      await c.load();
      final stale = Storage();
      final oldView = await stale.getBatchRedrawProject(GenerateParams());
      final checked = await service.inspect(file.path, password: pw);
      expect(checked.batchConflict, true);
      expect(checked.batchDigest, isNotNull);
      final kept = await service.importBackup(file.path, workspace,
          confirmConfigurationOverwrite: false, password: pw);
      expect(kept.batchProject, BatchRestoreResult.kept);
      expect(c.project.groupName, 'local');
      c.project.groupName = 'unsaved local edit';
      c.changed();
      final replaced = await service.importBackup(file.path, workspace,
          password: pw,
          inspectedBatchDigest: checked.batchDigest,
          batchPolicy: BatchRestorePolicy.replace,
          confirmConfigurationOverwrite: false);
      expect(replaced.batchProject, BatchRestoreResult.replaced);
      expect(c.project.groupName, 'incoming');
      await expectLater(stale.setBatchRedrawProject(oldView), throwsStateError);
      final original = ZipDecoder()
          .decodeBytes(await File(replaced.rescueBackupPath).readAsBytes());
      final rescue = jsonDecode(
          utf8.decode(original.findFile('data/mobile-state.json')!.content));
      expect(jsonDecode(rescue[batchKey])['groupName'], 'unsaved local edit');
      await Future<void>.delayed(const Duration(milliseconds: 320));
      await c.flush();
      final reopened = await Storage().getBatchRedrawProject(GenerateParams());
      expect(reopened.groupName, 'incoming');
      expect(await BatchSources.read(reopened.items.single.sourceId, ''),
          img.encodePng(img.Image(width: 3, height: 2)));
      expect(c.queueRunning, false);
    });
  }
  test(
      'invalid later image, digest, missing rows or changed backup do not replace current manifest',
      () async {
    final app = AppState();
    addTearDown(app.dispose);
    final s = app.storage;
    final f = await backupWithConflict(s, root, false),
        service = DataBackupService(s);
    final c = app.batchRedraw;
    await c.load();
    final current = c.project;
    final prefs = await SharedPreferences.getInstance(),
        before = prefs.getString(batchKey);
    for (final bad in [
      <String, dynamic>{},
      {
        'items': [
          ...project('ok').toJson()['items'],
          {'id': 'last', 'base64': 'bad!'}
        ]
      },
      {
        'items': [
          {
            'id': 'bad',
            'base64': base64Encode([1, 2, 3])
          }
        ]
      },
      {
        'items': [
          {
            'id': 'bad',
            'base64': project('ok').items.single.base64,
            'sourceSha256': 'wrong'
          }
        ]
      },
    ]) {
      await expectLater(
          s.prepareBatchRestore(jsonEncode(bad), BatchRestorePolicy.replace),
          throwsA(anything));
      expect(prefs.getString(batchKey), before);
      expect(identical(current, c.project), true);
      expect(c.restoring, false);
      expect((await BatchSources.root()).listSync().whereType<Directory>(),
          isEmpty);
    }
    await expectLater(
        service.importBackup(f.path, workspace,
            confirmConfigurationOverwrite: false,
            batchPolicy: BatchRestorePolicy.replace,
            inspectedBatchDigest: 'changed'),
        throwsStateError);
    expect(prefs.getString(batchKey), before);
    c.queueRunning = true;
    try {
      await expectLater(
          s.prepareBatchRestore(
              jsonEncode(project('x').toJson()), BatchRestorePolicy.replace),
          throwsStateError);
    } finally {
      c.queueRunning = false;
    }
  });
  test(
      'new project installs in an already-open empty editor; unselected workspace is untouched',
      () async {
    final app = AppState();
    addTearDown(app.dispose);
    final s = app.storage,
        service = DataBackupService(s),
        f = await backupWithConflict(s, root, false);
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(batchKey);
    final c = app.batchRedraw;
    await c.load();
    expect(c.project.items, isEmpty);
    final skipped = await service.importBackup(
        f.path, {DataBackupCategory.imageHistory},
        confirmConfigurationOverwrite: false);
    expect(skipped.batchProject, BatchRestoreResult.notIncluded);
    expect(prefs.containsKey(batchKey), false);
    final restored = await service.importBackup(f.path, workspace,
        confirmConfigurationOverwrite: false);
    expect(restored.batchProject, BatchRestoreResult.restored);
    expect(c.project.groupName, 'incoming');
  });
  test('failed manifest commit retains previous originals and editor',
      () async {
    final app = AppState();
    addTearDown(app.dispose);
    await app.storage.setBatchRedrawProject(project('local'));
    final c = app.batchRedraw;
    await c.load();
    final original = c.project;
    final prefs = await SharedPreferences.getInstance(),
        raw = prefs.getString(batchKey)!;
    final oldStore = SharedPreferencesStorePlatform.instance;
    SharedPreferencesStorePlatform.instance = _RefuseCommit(raw);
    addTearDown(() => SharedPreferencesStorePlatform.instance = oldStore);
    final plan = await app.storage.prepareBatchRestore(
        jsonEncode(project('incoming').toJson()), BatchRestorePolicy.replace);
    try {
      await expectLater(plan.commit(), throwsStateError);
    } finally {
      await plan.release();
    }
    await prefs.reload();
    expect(prefs.getString(batchKey), raw);
    expect(identical(original, c.project), true);
    expect(c.restoring, false);
    expect(
        (await BatchSources.root()).listSync().whereType<Directory>(), isEmpty);
  });
  test(
      'unified manifest wins over private mirror; changed target aborts before commit',
      () async {
    final unified = Directory('${root.path}/unified')..createSync();
    File('${unified.path}/storage-manifest.json')
        .writeAsStringSync('{"files":[]}');
    UnifiedStorage.active = unified;
    addTearDown(() => UnifiedStorage.active = null);
    final s = Storage(), raw = jsonEncode(project('replacement').toJson());
    await s.setBatchRedrawProject(project('unified'));
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.containsKey(batchKey), false);
    expect(await s.restoreBatchBackup(raw), false);
    final plan = await s.prepareBatchRestore(raw, BatchRestorePolicy.replace);
    try {
      await Storage().setBatchRedrawProject(project('newer edit'));
      await expectLater(plan.commit(), throwsStateError);
    } finally {
      await plan.release();
    }
    expect((await s.getBatchRedrawProject(GenerateParams())).groupName,
        'newer edit');
  });
  test('Agent restore rejects overwrite fields before any operation', () async {
    final app = AppState();
    addTearDown(app.dispose);
    final agent = AgentBackupTools(app, refresh: () async {});
    Future<Map<String, dynamic>> call(Map<String, dynamic> a) =>
        agent.execute(a, 'session');
    await expectLater(
        call({
          'action': 'restore',
          'inspectionId': 'x',
          'batchPolicy': 'replace'
        }),
        throwsStateError);
    await app.storage.setBatchRedrawProject(project('incoming'));
    await call({
      'action': 'create',
      'categories': ['workspaceData']
    });
    await app.storage.setBatchRedrawProject(project('local'));
    final list = await call({'action': 'list'});
    final check =
        await call({'action': 'inspect', 'backupId': list['items'][0]['id']});
    expect(check['batchProjectConflict'], true);
    final report = await call(
        {'action': 'restore', 'inspectionId': check['inspectionId']});
    expect(report['batchProject'], 'kept');
    expect(
        (await app.storage.getBatchRedrawProject(GenerateParams())).groupName,
        'local');
  });
}
