import 'dart:convert';
import 'dart:typed_data';
import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;
import 'balance_error.dart';
import 'nai_api.dart';

const stationEncodeRoute = 'https://nai.langbai.cc/ai/encode-vibe';
const stationEncodingLimit = 16 * 1024 * 1024;
String stationVibeKey(String model, Uint8List image, double information) =>
    sha256
        .convert(utf8.encode(jsonEncode({
          'version': 1,
          'model': model,
          'image': sha256.convert(image).toString(),
          'information': information == information.truncateToDouble()
              ? information.toInt()
              : information,
          'focusSeed': null,
          'informationSeed': null,
        })))
        .toString();

class StationVibeEncoder {
  final _unresolved = <String>{};
  final _cache = <String, Uint8List>{};
  Exception failure(String text) => Exception('本站氛围编码：$text；未自动重新提交，未继续生图。');

  Uint8List? _binary(http.Response r, bool lookup) {
    final mime =
        r.headers['content-type']?.split(';').first.trim().toLowerCase();
    final n = r.headers['content-length'], b = r.bodyBytes;
    if (r.statusCode != 200 ||
        !(mime == 'application/binary' ||
            !lookup && mime == 'application/octet-stream') ||
        b.isEmpty ||
        b.length > stationEncodingLimit ||
        n != null &&
            (!RegExp(r'^\d+$').hasMatch(n) || int.tryParse(n) != b.length)) {
      return null;
    }
    if (RegExp(r'^\s*(?:<!doctype|<html|<\?xml|\{\s*"|\[\s*\{)',
            caseSensitive: false)
        .hasMatch(String.fromCharCodes(b.take(128)))) return null;
    return b;
  }

  Future<Uint8List> encode(
      String token,
      String model,
      Uint8List image,
      double information,
      Future<http.Response> Function(http.Request, Duration) send,
      void Function() check) async {
    check();
    final key = stationVibeKey(model, image, information),
        id = '${sha256.convert(utf8.encode(token))}:$key';
    final cached = _cache[id];
    if (cached != null) return cached;
    Uint8List finish(Uint8List b) {
      _unresolved.remove(id);
      if (_cache.length >= 8) _cache.remove(_cache.keys.first);
      return _cache[id] = b;
    }

    final route = Uri.parse(stationEncodeRoute);
    if (!_unresolved.contains(id)) {
      if (_unresolved.length >= 1024) throw failure('待确认编码过多');
      _unresolved.add(id);
      final req = http.Request('POST', route)
        ..headers['Content-Type'] = 'application/json'
        ..body = jsonEncode({
          'image': base64Encode(image),
          'model': model,
          'information_extracted': information
        });
      http.Response? r;
      try {
        r = await send(req, const Duration(minutes: 10));
      } catch (_) {
        check();
      }
      check();
      if (r != null) {
        final b = _binary(r, false);
        if (b != null) return finish(b);
        final balanceErr =
            parseInsufficientBalance(r.statusCode, r.bodyBytes, isRelay: true);
        if (balanceErr != null) {
          _unresolved.remove(id);
          throw NaiHttpException(
            r.statusCode,
            balanceErr.message,
            insufficientBalance: true,
            balanceDetail: balanceErr,
          );
        }
        if ([400, 401, 403, 413, 422].contains(r.statusCode)) {
          _unresolved.remove(id);
          throw failure('请求被拒绝（HTTP ${r.statusCode}）');
        }
      }
    }
    final clock = Stopwatch()..start();
    const deadline = Duration(minutes: 3);
    for (var i = 0; i < 12; i++) {
      check();
      final left = deadline - clock.elapsed;
      if (left <= Duration.zero) break;
      final req = http.Request(
          'GET',
          route.replace(
              path: '/ai/encode-vibe/result', queryParameters: {'key': key}));
      late http.Response r;
      try {
        r = await send(
            req,
            left < const Duration(seconds: 20)
                ? left
                : const Duration(seconds: 20));
      } catch (_) {
        check();
        throw failure('查询中断，结果未确认');
      }
      check();
      final b = _binary(r, true);
      if (b != null) return finish(b);
      if ([404, 405, 501].contains(r.statusCode)) {
        throw failure('未找到结果，或站点尚不支持取回');
      }
      if (r.statusCode == 409) throw failure('服务端无法确认编码结果');
      final header = r.headers['retry-after'] ?? '';
      dynamic status;
      if (r.statusCode == 202 &&
          r.headers['content-type']?.split(';').first.trim().toLowerCase() ==
              'application/json' &&
          r.bodyBytes.length <= 8192) {
        try {
          final obj = jsonDecode(utf8.decode(r.bodyBytes));
          if (obj is Map) status = obj['status'];
        } catch (_) {/* invalid */}
      }
      if (!['pending', 'dispatched'].contains(status) ||
          !RegExp(r'^\d+$').hasMatch(header)) throw failure('结果响应无效或不完整');
      final sec = int.tryParse(header);
      if (sec == null || sec >= 180 || i == 11) break;
      final until = clock.elapsed + Duration(seconds: sec == 0 ? 1 : sec);
      if (until >= deadline) break;
      while (clock.elapsed < until) {
        check();
        final remain = until - clock.elapsed;
        await Future<void>.delayed(remain < const Duration(milliseconds: 200)
            ? remain
            : const Duration(milliseconds: 200));
      }
    }
    throw failure('已停止等待，结果尚未确认');
  }
}
