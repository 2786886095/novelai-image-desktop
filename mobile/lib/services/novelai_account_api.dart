import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';
import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import '../billing/anlas.dart';
import '../images/image_processing.dart';
import '../inpaint/focused_inpaint.dart';
import '../images/upscale_plan.dart';
import '../models/nai_models.dart';
import 'generation_scope.dart';
import 'nai_api.dart';
import 'nai_stream.dart';
import 'novelai_accounts.dart';
import 'novelai_bounded_http.dart';
import 'station_vibe.dart';
import 'proxy_http_client.dart';

/// Only this exact upstream contract certifies that no chargeable submission occurred.
class StationRejection extends NaiHttpException {
  final String code;
  final int seconds;
  StationRejection(int status,this.code,this.seconds):super(status,code);
  static StationRejection? parse(http.Response res) {
    final header=res.headers['retry-after'];
    if(header==null || !RegExp(r'^[0-9]+$').hasMatch(header)) return null;
    final seconds=int.tryParse(header);
    if(seconds==null || seconds>8640000000000-DateTime.now().millisecondsSinceEpoch~/1000) return null;
    try {
      final body=jsonDecode(utf8.decode(res.bodyBytes));
      final code=body is Map && body['error'] is Map ? body['error']['code'] : null;
      if(res.statusCode==429 && (code=='QUEUE_FULL'||code=='QUEUE_TIMEOUT') ||
         res.statusCode==503 && code=='UPSTREAM_ANLAS_INSUFFICIENT') return StationRejection(res.statusCode,code,seconds);
    } on FormatException { /* Never interpret prose or a partial body. */ }
    return null;
  }
}
final _stationWaitKey=Object();
Future<T> withManualStationRetry<T>(Future<bool> Function(StationRejection) decide,Future<T> Function() work) =>
    runZoned(work,zoneValues:{_stationWaitKey:decide});

/// Account-bound transport adapter. NaiApi remains unchanged for non-image
/// tools and pure payload building; no inherited paid transport is invoked.
class NovelAiAccountApi extends NaiApi {
  final NovelAiAccounts accounts;
  final FutureOr<http.Client> Function(AppSettings, Uri) clientFactory;
  final Set<http.Client> _clients = {};
  final _stationEncoder=StationVibeEncoder();

  final _encodings = <String, Uint8List>{};
  final _pendingEncodings = <String, Future<Uint8List>>{};
  int _encodingBytes = 0;
  String _encodingKey(NovelAiCredentialSnapshot account, String model, VibeTransferItem vibe) =>
      sha256.convert(utf8.encode(jsonEncode([account.profile.id, account.profile.imageBaseUrl,
        account.token, model, vibe.infoExtracted,
        sha256.convert(base64Decode(vibe.base64.split(',').last)).toString()]))).toString();

  @override
  int countCachedVibes(String model, GenerateExtras extras) {
    final account = accounts.active, refModel = naiReferenceModel(model);
    return extras.vibeImages.where((v) {
      if (v.matchingEncoding(refModel) != null) return true;
      if (account == null || account.profile.stationPoints || v.base64.isEmpty) return false;
      try { return _encodings.containsKey(_encodingKey(account, refModel, v)); }
      on FormatException { return false; }
    }).length;
  }

  Future<Uint8List> _accountEncoding(NovelAiCredentialSnapshot account, AppSettings frozen,
      String model, VibeTransferItem vibe) async {
    final key = _encodingKey(account, model, vibe);
    final hit = _encodings.remove(key);
    if (hit != null) return _encodings[key] = hit;
    final active = _pendingEncodings[key];
    if (active != null) return active;
    Future<Uint8List> submit() async {
      final bytes = await processingImageBytes(base64Decode(vibe.base64.split(',').last));
      final response = await _post(account, frozen, '/ai/encode-vibe', {
        'image':base64Encode(bytes), 'information_extracted':vibe.infoExtracted,'model':model});
      _checkCancelled();
      final result = response.bodyBytes;
      while (_encodings.isNotEmpty && (_encodings.length >= 32 ||
          _encodingBytes + result.length > 64 * 1024 * 1024)) {
        _encodingBytes -= _encodings.remove(_encodings.keys.first)!.length;
      }
      _encodingBytes += result.length;
      return _encodings[key] = result;
    }
    final task = _pendingEncodings[key] = submit();
    try { return await task; } finally { _pendingEncodings.remove(key); }
  }

