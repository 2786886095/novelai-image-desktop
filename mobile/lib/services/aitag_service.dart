import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';

import 'aitag_error.dart';
import 'gallery_download.dart';

const aitagSiteUrl = 'https://aitag.win';
const aitagPageSize = 60;
const _maxCachedImageBytes = 64 * 1024 * 1024;
const aitagImageHeaders = <String, String>{
  'Referer': '$aitagSiteUrl/',
  'User-Agent': 'Langbai-NovelAI-Studio-Mobile/AITag-Image-Client',
};

String _string(Object? value) => value == null ? '' : value.toString();
int _integer(Object? value) => int.tryParse(_string(value)) ?? 0;

Object? parseAitagJson(Object? value) {
  if (value is! String || value.trim().isEmpty) return value;
  try {
    return jsonDecode(value);
  } catch (_) {
    return value;
  }
}

List<String> _stringList(Object? value) {
  final parsed = parseAitagJson(value);
  if (parsed is List) {
    return parsed.map(_string).where((item) => item.isNotEmpty).toList();
  }
  return parsed is String
      ? parsed
          .split(',')
          .map((item) => item.trim())
          .where((item) => item.isNotEmpty)
          .toList()
      : const [];
}

class AitagWork {
  final int id;
  final String userId;
  final String title;
  final String caption;
  final List<String> tags;
  final String createDate;
  final String aiType;
  final int totalView;
  final int totalBookmarks;
  final int imageCount;

  const AitagWork({
    required this.id,
    required this.userId,
    required this.title,
    required this.caption,
    required this.tags,
    required this.createDate,
    required this.aiType,
    required this.totalView,
    required this.totalBookmarks,
    required this.imageCount,
  });

  factory AitagWork.fromJson(Map<String, dynamic> json) => AitagWork(
        id: _integer(json['id']),
        userId: _string(json['userId'] ?? json['userid']),
        title: _string(json['title']),
        caption: _string(json['caption']),
        tags: _stringList(json['tags']),
        createDate: _string(json['create_date'] ?? json['createDate']),
        aiType: _string(json['AI_type'] ?? json['ai_type'] ?? json['aiType']),
        totalView: _integer(json['total_view'] ?? json['totalView']),
        totalBookmarks:
            _integer(json['total_bookmarks'] ?? json['totalBookmarks']),
        imageCount: _integer(json['image_count'] ?? json['imageCount']),
      );
}

class AitagImage {
  final int id;
  final String authorId;
  final String imageType;
  final String model;
  final String fileName;
  final Object? aiJson;
  final String promptText;

  const AitagImage({
    required this.id,
    required this.authorId,
    required this.imageType,
    required this.model,
    required this.fileName,
    required this.aiJson,
    required this.promptText,
  });

  factory AitagImage.fromJson(Map<String, dynamic> json) => AitagImage(
        id: _integer(json['id']),
        authorId: _string(json['author_id'] ?? json['authorId']),
        imageType: _string(json['image_type'] ?? json['imageType']),
        model: _string(json['model']),
        fileName: _string(json['file_name'] ?? json['fileName']),
        aiJson: parseAitagJson(json['ai_json'] ?? json['aiJson']),
        promptText: _string(json['prompt_text'] ?? json['promptText']),
      );
}

class AitagWorkDetail {
  final AitagWork work;
  final List<AitagImage> images;
  const AitagWorkDetail({required this.work, required this.images});
}

class AitagSearchResult {
  final int page;
  final int total;
  final List<AitagWork> items;
  const AitagSearchResult(
      {required this.page, required this.total, required this.items});
}

class _WorkSlotWaiter {
  final int? workId;
  final Completer<void> completer;
  _WorkSlotWaiter({this.workId, required this.completer});
}

class AitagService {
  static const _maxConcurrentWorkRequests = 6;
  final http.Client _client;
  final bool _ownsClient;
  http.Client? _searchClient;
  String assetBaseUrl = 'https://ai-img.10118899.xyz/';
  List<int> availableYears = const [];
  List<String> availableMonths = const [];
  final Map<int, Future<AitagWorkDetail>> _pendingDetails = {};
  final Map<int, Future<AitagWorkDetail>> _detailCache = {};
  int _cacheGeneration = 0;
  int _activeWorkRequests = 0;
  final ListQueue<_WorkSlotWaiter> _workQueue = ListQueue<_WorkSlotWaiter>();

