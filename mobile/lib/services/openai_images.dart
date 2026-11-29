import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:image/image.dart' as image;

class CompatibleImageConfig {
  final String baseUrl, model, apiKey, responseFormat;
  final bool allowInsecureHttp;
  const CompatibleImageConfig(
      {required this.baseUrl,
      required this.model,
      required this.apiKey,
      this.responseFormat = 'auto',
      this.allowInsecureHttp = false});
}

class CompatibleImageCancellation {
  final _done = Completer<void>();
  bool get cancelled => _done.isCompleted;
  Future<void> get whenCancelled => _done.future;
  void cancel() {
    if (!_done.isCompleted) _done.complete();
  }
}

class CompatibleImageFailure {
  final String phase;
  final int? status;
  final String? responseKind;
  const CompatibleImageFailure(this.phase, [this.status,this.responseKind]);
  String get message {
    if(phase=='download'){
      final code=status==null?'':'（HTTP $status）';
      return '已收到图片链接，但下载失败$code。链接可能已过期或暂时不可用，请查看服务端记录；未重新生图。';
    }
    if(responseKind=='html')return '兼容生图接口返回了网页，不是图片结果。请核对接口类型和 POST 地址，不要使用登录页；未自动重发。';
    if(responseKind=='error-envelope')return '服务端返回了错误对象而非图片结果。请核对模型权限和服务端记录；未自动重发。';
    final reason = switch (status) {
      401 => '认证失败',
      403 => '访问被拒绝',
      404 when phase=='generate' => '请核对模型、接口类型与 /v1/images/generations 路径；若服务要求 /ai/generate-image，请选原生接口',
      404 => '接口或模型不存在',
      429 => '限流或配额不足',
      final int s when s >= 500 => '上游服务异常',
      final int s when s >= 300 && s < 400 => '接口重定向已停止',
      null => switch (phase) {
          'configuration' => '配置无效，请检查接口、模型、尺寸和密钥',
          'download' => '生成结果的图片下载未完成',
          'decode' => '图片数据无效、超出处理大小或返回张数不符',
          _ => '连接中断、超时或生成响应无效',
        },
      _ => '上游拒绝请求',
    };
    return '图片接口${status == null ? '' : ' HTTP $status'}：$reason。未自动重新提交生成请求，请先核对服务端记录。';
  }

  @override
  String toString() => message;
}

class CompatibleImageBatch {
  final List<Uint8List> images;
  final bool complete, submitted, cancelled, timedOut;
  final CompatibleImageFailure? error;
  CompatibleImageBatch(
      {required List<Uint8List> images,
      required this.complete,
      required this.submitted,
      this.cancelled = false,
      this.timedOut = false,
      this.error})
      : images = List.unmodifiable(images);
}

bool _local(Uri url) =>
    ['localhost', '127.0.0.1', '::1', '[::1]'].contains(url.host);

Uri compatibleImageEndpoint(String value, {bool allowInsecureHttp = false}) {
  final url = Uri.tryParse(value.trim());
  if (url == null ||
      url.host.isEmpty ||
      !['https', 'http'].contains(url.scheme) ||
      url.userInfo.isNotEmpty ||
      url.hasQuery ||
      url.hasFragment ||
      url.scheme == 'http' && !_local(url) && !allowInsecureHttp) {
    throw const FormatException('图片接口须为有效 HTTPS 或本机地址，不包含凭据或查询参数');
  }
  var path = url.path.replaceFirst(RegExp(r'/+$'), '');
  if (!path.endsWith('/images/generations')) path += '/images/generations';
  return url.replace(path: path);
}

Map<String, Object> compatibleImageBody(CompatibleImageConfig config,
    {required String prompt,
    required String size,
    required int n,
    Map<String, Object?> extensions = const {}}) {
  if (config.model.trim().isEmpty ||
      config.model.length > 256 ||
      prompt.trim().isEmpty ||
      !(size == 'auto' ||
          RegExp(r'^[1-9]\d{0,4}x[1-9]\d{0,4}$').hasMatch(size)) ||
      n < 1 ||
      n > 9007199254740991) {
    throw const FormatException('模型、提示词、尺寸或张数无效');
  }
  final body = <String, Object>{
    'model': config.model.trim(),
    'prompt': prompt,
    'size': size,
    'n': n
  };
  if (config.responseFormat != 'auto') {
    if (!['b64_json', 'url'].contains(config.responseFormat)) {
      throw const FormatException('返回格式无效');
    }
    body['response_format'] = config.responseFormat;
  }
  for (final entry in extensions.entries) {
    final key = entry.key, value = entry.value;
    if (['negative_prompt', 'sampler'].contains(key)) {
      if (value is! String) throw const FormatException('扩展参数类型无效');
    } else if (['steps', 'scale', 'seed'].contains(key)) {
      if (value is! num ||
          !value.isFinite ||
          key != 'scale' &&
              (value != value.truncateToDouble() ||
                  value.abs() > 9007199254740991)) {
        throw const FormatException('扩展参数数值无效');
      }
    } else {
      throw const FormatException('未支持的网关扩展字段');
    }
    body[key] = value!;
  }
  return body;
}