  Future<http.Response> _stationEncodeTransport(NovelAiCredentialSnapshot snapshot,AppSettings frozen,http.Request req,Duration timeout) async {
    _checkCancelled();
    snapshot.profile.validate(snapshot.token);
    GenerationScope.current?.credentials(snapshot.token,frozen);
    if(!snapshot.profile.stationPoints||req.url.origin!='https://nai.langbai.cc')throw StateError('本站编码接口不匹配');
    req.headers.addAll({'Authorization':'Bearer ${snapshot.token}','Accept-Encoding':'identity'});
    void Function()? detach;
    try {
      return await novelAiBoundedRequest(
        openClient:()=>clientFactory(frozen,req.url), request:req, timeout:timeout,
        maxResponseBytes:stationEncodingLimit,bodyStatuses:const {200,202},
        statusByteLimits:const {200:stationEncodingLimit,202:8192},
        onOpened:(client){_checkCancelled();_clients.add(client);detach=GenerationScope.current?.attach(client.close);},
        onClosed:_clients.remove,
      );
    } finally {detach?.call();}
  }
  int _operations = 0;
  int _cancelEpoch = 0;
  static final _epochZone = Object();
  void _checkCancelled() {
    final captured = Zone.current[_epochZone] as (NovelAiAccountApi, int)?;
    if (captured != null &&
        identical(captured.$1, this) &&
        captured.$2 != _cancelEpoch) {
      throw const GenerationCancelledException();
    }
    GenerationScope.current?.check();
  }

  bool get inFlight => _operations > 0;
  NovelAiAccountApi(this.accounts,
      {FutureOr<http.Client> Function(AppSettings, Uri)? clientFactory})
      : clientFactory = clientFactory ??
            ((s, u) =>
                createProxyHttpClientForUri(s, u, scope: ProxyScope.nai));

  Future<T> _run<T>(String token, AppSettings settings,
          Future<T> Function(NovelAiCredentialSnapshot, AppSettings) work) =>
      accounts.operation((snapshot) async {
        _operations++;
        final frozen = snapshot.settings(settings);
        try {
          GenerationScope.current?.credentials(token, frozen);
          final parent = Zone.current[_epochZone] as (NovelAiAccountApi, int)?;
          return await runZoned(() {
            _checkCancelled();
            return work(snapshot, frozen);
          }, zoneValues: {
            _epochZone: parent?.$1 == this ? parent : (this, _cancelEpoch)
          });
        } finally {
          _operations--;
        }
      }, expectedToken: token);