  AitagService({http.Client? client})
      : _ownsClient = client == null,
        _client = client ?? http.Client();

  http.Client _activeSearchClient() =>
      _ownsClient ? (_searchClient ??= http.Client()) : _client;

  /// Aborts any in-flight search transport owned by this service when switching
  /// filters or gallery sources.
  void cancelActiveSearch() {
    if (!_ownsClient) return;
    final current = _searchClient;
    _searchClient = null;
    current?.close();
  }

  void _promoteQueuedWork(int id) {
    _WorkSlotWaiter? match;
    for (final waiter in _workQueue) {
      if (waiter.workId == id) {
        match = waiter;
        break;
      }
    }
    if (match != null && !identical(_workQueue.first, match)) {
      _workQueue.remove(match);
      _workQueue.addFirst(match);
    }
  }

  Future<T> _runWorkSlot<T>(Future<T> Function() task,
      {int? workId, bool priority = false}) async {
    if (_activeWorkRequests >= _maxConcurrentWorkRequests) {
      final waiter = _WorkSlotWaiter(workId: workId, completer: Completer<void>());
      if (priority) {
        _workQueue.addFirst(waiter);
      } else {
        _workQueue.addLast(waiter);
      }
      await waiter.completer.future;
    }
    _activeWorkRequests++;
    try {
      return await task();
    } finally {
      _activeWorkRequests--;
      if (_workQueue.isNotEmpty) {
        _workQueue.removeFirst().completer.complete();
      }
    }
  }

  Future<Map<String, dynamic>> _get(Uri uri,
      {bool emptySearchOnNotFound = false,
      bool useSearchClient = false}) async {
    late http.Response response;
    final client = useSearchClient ? _activeSearchClient() : _client;
    try {
      response = await client.get(uri, headers: const {
        'Accept': 'application/json',
        // Match the public site's data-source context, as image requests do.
        'Referer': '$aitagSiteUrl/',
        'User-Agent': 'Langbai-NovelAI-Studio-Mobile/AITag-Data-Client',
      }).timeout(const Duration(seconds: 30));
    } on TimeoutException {
      throw const AitagFailure('TIMEOUT');
    } on SocketException {
      throw const AitagFailure('NETWORK');
    } on http.ClientException {
      throw const AitagFailure('NETWORK');
    }
    final body = utf8.decode(response.bodyBytes, allowMalformed: true);
    Object? decoded;
    try {
      decoded = jsonDecode(body);
    } catch (_) {/* Validate below. */}
    if (emptySearchOnNotFound &&
        response.statusCode == 404 &&
        (body.isEmpty ||
            (decoded is Map &&
                (decoded.isEmpty ||
                    (decoded['items'] is List &&
                        (decoded['items'] as List).isEmpty &&
                        decoded['total'] == 0))))) {
      return <String, dynamic>{};
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final sample = body.substring(0, body.length.clamp(0, 16000));
      final blocked = response.statusCode == 403 &&
          RegExp('cloudflare', caseSensitive: false).hasMatch(sample) &&
          RegExp('blocked|attention required|challenge', caseSensitive: false)
              .hasMatch(sample);
      throw AitagFailure(
          blocked ? 'BLOCKED_403' : 'HTTP_${response.statusCode}');
    }
    if (decoded is! Map<String, dynamic> ||
        decoded['error'] != null ||
        (emptySearchOnNotFound &&
            (decoded['items'] is! List ||
                num.tryParse('${decoded['total']}') == null ||
                !num.parse('${decoded['total']}').isFinite ||
                num.parse('${decoded['total']}') < 0)) ||
        (uri.path.startsWith('/api/work/') &&
            (decoded['work'] is! Map || decoded['images'] is! List))) {
      throw const AitagFailure('INVALID_RESPONSE');
    }
    return decoded;
  }

