import 'dart:convert';
import 'package:http/http.dart' as http;
import 'online_gallery_service.dart';

const tagsGalleryOrigin = 'https://tags.gallery';
const tagsGalleryCategories = [
  'artist',
  'character',
  'copyright',
  'fashion_style',
  'face',
  'face_parts',
  'hair',
  'accessories',
  'composition'
];
List<String> tagsGalleryLabels(String language) =>
    const {
      'zh-CN': ['画师', '角色', '作品', '服装风格', '面容', '五官', '发型', '配饰', '构图'],
      'zh-TW': ['畫師', '角色', '作品', '服裝風格', '面容', '五官', '髮型', '配飾', '構圖'],
      'en-US': [
        'Artists',
        'Characters',
        'Series',
        'Fashion',
        'Faces',
        'Facial features',
        'Hair',
        'Accessories',
        'Composition'
      ],
      'ja-JP': ['絵師', 'キャラ', '作品', '服', '顔', '顔パーツ', '髪', '小物', '構図'],
      'ko-KR': ['작가', '캐릭터', '작품', '패션', '얼굴', '얼굴 특징', '머리', '액세서리', '구도']
    }[language] ??
    tagsGalleryLabels('en-US');
String tagsGalleryCategory(String value) {
  if (value.isEmpty) return 'artist';
  if (!tagsGalleryCategories.contains(value)) {
    throw const FormatException('TAGS_GALLERY_INVALID_CATEGORY');
  }
  return value;
}

String tagsOfflineLabel(String language) =>
    const {
      'zh-CN': '离线索引',
      'zh-TW': '離線索引',
      'ja-JP': 'オフライン',
      'ko-KR': '오프라인'
    }[language] ??
    'Offline';
const tagsModels = ['v5', 'v4-5', 'illust'];
const tagsModelLabels = {'v5': 'V5', 'v4-5': 'V4.5', 'illust': 'ILLUST'};
({String model, String category}) tagsRoute(String key) {
  final parts = key.split(':');
  final model = parts.length == 1 ? 'v4-5' : parts.first;
  if (parts.length > 2 || !tagsModels.contains(model)) {
    throw const FormatException('TAGS_GALLERY_INVALID_MODEL');
  }
  return (model: model, category: tagsGalleryCategory(parts.last));
}

String tagsSampleModel(String url) =>
    const {
      'v5': 'V5',
      'v45': 'V4.5',
      'illust': 'ILLUST'
    }[RegExp(r'/images/(?:thumbs/)?(v5|v45|illust)_').firstMatch(url)?[1]] ??
    '';
String _decode(String value) => value.replaceAllMapped(
        RegExp(r'&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);',
            caseSensitive: false), (m) {
      final k = m[1]!.toLowerCase();
      if (k.startsWith('#')) {
        final n = int.tryParse(k.substring(k.startsWith('#x') ? 2 : 1),
                radix: k.startsWith('#x') ? 16 : 10) ??
            0;
        return n > 0 && n <= 0x10ffff ? String.fromCharCode(n) : '';
      }
      return const {
            'amp': '&',
            'quot': '"',
            'apos': "'",
            'lt': '<',
            'gt': '>',
            'nbsp': ' '
          }[k] ??
          '';
    });
Map<String, String> _attrs(String raw) => {
      for (final m in RegExp(r'''([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')''')
          .allMatches(raw))
        m[1]!.toLowerCase(): _decode(m[2] ?? m[3] ?? '')
    };
String _body(String raw) {
  if (raw.length > 5000000) {
    throw const FormatException('TAGS_GALLERY_RESPONSE_TOO_LARGE');
  }
  return raw
      .replaceAll(
          RegExp(r'<script\b[^>]*>[\s\S]*?</script>', caseSensitive: false), '')
      .replaceAll(RegExp(r'<!--[\s\S]*?-->'), '');
}

String _image(String raw) {
  final u = Uri.tryParse(tagsGalleryOrigin)?.resolve(raw);
  return raw.isNotEmpty &&
          u?.origin == tagsGalleryOrigin &&
          u!.path.startsWith('/images/')
      ? u.toString()
      : '';
}

OnlineGalleryMedia _media(String raw, String id) {
  final img = _attrs(
      RegExp(r'<img\b([^>]*)>', caseSensitive: false).firstMatch(raw)?[1] ??
          '');
  final source = _attrs(
      RegExp(r'<source\b([^>]*)>', caseSensitive: false).firstMatch(raw)?[1] ??
          '');
  final url = _image(img['src'] ?? '');
  final thumb = _image((source['srcset'] ?? '').split(RegExp(r'\s|,')).first);
  return OnlineGalleryMedia(
      id: id,
      previewUrl: thumb.isEmpty ? url : thumb,
      displayUrl: url,
      downloadUrl: url,
      width: int.tryParse(img['width'] ?? '') ?? 0,
      height: int.tryParse(img['height'] ?? '') ?? 0);
}