  Future<http.Response> _send(NovelAiCredentialSnapshot snapshot,
      AppSettings settings, http.BaseRequest request,
      {bool allowReadStatus = false}) async {
    _checkCancelled();
    if (snapshot.profile.openAiRelay && request.method != 'GET') {
      throw const FormatException('当前中转站只使用 OpenAI 兼容文生图；未请求 NovelAI 原生接口。');
    }
    snapshot.profile.validate(snapshot.token);
    GenerationScope.current?.credentials(snapshot.token, settings);
    request.followRedirects = false;
    request.maxRedirects = 0;
    request.headers['Authorization'] = 'Bearer ${snapshot.token}';
    final readOnly = request.method == 'GET';
    final station = snapshot.profile.stationPoints && request.url.origin == 'https://nai.langbai.cc';
    final sharedEncode = snapshot.profile.relay && request.method == 'POST' &&
        request.url.origin == 'https://nai.pkppkq.bond' && request.url == snapshot.imageRoute('/ai/encode-vibe');
    final nativeEncode = request.method == 'POST' && request.url == snapshot.imageRoute('/ai/encode-vibe');
    const unknownEncoding = '氛围参考编码未收到确认（encode-vibe）。本次未继续生图、未自动重发；请先在拼车站查看任务和扣点记录。';
    final relayGenerate=snapshot.profile.relay && request.method=='POST' && request.url==snapshot.imageRoute('/ai/generate-image');
    final generation = station && request.method=='POST' && request.url==snapshot.imageRoute('/ai/generate-image');
    final price = station && request.url==snapshot.imageRoute('/ai/generate-image/request-price');
    void Function()? detach;
    try {
      // Bound client/proxy opening, headers and body together. Never collect an
      // unbounded paid/error response before checking its HTTP status.
      final response = await novelAiBoundedRequest(
        openClient: () => clientFactory(settings, request.url),
        request: request,
        timeout: Duration(seconds: sharedEncode ? 600 : price ? 5 : readOnly ? 8 : 180),
        optionalDiagnosticBodies:relayGenerate ? const {404}:const {},
        statusByteLimits:{if(nativeEncode)200:32*1024*1024,if(relayGenerate)404:8192,if(generation)...{429:8192,503:8192}},
        maxResponseBytes: nativeEncode ? 32 * 1024 * 1024 : price ? 16384 : readOnly ? 256 * 1024 : 128 * 1024 * 1024,
        bodyStatuses: readOnly
            ? const {200}
            : {for (var status = 200; status < 300; status++) status, if(relayGenerate)404,if(generation)...[429,503]},
        onOpened: (client) {
          _checkCancelled();
          _clients.add(client);
          detach = GenerationScope.current?.attach(client.close);
        },
        onClosed: _clients.remove,
      );
      _checkCancelled();
      if (readOnly
          ? response.statusCode != 200 && !allowReadStatus
          : response.statusCode < 200 || response.statusCode >= 300) {
        if(sharedEncode && response.statusCode >= 500) throw NaiHttpException(response.statusCode,unknownEncoding);
        if(generation) {
          final refused=StationRejection.parse(response);
          if(refused!=null) throw refused;
        }
        if(snapshot.profile.relay && !readOnly && response.statusCode==404 && request.url==snapshot.imageRoute('/ai/generate-image')) {
          if(relayModelMissing(response.body))throw const NaiHttpException(404,'中转报告模型不可用，请核对模型权限。');
          throw const NaiHttpException(404,relayGenerationPathHint,routeReview:true);
        }
        // Never disclose raw provider error bodies.
        throw NaiHttpException(response.statusCode,
            '${request.method} ${request.url.path} · HTTP ${response.statusCode}；未自动重试或回退');
      }
      if (nativeEncode) {
        final mime=(response.headers['content-type']??'').split(';').first.trim().toLowerCase();
        final bytes=response.bodyBytes;
        // Official and generic native relays may omit Content-Type. The shared
        // gateway contract still requires an explicit binary response.
        final validMime = const {'application/octet-stream','application/binary'}.contains(mime) ||
            (!sharedEncode && (response.headers['content-type'] ?? '').trim().isEmpty);
        if(response.statusCode!=200 || !validMime || bytes.isEmpty ||
            RegExp(r'^\s*(?:<!doctype|<html|<\?xml|\{\s*["}]|\[\s*[\[{"\]0-9tfn-])',caseSensitive:false).hasMatch(utf8.decode(bytes.take(128).toList(),allowMalformed:true))) {
          throw const FormatException('中转站未返回有效的氛围编码（encode-vibe）；未继续生图。');
        }
      }
      return response;
    } on TimeoutException {
      _checkCancelled();
      if(sharedEncode) throw const FormatException(unknownEncoding);
      rethrow;
    } on http.ClientException {
      _checkCancelled();
      if(sharedEncode) throw const FormatException(unknownEncoding);
      throw const NaiNetworkException('No retry');
    } catch (_) {
      _checkCancelled();
      rethrow;
    } finally {
      detach?.call();
    }
  }