/// Creates a private, non-retrying client. The caller owns the result, including
/// valid images preceding a later failure. Never rerun the billed POST to repair it.
class CompatibleImageRequest {
  final Uri endpoint;
  final Uint8List body;
  final String contentType;
  const CompatibleImageRequest(this.endpoint, this.body, this.contentType);
}

Future<CompatibleImageBatch> generateCompatibleImages(
        CompatibleImageConfig config,
        {required String prompt,
        required String size,
        required int n,
        Map<String, Object?> extensions = const {},
        CompatibleImageCancellation? cancellation,
        void Function()? beforeSubmit,
        Future<http.Client> Function(Uri)? clientForUri,
        Duration timeout = const Duration(minutes: 3),
        int maxBytes = 64 * 1024 * 1024}) =>
    submitCompatibleImageRequest(config,
        n: n,
        cancellation: cancellation,
        beforeSubmit: beforeSubmit,
        clientForUri: clientForUri,
        timeout: timeout,
        maxBytes: maxBytes,
        prepare: () => CompatibleImageRequest(
            compatibleImageEndpoint(config.baseUrl,
                allowInsecureHttp: config.allowInsecureHttp),
            Uint8List.fromList(utf8.encode(jsonEncode(compatibleImageBody(
                config,
                prompt: prompt,
                size: size,
                n: n,
                extensions: extensions)))),
            'application/json'));

