import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:novelai_mobile/services/online_gallery_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test('V5 index works offline and legacy artists keep the original route',
      () async {
    final requests = <Uri>[];
    final service = OnlineGalleryService(client: MockClient((r) async {
      requests.add(r.url);
      return http.Response('blocked', 403);
    }));
    const source = OnlineGallerySource.tagsGallery;
    final ids = <String>{};
    for (var i = 1; i <= 70; i++) {
      final p = await service.search(source: source, page: i, pageSize: 60);
      expect(p.total, 4183);
      expect(p.hasMore, i < 70);
      if (i == 1) expect(p.items.first.title, 'bee (deadflow)');
      ids.addAll(p.items.map((v) => v.id));
    }
    expect(ids.length, 4183);
    for (final (sort, first) in [
      ('score', 'bartolomeobari'),
      ('count', 'ebifurya')
    ]) {
      expect(
          (await service.search(source: source, sort: sort)).items.first.title,
          first);
    }
    for (final (query, images) in [
      ('bee_(deadflow)', 1),
      ('twistedscarlett60', 0)
    ]) {
      final p = await service.search(source: source, query: query);
      final d = await service.detail(p.items.first);
      expect(d.prompt, query.replaceAll('_', ' '));
      expect(d.media.length, images);
      expect(d.categoryPath, ['v5_artist']);
    }
    expect(requests, isEmpty);
    await expectLater(service.search(source: source, categoryPath: ['artist']),
        throwsA(anything));
    expect(requests.single.path, '/en/v4-5');
  });
}
