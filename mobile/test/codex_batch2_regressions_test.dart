import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image/image.dart' as im;
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/screens/online_gallery_screen.dart';
import 'package:novelai_mobile/services/nai_api.dart';
import 'package:novelai_mobile/services/nai_stream.dart';
import 'package:novelai_mobile/services/novelai_account_api.dart';
import 'package:novelai_mobile/services/online_gallery_service.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/services/tags_gallery.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'accounttests/accounts_test.dart' show memoryVault;

Uint8List _tinyPng() => Uint8List.fromList(
      im.encodePng(im.Image(width: 8, height: 8)..clear(im.ColorRgb8(120, 80, 200))),
    );

Uint8List _msgpackStr(String value) {
  final bytes = utf8.encode(value);
  if (bytes.length < 32) {
    return Uint8List.fromList([0xa0 | bytes.length, ...bytes]);
  }
  return Uint8List.fromList([0xd9, bytes.length, ...bytes]);
}

Uint8List _msgpackBin(Uint8List bytes) {
  final out = BytesBuilder(copy: false);
  if (bytes.length < 256) {
    out.add([0xc4, bytes.length]);
  } else {
    final len = ByteData(2)..setUint16(0, bytes.length, Endian.big);
    out.add([0xc5, ...len.buffer.asUint8List()]);
  }
  out.add(bytes);
  return out.takeBytes();
}

Uint8List _msgpackFrame(String eventType, Uint8List imageBytes, {int? stepIndex}) {
  final body = BytesBuilder(copy: false);
  final count = stepIndex == null ? 2 : 3;
  body.addByte(0x80 | count);
  body.add(_msgpackStr('event_type'));
  body.add(_msgpackStr(eventType));
  body.add(_msgpackStr('image'));
  body.add(_msgpackBin(imageBytes));
  if (stepIndex != null) {
    body.add(_msgpackStr('step_ix'));
    body.addByte(stepIndex);
  }
  final payload = body.takeBytes();
  final header = ByteData(4)..setUint32(0, payload.length, Endian.big);
  return Uint8List.fromList([...header.buffer.asUint8List(), ...payload]);
}

class _SnapshotTestGalleryService extends OnlineGalleryService {
  final List<({OnlineGallerySource source, bool safeOnly, String query})> requests = [];

