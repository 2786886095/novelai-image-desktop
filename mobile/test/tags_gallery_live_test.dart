import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:novelai_mobile/services/online_gallery_service.dart';
import 'package:novelai_mobile/services/tags_gallery.dart';

void main() {
  test('all model/category routes support native search, tag and sample prompt',
      () async {
    for (final model in tagsModels) {
      for (final c in tagsGalleryCategories) {
        final key = model == 'v4-5' ? c : '$model:$c';
        final requests = <Uri>[];
        final service = OnlineGalleryService(client: MockClient((r) async {
          requests.add(r.url);
          return http.Response.bytes(
              utf8.encode(requests.length == 1
                  ? '<main>hits=1<a href="/en/$c/test_tag" aria-label="Open detail: test tag"><img src="/images/v45_tag.webp"></a></main>'
                  : '<img src="/brand/b.svg"><img src="/images/v45_tag.webp"><img src="/images/v5_tag.webp"><button aria-label="COPY TAG — Copy tag: test tag"></button><button aria-label="COPY — Copy tag: test tag, solo"></button><button aria-label="Copy tag: related"></button><img src="/images/related.webp" alt="another character">'),
              200);
        }));
        final p = await service.search(
            source: OnlineGallerySource.tagsGallery,
            categoryPath: [key],
            query: 'test tag');
        expect(requests.first.path, '/en/$model${c == "artist" ? "" : "/$c"}');
        expect(requests.first.queryParameters['q'], 'test tag');
        final detail = await service.detail(p.items.single);
        expect(requests.last.path, '/en/$c/test_tag');
        expect(detail.item.prompt, 'test tag');
        expect(detail.prompt, 'test tag, solo');
        expect(detail.media.length, 2);
        if (model == 'v5') {
          expect(tagsSampleModel(detail.media.first.displayUrl), 'V5');
        }
      }
    }
  });
  final dir = Platform.environment['TAGS_CAPTURE_DIR'];
  if (dir != null) {
    test(
        'reads captured upstream first/last pages and actual detail pages for every catalogue',
        () {
      final list =
          jsonDecode(File('$dir/coverage.json').readAsStringSync()) as List;
      for (final row in list) {
        final [m, c, total, n, href] = row as List;
        final key = m == 'v4-5' ? c : '$m:$c';
        final start = parseTagsGalleryPage(
            File('$dir/$m-$c.html').readAsStringSync(), key);
        expect(start.total, total);
        expect(start.items.length, n);
        final tail = parseTagsGalleryPage(
            File('$dir/$m-$c-tail.html').readAsStringSync(), key);
        expect(tail.items.length, (total - 1) % 60 + 1);
        final slug = href.split('/').last;
        final d = parseTagsGalleryDetail(
            File('$dir/detail-$c-$slug.html').readAsStringSync(), '$key/$slug');
        expect(d.item.prompt, start.items.first.title);
        expect(d.prompt, isNotEmpty);
      }
      final hits = parseTagsGalleryPage(
          File('$dir/query.html').readAsStringSync(), 'v5:character');
      expect(hits.total, 18);
      expect(hits.items.any((i) => i.id == 'v5:character/hatsune_miku'), true);
    });
  }
}
