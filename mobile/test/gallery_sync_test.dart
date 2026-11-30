import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:novelai_mobile/services/online_gallery_service.dart';

void main() {
  test(
      'QuickTag rechecks the release after 30 minutes and reads the new book and detail',
      () async {
    var now = DateTime.utc(2026, 11, 30);
    var version = 'r-a', pointers = 0, books = 0;
    final service = OnlineGalleryService(
        clock: () => now,
        client: MockClient((r) async {
          final leaf = r.url.pathSegments.last;
          Object obj;
          if (leaf == 'data-source.json') {
            obj = {
              'baseUrl': 'https://assets.quicktagcloud.com/data',
              'pointer': 'current.json'
            };
          } else if (leaf == 'current.json') {
            pointers++;
            obj = {
              'release': version,
              'manifest': 'releases/$version/manifest.json'
            };
          } else if (leaf == 'codexes.json') {
            obj = [
              {'id': 'book', 'title': 'Book', 'entryCount': 1}
            ];
          } else if (leaf == 'manifest.json' || leaf == 'media.json') {
            obj = {};
          } else {
            books++;
            obj = {
              'entries': [
                {
                  'id': 'entry',
                  'tags':
                      r.url.pathSegments.contains('r-a') ? 'first' : 'updated'
                }
              ]
            };
          }
          return http.Response(jsonEncode(obj), 200);
        }));
    addTearDown(service.close);
    Future<OnlineGalleryItem> first() async => (await service.search(
            source: OnlineGallerySource.quicktag,
            collectionId: 'book',
            safeOnly: false))
        .items
        .single;
    final old = await first();
    expect((await service.detail(old)).prompt, 'first');
    version = 'r-b';
    now = now.add(const Duration(minutes: 29));
    expect((await first()).prompt, 'first');
    now = now.add(const Duration(minutes: 2));
    expect((await Future.wait([first(), first()])).first.prompt, 'updated');
    expect((await service.detail(old)).prompt, 'updated');
    expect(pointers, 2);
    expect(books, greaterThanOrEqualTo(2));
  });
  test(
      'a transient detail error can be retried without clearing unrelated galleries',
      () async {
    var calls = 0;
    final s = OnlineGalleryService(
        client: MockClient((r) async => http.Response(
            calls++ == 0
                ? 'unavailable'
                : jsonEncode({'id': 7, 'tag_string': 'current'}),
            calls == 1 ? 403 : 200)));
    addTearDown(s.close);
    const item = OnlineGalleryItem(
        source: OnlineGallerySource.danbooru,
        id: '7',
        cover: OnlineGalleryMedia(
            id: '7', previewUrl: '', displayUrl: '', downloadUrl: ''),
        sourceUrl: '');
    await expectLater(s.detail(item), throwsA(anything));
    expect((await s.detail(item)).item.id, '7');
    expect(calls, 2);
  });
}
