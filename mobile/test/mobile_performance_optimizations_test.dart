import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:novelai_mobile/tags/offline_tag_store.dart';
import 'package:novelai_mobile/ui/zoomable_image.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _CountingStorage extends Storage {
  int setParamsCalls = 0;
  GenerateParams? lastSavedParams;

  @override
  Future<void> setParams(GenerateParams p) async {
    setParamsCalls++;
    lastSavedParams = p;
  }
}

HistoryItem _historyItem(String id, {String? groupId}) => HistoryItem(
      id: id,
      filePath: '/nonexistent/path/$id.png',
      date: '2026-12-18',
      createdAt: '2026-12-18T00:00:00Z',
      seed: 1,
      model: 'nai-diffusion-4-5-full',
      width: 832,
      height: 1216,
      prompt: '1girl',
      groupId: groupId,
      params: const {},
    );

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test(
      'AppState.generationPreviewHistory caches result without blocking on nonexistent file paths and invalidates on group/history updates',
      () {
    final app = AppState(storage: _CountingStorage());
    addTearDown(app.dispose);

    app.history = [
      _historyItem('a', groupId: 'g1'),
      _historyItem('b', groupId: 'g2'),
      _historyItem('c', groupId: 'g1'),
    ];

    final first = app.generationPreviewHistory;
    final second = app.generationPreviewHistory;
    expect(identical(first, second), isTrue);
    expect(first.map((e) => e.id).toList(), ['a', 'b', 'c']);

    app.selectedGroupId = 'g1';
    final grouped = app.generationPreviewHistory;
    expect(identical(first, grouped), isFalse);
    expect(grouped.map((e) => e.id).toList(), ['a', 'c']);

    // Mutating history in place (e.g. legacy callers or tests) also invalidates cache.
    app.history.insert(0, _historyItem('d', groupId: 'g1'));
    final updated = app.generationPreviewHistory;
    expect(updated.map((e) => e.id).toList(), ['d', 'a', 'c']);
  });

  test(
      'AppState.setParamTransient notifies immediately while debouncing disk persistence and flushes on demand',
      () async {
    final storage = _CountingStorage();
    final app = AppState(storage: storage);
    addTearDown(app.dispose);

    var notifications = 0;
    app.addListener(() => notifications++);

    app.setParamTransient((p) => p.steps = 20);
    app.setParamTransient((p) => p.steps = 24);
    app.setParamTransient((p) => p.steps = 28);

    expect(app.params.steps, 28);
    expect(notifications, 3);
    // Debounced: no synchronous disk write on every drag tick.
    expect(storage.setParamsCalls, 0);

    // Explicit flush (called on Slider.onChangeEnd) persists once with latest value.
    app.flushParamPersistence();
    await Future<void>.delayed(Duration.zero);
    expect(storage.setParamsCalls, 1);
    expect(storage.lastSavedParams?.steps, 28);

    // Subsequent transient change auto-flushes after debounce window.
    app.setParamTransient((p) => p.steps = 32);
    expect(storage.setParamsCalls, 1);
    await Future<void>.delayed(const Duration(milliseconds: 320));
    expect(storage.setParamsCalls, 2);
    expect(storage.lastSavedParams?.steps, 32);
  });

  testWidgets(
      'ZoomableImage with galleryCount + galleryBuilder only builds active index lazily',
      (tester) async {
    final app = AppState(storage: _CountingStorage());
    addTearDown(app.dispose);
    final builtIndices = <int>[];

    await tester.pumpWidget(
      ChangeNotifierProvider<AppState>.value(
        value: app,
        child: MaterialApp(
          home: Scaffold(
            body: SizedBox(
              width: 320,
              height: 360,
              child: ZoomableImage(
                image: const Text('fallback'),
                galleryCount: 500,
                initialIndex: 10,
                galleryBuilder: (_, index) {
                  builtIndices.add(index);
                  return Text('lazy-item-$index');
                },
              ),
            ),
          ),
        ),
      ),
    );

    expect(find.text('lazy-item-10'), findsOneWidget);
    expect(builtIndices, [10]);

    await tester.tap(find.byKey(const ValueKey('preview-next')));
    await tester.pump();
    expect(find.text('lazy-item-11'), findsOneWidget);
    expect(builtIndices, [10, 11]);
  });

  testWidgets(
      'showGalleryImagePreview with imageCount + imageBuilder only builds active item lazily',
      (tester) async {
    final app = AppState(storage: _CountingStorage());
    addTearDown(app.dispose);
    final builtIndices = <int>[];

    await tester.pumpWidget(
      ChangeNotifierProvider<AppState>.value(
        value: app,
        child: MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => showGalleryImagePreview(
                  context,
                  imageCount: 1000,
                  initialIndex: 42,
                  imageBuilder: (_, index) {
                    builtIndices.add(index);
                    return Text('fullscreen-item-$index');
                  },
                ),
                child: const Text('open-preview'),
              ),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('open-preview'));
    await tester.pumpAndSettle();

    expect(find.text('fullscreen-item-42'), findsOneWidget);
    expect(builtIndices, [42]);
  });

  test('OfflineTagStore.parseTagCsv precomputes normalizedTag and preserves const constructor',
      () {
    const manual = OfflineTagHit(
      tag: 'Blue_Eyes',
      chinese: ['蓝眼'],
      postCount: 100,
      category: 0,
    );
    expect(manual.normalizedTag, 'blue eyes');

    final parsed = parseTagCsv(
      'name,cn_name,alias,post_count,category\n'
      'long_hair,"长发,长头发",,500000,0\n'
      'blue_eyes,"蓝眼",,400000,0\n'
      'artist_alpha,"画师A",,12000,1\n',
    );
    expect(parsed.length, 3);
    expect(parsed.first.tag, 'long_hair');
    expect(parsed.first.normalizedTag, 'long hair');
    expect(parsed[1].normalizedTag, 'blue eyes');
    expect(parsed[2].category, 1);
  });
}