  Future<http.Response> _post(NovelAiCredentialSnapshot snapshot,
      AppSettings settings, String path, Map<String, dynamic> body) {
    final request = http.Request('POST', snapshot.imageRoute(path))
      ..headers['Content-Type'] = 'application/json'
      ..body = jsonEncode(body);
    return _send(snapshot, settings, request);
  }

  @override
  void cancelActiveGeneration() {
    _cancelEpoch++;
    for (final client in _clients.toList()) {
      client.close();
    }
    super.cancelActiveGeneration();
  }

  /// Same declared read-only routes as desktop. Never sends a paid request.
  Future<AccountSummary> verifyCandidate(
      NovelAiCredentialSnapshot snapshot, AppSettings settings) async {
    snapshot.profile.validate(snapshot.token);
    _operations++;
    try {
      final frozen = snapshot.settings(settings);
      final profile = snapshot.profile;
      final protocol = profile.relayProtocol;
      final modelsOnly = profile.relay && (protocol == 'models' || profile.openAiRelay);
      final reads = <(Uri, String)>[
        if (!modelsOnly) (snapshot.imageRoute('/user/data'), '/user/data'),
        if (profile.relay && !modelsOnly)
          (Uri.parse('${profile.apiBaseUrl}/user/subscription'), '/user/subscription'),
        if (profile.relay && protocol != 'native')
          (_relayModelsUri(profile.apiBaseUrl), '/v1/models'),
      ];
      var nativeHtml = false;
      for (var i = 0; i < reads.length; i++) {
        final (uri, route) = reads[i];
        Never fail(String code, int status) =>
          throw FormatException('NAI_ACCOUNT_VALIDATION:$code:$status:$route');
        final http.Response response;
        try {
          response = await _send(snapshot, frozen, http.Request('GET', uri)
              ..headers['Accept'] = 'application/json', allowReadStatus: true);
        } catch (_) {
          fail('network', 0);
        }
        final status = response.statusCode;
        if ([404, 405, 501].contains(status) && i + 1 < reads.length) continue;
        if (nativeHtml && [404, 405, 501].contains(status)) fail('invalid-response', 200);
        if (status != 200) {
          fail([401, 403].contains(status)
              ? 'auth'
              : [301, 302, 303, 307, 308, 404, 405, 501].contains(status)
                  ? 'unsupported' : 'http', status);
        }
        if (profile.relay && route != '/v1/models' &&
            RegExp(r'^\s*(?:<!doctype\s+html|<html(?:\s|>))', caseSensitive: false).hasMatch(response.body)) {
          nativeHtml = true;
          if (i + 1 < reads.length) continue;
          fail('invalid-response', status);
        }
        if (route == '/v1/models') {
          final List<String> models;
          try {
            models = _relayModelIds(jsonDecode(response.body));
          } catch (_) {
            fail('invalid-response', status);
          }
          if ((!modelsOnly && !models.any(_nativeRelayModelIds.contains)) ||
              (profile.openAiRelay && !models.contains(profile.relayModel))) fail('unsupported', status);
          return const AccountSummary(hasToken: true, hasActiveSubscription: false);
        }
        try {
          return _parseAccountData(response.body, relay: profile.relay);
        } catch (_) {
          fail('invalid-response', status);
        }
      }
      throw const FormatException('NAI_ACCOUNT_VALIDATION:unsupported:0');
    } finally {
      _operations--;
    }
  }

  static Uri _relayModelsUri(String base) {
    final prefix = base.replaceAll(RegExp(r'/+$'), '');
    return Uri.parse('$prefix${prefix.endsWith('/v1') ? '/models' : '/v1/models'}');
  }

