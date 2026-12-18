import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:archive/archive.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as im;
import 'package:novelai_mobile/images/coordinated_file_image.dart';
import 'package:novelai_mobile/images/file_image_preloader.dart';
import 'package:novelai_mobile/inpaint/inpaint_edit_session.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/data_backup_service.dart';
import 'package:novelai_mobile/services/nai_api.dart';
import 'package:novelai_mobile/services/nai_stream.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/services/unified_storage.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider_platform_interface/path_provider_platform_interface.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _TempPathProvider extends PathProviderPlatform {
  _TempPathProvider(this.root, {this.supportRoot});
  final String root;
  final String? supportRoot;
  @override
  Future<String?> getApplicationDocumentsPath() async => root;
  @override
  Future<String?> getApplicationSupportPath() async =>
      supportRoot ?? p.join(root, 'support');
  @override
  Future<String?> getTemporaryPath() async => root;
}

HistoryItem _makeItem(String id, String filePath,
        {String createdAt = '2026-12-18T10:00:00Z'}) =>
    HistoryItem(
      id: id,
      filePath: filePath,
      date: '2026-12-18',
      createdAt: createdAt,
      seed: 42,
      model: 'nai-diffusion-5-full',
      width: 64,
      height: 64,
      prompt: 'prompt-$id',
    );

class _SpyHistoryStorage extends Storage {
  int getHistoryCalls = 0;
  int writeHistoryCalls = 0;
  int mutateHistoryCalls = 0;
  Future<void> Function()? onFirstReadHistory;
  bool _ranHook = false;

  @override
  Future<List<HistoryItem>> getHistory() async {
    getHistoryCalls++;
    final rows = await super.getHistory();
    if (!_ranHook && onFirstReadHistory != null) {
      _ranHook = true;
      await onFirstReadHistory!();
    }
    return rows;
  }

  @override
  Future<void> writeHistory(List<HistoryItem> items) {
    writeHistoryCalls++;
    return super.writeHistory(items);
  }

  @override
  Future<List<HistoryItem>> mutateHistory(
      List<HistoryItem> Function(List<HistoryItem>) change) {
    mutateHistoryCalls++;
    return super.mutateHistory(change);
  }
}

class _BatchFakeStorage extends Storage {
  final List<HistoryItem> savedItems = [];
  bool failHistoryOnFirstSave = false;
  final Uint8List sourceBytes = Uint8List.fromList([137, 80, 78, 71, 1, 2, 3, 4]);

  @override
  Future<String?> getToken() async => 'test-token';

  @override
  Future<Uint8List> readImage(String path,
          {int maxBytes = 64 * 1024 * 1024}) async =>
      sourceBytes;

  @override
  Future<HistoryItem> saveImage(
    Uint8List bytes,
    GenerateParams p,
    int seed, {
    String feature = 't2i',
    String? model,
    int? width,
    int? height,
    String? groupId,
    List<CharCaptionItem>? charCaptions,
  }) async {
    final item = HistoryItem(
      id: 'saved-${savedItems.length + 1}',
      filePath: '/tmp/saved-${savedItems.length + 1}.png',
      date: '2026-12-18',
      createdAt: '2026-12-18T12:00:00Z',
      seed: seed,
      model: model ?? p.model,
      width: width ?? p.width,
      height: height ?? p.height,
      prompt: p.positivePrompt,
      feature: feature,
      groupId: groupId,
      params: p.toJson(),
    );
    savedItems.add(item);
    if (failHistoryOnFirstSave && savedItems.length == 1) {
      throw SavedImageHistoryException(item);
    }
    return item;
  }
}

class _BatchFakeApi extends NaiApi {
  int generateCalls = 0;
  int i2iCalls = 0;
  final List<double> seenI2iStrengths = [];
  Future<void> Function(int callIndex)? onI2iCall;

  @override
  Future<AccountSummary> fetchAccount(
          String token, AppSettings settings) async =>
      const AccountSummary(
        hasToken: true,
        anlasBalance: 1000,
        tierLevel: 3,
        tierName: 'Opus',
        hasActiveSubscription: true,
      );