  @override
  Future<OnlineGalleryPage> search({
    required OnlineGallerySource source,
    int page = 1,
    int? pageSize,
    String query = '',
    String collectionId = '',
    bool safeOnly = true,
    List<String> categoryPath = const [],
    bool searchAll = false,
    String collectionType = '',
    String sort = 'score',
    GalleryCancelToken? cancelToken,
    bool forceFresh = false,
  }) async {
    requests.add((source: source, safeOnly: safeOnly, query: query));
    return OnlineGalleryPage(
      source: source,
      page: page,
      hasMore: false,
      total: 1,
      items: [
        OnlineGalleryItem(
          id: '${source.id}-${safeOnly ? "safe" : "all"}-$query',
          source: source,
          title: '${source.id}:${safeOnly ? "safe" : "all"}:$query',
          prompt: '1girl',
          sourceUrl: 'https://example.com/item',
          cover: const OnlineGalleryMedia(
            id: 'm1',
            previewUrl: '',
            displayUrl: '',
            downloadUrl: '',
            width: 64,
            height: 64,
          ),
        ),
      ],
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('Codex Batch 2 Mobile regressions (#14, #15, #17, #18, #19)', () {
    test('#14a: TagsGalleryClient second request never inherits first request cancellation', () async {
      final firstGate = Completer<void>();
      var calls = 0;
      const html = '''
        <html><body>
          <div>hits=1</div>
          <a aria-label="Open detail: 1girl" href="/artist/1girl">
            <img src="https://example.com/a.webp" width="64" height="64" />
          </a>
        </body></html>
      ''';
      final client = MockClient((request) async {
        calls++;
        if (calls == 1) {
          await firstGate.future;
          return http.Response(html, 200);
        }
        return http.Response(html, 200);
      });
      final tagsClient = TagsGalleryClient(client);
      final tokenA = GalleryCancelToken();
      final tokenB = GalleryCancelToken();

      final reqA = tagsClient.searchWithCancel('v5:artist', 1, 12, '', cancelToken: tokenA);
      // Cancel A and immediately start B on the same URL before A's finally clears cache.
      tokenA.cancel();
      final reqB = tagsClient.searchWithCancel('v5:artist', 1, 12, '', cancelToken: tokenB);

      await expectLater(reqA, throwsA(isA<GalleryRequestCancelledException>()));
      final pageB = await reqB;
      expect(pageB.source, OnlineGallerySource.tagsGallery);
      expect(calls, 2);
      if (!firstGate.isCompleted) firstGate.complete();
    });

    test('#14b: QuickTag catalog load does not propagate owner cancellation to concurrent caller B', () async {
      final gate = Completer<void>();
      var bootstrapCalls = 0;
      final client = MockClient((request) async {
        if (request.url.path.endsWith('source.json')) {
          bootstrapCalls++;
          if (bootstrapCalls == 1) {
            await gate.future;
          }
          return http.Response(
            jsonEncode({
              'baseUrl': 'https://assets.quicktagcloud.com/data',
              'pointer': 'current.json',
            }),
            200,
          );
        }
        if (request.url.path.endsWith('current.json')) {
          return http.Response(
            jsonEncode({
              'release': 'r1',
              'manifest': 'releases/r1/manifest.json',
            }),
            200,
          );
        }
        if (request.url.path.endsWith('manifest.json')) {
          return http.Response(jsonEncode({'files': {}}), 200);
        }
        if (request.url.path.endsWith('codexes.json')) {
          return http.Response(jsonEncode([]), 200);
        }
        if (request.url.path.endsWith('media.json')) {
          return http.Response(
            jsonEncode({
              'baseUrl': 'https://assets.quicktagcloud.com',
              'imagePrefix': 'images',
              'originalPrefix': 'originals',
            }),
            200,
          );
        }
        return http.Response('not found', 404);
      });
      final service = OnlineGalleryService(client: client);
      addTearDown(service.close);

      final tokenA = GalleryCancelToken();
      final tokenB = GalleryCancelToken();
      final reqA = service.search(
        source: OnlineGallerySource.quicktag,
        page: 1,
        cancelToken: tokenA,
      );
      final reqB = service.search(
        source: OnlineGallerySource.quicktag,
        page: 1,
        cancelToken: tokenB,
      );
      // Cancel A while B is sharing the pending catalog Future!
      tokenA.cancel();
      await expectLater(reqA, throwsA(isA<GalleryRequestCancelledException>()));
      final resultB = await reqB;
      expect(resultB.source, OnlineGallerySource.quicktag);
      expect(bootstrapCalls, 2);
      if (!gate.isCompleted) gate.complete();
    });

    testWidgets(
        '#15: unsubmitted query edit before switching sources never overwrites cached source snapshot',
        (tester) async {
      SharedPreferences.setMockInitialValues({
        'online_gallery_selected_source_v1': 'danbooru',
      });
      final service = _SnapshotTestGalleryService();
      final app = AppState(storage: Storage())..settings.language = 'zh-CN';
      addTearDown(app.dispose);

      await tester.pumpWidget(
        ChangeNotifierProvider<AppState>.value(
          value: app,
          child: MaterialApp(
            home: OnlineGalleryScreen(
              service: service,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(service.requests.length, 1);
      expect(service.requests.first.query, '');

      // Type a new query WITHOUT submitting search, then switch source to Gelbooru and back!
      final input = find.byType(TextField).first;
      await tester.enterText(input, 'unsubmitted_tag');
      await tester.pump();

      // Switch to Gelbooru via dropdown.
      await tester.tap(find.text('Danbooru').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Gelbooru').last);
      await tester.pumpAndSettle();

      // Switch back to Danbooru — cached snapshot MUST restore the committed empty query
      // paired with the cached result, NOT "unsubmitted_tag"!
      await tester.tap(find.text('Gelbooru').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Danbooru').last);
      await tester.pumpAndSettle();

      final restoredField = tester.widget<TextField>(find.byType(TextField).first);
      expect(restoredField.controller?.text, '');
    });

    test(
        '#17: NovelAiAccountApi streams official previews over /ai/generate-image-stream and never resends on mid-stream error',
        () async {
      final png = _tinyPng();
      final vault = await memoryVault(legacy: 'official-token-123');
      final paths = <String>[];

      // Case A: Successful official streaming generation with intermediate preview + final PNG.
      final streamingClient = MockClient.streaming((request, bodyStream) async {
        paths.add(request.url.path);
        final frame1 = _msgpackFrame('intermediate', png, stepIndex: 5);
        final frame2 = _msgpackFrame('final', png);
        final stream = Stream<List<int>>.fromIterable([frame1, frame2]);
        return http.StreamedResponse(
          stream,
          200,
          headers: {'content-type': 'application/x-msgpack'},
        );
      });
      final api = NovelAiAccountApi(vault, clientFactory: (_, __) => streamingClient);
      final previews = <NaiGenerationPreview>[];
      final settings = AppSettings()..streamPreviewEnabled = true;
      final params = GenerateParams(
        positivePrompt: '1girl, streaming test',
        width: 512,
        height: 512,
        steps: 10,
      );

      final (images, _) = await api.generate(
        'official-token-123',
        settings,
        params,
        GenerateExtras(),
        onPreview: previews.add,
      );
      expect(paths, ['/ai/generate-image-stream']);
      expect(previews.any((p) => !p.finalImage && p.currentStep == 6), isTrue);
      expect(images, hasLength(1));
      expect(images.first, png);

      // Case B: Mid-stream truncation throws NaiStreamException and MUST NOT fall back or resend!
      paths.clear();
      final truncatedClient = MockClient.streaming((request, bodyStream) async {
        paths.add(request.url.path);
        final frame1 = _msgpackFrame('intermediate', png, stepIndex: 3);
        final truncatedTrailer = Uint8List.fromList([0, 0, 0, 100, 1, 2, 3]);
        return http.StreamedResponse(
          Stream<List<int>>.fromIterable([frame1, truncatedTrailer]),
          200,
          headers: {'content-type': 'application/x-msgpack'},
        );
      });
      final apiFail = NovelAiAccountApi(vault, clientFactory: (_, __) => truncatedClient);
      await expectLater(
        apiFail.generate(
          'official-token-123',
          settings,
          params,
          GenerateExtras(),
          onPreview: (_) {},
        ),
        throwsA(isA<NaiStreamException>()),
      );
      expect(paths, ['/ai/generate-image-stream'],
          reason: 'Must never auto-resend or fall back after paid stream submission');

      // Case C (New Regression B): Non-2xx error body exceeding 8192 bytes on a
      // never-closing stream stops immediately at 8192 bytes without hanging!
      final neverClosing = StreamController<List<int>>();
      addTearDown(neverClosing.close);
      final hangingErrClient = MockClient.streaming((request, bodyStream) async {
        // Emit 8192 bytes immediately and never close the stream.
        neverClosing.add(List<int>.filled(8192, 0x45));
        return http.StreamedResponse(
          neverClosing.stream,
          500,
          headers: {'content-type': 'text/plain'},
        );
      });
      final apiErr = NovelAiAccountApi(vault, clientFactory: (_, __) => hangingErrClient);
      await expectLater(
        apiErr
            .generate(
              'official-token-123',
              settings,
              params,
              GenerateExtras(),
              onPreview: (_) {},
            )
            .timeout(const Duration(seconds: 3)),
        throwsA(isA<NaiHttpException>().having((e) => e.statusCode, 'statusCode', 500)),
      );
    });

    test('#18: SSE decoder scans large chunked lines in linear time and bounds cumulative multi-line data size', () async {
      final png = _tinyPng();
      final b64 = base64Encode(png);
      // Create a large single SSE JSON event with padding split into 2,000 tiny chunks.
      final padding = 'a' * (512 * 1024);
      final eventBytes = utf8.encode(
        'event: final\ndata: {"event_type":"final","image":"$b64","pad":"$padding"}\n\n',
      );
      final chunks = <List<int>>[];
      for (var i = 0; i < eventBytes.length; i += 256) {
        final end = i + 256 > eventBytes.length ? eventBytes.length : i + 256;
        chunks.add(eventBytes.sublist(i, end));
      }
      final sw = Stopwatch()..start();
      final res = await consumeNaiGenerationStream(
        Stream<List<int>>.fromIterable(chunks),
        totalSteps: 10,
        contentType: 'text/event-stream',
        onPreview: (_) {},
      );
      sw.stop();
      expect(res.images, hasLength(1));
      expect(sw.elapsedMilliseconds, lessThan(2000),
          reason: 'O(N) SSE newline scanning should finish well under 2s');

      // Multi-line data: events exceeding 32 MiB without blank line must fail with size-limit error.
      final bigLine = utf8.encode('data: ${'x' * (1024 * 1024)}\n');
      final overflowStream = Stream<List<int>>.fromIterable(
        List.generate(34, (_) => bigLine),
      );
      await expectLater(
        consumeNaiGenerationStream(
          overflowStream,
          totalSteps: 10,
          contentType: 'text/event-stream',
          onPreview: (_) {},
        ),
        throwsA(isA<NaiStreamException>().having(
          (e) => e.message,
          'message',
          contains('exceeded size limit'),
        )),
      );

      // EOF trailing data: line without trailing newline MUST enforce the cumulative size cap
      // specifically inside finish() (31 lines = ~31.0 MiB < 32 MiB before EOF, then +2 MiB at EOF!).
      final eofChunks = [
        ...List.generate(31, (_) => bigLine),
        utf8.encode('data: ${'y' * (2 * 1024 * 1024)}'), // no trailing \n -> crosses 32 MiB ONLY in finish()
      ];
      await expectLater(
        consumeNaiGenerationStream(
          Stream<List<int>>.fromIterable(eofChunks),
          totalSteps: 10,
          contentType: 'text/event-stream',
          onPreview: (_) {},
        ),
        throwsA(isA<NaiStreamException>().having(
          (e) => e.message,
          'message',
          contains('exceeded size limit'),
        )),
      );
    });

    test('P1-06: Mobile NovelAiAccountApi vibe pinning protects queued vibes across >32 intermediate encodes', () async {
      final vault = await memoryVault(legacy: 'official-token-vibe');
      var encodeCalls = 0;
      final client = MockClient((request) async {
        if (request.url.path == '/ai/encode-vibe') {
          encodeCalls++;
          return http.Response.bytes(Uint8List.fromList(List.filled(64, encodeCalls & 0xff)), 200);
        }
        return http.Response('unexpected', 404);
      });
      final api = NovelAiAccountApi(vault, clientFactory: (_, __) => client);
      final settings = AppSettings()
        ..apiBaseUrl = 'https://api.novelai.net'
        ..imageBaseUrl = 'https://image.novelai.net';
      final params = GenerateParams()
        ..model = 'nai-diffusion-4-5-full'
        ..positivePrompt = '1girl';

      VibeTransferItem vibeWithColor(int c) => VibeTransferItem(
            base64: base64Encode(im.encodePng(
                im.Image(width: 4, height: 4)..clear(im.ColorRgb8(c & 0xff, (c * 7) & 0xff, (c * 13) & 0xff)))),
            infoExtracted: 1.0,
            strength: 0.6,
          );

      final vibeX = vibeWithColor(1);
      final extrasX = GenerateExtras()..vibeImages = [vibeX];
      // Initial encode caches vibeX.
      await api.buildPayload('official-token-vibe', settings, params, 1, extrasX);
      expect(api.countCachedVibes(params.model, extrasX), 1);
      expect(encodeCalls, 1);

      // Pin vibeX for a queued tail job, then encode 36 distinct other vibes (>32 cache cap).
      api.pinCachedVibes('job-tail', params.model, extrasX);
      for (var i = 2; i <= 37; i++) {
        final other = GenerateExtras()..vibeImages = [vibeWithColor(i)];
        await api.buildPayload('official-token-vibe', settings, params, i, other);
      }
      // vibeX MUST still be cached so job-tail does NOT re-encode / double-charge!
      expect(api.countCachedVibes(params.model, extrasX), 1);
      final beforeTail = encodeCalls;
      await api.buildPayload('official-token-vibe', settings, params, 99, extrasX);
      expect(encodeCalls, beforeTail);

      // Once released, further encodes can evict vibeX normally.
      api.releasePinnedVibes(ownerId: 'job-tail');
      for (var i = 38; i <= 75; i++) {
        final other = GenerateExtras()..vibeImages = [vibeWithColor(i)];
        await api.buildPayload('official-token-vibe', settings, params, i, other);
      }
      expect(api.countCachedVibes(params.model, extrasX), 0);
    });

    test('#19: MessagePack decoder flags truncated trailing frame after a final frame', () async {
      final png = _tinyPng();
      final validFinal = _msgpackFrame('final', png);
      // Append a truncated second frame header claiming 200 bytes with only 5 bytes present.
      final truncatedTail = Uint8List.fromList([0, 0, 0, 200, 0x81, 0xa1, 0x61, 0x01, 0x02]);
      await expectLater(
        consumeNaiGenerationStream(
          Stream<List<int>>.fromIterable([validFinal, truncatedTail]),
          totalSteps: 10,
          contentType: 'application/x-msgpack',
          onPreview: (_) {},
        ),
        throwsA(isA<NaiStreamException>()),
      );
    });
  });
}