  static final _nativeRelayModelIds = {...naiModels.map((m) => m.value), ...naiInpaintModels.map((m) => m.value)};

  static List<String> _relayModelIds(Object? body) {
    if (body is! Map || body['object'] != 'list' || body['data'] is! List ||
        (body['data'] as List).length > 10000 || body['success'] == false || body['error'] != null) {
      throw const FormatException('Invalid model list');
    }
    final rows = body['data'] as List;
    if (!rows.every((r) => r is Map && r['id'] is String && (r['id'] as String).length <= 256)) {
      throw const FormatException('Invalid model identity');
    }
    return rows.map((r) => (r as Map)['id'] as String).toSet().toList();
  }

  @override
  Future<AccountSummary> verifyToken(String token, AppSettings settings) =>
      verifyCandidate(
          NovelAiCredentialSnapshot(
              const NovelAiAccount(
                  id: 'verify', label: 'Official', method: 'token'),
              token.trim()),
          settings);

  @override
  Future<AccountSummary> fetchAccount(String token, AppSettings settings) =>
      _run(token, settings, (snapshot, frozen) async {
        try {
          return await verifyCandidate(snapshot, frozen);
        } catch (_) {
          return const AccountSummary(hasToken: true, stale: true);
        }
      });
  @override
  Future<int?> requestOfficialGenerationPrice(
          String token, AppSettings settings, GenerateParams params) =>
      _run(token, settings, (snapshot, frozen) async {
        if (snapshot.profile.relay) {
          return null; // Unknown relay read-only/price routes: never probe.
        }
        try {
          final payload = await super
              .buildPayload(token, frozen, params, 1, GenerateExtras());
          final response = await _post(
              snapshot, frozen, '/ai/generate-image/request-price', payload);
          return extractOfficialAnlasPrice(jsonDecode(response.body));
        } catch (_) {
          return null;
        }
      });

  Future<int?> requestStationPrice(String token, AppSettings settings,Map<String,dynamic> payload) =>
      _run(token,settings,(snapshot,frozen) async {
        if(!snapshot.profile.stationPoints) return null;
        final res=await _post(snapshot,frozen,'/ai/generate-image/request-price',payload);
        final data=jsonDecode(res.body);
        return data is Map && data['creditUnit']=='points' && data['officialAnlas']==false &&
            data['price'] is int && data['price']>=0 && data['price']<=9007199254740991 ? data['price'] as int : null;
      });

  @override
  Future<Map<String, dynamic>> buildPayload(String token, AppSettings settings,
          GenerateParams params, int seed, GenerateExtras extras,
          {bool structuredCharacters = true}) =>
      _run(token, settings, (snapshot, frozen) async {
        params = params.normalized(
            allowInpaintModel: params.model.endsWith('-inpainting'));
        final copy = extras.copy();
        validateNaiReferenceExtras(params, copy);
        final referenceModel = naiReferenceModel(params.model);
        final encoded = <VibeTransferItem>[];
        for (final vibe in copy.vibeImages) {
          vibe.validateModel(referenceModel);
          if (!referenceModel.contains('-4') ||
              vibe.matchingEncoding(referenceModel) != null) {
            encoded.add(vibe);
            continue;
          }
          final encodedBytes = snapshot.profile.stationPoints
              ? await _stationEncoder.encode(snapshot.token,referenceModel,
                  await processingImageBytes(base64Decode(vibe.base64.split(',').last)),vibe.infoExtracted,
                  (req,timeout)=>_stationEncodeTransport(snapshot,frozen,req,timeout),_checkCancelled)
              : await _accountEncoding(snapshot, frozen, referenceModel, vibe);
          _checkCancelled();
          encoded.add(VibeTransferItem(
              base64: vibe.base64,
              infoExtracted: vibe.infoExtracted,
              strength: vibe.strength,
              encodings: [
                VibeEncoding(
                    model: referenceModel,
                    infoExtracted: vibe.infoExtracted,
                    encoding: base64Encode(encodedBytes))
              ]));
        }
        copy.vibeImages = encoded;
        // All V4 vibes now carry matching encodings; the inherited pure builder
        // cannot invoke its legacy network encoder/retry path.
        return super.buildPayload(token, frozen, params, seed, copy,
            structuredCharacters: structuredCharacters);
      });

