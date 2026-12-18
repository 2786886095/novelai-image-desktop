import 'dart:collection';
import 'dart:convert';
import 'dart:typed_data';

/// Bounded LRU cache for decoded base64 / data-URL image bytes so widget
/// `build()` methods never re-run `base64Decode()` on every rebuild/scroll.
class MemoryImageBytesCache {
  static const int _maxEntries = 64;
  static const int _maxTotalBytes = 48 * 1024 * 1024;
  static final LinkedHashMap<String, Uint8List> _entries = LinkedHashMap();
  static int _totalBytes = 0;

  static Uint8List? decodeBase64(String raw) {
    if (raw.isEmpty) return null;
    final key = _cacheKey('b64', raw);
    final hit = _entries.remove(key);
    if (hit != null) {
      _entries[key] = hit;
      return hit;
    }
    try {
      final bytes = base64Decode(raw);
      _insert(key, bytes);
      return bytes;
    } catch (_) {
      return null;
    }
  }

  static Uint8List? decodeDataUrl(String value) {
    final comma = value.indexOf(',');
    if (!value.startsWith('data:') || comma < 0) return null;
    final payload = value.substring(comma + 1);
    if (payload.isEmpty) return null;
    return decodeBase64(payload);
  }

  static String _cacheKey(String prefix, String payload) {
    final len = payload.length;
    final head = len <= 32 ? payload : payload.substring(0, 32);
    final tail = len <= 32 ? '' : payload.substring(len - 32);
    return '$prefix:$len:${payload.hashCode}:$head:$tail';
  }

  static void _insert(String key, Uint8List bytes) {
    if (bytes.length > _maxTotalBytes ~/ 2) return;
    _entries[key] = bytes;
    _totalBytes += bytes.length;
    while (_entries.length > _maxEntries || _totalBytes > _maxTotalBytes) {
      final oldestKey = _entries.keys.first;
      final removed = _entries.remove(oldestKey);
      if (removed != null) _totalBytes -= removed.length;
    }
  }

  static void clear() {
    _entries.clear();
    _totalBytes = 0;
  }
}