  Future<void> loadConfig() async {
    final data = await _get(Uri.parse('$aitagSiteUrl/api/config'));
    if (!(data['available_months'] is List || data['availableMonths'] is List)) {
      throw const AitagFailure('INVALID_RESPONSE');
    }
    final base = _string(data['asset_base_url'] ?? data['assetBaseUrl']).trim();
    if (base.isNotEmpty) assetBaseUrl = base;
    availableYears = ((data['available_years'] ?? data['availableYears']) is List
            ? (data['available_years'] ?? data['availableYears']) as List
            : const [])
        .map(_integer)
        .where((year) => year >= 2000 && year <= 2200)
        .toList();
    availableMonths = ((data['available_months'] ?? data['availableMonths']) is List
            ? (data['available_months'] ?? data['availableMonths']) as List
            : const [])
        .map(_string)
        .where((month) => RegExp(r'^\d{4}-(?:0[1-9]|1[0-2])$').hasMatch(month))
        .toList();
  }

  Future<AitagSearchResult> search({
    int page = 1,
    String query = '',
    String prompt = '',
    String sort = 'new',
    String? timeRange,
  }) async {
    final monthly = sort == 'monthly';
    final selectedTimeRange = _validTimeRange(timeRange)
        ? timeRange!
        : monthly
            ? 'current'
            : 'all';
    final historicalRank = monthly && selectedTimeRange != 'current';
    final params = <String, String>{
      'page': '${page.clamp(1, 10000)}',
      'page_size': '$aitagPageSize',
      if (query.trim().isNotEmpty)
        'q': query.trim().substring(0, query.trim().length.clamp(0, 2000)),
      if (prompt.trim().isNotEmpty)
        'prompt':
            prompt.trim().substring(0, prompt.trim().length.clamp(0, 2000)),
      if (!monthly) 'sort': 'new',
      if (!monthly) 'time_range': selectedTimeRange,
      if (historicalRank)
        'month': selectedTimeRange == 'older'
            ? 'older'
            : selectedTimeRange.substring(1),
    };
    final path = monthly
        ? historicalRank
            ? '/api/rank/monthly/fixed'
            : '/api/rank/monthly/real'
        : '/api/ai_works_search';
    final data = await _get(
        Uri.parse('$aitagSiteUrl$path').replace(queryParameters: params),
        emptySearchOnNotFound: true,
        useSearchClient: true);
    final rawItems = data['items'] is List ? data['items'] as List : const [];
    return AitagSearchResult(
      page: _integer(data['page']).clamp(1, 10000),
      total: _integer(data['total']).clamp(0, 1 << 31),
      items: rawItems
          .whereType<Map>()
          .map((item) => AitagWork.fromJson(Map<String, dynamic>.from(item)))
          .where((item) => item.id > 0)
          .toList(),
    );
  }

  Future<AitagWorkDetail> work(int id) => _loadWork(id, priority: false);

  Future<AitagWorkDetail> workPriority(int id) => _loadWork(id, priority: true);

  static const int _maxDetailCacheEntries = 200;

  Future<AitagWorkDetail> _loadWork(int id, {required bool priority}) {
    if (id <= 0) {
      return Future.error(const FormatException('Invalid AITag work id'));
    }
    // Always check in-flight requests first so LRU cache eviction can never
    // break deduplication or priority promotion for an active/queued id.
    final pending = _pendingDetails[id];
    if (pending != null) {
      if (priority) _promoteQueuedWork(id);
      return pending;
    }
    final cached = _detailCache.remove(id);
    if (cached != null) {
      _detailCache[id] = cached;
      return cached;
    }
    final gen = _cacheGeneration;
    late final Future<AitagWorkDetail> future;
    future = () async {
      try {
        final data = await _runWorkSlot(
          () => _get(Uri.parse('$aitagSiteUrl/api/work/$id')),
          workId: id,
          priority: priority,
        );
        final workJson = data['work'] is Map
            ? Map<String, dynamic>.from(data['work'] as Map)
            : <String, dynamic>{};
        final rawImages =
            data['images'] is List ? data['images'] as List : const [];
        final detail = AitagWorkDetail(
          work: AitagWork.fromJson(workJson),
          images: rawImages
              .whereType<Map>()
              .map((image) =>
                  AitagImage.fromJson(Map<String, dynamic>.from(image)))
              .toList(),
        );
        if (gen == _cacheGeneration && identical(_pendingDetails[id], future)) {
          _pendingDetails.remove(id);
          while (_detailCache.length >= _maxDetailCacheEntries) {
            _detailCache.remove(_detailCache.keys.first);
          }
          _detailCache[id] = future;
        }
        return detail;
      } catch (_) {
        if (gen == _cacheGeneration && identical(_pendingDetails[id], future)) {
          _pendingDetails.remove(id);
        }
        rethrow;
      }
    }();
    _pendingDetails[id] = future;
    return future;
  }