Future<CompatibleImageBatch> submitCompatibleImageRequest(
    CompatibleImageConfig config,
    {required FutureOr<CompatibleImageRequest> Function() prepare,
    required int n,
    CompatibleImageCancellation? cancellation,
    void Function()? beforeSubmit,
    Future<http.Client> Function(Uri)? clientForUri,
    Duration timeout = const Duration(minutes: 3),
    int maxBytes = 64 * 1024 * 1024}) async {
  final images = <Uint8List>[];
  final clients = <http.Client>{}, abort = Completer<void>();
  String? responseKind;
  var submitted = false, timedOut = false, phase = 'configuration';
  int? status;
  void stop() {
    if (!abort.isCompleted) abort.complete();
  }

  final timer = Timer(timeout, () {
    timedOut = true;
    stop();
    for (final client in clients) {
      client.close();
    }
  });
  final stopFuture = cancellation == null
      ? abort.future
      : Future.any([abort.future, cancellation.whenCancelled]);
  void check() {
    if (timedOut || cancellation?.cancelled == true) {
      throw const FormatException('stopped');
    }
  }

  Future<({int status, Uint8List bytes, Map<String, String> headers})> send(
      String method, Uri uri,
      {Uint8List? body,
      String contentType = 'application/json',
      bool credential = false}) async {
    check();
    final req = http.AbortableRequest(method, uri, abortTrigger: stopFuture)
      ..followRedirects = false;
    if (credential) {
      req.headers.addAll({
        'Authorization': 'Bearer ${config.apiKey.trim()}',
        'Content-Type': contentType
      });
    }
    if (body != null) req.bodyBytes = body;
    final pendingClient =
        (clientForUri?.call(uri) ?? Future.value(http.Client())).then((client) {
      if (timedOut || cancellation?.cancelled == true) {
        client.close();
        throw const FormatException('stopped');
      }
      clients.add(client);
      return client;
    });
    final client = await Future.any([
      pendingClient,
      stopFuture
          .then<http.Client>((_) => throw const FormatException('stopped'))
    ]);
    check();
    if (credential) {
      beforeSubmit?.call();
      check();
      submitted = true;
    }
    final response = await client.send(req);
    final bytes = BytesBuilder(copy: false);
    await for (final chunk in response.stream) {
      check();
      if (bytes.length + chunk.length > maxBytes) {
        throw const FormatException('response byte limit');
      }
      bytes.add(chunk);
    }
    return (
      status: response.statusCode,
      bytes: bytes.takeBytes(),
      headers: response.headers
    );
  }

  try {
    if (n < 1 || n > 9007199254740991) {
      throw const FormatException('invalid count');
    }
    final prepared = await prepare();
    check();
    // Recheck the security policy on the actual endpoint, including edit requests.
    compatibleImageEndpoint(prepared.endpoint.toString(),
        allowInsecureHttp: config.allowInsecureHttp);
    final endpoint = prepared.endpoint;
    if (config.apiKey.trim().isEmpty ||
        config.apiKey.length > 8192 ||
        RegExp(r'[\r\n\x00]').hasMatch(config.apiKey)) {
      throw const FormatException('invalid credential');
    }
    if (prepared.body.length > maxBytes) {
      throw const FormatException('request byte limit');
    }
    check();
    phase = 'generate';
    final response = await send('POST', endpoint,
        body: prepared.body,
        contentType: prepared.contentType,
        credential: true);
    status = response.status;
    final head=utf8.decode(response.bytes.take(256).toList(),allowMalformed:true);
    if((response.headers['content-type']??'').toLowerCase().split(';').first.trim()=='text/html'||RegExp(r'^\s*<(?:!doctype\s+html|html[\s>]|head[\s>]|body[\s>])',caseSensitive:false).hasMatch(head)){
      responseKind='html';throw const FormatException('HTML response');
    }
    if (status < 200 || status >= 300) {
      throw const FormatException('HTTP status');
    }
    status = null;
    final parsed = jsonDecode(utf8.decode(response.bytes));
    if(parsed is Map && parsed['error']!=null && (parsed['data'] is! List || (parsed['data'] as List).isEmpty)){
      responseKind='error-envelope';throw const FormatException('Error envelope');
    }
    if (parsed is! Map ||
        parsed['data'] is! List ||
        (parsed['data'] as List).isEmpty) {
      throw const FormatException('missing data');
    }
    var consumed = 0, decodedBytes = 0;
    for (final entry in parsed['data'] as List) {
      check();
      phase = 'decode';
      Uint8List bytes;
      if (entry is Map && entry['b64_json'] is String) {
        final encoded = entry['b64_json'] as String;
        if (encoded.isEmpty ||
            encoded.length > maxBytes * 4 / 3 + 4 ||
            encoded.length % 4 != 0 ||
            !RegExp(r'^[A-Za-z0-9+/]*={0,2}$').hasMatch(encoded)) {
          throw const FormatException('invalid base64');
        }
        bytes = base64Decode(encoded);
        if (base64Encode(bytes) != encoded) {
          throw const FormatException('noncanonical base64');
        }
      } else if (entry is Map && entry['url'] is String) {
        phase = 'download';
        var url = Uri.parse(entry['url'] as String);
        var redirects = 0;
        while (true) {
          if (url.host.isEmpty ||
              !['http', 'https'].contains(url.scheme) ||
              url.userInfo.isNotEmpty ||
              url.hasFragment ||
              url.scheme == 'http' &&
                  !config.allowInsecureHttp &&
                  !(_local(url) && endpoint.scheme == 'http')) {
            throw const FormatException('invalid image URL');
          }
          final download = await send('GET', url);
          status = download.status;
          if ([301, 302, 303, 307, 308].contains(status) &&
              redirects < 3 &&
              download.headers.containsKey('location')) {
            final next = url.resolve(download.headers['location']!);
            if (url.scheme == 'https' && next.scheme != 'https') {
              throw const FormatException('downgrade');
            }
            redirects++;
            url = next;
            continue;
          }
          if (status < 200 || status >= 300) {
            throw const FormatException('image HTTP status');
          }
          status = null;
          bytes = download.bytes;
          break;
        }
      } else {
        throw const FormatException('missing image');
      }
      phase = 'decode';
      consumed += bytes.length;
      if (bytes.isEmpty || consumed > maxBytes) {
        throw const FormatException('image byte limit');
      }
      final decoder = image.findDecoderForData(bytes);
      final info = decoder?.startDecode(bytes);
      if (decoder == null ||
          info == null ||
          info.width * info.height > 64 * 1024 * 1024) {
        throw const FormatException('image dimensions');
      }
      final decoded = decoder.decodeFrame(0);
      if (decoded == null) throw const FormatException('image decode');
      decoded.exif = image.ExifData();
      decoded.textData = null;
      decoded.iccProfile = null;
      final clean = image.encodePng(decoded);
      decodedBytes += clean.length;
      if (decodedBytes > maxBytes) {
        throw const FormatException('decoded byte limit');
      }
      images.add(clean);
    }
    check();
    if (images.length != n) throw const FormatException('image count mismatch');
    return CompatibleImageBatch(
        images: images, complete: true, submitted: submitted);
  } catch (_) {
    // Raw ClientException text, headers, server bodies and image URLs never reach UI/logs.
    return CompatibleImageBatch(
        images: images,
        complete: false,
        submitted: submitted,
        cancelled: cancellation?.cancelled == true,
        timedOut: timedOut,
        error: CompatibleImageFailure(phase, status,responseKind));
  } finally {
    timer.cancel();
    stop();
    for (final client in clients) {
      client.close();
    }
  }
}
