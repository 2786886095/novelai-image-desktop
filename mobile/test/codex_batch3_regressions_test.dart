import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image/image.dart' as im;
import 'package:novelai_mobile/images/image_processing.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/aitag_service.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/services/unified_storage.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';

Uint8List _makeSolidPng(int width, int height, int r, int g, int b) {
  final img = im.Image(width: width, height: height, numChannels: 4)
    ..clear(im.ColorRgba8(r, g, b, 255));
  return Uint8List.fromList(im.encodePng(img));
}

Uint8List _makeMaskPng(int width, int height) {
  final mask = im.Image(width: width, height: height, numChannels: 4)
    ..clear(im.ColorRgba8(0, 0, 0, 255));
  for (var y = height ~/ 4; y < (height * 3) ~/ 4; y++) {
    for (var x = width ~/ 4; x < (width * 3) ~/ 4; x++) {
      mask.setPixelRgba(x, y, 255, 255, 255, 255);
    }
  }
  return Uint8List.fromList(im.encodePng(mask));
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('Codex Batch 3 Mobile regressions (#16, #20, #21, #31, #32)', () {
    test(
        '#16: AitagService.workPriority promotes an already-queued workId to the front of _workQueue',
        () async {
      final gates = <int, Completer<void>>{};
      final startedOrder = <int>[];
      final client = MockClient((request) async {
        final id = int.parse(request.url.pathSegments.last);
        startedOrder.add(id);
        final gate = gates[id];
        if (gate != null) await gate.future;
        return http.Response(
          jsonEncode({
            'work': {'id': id, 'title': 'Work $id'},
            'images': [],
          }),
          200,
        );
      });

      final service = AitagService(client: client);
      addTearDown(service.close);

      // Hold the first 6 active slots so works 7..12 are waiting in _workQueue.
      for (var id = 1; id <= 6; id++) {
        gates[id] = Completer<void>();
      }
      final futures = <Future<AitagWorkDetail>>[];
      for (var id = 1; id <= 12; id++) {
        futures.add(service.work(id));
      }
      await Future<void>.delayed(Duration.zero);
      expect(startedOrder, [1, 2, 3, 4, 5, 6]);

      // User taps card #12 while it is sitting at the very back of _workQueue!
      final priorityFuture = service.workPriority(12);
      expect(identical(priorityFuture, futures[11]), isTrue);

      // Free slot #1 — work #12 MUST be dispatched 7th, BEFORE works 7..11!
      gates[1]!.complete();
      await priorityFuture;
      expect(startedOrder[6], 12,
          reason: 'workPriority(12) must promote already-queued work 12 to the front');

      for (var id = 2; id <= 6; id++) {
        gates[id]!.complete();
      }
      await Future.wait(futures);

      // Completing >200 other works must NEVER evict an in-flight queued work from _pendingDetails!
      gates[900] = Completer<void>();
      final slowInFlight = service.work(900);
      await Future<void>.delayed(Duration.zero);
      for (var id = 1000; id < 1210; id++) {
        await service.work(id);
      }
      expect(identical(service.workPriority(900), slowInFlight), isTrue);
      gates[900]!.complete();
      await slowInFlight;

      // P2-04: clearDetailCache() bumps cache generation so pre-clear in-flight
      // work requests are neither reused nor allowed to repopulate _detailCache.
      final oldGate = Completer<void>();
      gates[501] = oldGate;
      final stale501 = service.work(501);
      await Future<void>.delayed(Duration.zero);
      service.clearDetailCache();
      gates.remove(501);
      final fresh501 = service.work(501);
      expect(identical(stale501, fresh501), isFalse);
      await fresh501;
      oldGate.complete();
      await stale501;
      expect(identical(service.work(501), fresh501), isTrue);
    });

    test(
        '#31: isolate-backed resizeImageToSizeAsync, prepareInpaintAssetsAsync, and compositeInpaintResultAsync match sync output',
        () async {
      final source = _makeSolidPng(128, 128, 60, 120, 180);
      final mask = _makeMaskPng(128, 128);
      final generated = _makeSolidPng(128, 128, 220, 40, 80);

      final syncResized = resizeImageToSize(source, 64, 64);
      final asyncResized = await resizeImageToSizeAsync(source, 64, 64);
      expect(asyncResized, syncResized);
      expect(decodeImageDimensions(asyncResized), (64, 64));

      final syncPrepared = prepareInpaintAssets(source, mask,
          targetWidth: 128, targetHeight: 128);
      final asyncPrepared = await prepareInpaintAssetsAsync(source, mask,
          targetWidth: 128, targetHeight: 128);
      expect(asyncPrepared.width, syncPrepared.width);
      expect(asyncPrepared.height, syncPrepared.height);
      expect(asyncPrepared.imageBytes, syncPrepared.imageBytes);
      expect(asyncPrepared.maskBytes, syncPrepared.maskBytes);
      expect(asyncPrepared.blendAlpha, syncPrepared.blendAlpha);

      final syncComposited = compositeInpaintResult(generated, syncPrepared);
      final asyncComposited =
          await compositeInpaintResultAsync(generated, asyncPrepared);
      expect(asyncComposited, syncComposited);

      final syncDirector = prepareDirectorImage(source, maxPixels: 64 * 64);
      final asyncDirector =
          await prepareDirectorImageAsync(source, maxPixels: 64 * 64);
      expect(asyncDirector.width, syncDirector.width);
      expect(asyncDirector.height, syncDirector.height);
      expect(asyncDirector.originalWidth, syncDirector.originalWidth);
      expect(asyncDirector.originalHeight, syncDirector.originalHeight);
      expect(asyncDirector.resized, syncDirector.resized);
      expect(asyncDirector.bytes, syncDirector.bytes);

      final syncRef = prepareDirectorReferenceImage(source, v5: true);
      final asyncRef = await prepareDirectorReferenceImageAsync(source, v5: true);
      expect(asyncRef, syncRef);

      // Header-only PNG dimension probe works even on a 24-byte header slice without pixel data!
      final pngHeaderOnly = Uint8List.sublistView(source, 0, 24);
      expect(decodeImageDimensions(pngHeaderOnly), (128, 128));

      // P2-07: JPEG with EXIF Orientation 6 (90° CW) swaps SOF 160x80 -> display 80x160,
      // matching full im.decodeImage behavior without decoding pixels!
      final landscape = im.Image(width: 160, height: 80)
        ..clear(im.ColorRgb8(40, 120, 200));
      landscape.exif.imageIfd.orientation = 6;
      final jpegWithExif6 = Uint8List.fromList(im.encodeJpg(landscape));
      final fullDecoded = im.decodeImage(jpegWithExif6)!;
      expect(decodeImageDimensions(jpegWithExif6), (fullDecoded.width, fullDecoded.height));
      expect(decodeImageDimensions(jpegWithExif6), (80, 160));
    });

    test(
        '#32: UnifiedPreferences.getStringAsync reads UnifiedStorage and private_kv asynchronously without readAsStringSync, and Storage.getHistory decodes large payloads off-thread',
        () async {
      final temp = await Directory.systemTemp.createTemp('codex-batch3-async-');
      final unified = Directory(p.join(temp.path, 'unified'));
      final privateKv = Directory(p.join(temp.path, 'private_kv'));
      addTearDown(() async {
        UnifiedStorage.active = null;
        UnifiedStorage.privateKvDir = null;
        if (await temp.exists()) await temp.delete(recursive: true);
      });
      await Directory(p.join(unified.path, 'data')).create(recursive: true);
      await privateKv.create(recursive: true);
      await File(p.join(unified.path, 'storage-manifest.json'))
          .writeAsString(jsonEncode({'format': 1, 'files': []}));

      // 1. UnifiedStorage file-backed large history (>64 KiB) read asynchronously + decoded in isolate.
      final bigRows = List.generate(
        400,
        (i) => HistoryItem(
          id: 'async-$i',
          filePath: '/tmp/async-$i.png',
          date: '2026-12-18',
          createdAt: '2026-12-18T12:00:00Z',
          seed: i,
          model: 'nai-diffusion-5-full',
          width: 512,
          height: 512,
          prompt: 'prompt payload ${'x' * 220} #$i',
        ).toJson(),
      );
      final encoded = jsonEncode(bigRows);
      expect(encoded.length, greaterThan(64 * 1024));
      final historyFile = File(
        p.join(unified.path, UnifiedStorage.dataKeys['history_index_v2']!),
      );
      await historyFile.parent.create(recursive: true);
      await historyFile.writeAsString(encoded);
      SharedPreferences.setMockInitialValues({});
      UnifiedStorage.active = unified;
      UnifiedStorage.privateKvDir = privateKv;

      final prefs = await UnifiedStorage.preferences();
      expect(await prefs.getStringAsync('history_index_v2'), encoded);
      final loaded = await Storage().getHistory();
      expect(loaded.length, 400);
      expect(loaded.first.id, 'async-0');
      expect(loaded.last.id, 'async-399');

      // 2. Spilled private_kv file missing throws FileSystemException in getStringAsync too.
      UnifiedStorage.active = null;
      final missingId = UnifiedStorage.privateKvId('history_index_v2');
      SharedPreferences.setMockInitialValues({
        'history_index_v2': '${UnifiedStorage.privateKvPrefix}$missingId',
      });
      final prefs2 = await UnifiedStorage.preferences();
      await expectLater(
        prefs2.getStringAsync('history_index_v2'),
        throwsA(isA<FileSystemException>()),
      );

      // 3. P2-08: UTF-8 + JSON-escape byte estimator selects isolate encoding for
      // CJK Chinese (~3 bytes/char), Emoji surrogate pairs (4 bytes/emoji),
      // heavily escaped control chars (\u0001 = 6 bytes), and combined medium fields,
      // while keeping small settings inline — AND in-place mutations NEVER pollute snapshots!
      SharedPreferences.setMockInitialValues({});
      UnifiedStorage.active = null;
      UnifiedStorage.privateKvDir = null;
      final storage = Storage();
      settingsIsolateEncodeCountForTest = 0;

      // Small settings stay inline (0 isolate encodes).
      await storage.setSettings(AppSettings()..savedStylePrompt = 'small');
      expect(settingsIsolateEncodeCountForTest, 0);

      // 23,000 CJK chars (length=23,000 < 64 KiB, UTF-8=69,000 bytes > 64 KiB) -> MUST use isolate!
      final cjkPrompt = '画' * 23000;
      expect(cjkPrompt.length, lessThan(64 * 1024));
      expect(utf8.encode(cjkPrompt).length, greaterThan(64 * 1024));
      await storage.setSettings(AppSettings()..savedStylePrompt = cjkPrompt);
      expect(settingsIsolateEncodeCountForTest, 1);
      expect((await storage.getSettings()).savedStylePrompt, cjkPrompt);

      // Emoji surrogate pairs (17,000 emojis -> 34,000 UTF-16 units, 68,000 UTF-8 bytes) -> MUST use isolate!
      final emojiPrompt = '😀' * 17000;
      expect(emojiPrompt.length, lessThan(64 * 1024));
      await storage.setSettings(AppSettings()..savedStylePrompt = emojiPrompt);
      expect(settingsIsolateEncodeCountForTest, 2);

      // Heavily escaped ASCII control chars (11,500 * \u0001 -> 69,000 JSON bytes) -> MUST use isolate!
      final escapedPrompt = '\x01' * 11500;
      expect(escapedPrompt.length, lessThan(64 * 1024));
      await storage.setSettings(AppSettings()..savedStylePrompt = escapedPrompt);
      expect(settingsIsolateEncodeCountForTest, 3);

      // Multiple medium fields summing > 64 KiB -> MUST use isolate!
      final multiSettings = AppSettings()
        ..savedStylePrompt = 'a' * 35000
        ..savedNegativePrompt = 'b' * 35000;
      await storage.setSettings(multiSettings);
      expect(settingsIsolateEncodeCountForTest, 4);

      // Lone high surrogate (11,500 * \uD800 -> ~69,000 JSON bytes) -> MUST use isolate!
      final loneHigh = String.fromCharCodes(List.filled(11500, 0xD800));
      await storage.setSettings(AppSettings()..savedStylePrompt = loneHigh);
      expect(settingsIsolateEncodeCountForTest, 5);

      // Lone low surrogate (11,500 * \uDC00 -> ~69,000 JSON bytes) -> MUST use isolate!
      final loneLow = String.fromCharCodes(List.filled(11500, 0xDC00));
      await storage.setSettings(AppSettings()..savedStylePrompt = loneLow);
      expect(settingsIsolateEncodeCountForTest, 6);

      // Huge Map keys (CJK + lone surrogates) -> MUST also select isolate!
      expect(shouldEncodeSettingsInIsolate({'画' * 23000: 1}), isTrue);
      expect(shouldEncodeSettingsInIsolate({loneHigh: 1}), isTrue);
      expect(shouldEncodeSettingsInIsolate({loneLow: 1}), isTrue);

      // Queue a write where the first write holds a snapshot of settings,
      // then mutate nested maps/lists in place synchronously before save 1 runs.
      final mutableSettings = AppSettings()
        ..savedAgentModels = [
          {
            'id': 'model-v1',
            'providerKey': 'openai|https://api.example.com',
            'reasoningEffort': 'low',
          }
        ]
        ..stylePromptPresetGroups = ['GroupA']
        ..openAIEdit = {'model': 'edit-v1'};
      final save1 = storage.setSettings(mutableSettings);
      // Mutate in place immediately while save1 is queued/running!
      mutableSettings.savedAgentModels.first['reasoningEffort'] = 'high';
      mutableSettings.savedAgentModels.add({
        'id': 'model-v2',
        'providerKey': 'openai|https://api.example.com',
        'reasoningEffort': 'medium',
      });
      mutableSettings.stylePromptPresetGroups.add('MutatedGroup');
      mutableSettings.openAIEdit['model'] = 'mutated-edit';
      await save1;
      final afterSave1 = await storage.getSettings();
      expect(afterSave1.savedAgentModels.length, 1);
      expect(afterSave1.savedAgentModels.first['id'], 'model-v1');
      expect(afterSave1.savedAgentModels.first['reasoningEffort'], 'low');
      expect(afterSave1.stylePromptPresetGroups, ['Default', 'GroupA']);
      expect(afterSave1.stylePromptPresetGroups, isNot(contains('MutatedGroup')));
      expect(afterSave1.openAIEdit['model'], 'edit-v1');
    });

    test('#20 & #21: tag search debounce bumps revision immediately and agent_screen dialogs use showManagedDialog', () {
      final generateSrc = File(p.join(Directory.current.path, 'lib', 'screens', 'generate_screen.dart')).readAsStringSync();
      expect(generateSrc, contains('final revision = ++_searchRevision;'));
      expect(generateSrc, contains('if (mounted && revision == _searchRevision)'));
      expect(generateSrc, contains('unawaited(_search(value, revision: revision));'));

      final agentSrc = File(p.join(Directory.current.path, 'lib', 'screens', 'agent_screen.dart')).readAsStringSync();
      // Every edited text-controller dialog uses showManagedDialog; none of the
      // migrated dialogs synchronously dispose text controllers after showDialog.
      expect(agentSrc, isNot(contains('field.dispose();')));
      expect(agentSrc, isNot(contains('comment.dispose();')));
      expect(agentSrc, isNot(contains('negative.dispose();')));
      expect(agentSrc, isNot(contains('description.dispose();')));

      final settingsSrc = File(p.join(Directory.current.path, 'lib', 'screens', 'settings_screen.dart')).readAsStringSync();
      expect(settingsSrc, isNot(contains('negative.dispose();')));
      expect(settingsSrc, contains('disposables: [name, prefix, suffix, negative]'));

      final storageSrc = File(p.join(Directory.current.path, 'lib', 'services', 'storage.dart')).readAsStringSync();
      expect(RegExp(r'\.getString\(').hasMatch(storageSrc), isFalse);
    });
  });
}