  @override
  Future<(List<Uint8List>, int)> generate(
    String token,
    AppSettings settings,
    GenerateParams params,
    GenerateExtras extras, {
    void Function(NaiGenerationPreview preview)? onPreview,
  }) async {
    generateCalls++;
    return ([Uint8List.fromList([1, 2, 3, 4])], 100 + generateCalls);
  }

  @override
  Future<(List<Uint8List>, int)> img2img(
    String token,
    AppSettings settings,
    GenerateParams params,
    GenerateExtras extras,
    Uint8List sourceImage,
    I2IParams i2i,
  ) async {
    i2iCalls++;
    seenI2iStrengths.add(i2i.strength);
    if (onI2iCall != null) {
      await onI2iCall!(i2iCalls);
    }
    return ([Uint8List.fromList([5, 6, 7, 8])], 200 + i2iCalls);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const secureChannel = MethodChannel('plugins.it_nomads.com/flutter_secure_storage');
  setUp(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(secureChannel, (call) async => null);
  });
  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(secureChannel, null);
  });

  group('Codex Batch 1 Mobile regressions (#22-#24, #27-#29)', () {
    test(
        '#22a: root-corrupt history JSON throws CorruptHistoryException, blocks overwrite, and enters bootReadFailed',
        () async {
      const corruptRaw = '[{"id":"a","filePath":"a.png"';
      SharedPreferences.setMockInitialValues({'history_index_v2': corruptRaw});
      UnifiedStorage.active = null;
      UnifiedStorage.privateKvDir = null;

      final storage = Storage();
      await expectLater(
        storage.getHistory(),
        throwsA(isA<CorruptHistoryException>()),
      );

      // mutateHistory must refuse to overwrite the corrupt index with a 1-item array!
      await expectLater(
        storage.mutateHistory((rows) => [...rows, _makeItem('new', '/new.png')]),
        throwsA(isA<CorruptHistoryException>()),
      );
      final rawAfter =
          (await SharedPreferences.getInstance()).getString('history_index_v2');
      expect(rawAfter, corruptRaw);

      // AppState.load enters bootReadFailed write protection.
      final app = AppState(storage: storage);
      addTearDown(app.dispose);
      await app.load();
      expect(app.bootReadFailed, isTrue);
      expect(storage.protectExistingDataOnBootFailure, isTrue);
    });

    test(
        '#22b: single malformed entry inside history JSON array is quarantined while valid entries survive AND forensic copy is preserved',
        () async {
      final temp = await Directory.systemTemp.createTemp('batch1-partial-forensic-');
      addTearDown(() async {
        UnifiedStorage.privateKvDir = null;
        UnifiedStorage.active = null;
        if (await temp.exists()) await temp.delete(recursive: true);
      });
      final mixed = jsonEncode([
        _makeItem('good-1', '/good-1.png').toJson(),
        {'id': null, 'filePath': 12345}, // malformed record
        'not-even-a-map',
        _makeItem('good-2', '/good-2.png').toJson(),
      ]);
      SharedPreferences.setMockInitialValues({'history_index_v2': mixed});
      UnifiedStorage.active = null;
      UnifiedStorage.privateKvDir = temp;

      final items = await Storage().getHistory();
      expect(items.map((e) => e.id).toList(), ['good-1', 'good-2']);
      final forensicFiles = temp
          .listSync()
          .whereType<File>()
          .where((f) => p.basename(f.path).startsWith('history-corrupt-'))
          .toList();
      expect(forensicFiles, isNotEmpty);
      expect(await forensicFiles.first.readAsString(), mixed);

      // P1-02a: On iOS (UnifiedStorage.active == null && privateKvDir == null),
      // forensic preservation falls back to getApplicationSupportDirectory()/forensic.
      final iosRoot = await Directory.systemTemp.createTemp('batch1-ios-forensic-');
      final prevProvider = PathProviderPlatform.instance;
      addTearDown(() async {
        PathProviderPlatform.instance = prevProvider;
        if (await iosRoot.exists()) await iosRoot.delete(recursive: true);
      });
      PathProviderPlatform.instance = _TempPathProvider(iosRoot.path);
      UnifiedStorage.active = null;
      UnifiedStorage.privateKvDir = null;
      SharedPreferences.setMockInitialValues({'history_index_v2': mixed});
      final iosItems = await Storage().getHistory();
      expect(iosItems.map((e) => e.id).toList(), ['good-1', 'good-2']);
      final iosForensicDir = Directory(p.join(iosRoot.path, 'support', 'forensic'));
      expect(await iosForensicDir.exists(), isTrue);
      final iosForensicFiles = iosForensicDir
          .listSync()
          .whereType<File>()
          .where((f) => p.basename(f.path).startsWith('history-corrupt-'))
          .toList();
      expect(iosForensicFiles, isNotEmpty);
      expect(await iosForensicFiles.first.readAsString(), mixed);

      // P1-02b & P1-02c: If forensic directory cannot be written (blocked by a regular file),
      // Storage.getHistory() MUST fail closed with CorruptHistoryException(partialForensicFailed: true),
      // AND a real DataBackupService.importBackup() MUST ALSO fail closed without replacing the
      // mixed-corrupt array so surviving records good-1 & good-2 are NEVER lost!
      final blockedSupport = Directory(p.join(iosRoot.path, 'blocked-support'));
      await blockedSupport.create(recursive: true);
      await File(p.join(blockedSupport.path, 'forensic')).writeAsString('blocker');
      PathProviderPlatform.instance =
          _TempPathProvider(iosRoot.path, supportRoot: blockedSupport.path);
      SharedPreferences.setMockInitialValues({'history_index_v2': mixed});
      await expectLater(
        Storage().getHistory(),
        throwsA(isA<CorruptHistoryException>()
            .having((e) => e.partialForensicFailed, 'partialForensicFailed', isTrue)),
      );

      // Build a valid backup archive containing an image history item, then attempt
      // importBackup while mixed-corrupt history cannot be forensically preserved.
      final seedForBlocked = File(p.join(iosRoot.path, 'seed-blocked.png'));
      await seedForBlocked.writeAsBytes([137, 80, 78, 71, 1, 2, 3, 4]);
      SharedPreferences.setMockInitialValues({
        'history_index_v2':
            jsonEncode([_makeItem('incoming-1', seedForBlocked.path).toJson()]),
      });
      final incomingArchive = await DataBackupService(Storage()).createBackup(
        {DataBackupCategory.imageHistory},
        includeAssets: true,
        lowMemory: true,
      );
      SharedPreferences.setMockInitialValues({'history_index_v2': mixed});
      await expectLater(
        DataBackupService(Storage()).importBackup(
          incomingArchive.path,
          {DataBackupCategory.imageHistory},
          confirmConfigurationOverwrite: false,
        ),
        throwsA(isA<CorruptHistoryException>()
            .having((e) => e.partialForensicFailed, 'partialForensicFailed', isTrue)),
      );
      expect(
        (await SharedPreferences.getInstance()).getString('history_index_v2'),
        mixed,
        reason: 'Mixed-corrupt history index must remain byte-for-byte untouched when forensic save fails',
      );

      // P1-02d: Defense-in-depth probe inside mergeOrRecoverHistory() — even if a
      // caller/subclass raises a plain CorruptHistoryException (partialForensicFailed: false)
      // while live history still contains valid entries, mergeOrRecoverHistory() MUST throw
      // StateError (NOT swallowed by the inner catch!) and preserve the raw mixed index.
      final forcedCorruptStorage = _ForceCorruptGetHistoryStorage();
      await expectLater(
        forcedCorruptStorage.mergeOrRecoverHistory(
          [_makeItem('incoming-overwrite', seedForBlocked.path)],
          nextId: () => 'fresh-id',
          expectedCorruptRaw: mixed,
        ),
        throwsA(isA<StateError>()),
      );
      expect(
        (await SharedPreferences.getInstance()).getString('history_index_v2'),
        mixed,
      );
    });

    test(
        '#22c: rescue backup succeeds when history JSON is corrupt and preserves raw payload forensically',
        () async {
      final temp = await Directory.systemTemp.createTemp('batch1-corrupt-rescue-');
      final prevProvider = PathProviderPlatform.instance;
      addTearDown(() async {
        PathProviderPlatform.instance = prevProvider;
        UnifiedStorage.active = null;
        if (await temp.exists()) await temp.delete(recursive: true);
      });
      PathProviderPlatform.instance = _TempPathProvider(temp.path);
      const corruptRaw = '{not-a-json-array';
      SharedPreferences.setMockInitialValues({'history_index_v2': corruptRaw});
      UnifiedStorage.active = null;

      final service = DataBackupService(Storage());
      final backup = await service.createBackup(
        {DataBackupCategory.imageHistory},
        includeAssets: false,
        lowMemory: true,
      );
      final archive = ZipDecoder().decodeBytes(await backup.readAsBytes());
      final forensic = archive.findFile('data/corrupt-image-history.raw.txt');
      expect(forensic, isNotNull);
      expect(utf8.decode(forensic!.content as List<int>), corruptRaw);
    });

    test(
        '#23 & #24: importing prompt presets never reads/writes history, and importing imageHistory merges concurrently generated items',
        () async {
      final temp = await Directory.systemTemp.createTemp('batch1-backup-merge-');
      final prevProvider = PathProviderPlatform.instance;
      addTearDown(() async {
        PathProviderPlatform.instance = prevProvider;
        UnifiedStorage.active = null;
        if (await temp.exists()) await temp.delete(recursive: true);
      });
      PathProviderPlatform.instance = _TempPathProvider(temp.path);
      UnifiedStorage.active = null;

      // Seed one existing image + one prompt preset, then export a backup.
      final seedImg = File(p.join(temp.path, 'seed.png'));
      await seedImg.writeAsBytes([137, 80, 78, 71, 10, 20, 30, 40]);
      SharedPreferences.setMockInitialValues({
        'history_index_v2':
            jsonEncode([_makeItem('seed-1', seedImg.path).toJson()]),
        'app_settings': jsonEncode(
          (AppSettings()
                ..positivePromptPresets = [
                  PositivePromptPreset(
                    id: 'preset-1',
                    name: 'Preset A',
                    prompt: '1girl, masterpiece',
                    createdAt: '2026-12-18T00:00:00Z',
                  ),
                ])
              .toJson(),
        ),
      });
      final exporter = DataBackupService(Storage());
      final archiveFile = await exporter.createBackup(
        {DataBackupCategory.imageHistory, DataBackupCategory.promptPresets},
        includeAssets: true,
        lowMemory: true,
      );

      // Case A (#24): Import ONLY promptPresets into a state that already has history.
      final existingImg = File(p.join(temp.path, 'existing-large.png'));
      await existingImg.writeAsBytes(List.filled(1024, 7));
      SharedPreferences.setMockInitialValues({
        'history_index_v2':
            jsonEncode([_makeItem('keep-existing', existingImg.path).toJson()]),
      });
      final spyA = _SpyHistoryStorage();
      final serviceA = DataBackupService(spyA);
      final reportA = await serviceA.importBackup(
        archiveFile.path,
        {DataBackupCategory.promptPresets},
        confirmConfigurationOverwrite: false,
      );
      // Lightweight prompt-only import must NOT call writeHistory/mutateHistory
      // AND its rescue archive must NOT read/pack gallery image blobs!
      expect(spyA.writeHistoryCalls, 0);
      expect(spyA.mutateHistoryCalls, 0);
      final rescueArchiveA =
          ZipDecoder().decodeBytes(await File(reportA.rescueBackupPath).readAsBytes());
      expect(
        rescueArchiveA.files.where((f) => f.name.startsWith('assets/')),
        isEmpty,
      );
      expect((await Storage().getHistory()).map((e) => e.id), ['keep-existing']);

      // Case C (#23): mergeOrRecoverHistory merges instead of overwriting if a
      // corrupt history was concurrently repaired before commit, and refuses
      // overwrite if the corrupt payload changed mid-import.
      SharedPreferences.setMockInitialValues({
        'history_index_v2':
            jsonEncode([_makeItem('concurrent-repaired', existingImg.path).toJson()]),
      });
      await Storage().mergeOrRecoverHistory(
        [_makeItem('imported-1', seedImg.path)],
        nextId: () => 'fresh-id',
        expectedCorruptRaw: '{old-corrupt',
      );
      expect(
        (await Storage().getHistory()).map((e) => e.id).toSet(),
        containsAll(['concurrent-repaired', 'imported-1']),
      );

      SharedPreferences.setMockInitialValues({
        'history_index_v2': '{changed-corrupt-raw',
      });
      await expectLater(
        Storage().mergeOrRecoverHistory(
          [_makeItem('imported-2', seedImg.path)],
          nextId: () => 'fresh-id-2',
          expectedCorruptRaw: '{old-corrupt',
        ),
        throwsA(isA<StateError>()),
      );

      // Case B (#23): Import imageHistory while a concurrent background generation
      // saves a new HistoryItem mid-import -> both must survive!
      SharedPreferences.setMockInitialValues({
        'history_index_v2':
            jsonEncode([_makeItem('before-import', existingImg.path).toJson()]),
      });
      final concurrentStorage = _SpyHistoryStorage();
      var rescueDone = false;
      concurrentStorage.onFirstReadHistory = () async {
        // First read happens inside rescue backup; inject concurrent save on
        // the import's own read via a second hook? Even simpler: insert right
        // after the import starts by writing directly after the first read AND
        // verifying after mutateHistory!
        if (!rescueDone) {
          rescueDone = true;
        }
      };
      // Use a storage subclass that injects a concurrent generation item right
      // AFTER the import phase calls getHistory() (2nd call: 1st is rescue backup).
      final concurrentItem = _makeItem(
        'concurrent-gen',
        p.join(temp.path, 'concurrent.png'),
        createdAt: '2026-12-18T23:59:59Z',
      );
      await File(concurrentItem.filePath).writeAsBytes([1, 2, 3, 4, 5]);
      final raceStorage = _ConcurrentGenStorage(concurrentItem);
      final serviceB = DataBackupService(raceStorage);
      await serviceB.importBackup(
        archiveFile.path,
        {DataBackupCategory.imageHistory},
        confirmConfigurationOverwrite: false,
      );
      final finalIds = (await Storage().getHistory()).map((e) => e.id).toSet();
      expect(finalIds, containsAll(['before-import', 'concurrent-gen', 'seed-1']));

      // Case D (P1-03): Real importBackup() binds expectedCorruptRaw strictly to
      // the rescue-archived payload. Subclass overrides createBackup() with its
      // original signature, awaits full ZIP creation, verifies the written rescue
      // ZIP actually contains '{corrupt-A', and ONLY THEN mutates disk history to
      // '{corrupt-B' -> importBackup MUST throw StateError and leave '{corrupt-B'!
      SharedPreferences.setMockInitialValues({'history_index_v2': '{corrupt-A'});
      String? verifiedArchivedRaw;
      final serviceD = _PostRescueMutateBackupService(
        Storage(),
        onRescueWritten: (rescueZip) async {
          final decoded = ZipDecoder().decodeBytes(await rescueZip.readAsBytes());
          final entry = decoded.findFile('data/corrupt-image-history.raw.txt');
          verifiedArchivedRaw = entry == null
              ? null
              : utf8.decode(entry.content as List<int>);
          final prefs = await SharedPreferences.getInstance();
          await prefs.setString('history_index_v2', '{corrupt-B');
        },
      );
      await expectLater(
        serviceD.importBackup(
          archiveFile.path,
          {DataBackupCategory.imageHistory},
          confirmConfigurationOverwrite: false,
        ),
        throwsA(isA<StateError>()),
      );
      expect(verifiedArchivedRaw, '{corrupt-A');
      expect(
        (await SharedPreferences.getInstance()).getString('history_index_v2'),
        '{corrupt-B',
      );
    });

    test(
        '#27: I2IParams.copy and generateI2I freeze strength and generationGroupId across multi-image batches',
        () async {
      SharedPreferences.setMockInitialValues({});
      UnifiedStorage.active = null;

      final enhanced = I2IParams.enhance(3, upscaledEnhance: true, extraNoiseSeed: 99);
      final cloned = enhanced.copy();
      expect(cloned.enhanceMagnitude, 3);
      expect(cloned.upscaledEnhance, isTrue);
      expect(cloned.strength, enhanced.strength);
      expect(cloned.noise, enhanced.noise);
      expect(cloned.extraNoiseSeed, 99);
      cloned.strength = 0.25;
      expect(enhanced.strength, isNot(0.25));

      final storage = _BatchFakeStorage();
      final api = _BatchFakeApi();
      final app = AppState(storage: storage, api: api);
      addTearDown(app.dispose);
      app.params.positivePrompt = 'i2i freeze test';
      app.workbenchImage = const WorkingImage(filePath: '/tmp/src.png', width: 64, height: 64);
      app.i2i.strength = 0.72;
      app.generationGroupId = 'group-initial';
      app.batchCount = 2;

      api.onI2iCall = (index) async {
        if (index == 1) {
          // Mutate live UI state while image 1 is in flight!
          app.i2i.strength = 0.15;
          app.generationGroupId = 'group-mutated';
        }
      };

      await app.generateI2I();
      expect(api.i2iCalls, 2);
      expect(api.seenI2iStrengths, [0.72, 0.72]);
      expect(storage.savedItems.map((e) => e.groupId).toList(),
          ['group-initial', 'group-initial']);
    });

    test(
        '#28: SavedImageHistoryException in native generate and generateI2I surfaces saved image and aborts remaining paid batch',
        () async {
      SharedPreferences.setMockInitialValues({});
      UnifiedStorage.active = null;

      // Native T2I
      final t2iStorage = _BatchFakeStorage()..failHistoryOnFirstSave = true;
      final t2iApi = _BatchFakeApi();
      final t2iApp = AppState(storage: t2iStorage, api: t2iApi);
      addTearDown(t2iApp.dispose);
      t2iApp.params.positivePrompt = 't2i history fail';
      t2iApp.batchCount = 3;

      await t2iApp.generate();
      expect(t2iApi.generateCalls, 1,
          reason: 'Must abort remaining paid queue immediately after SavedImageHistoryException');
      expect(t2iApp.current?.filePath, '/tmp/saved-1.png');
      expect(t2iApp.status, contains('/tmp/saved-1.png'));

      // Native I2I
      final i2iStorage = _BatchFakeStorage()..failHistoryOnFirstSave = true;
      final i2iApi = _BatchFakeApi();
      final i2iApp = AppState(storage: i2iStorage, api: i2iApi);
      addTearDown(i2iApp.dispose);
      i2iApp.params.positivePrompt = 'i2i history fail';
      i2iApp.workbenchImage =
          const WorkingImage(filePath: '/tmp/src.png', width: 64, height: 64);
      i2iApp.batchCount = 3;

      await i2iApp.generateI2I();
      expect(i2iApi.i2iCalls, 1,
          reason: 'Must abort remaining paid i2i batch immediately after SavedImageHistoryException');
      expect(i2iApp.current?.filePath, '/tmp/saved-1.png');
      expect(i2iApp.status, contains('/tmp/saved-1.png'));
    });

    test(
        '#29: renameHistory rebinds current, workbenchImage, i2iOriginalImage, comparisonBefore/After, and inpaintEditSession',
        () async {
      final temp = await Directory.systemTemp.createTemp('batch1-rename-rebind-');
      final prevProvider = PathProviderPlatform.instance;
      PathProviderPlatform.instance = _TempPathProvider(temp.path);
      addTearDown(() async {
        PathProviderPlatform.instance = prevProvider;
        PaintingBinding.instance.imageCache.clear();
        PaintingBinding.instance.imageCache.clearLiveImages();
        if (await temp.exists()) {
          try {
            await temp.delete(recursive: true);
          } catch (_) {}
        }
      });
      final oldFile = File(p.join(temp.path, 'orig.png'));
      final validPng = im.encodePng(im.Image(width: 16, height: 16)..clear(im.ColorRgb8(20, 40, 60)));
      await oldFile.writeAsBytes(validPng);
      final item = _makeItem('ren-1', oldFile.path);
      SharedPreferences.setMockInitialValues({
        'history_index_v2': jsonEncode([item.toJson()]),
        'app_settings': jsonEncode((AppSettings()..imageOutputDir = temp.path).toJson()),
      });
      UnifiedStorage.active = null;

      // Record and populate a real ResizeImage thumbnail variant in Flutter's ImageCache.
      final widget = imageFile(oldFile, cacheWidth: 8);
      expect(widget, isA<Widget>());
      final resizedProvider = ResizeImage.resizeIfNeeded(
        8,
        null,
        imageFileProvider(oldFile),
      );
      final resizedKey = await resizedProvider.obtainKey(ImageConfiguration.empty);
      final loaded1 = Completer<void>();
      final stream = resizedProvider.resolve(ImageConfiguration.empty);
      final listener = ImageStreamListener(
        (info, _) {
          info.dispose();
          if (!loaded1.isCompleted) loaded1.complete();
        },
        onError: (e, st) {
          if (!loaded1.isCompleted) loaded1.completeError(e, st);
        },
      );
      stream.addListener(listener);
      await loaded1.future;
      stream.removeListener(listener);
      expect(PaintingBinding.instance.imageCache.containsKey(resizedKey), isTrue);

      final storage = Storage();
      final app = AppState(storage: storage);
      addTearDown(app.dispose);
      app.history = [item];
      app.current = item;
      final working = WorkingImage(filePath: oldFile.path, width: 64, height: 64);
      app.workbenchImage = working;
      app.i2iOriginalImage = working;
      app.comparisonBefore = working;
      app.comparisonAfter = working;
      app.inpaintEditSession = InpaintEditSession(
        source: working,
        original: working,
        sourceMode: 'original',
        engine: 'novelai',
        sizeMode: 'source',
        customSize: (width: 64, height: 64),
        region: null,
        maskBytes: Uint8List.fromList([0, 1]),
        strokes: const [],
        inverted: false,
      );

      await app.renameHistory('ren-1', 'renamed-pic');
      await Future<void>.delayed(Duration.zero);
      expect(PaintingBinding.instance.imageCache.containsKey(resizedKey), isFalse,
          reason: 'renameHistory must evict tracked ResizeImage thumbnail variants from ImageCache');
      final expectedPath = p.join(temp.path, 'renamed-pic.png');
      expect(app.current?.filePath, expectedPath);
      expect(app.workbenchImage?.filePath, expectedPath);
      expect(app.i2iOriginalImage?.filePath, expectedPath);
      expect(app.comparisonBefore?.filePath, expectedPath);
      expect(app.comparisonAfter?.filePath, expectedPath);
      expect(app.inpaintEditSession?.source.filePath, expectedPath);
      expect(app.inpaintEditSession?.original?.filePath, expectedPath);

      // Deleting the renamed history item must also evict its tracked ResizeImage variant.
      final renamedFile = File(expectedPath);
      imageFile(renamedFile, cacheWidth: 8);
      final renamedResizedProvider = ResizeImage.resizeIfNeeded(
        8,
        null,
        imageFileProvider(renamedFile),
      );
      final renamedKey =
          await renamedResizedProvider.obtainKey(ImageConfiguration.empty);
      final loaded2 = Completer<void>();
      final renamedStream = renamedResizedProvider.resolve(ImageConfiguration.empty);
      final renamedListener = ImageStreamListener(
        (info, _) {
          info.dispose();
          if (!loaded2.isCompleted) loaded2.complete();
        },
        onError: (e, st) {
          if (!loaded2.isCompleted) loaded2.completeError(e, st);
        },
      );
      renamedStream.addListener(renamedListener);
      await loaded2.future;
      renamedStream.removeListener(renamedListener);
      expect(PaintingBinding.instance.imageCache.containsKey(renamedKey), isTrue);

      await app.deleteHistory('ren-1');
      await Future<void>.delayed(Duration.zero);
      expect(PaintingBinding.instance.imageCache.containsKey(renamedKey), isFalse,
          reason: 'deleteHistory must evict tracked ResizeImage thumbnail variants from ImageCache');

      // P2-06a: Cross-epoch iOS production preloadCompletedFileImage() + imageFileProvider()
      // tracking — calling the REAL production preloader across epoch 0 -> epoch 1 MUST
      // track BOTH epochs automatically (without manual test hooks) and evict BOTH!
      final prevIosOverride = forceIosImageProviderForTest;
      addTearDown(() {
        forceIosImageProviderForTest = prevIosOverride;
      });
      forceIosImageProviderForTest = true;
      final epochFile = File(p.join(temp.path, 'ios-epoch-prod.png'))
        ..writeAsBytesSync(validPng);
      final ep0Key = await imageFileProvider(epochFile).obtainKey(ImageConfiguration.empty);
      await preloadCompletedFileImage(epochFile.path);
      bumpImageAccessEpochForTest();
      final ep1Key = await imageFileProvider(epochFile).obtainKey(ImageConfiguration.empty);
      expect(ep0Key, isA<CoordinatedImageProvider>());
      expect(ep1Key, isA<CoordinatedImageProvider>());
      expect(ep0Key == ep1Key, isFalse);
      await preloadCompletedFileImage(epochFile.path);
      expect(PaintingBinding.instance.imageCache.containsKey(ep0Key), isTrue);
      expect(PaintingBinding.instance.imageCache.containsKey(ep1Key), isTrue);
      evictImageFileCache(epochFile.path);
      await Future<void>.delayed(Duration.zero);
      expect(PaintingBinding.instance.imageCache.containsKey(ep0Key), isFalse);
      expect(PaintingBinding.instance.imageCache.containsKey(ep1Key), isFalse);
      forceIosImageProviderForTest = prevIosOverride;

      Future<void> warmProvider(ImageProvider provider) async {
        final done = Completer<void>();
        final s = provider.resolve(ImageConfiguration.empty);
        final l = ImageStreamListener(
          (info, _) {
            info.dispose();
            if (!done.isCompleted) done.complete();
          },
          onError: (e, st) {
            if (!done.isCompleted) done.completeError(e, st);
          },
        );
        s.addListener(l);
        await done.future;
        s.removeListener(l);
      }

      // P2-06b: Exceeding maxTrackedImagePaths evicts dropped LRU path's cached
      // ResizeImage variant from Flutter's ImageCache so no cached variant can
      // ever outlive its tracking entry!
      final prevCap = maxTrackedImagePaths;
      addTearDown(() {
        maxTrackedImagePaths = prevCap;
        clearTrackedImageProvidersForTest();
      });
      clearTrackedImageProvidersForTest();
      maxTrackedImagePaths = 2;
      final f1 = File(p.join(temp.path, 'lru-1.png'))..writeAsBytesSync(validPng);
      final f2 = File(p.join(temp.path, 'lru-2.png'))..writeAsBytesSync(validPng);
      final f3 = File(p.join(temp.path, 'lru-3.png'))..writeAsBytesSync(validPng);
      imageFile(f1, cacheWidth: 8);
      final p1 = ResizeImage.resizeIfNeeded(8, null, FileImage(f1));
      final k1 = await p1.obtainKey(ImageConfiguration.empty);
      await warmProvider(p1);
      expect(PaintingBinding.instance.imageCache.containsKey(k1), isTrue);
      imageFile(f2, cacheWidth: 8);
      // Adding 3rd path exceeds cap=2 -> drops f1 and simultaneously evicts k1!
      imageFile(f3, cacheWidth: 8);
      await Future<void>.delayed(Duration.zero);
      expect(PaintingBinding.instance.imageCache.containsKey(k1), isFalse);
    });
  });
}