  Future<List<Uint8List>> _generate(NovelAiCredentialSnapshot snapshot,
      AppSettings frozen, Map<String, dynamic> payload) async {
    // Rebuild multipart requests per explicit click, but retain the prepared image
    // bytes, vibe encodings, seed and original account lease across the wait.
    for (;;) {
      try {return await _generateOnce(snapshot,frozen,payload);}
      on StationRejection catch (e) {
        final decide=Zone.current[_stationWaitKey] as Future<bool> Function(StationRejection)?;
        if(decide==null) rethrow;
        if(!await decide(e)) throw const GenerationCancelledException();
        _checkCancelled();
      }
    }
  }

  Future<List<Uint8List>> _generateOnce(NovelAiCredentialSnapshot snapshot, AppSettings frozen, Map<String,dynamic> payload) async {
    final p = Map<String, dynamic>.from(payload['parameters'] as Map);
    final refs =
        (p['director_reference_images'] as List?)?.cast<String>() ?? [];
    http.Response response;
    if (refs.isEmpty) {
      response = await _post(snapshot, frozen, '/ai/generate-image', payload);
    } else {
      final request = http.MultipartRequest(
          'POST', snapshot.imageRoute('/ai/generate-image'));
      p.remove('director_reference_images');
      for (final field in ['image', 'mask']) {
        final value = p[field];
        if (value is String && value.isNotEmpty) {
          request.files.add(http.MultipartFile.fromBytes(
              field, base64Decode(value.split(',').last),
              filename: field, contentType: MediaType('image', 'png')));
          p[field] = field;
        }
      }
      request.files.add(http.MultipartFile.fromString(
          'request', jsonEncode({...payload, 'parameters': p}),
          contentType: MediaType('application', 'json')));
      for (var i = 0; i < refs.length; i++) {
        request.files.add(http.MultipartFile.fromBytes(
            'director_ref_$i', base64Decode(refs[i].split(',').last),
            filename: 'blob', contentType: MediaType('image', 'png')));
      }
      response = await _send(snapshot, frozen, request);
    }
    if(snapshot.profile.relay && ((response.headers['content-type']??'').toLowerCase().split(';').first.trim()=='text/html' ||
        RegExp(r'^\s*<(?:!doctype\s+html|html[\s>]|head[\s>]|body[\s>])',caseSensitive:false)
            .hasMatch(utf8.decode(response.bodyBytes.take(256).toList(),allowMalformed:true)))) {
      throw const NaiHttpException(200,'生图接口返回了网页。请在账户管理核对图片地址与 /v1 前缀，不要使用登录页或控制台地址；未自动重发。',routeReview:true);
    }
    return _images(response.bodyBytes);
  }