  void clearDetailCache() {
    _cacheGeneration++;
    _pendingDetails.clear();
    _detailCache.clear();
  }

  Future<File> cachedImage(String url, {int retentionDays = 30}) =>
      AitagImageCache.get(url, _client, retentionDays: retentionDays);

  Future<({Uint8List bytes, String extension})> downloadImage(
          AitagImage image) =>
      fetchGalleryImage(_client, imageUrl(image), aitagImageHeaders);

  String imageUrl(AitagImage image) {
    if (image.authorId.isEmpty ||
        image.imageType.isEmpty ||
        image.fileName.isEmpty) return '';
    final base = assetBaseUrl.replaceFirst(RegExp(r'/+$'), '');
    final parts = [image.imageType, image.authorId, '${image.fileName}.webp']
        .map(Uri.encodeComponent);
    return '$base/${parts.join('/')}';
  }

  void close() {
    _searchClient?.close();
    _searchClient = null;
    _client.close();
  }
}

class AitagImageCache {
  static const _automaticPruneInterval = Duration(minutes: 30);
  static const _maxConcurrentDownloads = 6;
  static DateTime? _lastAutomaticPruneAt;
  static Future<void>? _automaticPruneInFlight;
  static final Map<String, Future<File>> _inFlight = {};
  static int _activeDownloads = 0;
  static final ListQueue<Completer<void>> _downloadQueue =
      ListQueue<Completer<void>>();

  static Future<Directory> _directory() async {
    final root = await getTemporaryDirectory();
    return Directory('${root.path}${Platform.pathSeparator}aitag-image-cache');
  }

  static Future<void> prune({int retentionDays = 30}) async {
    if (retentionDays <= 0) return;
    final dir = await _directory();
    if (!await dir.exists()) return;
    final threshold = DateTime.now().subtract(Duration(days: retentionDays));
    await for (final entity in dir.list()) {
      if (entity is! File) continue;
      try {
        final stat = await entity.stat();
        if (stat.modified.isBefore(threshold)) await entity.delete();
      } catch (_) {}
    }
  }

  static void _scheduleAutomaticPrune(int retentionDays) {
    if (retentionDays <= 0) return;
    final now = DateTime.now();
    if (_lastAutomaticPruneAt != null &&
        now.difference(_lastAutomaticPruneAt!) < _automaticPruneInterval) {
      return;
    }
    if (_automaticPruneInFlight != null) return;
    _automaticPruneInFlight = prune(retentionDays: retentionDays)
        .catchError((Object _) {})
        .whenComplete(() {
      _lastAutomaticPruneAt = DateTime.now();
      _automaticPruneInFlight = null;
    });
  }

  static Future<bool> _isUsableCachedImage(File file) async {
    try {
      final stat = await file.stat();
      if (stat.type != FileSystemEntityType.file ||
          stat.size < 12 ||
          stat.size > _maxCachedImageBytes) {
        return false;
      }
      final handle = await file.open();
      try {
        final header = await handle.read(32);
        return galleryImageExtension(header) != null;
      } finally {
        await handle.close();
      }
    } catch (_) {
      return false;
    }
  }

  static Future<T> _runImageSlot<T>(Future<T> Function() task) async {
    if (_activeDownloads >= _maxConcurrentDownloads) {
      final waiter = Completer<void>();
      _downloadQueue.addLast(waiter);
      await waiter.future;
    }
    _activeDownloads++;
    try {
      return await task();
    } finally {
      _activeDownloads--;
      if (_downloadQueue.isNotEmpty) {
        _downloadQueue.removeFirst().complete();
      }
    }
  }

