import 'dart:convert';
import 'package:flutter/services.dart';
import 'online_gallery_service.dart';
import 'tags_gallery.dart' show tagsGalleryOrigin;

String _norm(String s) => s.replaceAll('_', ' ').trim().toLowerCase();

class _Index {
  final List<List<String>> rows;
  final Map<String, List<int>> order;
  final String capturedAt;
  late final byId = {for (final r in rows) 'v5_artist/${r[0]}': r};
  _Index(Map<String, dynamic> json)
      : rows = [for (final r in json['rows']) List<String>.from(r)],
        order = {
          for (final e in (json['order'] as Map).entries)
            e.key: List<int>.from(e.value)
        },
        capturedAt = json['capturedAt'] {
    final score = List.generate(rows.length, (i) => i);
    order['score'] = score;
    order['name'] = [...score]..sort((a, b) {
        final c = _norm(rows[a][1]).compareTo(_norm(rows[b][1]));
        return c == 0 ? a.compareTo(b) : c;
      });
  }
}

final _index = rootBundle
    .loadString('assets/tags/tags-gallery-v5-artists.json')
    .then((s) => _Index(jsonDecode(s)));
OnlineGalleryItem _artist(List<String> row) {
  final [slug, title, display, thumb] = row;
  final url = display.isEmpty ? '' : '$tagsGalleryOrigin$display';
  final id = 'v5_artist/$slug';
  return OnlineGalleryItem(
      source: OnlineGallerySource.tagsGallery,
      id: id,
      title: title,
      author: title,
      description: title,
      prompt: title,
      tags: OnlineGalleryTagGroups(artists: [title]),
      mediaCount: url.isEmpty ? 0 : 1,
      cover: OnlineGalleryMedia(
          id: id,
          previewUrl: thumb.isEmpty ? url : '$tagsGalleryOrigin$thumb',
          displayUrl: url,
          downloadUrl: url),
      sourceUrl: '$tagsGalleryOrigin/artist/$slug');
}

Future<OnlineGalleryPage> searchV5Artists(
    int page, int pageSize, String query, String sort) async {
  final index = await _index;
  final order = index.order[sort] ?? index.order['favs']!;
  final q = _norm(query);
  final hits = q.isEmpty
      ? order
      : order.where((i) => _norm(index.rows[i][1]).contains(q)).toList();
  final size = [12, 24, 48, 60].contains(pageSize) ? pageSize : 12;
  final offset = (page - 1) * size;
  return OnlineGalleryPage(
      source: OnlineGallerySource.tagsGallery,
      page: page,
      pageSize: size,
      total: hits.length,
      hasMore: offset + size < hits.length,
      items: [
        for (final i in hits.skip(offset).take(size)) _artist(index.rows[i])
      ]);
}

Future<OnlineGalleryDetail> detailV5Artist(String id) async {
  final index = await _index;
  final row = index.byId[id];
  if (row == null) throw const FormatException('TAGS_GALLERY_INVALID_ID');
  final item = _artist(row);
  return OnlineGalleryDetail(
      item: item,
      media: [if (item.mediaCount > 0) item.cover],
      prompt: item.prompt,
      negativePrompt: '',
      categoryPath: const ['v5_artist'],
      metadata: {
        'model': 'NAI Diffusion V5',
        'sourceUrl': item.sourceUrl,
        'capturedAt': index.capturedAt
      });
}