  @override
  Future<(List<Uint8List>, int)> generate(String token, AppSettings settings,
          GenerateParams params, GenerateExtras extras,
          {void Function(NaiGenerationPreview)? onPreview}) =>
      _run(token, settings, (snapshot, frozen) async {
        final p = params.normalized();
        final seed =
            p.seedMode != 'random' && p.seed > 0 ? p.seed : randomSeed();
        final payload =
            await buildPayload(token, frozen, p, seed, extras.copy());
        // Raw routes are common to official and explicitly configured relays. No
        // speculative streaming request followed by another billable submission.
        return (await _generate(snapshot, frozen, payload), seed);
      });
  @override
  Future<(List<Uint8List>, int)> img2img(
          String token,
          AppSettings settings,
          GenerateParams params,
          GenerateExtras extras,
          Uint8List imageBytes,
          I2IParams i2i) =>
      _run(token, settings, (snapshot, frozen) async {
        final p = params.normalized();
        // Validate input before payload building or any reference encoding.
        final preparedImage = resizeImageToSize(
            await processingImageBytes(imageBytes), p.width, p.height);
        final seed =
            p.seedMode != 'random' && p.seed > 0 ? p.seed : randomSeed();
        final strength = i2i.strength,
            enhance = i2i.upscaledEnhance,
            noiseSeed = i2i.extraNoiseSeed;
        final payload =
            await buildPayload(token, frozen, p, seed, extras.copy());
        payload['action'] = 'img2img';
        final parameters = payload['parameters'] as Map<String, dynamic>;
        parameters['image'] = base64Encode(preparedImage);
        parameters['strength'] = strength.clamp(0, 1);
        parameters['noise'] = i2i.requestNoise;
        parameters['extra_noise_seed'] =
            noiseSeed > 0 ? noiseSeed : randomSeed();
        if (enhance && p.model.startsWith('nai-diffusion-5-')) {
          parameters['upscaled_enhance'] = true;
        }
        return (await _generate(snapshot, frozen, payload), seed);
      });
  @override
  Future<(List<Uint8List>, int, String)> inpaint(
          String token,
          AppSettings settings,
          GenerateParams params,
          Uint8List imageBytes,
          Uint8List maskBytes,
          String inpaintModel,
          int width,
          int height,
          double strength,
          double noise, {GenerateExtras? extras, InpaintRegion? region}) {
    final taskExtras = focusedInpaintExtras(extras ?? GenerateExtras(),region,width,height);
    return _run(token, settings, (snapshot, frozen) async {
        final p = params.normalized();
        final seed =
            p.seedMode != 'random' && p.seed > 0 ? p.seed : randomSeed();
        final prepared = prepareInpaintAssets(
            await processingImageBytes(imageBytes),
            await processingImageBytes(maskBytes),
            targetWidth: p.width,
            targetHeight: p.height, region:region);
        p
          ..model = inpaintModel
          ..width = prepared.width
          ..height = prepared.height;
        final payload =
            await buildPayload(token, frozen, p, seed, taskExtras);
        payload['action'] = 'infill';
        final parameters = payload['parameters'] as Map<String, dynamic>;
        parameters.addAll({
          'image': base64Encode(prepared.imageBytes),
          'mask': base64Encode(prepared.maskBytes),
          'add_original_image': false,
          'inpaintImg2ImgStrength': strength.clamp(0, 1),
          'strength': 0.7,
          'noise': 0,
          'extra_noise_seed': max(0, seed - 1)
        });
        if (strength.clamp(0, 1) != 1) {
          parameters['img2img'] = {
            'strength': strength.clamp(0, 1),
            'color_correct': true
          };
        }
        final images = await _generate(snapshot, frozen, payload);
        return (
          images.map((b) => compositeInpaintResult(b, prepared)).toList(),
          seed,
          inpaintModel
        );
      });
  }
  @override
  Future<Uint8List> upscale(String token, AppSettings settings,
          Uint8List imageBytes, int scale, String model) =>
      _run(token, settings, (snapshot, frozen) async {
        var input = await processingImageBytes(imageBytes);
        final dims = decodeImageDimensions(input);
        final plan = planUpscale(dims.$1, dims.$2, scale);
        if (plan.exceedsLimit) throw const FormatException('超分尺寸超过限制');
        input = resizeImageToSize(input, plan.inputWidth, plan.inputHeight);
        for (var pass = 0; pass < plan.passes; pass++) {
          final response = await _post(snapshot, frozen, '/ai/upscale',
              buildUpscalePayload(input, model));
          input = (await _images(response.bodyBytes)).first;
          final actual = decodeImageDimensions(input);
          if (actual.$1 != plan.inputWidth * (1 << (pass + 1)) ||
              actual.$2 != plan.inputHeight * (1 << (pass + 1))) {
            throw const FormatException('超分返回尺寸与请求不符');
          }
        }
        return input;
      });
  @override
  Future<List<Uint8List>> augment(
          String token,
          AppSettings settings,
          Uint8List imageBytes,
          int width,
          int height,
          String tool,
          AugmentOptions options) =>
      _run(token, settings, (snapshot, frozen) async {
        final payload = <String, dynamic>{
          'width': width,
          'height': height,
          'req_type': tool,
          'defry': options.defry.clamp(0, 5).round()
        };
        if (tool == 'colorize') payload['prompt'] = options.colorizePrompt;
        if (tool == 'emotion') {
          payload['prompt'] =
              '${options.emotion};;${options.emotionLevel.clamp(0, 5).round()}';
        }
        payload['image'] = base64Encode(await processingImageBytes(imageBytes));
        return _images(
            (await _post(snapshot, frozen, '/ai/augment-image', payload))
                .bodyBytes);
      });
  Future<List<Uint8List>> _images(Uint8List bytes) =>
      decodeNovelAiNativeResponse(bytes, checkCancelled: _checkCancelled);