OnlineGalleryItem _item(String id, String title, OnlineGalleryMedia cover,
    {int? mediaCount}) {
  final c = tagsRoute(id.split('/').first).category;
  return OnlineGalleryItem(
      source: OnlineGallerySource.tagsGallery,
      id: id,
      title: title,
      author: c == 'artist' ? title : '',
      description: title,
      rating: '',
      mediaCount: mediaCount ?? (cover.displayUrl.isEmpty ? 0 : 1),
      prompt: title,
      tags: OnlineGalleryTagGroups(
          artists: c == 'artist' ? [title] : [],
          characters: c == 'character' ? [title] : [],
          copyrights: c == 'copyright' ? [title] : [],
          general:
              !['artist', 'character', 'copyright'].contains(c) ? [title] : []),
      cover: cover,
      sourceUrl: '$tagsGalleryOrigin/$c/${id.split('/').last}');
}

({int total, List<OnlineGalleryItem> items}) parseTagsGalleryPage(
    String raw, String key) {
  final category = tagsRoute(key).category;
  final html = _body(raw),
      plain = _decode(_body(raw).replaceAll(RegExp(r'<[^>]*>'), ' '));
  final count = RegExp(r'hits=\s*([\d,]+)').firstMatch(plain)?[1];
  if (count == null) throw const FormatException('TAGS_GALLERY_LAYOUT_CHANGED');
  final total = int.parse(count.replaceAll(',', ''));
  final items = <OnlineGalleryItem>[];
  for (final m in RegExp(r'<a\b([^>]*)>([\s\S]*?)</a>', caseSensitive: false)
      .allMatches(html)) {
    final a = _attrs(m[1]!);
    if (!(a['aria-label'] ?? '').startsWith('Open detail: ')) continue;
    final href = (a['href'] ?? '').replaceFirst(RegExp(r'^/en/'), '/');
    if (!href.startsWith('/$category/') ||
        href.contains('?') ||
        href.contains('#')) continue;
    final id = '$key/${href.substring(category.length + 2)}';
    items.add(_item(id, a['aria-label']!.substring(13), _media(m[2]!, id)));
  }
  if (total > 0 && items.isEmpty) {
    throw const FormatException('TAGS_GALLERY_LAYOUT_CHANGED');
  }
  return (total: total, items: items);
}

Uri tagsGalleryUrl(String key, int page, String query, [String sort = 'favs']) {
  final route = tagsRoute(key);
  return Uri.parse(
          '$tagsGalleryOrigin/en/${route.model}${route.category == 'artist' ? '' : '/${route.category}'}')
      .replace(queryParameters: {
    if (page > 1) 'p': '$page',
    if (query.isNotEmpty) 'q': query,
    if (sort != 'favs') 's': sort
  });
}

Uri tagsGalleryDetailUrl(String id) {
  final parts = id.split('/');
  if (parts.length != 2 ||
      parts[1].isEmpty ||
      RegExp(r'[?#\\]').hasMatch(id) ||
      RegExp(r'^(?:\.|\.\.)$|[/\\]').hasMatch(Uri.decodeComponent(parts[1]))) {
    throw const FormatException('TAGS_GALLERY_INVALID_ID');
  }
  return Uri.parse(
      '$tagsGalleryOrigin/en/${tagsRoute(parts[0]).category}/${parts[1]}');
}

OnlineGalleryDetail parseTagsGalleryDetail(String raw, String id) {
  tagsGalleryDetailUrl(id);
  final html = _body(raw),
      key = id.split('/').first,
      model = tagsModelLabels[tagsRoute(key).model]!;
  final copies = RegExp(r'<button\b([^>]*)>', caseSensitive: false)
      .allMatches(html)
      .map((m) => RegExp(r'^(?:COPY(?: TAG)? — )?Copy tag: (.+)$', dotAll: true)
          .firstMatch(_attrs(m[1]!)['aria-label'] ?? '')?[1])
      .whereType<String>()
      .toList();
  if (copies.isEmpty) {
    throw const FormatException('TAGS_GALLERY_LAYOUT_CHANGED');
  }
  final primaryCopy = RegExp(r'<button\b([^>]*)>', caseSensitive: false)
      .allMatches(html)
      .map((m) => _attrs(m[1]!)['aria-label'] ?? '')
      .where((v) => v.startsWith('COPY — Copy tag: '))
      .firstOrNull;
  final seen = <String>{}, samples = <OnlineGalleryMedia>[];
  for (final m
      in RegExp(r'<img\b[^>]*>', caseSensitive: false).allMatches(html)) {
    final alt = _attrs(m[0]!)['alt'] ?? '';
    if (alt.isNotEmpty &&
        !alt.endsWith('sample of the "${copies.first}" tag')) {
      continue;
    }
    final im = _media(m[0]!, '$id-${samples.length + 1}');
    if (im.displayUrl.isNotEmpty && seen.add(im.displayUrl)) samples.add(im);
  }
  final ordered = [
    ...samples.where((im) => tagsSampleModel(im.displayUrl) == model),
    ...samples.where((im) => tagsSampleModel(im.displayUrl) != model)
  ];
  final item = _item(id, copies.first, ordered.firstOrNull ?? _media('', id),
      mediaCount: ordered.length);
  return OnlineGalleryDetail(
      item: item,
      media: ordered,
      prompt: primaryCopy?.substring('COPY — Copy tag: '.length) ?? copies.last,
      negativePrompt: '',
      categoryPath: [key],
      metadata: {'sourceUrl': item.sourceUrl, 'model': model});
}