class _ConcurrentGenStorage extends Storage {
  _ConcurrentGenStorage(this.concurrentItem);
  final HistoryItem concurrentItem;
  int _getCalls = 0;

  @override
  Future<List<HistoryItem>> getHistory() async {
    _getCalls++;
    final rows = await super.getHistory();
    // Call 1 = rescue backup; Call 2 = importBackup reading initial snapshot.
    // Right after Call 2 returns the initial snapshot, simulate a concurrent
    // background generation writing a brand new item to disk!
    if (_getCalls == 2) {
      await super.mutateHistory((live) => [concurrentItem, ...live]);
    }
    return rows;
  }
}

class _PostRescueMutateBackupService extends DataBackupService {
  _PostRescueMutateBackupService(super.storage, {required this.onRescueWritten});
  final Future<void> Function(File rescueZip) onRescueWritten;

  @override
  Future<File> createBackup(
    Set<DataBackupCategory> requested, {
    bool includeAssets = true,
    bool lowMemory = false,
    String prefix = 'manual',
    bool internal = false,
  }) async {
    final file = await super.createBackup(
      requested,
      includeAssets: includeAssets,
      lowMemory: lowMemory,
      prefix: prefix,
      internal: internal,
    );
    if (prefix == 'before-import') {
      await onRescueWritten(file);
    }
    return file;
  }
}

class _ForceCorruptGetHistoryStorage extends Storage {
  @override
  Future<List<HistoryItem>> getHistory() async {
    throw CorruptHistoryException('forced root-style error');
  }
}