  AccountSummary _parseAccountData(String body, {bool relay = false}) {
    final data = jsonDecode(body);
    Map<String, dynamic>? map(Object? v) =>
        v is Map ? Map<String, dynamic>.from(v) : null;
    final top = map(data);
    if (top == null) throw const FormatException('Invalid account response');
    final direct = map(top['data']), info = map(top['information']);
    final sub = map(top['subscription']) ??
        map(info?['subscription']) ??
        map(direct?['subscription']) ??
        map(map(direct?['information'])?['subscription']) ??
        top;
    num? finite(Object? value) {
      final n = value is num
          ? value
          : value is String
              ? num.tryParse(value)
              : null;
      return n != null && n.isFinite ? n : null;
    }

    int? credits(Object? value) {
      final n = finite(value);
      return n != null && n >= 0 && n.round() <= 9007199254740991
          ? n.round()
          : null;
    }

    final tierValue = finite(sub['tier']);
    if (tierValue == null ||
        tierValue < 0 ||
        tierValue != tierValue.round() ||
        tierValue > 9007199254740991 ||
        (sub.containsKey('active') && sub['active'] is! bool)) {
      throw const FormatException('Invalid subscription');
    }
    final tier = tierValue.toInt(), steps = sub['trainingStepsLeft'];
    final fixed =
        steps is Map ? credits(steps['fixedTrainingStepsLeft']) : null;
    final purchased =
        steps is Map ? credits(steps['purchasedTrainingSteps']) : null;
    final balance = steps is Map
        ? (fixed != null || purchased != null
            ? credits((fixed ?? 0) + (purchased ?? 0))
            : null)
        : credits(steps);
    final usage = map(sub['usage']);
    final percent = finite(usage?['percent']),
        seconds = finite(usage?['timeUntilNextPercent']);
    final opus = !relay && percent != null && seconds != null
        ? OpusGenerationUsage(
            percent: percent.toDouble(),
            isNegative: usage?['isNegative'] == true,
            timeUntilNextPercent: max(0, seconds.toDouble()))
        : null;
    return AccountSummary(
        hasToken: true,
        anlasBalance: balance,
        tierLevel: tier,
        tierName: switch (tier) {
          0 => 'Paper',
          1 => 'Tablet',
          2 => 'Scroll',
          3 => 'Opus',
          _ => '未知'
        },
        hasActiveSubscription: !relay && sub['active'] != false && tier > 0,
        opusUsage: opus,
        opusUsageUpdatedAt:
            opus == null ? null : DateTime.now().millisecondsSinceEpoch);
  }
}