  static Future<File> get(String url, http.Client client,
      {int retentionDays = 30}) async {
    final uri = Uri.parse(url);
    if (uri.scheme != 'https') throw const FormatException('HTTPS required');
    // Housekeeping can scan a large existing cache. Never block thumbnail paint.
    _scheduleAutomaticPrune(retentionDays);
    final dir = await _directory();
    final ext = RegExp(r'\.(png|jpe?g|webp|gif)$', caseSensitive: false)
            .firstMatch(uri.path)
            ?.group(0) ??
        '.webp';
    final file = File(
        '${dir.path}${Platform.pathSeparator}${sha256.convert(utf8.encode(url))}$ext');
    if (await _isUsableCachedImage(file)) {
      unawaited(file.setLastModified(DateTime.now()).catchError((Object _) => file));
      return file;
    }
    final existing = _inFlight[file.path];
    if (existing != null) return existing;
    final pending = _runImageSlot(() async {
      await dir.create(recursive: true);
      if (await file.exists()) {
        if (await _isUsableCachedImage(file)) return file;
        await file.delete().catchError((Object _) => file);
      }
      // The AITag image CDN rejects hotlinked requests without an AITag referer
      // (HTTP 403). Keep these headers on both cache downloads and the UI's
      // direct-network fallback so thumbnails and detail images behave alike.
      final image = await fetchGalleryImage(client, url, aitagImageHeaders);
      final temp = File(
          '${file.path}.${DateTime.now().microsecondsSinceEpoch}.tmp');
      try {
        await temp.writeAsBytes(image.bytes, flush: false);
        await temp.rename(file.path);
      } catch (_) {
        await temp.delete().catchError((Object _) => temp);
        if (!await _isUsableCachedImage(file)) rethrow;
      }
      return file;
    });
    _inFlight[file.path] = pending;
    try {
      return await pending;
    } finally {
      if (identical(_inFlight[file.path], pending)) {
        _inFlight.remove(file.path);
      }
    }
  }

  static Future<({int bytes, int files})> stats() async {
    final dir = await _directory();
    if (!await dir.exists()) return (bytes: 0, files: 0);
    var bytes = 0;
    var files = 0;
    await for (final entity in dir.list()) {
      if (entity is File) {
        bytes += await entity.length();
        files++;
      }
    }
    return (bytes: bytes, files: files);
  }

  static Future<void> clear() async {
    final dir = await _directory();
    if (await dir.exists()) await dir.delete(recursive: true);
    _lastAutomaticPruneAt = null;
  }
}

bool _validTimeRange(String? value) =>
    value != null &&
    RegExp(
      r'^(?:all|older|current|y\d{4}|q\d{4}Q[1-4]|m\d{4}-(?:0[1-9]|1[0-2]))$',
    ).hasMatch(value);

String formatAitagMetadata(Object? value) {
  if (value is String) return value;
  try {
    return const JsonEncoder.withIndent('  ').convert(value);
  } catch (_) {
    return _string(value);
  }
}

Map<String, String> aitagMetadataRecord(AitagImage image, String aiType) {
  final parsed = image.aiJson;
  final source =
      parsed is Map ? Map<String, dynamic>.from(parsed) : <String, dynamic>{};
  final result = <String, String>{};
  for (final entry in source.entries) {
    result[entry.key] = entry.value is String
        ? entry.value as String
        : formatAitagMetadata(entry.value);
  }
  if (parsed is String && parsed.trim().isNotEmpty) {
    result['parameters'] = parsed;
  }
  if (source['parameters'] is String) {
    result['parameters'] = source['parameters'] as String;
  }
  if (source['prompt'] is Map) {
    result['prompt'] = formatAitagMetadata(source['prompt']);
  }
  if (source['workflow'] is Map) {
    result['workflow'] = formatAitagMetadata(source['workflow']);
  }
  final novelAi = RegExp('novel|nai', caseSensitive: false)
      .hasMatch('$aiType ${image.model}');
  if (novelAi &&
      !result.containsKey('parameters') &&
      !result.containsKey('prompt') &&
      !result.containsKey('workflow')) {
    result['Description'] = result['Description'] ?? image.promptText;
    result['Comment'] = result['Comment'] ?? formatAitagMetadata(source);
    result['Source'] = result['Source'] ?? image.model;
    result['Software'] = result['Software'] ?? 'NovelAI';
  }
  if (result.isEmpty && image.promptText.isNotEmpty) {
    result['Description'] = image.promptText;
  }
  return result;
}

String stripAitagHtml(String value) => value
    .replaceAll(RegExp(r'<br\s*/?>', caseSensitive: false), '\n')
    .replaceAll(RegExp(r'<[^>]+>'), '')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .trim();
