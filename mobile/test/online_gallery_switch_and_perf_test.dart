import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:novelai_mobile/screens/online_gallery_screen.dart';
import 'package:novelai_mobile/services/aitag_service.dart';
import 'package:novelai_mobile/services/online_gallery_service.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:novelai_mobile/ui/studio_dropdown.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FastAitagService extends AitagService {
  int searchCalls = 0;

  @override
  Future<void> loadConfig() async {
    availableYears = const [2026];
    availableMonths = const ['2026-12'];
  }

  @override
  Future<AitagSearchResult> search({
    int page = 1,
    String query = '',
    String prompt = '',
    String sort = 'new',
    String? timeRange,
  }) async {
    searchCalls++;
    return AitagSearchResult(
      page: page,
      total: 1,
      items: const [
        AitagWork(
          id: 101,
          userId: 'creator',
          title: 'Fast AITag Work',
          caption: 'prompt',
          tags: ['1girl'],
          createDate: '2026-12-18',
          aiType: 'NAI',
          totalView: 12,
          totalBookmarks: 3,
          imageCount: 1,
        ),
      ],
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('GalleryCancelToken cancels hanging OnlineGalleryService search immediately',
      () async {
    final token = GalleryCancelToken();
    final never = Completer<http.Response>();
    final service = OnlineGalleryService(
      requestTimeout: const Duration(seconds: 30),
      client: MockClient((_) => never.future),
    );
    addTearDown(service.close);

    final pending = service.search(
      source: OnlineGallerySource.danbooru,
      cancelToken: token,
    );
    token.cancel();

    await expectLater(
      pending,
      throwsA(isA<GalleryRequestCancelledException>()),
    );
  });

  testWidgets(
      'source selector stays unlocked while Danbooru hangs, switches immediately, ignores stale response, and remembers choice',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final danbooruCompleter = Completer<http.Response>();
    final requests = <Uri>[];
    final service = OnlineGalleryService(
      requestTimeout: const Duration(seconds: 30),
      client: MockClient((request) async {
        requests.add(request.url);
        if (request.url.host.contains('danbooru.donmai.us')) {
          return danbooruCompleter.future;
        }
        if (request.url.host.contains('gelbooru.com')) {
          return http.Response(
            jsonEncode({
              '@attributes': {'count': 1},
              'post': [
                {
                  'id': 777,
                  'tags': '1girl solo',
                  'rating': 'general',
                  'score': 9,
                  'width': 512,
                  'height': 512,
                  'preview_url': 'https://img.example/preview.jpg',
                  'sample_url': 'https://img.example/sample.jpg',
                  'file_url': 'https://img.example/file.png',
                }
              ],
            }),
            200,
          );
        }
        return http.Response('[]', 200);
      }),
    );

    final state = AppState()..settings.language = 'zh-CN';
    addTearDown(state.dispose);

    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: state,
        child: MaterialApp(
          home: OnlineGalleryScreen(service: service),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    // Danbooru is actively loading and hanging.
    expect(requests.any((u) => u.host == 'danbooru.donmai.us'), isTrue);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    // Source dropdown MUST remain enabled while loading.
    final dropdown = tester.widget<StudioDropdownButton<OnlineGallerySource>>(
      find.byType(StudioDropdownButton<OnlineGallerySource>),
    );
    expect(dropdown.onChanged, isNotNull);

    // Quick-switch chips are also visible during loading.
    expect(find.byKey(const ValueKey('gallery-quick-switch-aitag')),
        findsOneWidget);

    // Switch via the dropdown directly to Gelbooru while Danbooru is still stuck.
    await tester.tap(find.byType(StudioDropdownButton<OnlineGallerySource>));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(find.text('Gelbooru').last);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.text('#777'), findsOneWidget);

    // Late failure from the superseded Danbooru request must NOT overwrite Gelbooru.
    danbooruCompleter.complete(http.Response('Server Error', 503));
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.text('#777'), findsOneWidget);

    // Preference was persisted so reopening skips Danbooru.
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('online_gallery_selected_source'), 'gelbooru');

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets('restores saved source on open without requesting Danbooru',
      (tester) async {
    SharedPreferences.setMockInitialValues(
        {'online_gallery_selected_source': 'gelbooru'});
    final hosts = <String>[];
    final service = OnlineGalleryService(
      client: MockClient((request) async {
        hosts.add(request.url.host);
        return http.Response(
          jsonEncode({
            '@attributes': {'count': 1},
            'post': [
              {
                'id': 888,
                'tags': 'scenery',
                'rating': 'general',
                'score': 5,
                'width': 512,
                'height': 512,
                'preview_url': 'https://img.example/888.jpg',
                'sample_url': 'https://img.example/888.jpg',
                'file_url': 'https://img.example/888.png',
              }
            ],
          }),
          200,
        );
      }),
    );

    final state = AppState()..settings.language = 'zh-CN';
    addTearDown(state.dispose);

    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: state,
        child: MaterialApp(
          home: OnlineGalleryScreen(service: service),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(hosts, isNotEmpty);
    expect(hosts.every((h) => h == 'gelbooru.com'), isTrue);
    expect(find.text('#888'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets('switching from hanging Danbooru to AI TAG resets loading cleanly',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    final danbooruCompleter = Completer<http.Response>();
    final service = OnlineGalleryService(
      client: MockClient((_) => danbooruCompleter.future),
    );
    final aitag = _FastAitagService();
    final state = AppState()..settings.language = 'zh-CN';
    addTearDown(state.dispose);

    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: state,
        child: MaterialApp(
          home: OnlineGalleryScreen(
            service: service,
            initialSource: OnlineGallerySource.danbooru,
            aitagService: aitag,
          ),
        ),
      ),
    );
    await tester.pump();
    // Trigger hanging Danbooru search explicitly.
    await tester.tap(find.text('搜索'));
    await tester.pump();
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    // Tap quick-switch chip to AI TAG while Danbooru is stuck.
    await tester.tap(find.byKey(const ValueKey('gallery-quick-switch-aitag')));
    await tester.pumpAndSettle();

    expect(find.text('Fast AITag Work'), findsOneWidget);
    expect(aitag.searchCalls, 1);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  test('AitagService bounds concurrent work detail fetches and prioritizes direct opens',
      () async {
    var active = 0;
    var peak = 0;
    final gates = <int, Completer<void>>{};
    final order = <int>[];

    final service = AitagService(
      client: MockClient((request) async {
        final id = int.parse(request.url.pathSegments.last);
        order.add(id);
        active++;
        if (active > peak) peak = active;
        final gate = gates.putIfAbsent(id, () => Completer<void>());
        await gate.future;
        active--;
        return http.Response(
          jsonEncode({
            'work': {'id': id, 'title': 'Work $id'},
            'images': [],
          }),
          200,
        );
      }),
    );
    addTearDown(service.close);

    final futures = <Future<AitagWorkDetail>>[
      for (var id = 1; id <= 12; id++) service.work(id),
    ];
    // Queue a priority work open behind the active 6 slots.
    final priorityFuture = service.workPriority(99);

    await Future<void>.delayed(Duration.zero);
    expect(peak, 6);
    expect(active, 6);

    // Release one active slot; priority work #99 must jump ahead of queued #7..#12.
    gates[1]!.complete();
    await Future<void>.delayed(Duration.zero);
    expect(order[6], 99);

    for (final gate in gates.values) {
      if (!gate.isCompleted) gate.complete();
    }
    // Release any newly created gates until all finish.
    while (true) {
      await Future<void>.delayed(Duration.zero);
      final pending = gates.values.where((g) => !g.isCompleted).toList();
      if (pending.isEmpty) break;
      for (final gate in pending) {
        gate.complete();
      }
    }

    await Future.wait([...futures, priorityFuture]);
    expect(peak, 6);
  });

  test('AitagImageCache deduplicates concurrent downloads and validates cached header cleanly',
      () async {
    final tempDir = await Directory.systemTemp.createTemp('aitag-cache-test-');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
            const MethodChannel('plugins.flutter.io/path_provider'),
            (_) async => tempDir.path);
    addTearDown(() async {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(
              const MethodChannel('plugins.flutter.io/path_provider'), null);
      if (tempDir.existsSync()) tempDir.deleteSync(recursive: true);
    });

    final webpBytes = <int>[
      0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00,
      0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
    ];
    var downloads = 0;
    final client = MockClient((request) async {
      downloads++;
      await Future<void>.delayed(const Duration(milliseconds: 20));
      return http.Response.bytes(
        webpBytes,
        200,
        headers: const {'content-type': 'image/webp'},
      );
    });
    addTearDown(client.close);

    const url = 'https://cdn.example/dedup-image.webp';
    final results = await Future.wait([
      AitagImageCache.get(url, client),
      AitagImageCache.get(url, client),
      AitagImageCache.get(url, client),
    ]);

    expect(downloads, 1);
    expect(results[0].path, results[1].path);
    expect(results[1].path, results[2].path);
    expect(results[0].existsSync(), isTrue);

    // Subsequent hit uses cached file without downloading again.
    final cached = await AitagImageCache.get(url, client);
    expect(cached.path, results[0].path);
    expect(downloads, 1);
  });
}