class TagsGalleryClient {
  final http.Client client;
  final Map<String, ({DateTime at, Future<String> value, GalleryCancelToken? cancelToken})> _cache = {};
  TagsGalleryClient(this.client);
  void clear() => _cache.clear();
  Future<String> _get(Uri uri,
      {GalleryCancelToken? cancelToken, http.Client? clientOverride}) async {
    if (cancelToken?.isCancelled == true) {
      throw const GalleryRequestCancelledException();
    }
    final key = uri.toString();
    final cached = _cache[key];
    if (cached != null &&
        DateTime.now().difference(cached.at).inMinutes < 10 &&
        cached.cancelToken?.isCancelled != true) {
      try {
        return await raceGalleryCancel(cached.value, cancelToken);
      } on GalleryRequestCancelledException {
        if (cancelToken?.isCancelled == true) rethrow;
        // Previous owner cancelled its token; start a fresh fetch below.
      }
    }
    final result = _fetch(uri,
        cancelToken: cancelToken, clientOverride: clientOverride);
    if (_cache.length >= 64) _cache.remove(_cache.keys.first);
    final entry = (at: DateTime.now(), value: result, cancelToken: cancelToken);
    _cache[key] = entry;
    try {
      return await result;
    } catch (_) {
      if (identical(_cache[key], entry)) _cache.remove(key);
      rethrow;
    }
  }

  Future<String> _fetch(Uri uri,
      {GalleryCancelToken? cancelToken, http.Client? clientOverride}) async {
    final activeClient = clientOverride ?? client;
    final response = await raceGalleryCancel(
      activeClient.get(uri, headers: {
        'Accept': 'text/html',
        'User-Agent': 'Langbai-NovelAI-Studio-Mobile/Online-Gallery-Client'
      }),
      cancelToken,
      timeout: const Duration(seconds: 30),
    );
    if (response.statusCode != 200) {
      throw http.ClientException('HTTP ${response.statusCode}', uri);
    }
    if (response.bodyBytes.length > 5000000) {
      throw const FormatException('TAGS_GALLERY_RESPONSE_TOO_LARGE');
    }
    return utf8.decode(response.bodyBytes);
  }

  Future<OnlineGalleryPage> search(
      String category, int page, int pageSize, String query,
      [String sort = 'score']) =>
      searchWithCancel(category, page, pageSize, query, sort: sort);

  Future<OnlineGalleryPage> searchWithCancel(
      String category, int page, int pageSize, String query,
      {String sort = 'score',
      GalleryCancelToken? cancelToken,
      http.Client? clientOverride}) async {
    if (!['favs', 'score', 'count', 'name'].contains(sort)) {
      throw const FormatException('TAGS_GALLERY_INVALID_SORT');
    }
    tagsRoute(category);
    if (page < 1 || page > 100000) {
      throw const FormatException('TAGS_GALLERY_INVALID_PAGE');
    }
    final size = [12, 24, 48, 60].contains(pageSize) ? pageSize : 12;
    final offset = (page - 1) * size, first = offset ~/ 60 + 1;
    final start = parseTagsGalleryPage(
        await _get(tagsGalleryUrl(category, first, query, sort),
            cancelToken: cancelToken, clientOverride: clientOverride),
        category);
    var items = start.items.skip(offset % 60).take(size).toList();
    if (items.length < size && offset + items.length < start.total) {
      final next = parseTagsGalleryPage(
          await _get(tagsGalleryUrl(category, first + 1, query, sort),
              cancelToken: cancelToken, clientOverride: clientOverride),
          category);
      items.addAll(next.items.take(size - items.length));
    }
    return OnlineGalleryPage(
        source: OnlineGallerySource.tagsGallery,
        page: page,
        pageSize: size,
        total: start.total,
        items: items,
        hasMore: offset + items.length < start.total);
  }

  Future<OnlineGalleryDetail> detail(String id) async =>
      parseTagsGalleryDetail(await _get(tagsGalleryDetailUrl(id)), id);
}

List<String> tagsGalleryUi(String language) =>
    const {
      'zh-CN': ['分类', '官网尚未提供样例图'],
      'zh-TW': ['分類', '官網尚未提供範例圖'],
      'en-US': ['Category', 'No sample image provided by the source'],
      'ja-JP': ['カテゴリ', '元サイトにサンプル画像がありません'],
      'ko-KR': ['카테고리', '원본 사이트에 샘플 이미지가 없습니다']
    }[language] ??
    const ['Category', 'No sample image provided by the source'];
