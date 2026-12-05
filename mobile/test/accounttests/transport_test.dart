import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image/image.dart' as im;
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/generation_scope.dart';
import 'package:novelai_mobile/services/nai_api.dart';
import 'package:novelai_mobile/services/novelai_accounts.dart';
import 'package:novelai_mobile/services/novelai_account_api.dart';
import 'accounts_test.dart' show memoryVault;

final png = Uint8List.fromList(im.encodePng(im.Image(width: 64, height: 64)));
Future<(NovelAiAccounts, NovelAiAccount)> relayVault() async {
  final v = await memoryVault(legacy: 'official-A');
  final p = await v.add(
      label: 'Relay',
      method: 'relay',
      token: 'relay-B',
      apiBaseUrl: 'https://relay.example/novelai',
      imageBaseUrl: 'https://relay.example/novelai/ai/generate-image');
  await v.activate(p.id);
  return (v, p);
}

void main() {
  test('Med rejects precise images before posting and allows High with the same images', () async {
    final (vault, _) = await relayVault();
    var posts = 0;
    final api = NovelAiAccountApi(vault, clientFactory: (_, __) => MockClient((r) async {
      posts++;
      return http.Response.bytes(png, 200);
    }));
    final p = GenerateParams(model:'nai-diffusion-5-full', effort:'medium', positivePrompt:'test');
    final refs = GenerateExtras(preciseReferences:[PreciseReferenceItem(base64:base64Encode(png))]);
    await expectLater(api.generate('relay-B', AppSettings(), p, refs), throwsA(predicate((e) => e.toString().contains('High'))));
    expect(posts, 0);
    p.effort = 'high';
    await api.generate('relay-B', AppSettings(), p, refs);
    expect(posts, 1);
  });
  test('Enhance sends the five official parameter pairs; plain img2img ignores stale noise', () async {
    final (vault, _) = await relayVault();
    final inputs = <(num, num)>[];
    final api = NovelAiAccountApi(vault, clientFactory: (_, __) => MockClient((r) async {
      final p = jsonDecode(r.body)['parameters'];
      inputs.add((p['strength'] as num, p['noise'] as num));
      return http.Response.bytes(png, 200);
    }));
    for (final i2i in [
      for (var level = 1; level <= 5; level++)
        I2IParams.enhance(level, upscaledEnhance: false, extraNoiseSeed: 0),
      I2IParams(strength: .3, noise: .9),
    ]) {
      await api.img2img('relay-B', AppSettings(), GenerateParams(width: 64, height: 64, positivePrompt: 'test'),
          GenerateExtras(), png, i2i);
    }
    expect(inputs, [(0.2, 0), (0.4, 0), (0.5, 0), (0.6, 0), (0.7, 0.1), (0.3, 0)]);
  });

  test(
      'selected relay refreshes declared read-only route; generation remains one POST and no official fallback',
      () async {
    final (vault, _) = await relayVault();
    final calls = <http.Request>[];
    final api = NovelAiAccountApi(vault,
        clientFactory: (_, __) => MockClient((r) async {
              calls.add(r);
              return http.Response.bytes(png, 200);
            }));
    final settings = AppSettings.fromJson({'allowCustomEndpointFallback': true});
    final summary = await api.fetchAccount('relay-B', settings);
    expect(summary.anlasBalance, isNull);
    expect(
        await api.requestOfficialGenerationPrice(
            'relay-B', settings, GenerateParams()),
        isNull);
    expect(calls.single.method, 'GET');
    expect(calls.single.url.toString(), 'https://relay.example/novelai/user/data');
    calls.clear();
    final result = await api.generate('relay-B', settings,
        GenerateParams(positivePrompt: 'test'), GenerateExtras());
    expect(result.$1.single, png);
    expect(calls.single.url.toString(),
        'https://relay.example/novelai/ai/generate-image');
    expect(calls.single.headers['Authorization'], 'Bearer relay-B');
    expect(calls.single.followRedirects, false);
    expect(calls.single.maxRedirects, 0);
    expect(jsonDecode(calls.single.body)['action'], 'generate');
  });
  for (final slot in ['imageBaseUrl', 'apiBaseUrl']) {
    test('disabled legacy relay ($slot) remains unselected; no official generation', () async {
      final settings = AppSettings.fromJson({slot:'https://relay.example/legacy',
        'allowCustomEndpoint':false,'allowCustomEndpointFallback':true});
      final vault = await memoryVault(legacy:'fixture-relay-key',settings:settings);
      expect(vault.active,isNull);
      final profile=vault.profiles.single;
      expect(profile.method,'relay');
      expect(profile.imageBaseUrl,'https://relay.example/legacy');
      expect(profile.apiBaseUrl,'https://relay.example/legacy');
      var calls=0;
      final api=NovelAiAccountApi(vault,clientFactory:(_,__)=>MockClient((r)async {
        calls++;return http.Response('not expected',403);
      }));
      await expectLater(api.generate('fixture-relay-key',settings,GenerateParams(positivePrompt:'test'),GenerateExtras()),throwsA(anything));
      expect(calls,0);
    });
  }
  for (final status in [301, 302, 307, 308, 400, 401, 403, 422, 429, 500]) {
    test('HTTP $status never resubmits, changes model or leaks relay token',
        () async {
      final (vault, _) = await relayVault();
      var calls = 0;
      final api = NovelAiAccountApi(vault,
          clientFactory: (_, __) => MockClient((r) async {
                calls++;
                expect(r.url.host, 'relay.example');
                return http.Response('secret response body', status, headers: {
                  'location': 'https://image.novelai.net/ai/generate-image',
                  'retry-after': '1'
                });
              }));
      await expectLater(
          api.generate('relay-B', AppSettings.fromJson({'allowCustomEndpointFallback': true}),
              GenerateParams(positivePrompt: 'test'), GenerateExtras()),
          throwsA(isA<NaiHttpException>().having(
              (e) => e.message, 'redacted', isNot(contains('secret')))));
      expect(calls, 1);
      expect(api.inFlight, false);
      expect(vault.locked, false);
    });
  }
  test('inflight snapshot denies switching even while client creation awaits',
      () async {
    final (vault, _) = await relayVault();
    final gate = Completer<void>();
    final entered = Completer<void>();
    final settings = AppSettings();
    final api = NovelAiAccountApi(vault, clientFactory: (s, u) async {
      entered.complete();
      await gate.future;
      expect(s.imageBaseUrl, 'https://relay.example/novelai');
      return MockClient((r) async {
        expect(r.url.host, 'relay.example');
        expect(r.headers['Authorization'], 'Bearer relay-B');
        return http.Response.bytes(png, 200);
      });
    });
    final result = api.generate('relay-B', settings,
        GenerateParams(positivePrompt: 'test'), GenerateExtras());
    await entered.future;
    settings.imageBaseUrl = 'https://wrong.example';
    await expectLater(vault.activate('legacy-v1'), throwsStateError);
    gate.complete();
    await result;
    await vault.activate('legacy-v1');
    expect(vault.active!.token, 'official-A');
    await expectLater(
        api.generate('relay-B', settings, GenerateParams(), GenerateExtras()),
        throwsStateError);
  });
  test('cancelled GenerationScope releases leases and prevents requests',
      () async {
    final (vault, _) = await relayVault();
    var calls = 0;
    final api = NovelAiAccountApi(vault, clientFactory: (_, __) {
      calls++;
      return MockClient((_) async => http.Response.bytes(png, 200));
    });
    final scope = GenerationScope()..cancel();
    await expectLater(
        scope.run(() => api.generate(
            'relay-B', AppSettings(), GenerateParams(), GenerateExtras())),
        throwsStateError);
    expect(calls, 0);
    expect(vault.locked, false);
    expect(api.inFlight, false);
  });
  test('all tools use selected raw routes, not disabled preview', () async {
    final (vault, _) = await relayVault();
    final calls = <http.Request>[];
    final api = NovelAiAccountApi(vault,
        clientFactory: (_, __) => MockClient((r) async {
              calls.add(r);
              if (r.url.path.endsWith('/upscale')) {
                final body = jsonDecode(r.body);
                final input =
                    im.decodePng(base64Decode(body['image'] as String))!;
                return http.Response.bytes(
                    im.encodePng(im.Image(
                        width: input.width * 2, height: input.height * 2)),
                    200);
              }
              return http.Response.bytes(png, 200);
            }));
    final mask = im.Image(width: 64, height: 64);
    im.fill(mask, color: im.ColorRgb8(255, 255, 255));
    final maskBytes = Uint8List.fromList(im.encodePng(mask));
    final p = GenerateParams(width: 64, height: 64, positivePrompt: 'test');
    await api.img2img(
        'relay-B', AppSettings(), p, GenerateExtras(), png, I2IParams());
    await api.inpaint('relay-B', AppSettings(), p, png, maskBytes,
        'nai-diffusion-5-full-inpainting', 64, 64, 1, 0);
    await api.upscale('relay-B', AppSettings(), png, 2, p.model);
    await api.augment(
        'relay-B', AppSettings(), png, 64, 64, 'colorize', AugmentOptions());
    expect(calls.map((r) => r.url.path).toList(), [
      '/novelai/ai/generate-image',
      '/novelai/ai/generate-image',
      '/novelai/ai/upscale',
      '/novelai/ai/augment-image'
    ]);
    for (final r in calls) {
      expect(r.headers['Authorization'], 'Bearer relay-B');
      expect(r.followRedirects, false);
    }
  });
  test(
      'official token verification is GET-only on fixed HTTPS despite mutable settings',
      () async {
    final vault = await memoryVault(legacy: 'official-A');
    final api = NovelAiAccountApi(vault,
        clientFactory: (_, __) => MockClient((r) async {
              expect(r.method, 'GET');
              expect(r.url.toString(), 'https://image.novelai.net/user/data');
              expect(r.followRedirects, false);
              return http.Response(
                  '{"subscription":{"tier":3,"active":true,"trainingStepsLeft":{"fixedTrainingStepsLeft":10,"purchasedTrainingSteps":20}}}',
                  200);
            }));
    final account = await api.verifyToken(
        'new-official', AppSettings()..imageBaseUrl = 'https://relay.example');
    expect(account.anlasBalance, 30);
    expect(account.tierLevel, 3);
  });
  test('cancel during asynchronous client creation prevents any paid submit',
      () async {
    final (vault, _) = await relayVault();
    final gate = Completer<void>(), entered = Completer<void>();
    var calls = 0;
    final api = NovelAiAccountApi(vault, clientFactory: (_, __) async {
      entered.complete();
      await gate.future;
      return MockClient((r) async {
        calls++;
        return http.Response.bytes(png, 200);
      });
    });
    final pending = api.generate(
        'relay-B', AppSettings(), GenerateParams(), GenerateExtras());
    await entered.future;
    api.cancelActiveGeneration();
    gate.complete();
    await expectLater(pending, throwsA(isA<GenerationCancelledException>()));
    expect(calls, 0);
    expect(api.inFlight, false);
    expect(vault.locked, false);
  });
  test('V4 raw vibe uses selected encoder once before one generation',
      () async {
    final (vault, _) = await relayVault();
    final routes = <String>[];
    final api = NovelAiAccountApi(vault,
        clientFactory: (_, __) => MockClient((r) async {
              routes.add(r.url.path);
              expect(r.url.host, 'relay.example');
              expect(r.headers['Authorization'], 'Bearer relay-B');
              if (r.url.path.endsWith('/encode-vibe')) {
                return http.Response.bytes([1,2,3],200,
                  headers:{'content-type':'application/binary'});
              }
              return http.Response.bytes(png, 200);
            }));
    await api.generate(
        'relay-B',
        AppSettings(),
        GenerateParams(model: 'nai-diffusion-4-5-full'),
        GenerateExtras(
            vibeImages: [VibeTransferItem(base64: base64Encode(png))]));
    expect(routes, ['/novelai/ai/encode-vibe', '/novelai/ai/generate-image']);
  });
  test('station recovers before generation without replay', () async {
    final v=await memoryVault(legacy:'official-A');
    final a=await v.add(label:'station',method:'relay',token:'relay-B',apiBaseUrl:'https://nai.langbai.cc',imageBaseUrl:'https://nai.langbai.cc');
    await v.activate(a.id);
    final routes=<String>[];
    final api=NovelAiAccountApi(v,clientFactory:(_,__)=>MockClient((r)async{
      routes.add('${r.method} ${r.url.path}');expect(r.url.origin,'https://nai.langbai.cc');expect(r.headers['Authorization'],'Bearer relay-B');
      if(r.url.path.endsWith('/encode-vibe'))return http.Response('',502);
      if(r.url.path.endsWith('/result')){
        expect(r.url.queryParameters['key'],matches(RegExp(r'^[0-9a-f]{64}$')));
        if(routes.length==2)return http.Response('{"status":"dispatched"}',202,headers:{'content-type':'application/json','retry-after':'0'});
        return http.Response.bytes([1,2,3],200,headers:{'content-type':'application/binary'});
      }
      expect(jsonDecode(r.body)['parameters']['reference_image_multiple'],['AQID']);
      return http.Response.bytes(png,200);
    }));
    await api.generate('relay-B',AppSettings(),GenerateParams(model:'nai-diffusion-4-5-full'),GenerateExtras(vibeImages:[VibeTransferItem(base64:base64Encode(png))]));
    expect(routes,['POST /ai/encode-vibe','GET /ai/encode-vibe/result','GET /ai/encode-vibe/result','POST /ai/generate-image']);
  });
  test('concurrent requests join one encode; different account, model or information cannot reuse it',() async {
    final (vault,_) = await relayVault();
    final first=Completer<void>(), release=Completer<void>();
    final calls=<String>[];
    final api=NovelAiAccountApi(vault,clientFactory:(_,__)=>MockClient((r) async {
      expect(r.url.path,endsWith('/encode-vibe'));
      calls.add(r.headers['Authorization']!);
      if(calls.length==1){first.complete();await release.future;}
      return http.Response.bytes([1,2,3],200,headers:{'content-type':'application/binary'});
    }));
    Future<void> build(String token, String model, double info) async {
      await api.buildPayload(token,AppSettings(),GenerateParams(model:model),42,
        GenerateExtras(vibeImages:[VibeTransferItem(base64:base64Encode(png),infoExtracted:info)]));
    }
    const model='nai-diffusion-4-5-full';
    final a=build('relay-B',model,1);await first.future;
    final b=build('relay-B',model,1);release.complete();await Future.wait([a,b]);
    expect(calls.length,1);
    await build('relay-B',model,0.7);await build('relay-B','nai-diffusion-4-full',1);
    final other=await vault.add(label:'second',method:'relay',token:'relay-C',
        apiBaseUrl:'https://relay.example/novelai',imageBaseUrl:'https://relay.example/novelai');
    await vault.activate(other.id);
    await build('relay-C',model,1);
    expect(calls,['Bearer relay-B','Bearer relay-B','Bearer relay-B','Bearer relay-C']);
  });
  for (final relay in [false,true]) {
    test('two distinct vibes across ten generations encode twice (relay=$relay)', () async {
      final vault = relay ? (await relayVault()).$1 : await memoryVault(legacy:'official-A');
      var encodes=0, generations=0;
      final api=NovelAiAccountApi(vault,clientFactory:(_,__)=>MockClient((r) async {
        if(r.url.path.endsWith('/encode-vibe')){
          encodes++;
          return http.Response.bytes([1,2,3],200,headers:{'content-type':'application/binary'});
        }
        generations++;
        return http.Response.bytes(png,200);
      }));
      final model='nai-diffusion-4-5-full', token=relay?'relay-B':'official-A';
      final extra=GenerateExtras(vibeImages:[VibeTransferItem(base64:base64Encode(png)),
          VibeTransferItem(base64:base64Encode(im.encodePng(im.Image(width:32,height:32))))]);
      final params=GenerateParams(model:model);
      for(var i=0;i<10;i++) {await api.generate(token,AppSettings(),params,extra);}
      expect([encodes,generations,api.countCachedVibes(model,extra)],[2,10,2]);
    });
  }
  for (final (shared, mime, bytes, accepted) in <(bool,String?,List<int>,bool)>[
    (false,null,[1,2,3],true), (true,null,[1,2,3],false),
    (false,'text/plain',[1,2,3],false), (false,null,[],false),
    (false,null,utf8.encode('<html>gateway error</html>'),false),
    (false,null,utf8.encode('{"error":"busy"}'),false),
    (false,null,utf8.encode('[]'),false),
  ]) {
    test('Vibe MIME boundary shared=$shared mime=$mime bytes=$bytes',() async {
      final origin=shared?'https://nai.pkppkq.bond':'https://relay.example';
      final vault=await memoryVault(legacy:'official-A');
      final account=await vault.add(label:'fixture',method:'relay',token:'relay-B',apiBaseUrl:origin,imageBaseUrl:origin);
      await vault.activate(account.id);
      final paths=<String>[];
      final api=NovelAiAccountApi(vault,clientFactory:(_,__)=>MockClient((r) async {
        paths.add(r.url.path);
        if (r.url.path.endsWith('/encode-vibe')) return http.Response.bytes(bytes,200,headers:{if(mime!=null)'content-type':mime});
        return http.Response.bytes(png,200);
      }));
      const model='nai-diffusion-4-5-full';
      final extras=GenerateExtras(vibeImages:[VibeTransferItem(base64:base64Encode(png))]);
      final attempt=api.generate('relay-B',AppSettings(),GenerateParams(model:model),extras);
      if (accepted) { await attempt; } else { await expectLater(attempt,throwsFormatException); }
      expect(paths,['/ai/encode-vibe',if(accepted)'/ai/generate-image']);
      expect(api.countCachedVibes(model,extras),accepted?1:0);
    });
  }
  for(final mode in ['ok','html','504','timeout']) {
    test('shared Vibe result gates generation: $mode',()async{
      const origin='https://nai.pkppkq.bond';
      final vault=await memoryVault(legacy:'official-A');
      final profile=await vault.add(label:'fixture',method:'relay',token:'relay-B',apiBaseUrl:origin,imageBaseUrl:origin);
      await vault.activate(profile.id);
      final calls=<String>[];
      final api=NovelAiAccountApi(vault,clientFactory:(_,__)=>MockClient((r)async{
        expect(r.url.origin,origin);calls.add(r.url.path);
        if(r.url.path=='/ai/encode-vibe'){
          if(mode=='timeout')throw TimeoutException('fixture');
          if(mode=='504')return http.Response('',504);
          return http.Response.bytes(mode=='ok'?[1,2,3]:utf8.encode('<html>gateway</html>'),200,headers:{'content-type':'application/octet-stream'});
        }
        expect(jsonDecode(r.body)['parameters']['reference_image_multiple'],['AQID']);
        return http.Response.bytes(png,200);
      }));
      final result=api.generate('relay-B',AppSettings(),GenerateParams(model:'nai-diffusion-4-5-full'),GenerateExtras(vibeImages:[VibeTransferItem(base64:base64Encode(png))]));
      if(mode=='ok'){await result;}else{await expectLater(result,throwsA(anything));}
      expect(calls,['/ai/encode-vibe',if(mode=='ok')'/ai/generate-image']);
    });
  }
}
