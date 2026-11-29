import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/novelai_account_api.dart';
import 'package:novelai_mobile/services/novelai_accounts.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'accounttests/accounts_test.dart' show memoryVault;
import 'android_generate_layout_test.dart' show pumpCreate, withTestPlatform;

Future<AppState> station(
    Future<http.Response> Function(http.Request) respond) async {
  final vault = await memoryVault(legacy: 'test-official');
  final entry = await vault.add(
      label: 'test',
      method: 'relay',
      token: 'test-key',
      apiBaseUrl: 'https://nai.langbai.cc',
      imageBaseUrl: 'https://nai.langbai.cc');
  await vault.activate(entry.id);
  return AppState(
      storage: NovelAiAccountStorage(vault),
      api: NovelAiAccountApi(vault,
          clientFactory: (_, __) => MockClient(respond)))
    ..account = const AccountSummary(hasToken: true)
    ..params = GenerateParams(
        positivePrompt: 'private-fixture',
        width: 1024,
        height: 1024,
        steps: 28,
        model: 'nai-diffusion-5-full');
}

class UiState extends AppState {
  @override
  bool get stationBilling => true;
  int remaining = 18;
  @override
  int get stationSeconds => remaining;
  void advance() {
    remaining = 0;
    notifyListeners();
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => SharedPreferences.setMockInitialValues({}));
  test(
      'only exact native HTTPS origin; only definite structured rejections with integer seconds',
      () {
    for (final base in [
      'http://nai.langbai.cc',
      'https://nai.langbai.cc.example',
      'https://other.test',
      'https://nai.langbai.cc:444',
      'https://key@nai.langbai.cc'
    ]) {
      expect(
          NovelAiAccount(
                  id: 'a', label: '', method: 'relay', imageBaseUrl: base)
              .stationPoints,
          isFalse);
    }
    expect(
        const NovelAiAccount(
                id: 'a',
                label: '',
                method: 'official-token',
                imageBaseUrl: 'https://nai.langbai.cc')
            .stationPoints,
        isFalse);
    for (final (status, code, header, ok) in [
      (429, 'QUEUE_FULL', '18', true),
      (429, 'QUEUE_TIMEOUT', '0', true),
      (503, 'UPSTREAM_ANLAS_INSUFFICIENT', '1', true),
      (503, 'GENERATION_UNKNOWN', '2', false),
      (504, 'QUEUE_TIMEOUT', '7', false),
      (403, 'QUEUE_FULL', '7', false),
      (429, 'QUEUE_FULL', '-1', false),
      (429, 'QUEUE_FULL', '1.5', false),
      (429, 'QUEUE_FULL', '', false)
    ]) {
      final r = http.Response(
          jsonEncode({
            'error': {'code': code}
          }),
          status,
          headers: {if (header.isNotEmpty) 'retry-after': header});
      expect(StationRejection.parse(r) != null, ok);
    }
  });
  test(
      'read-only price uses effective reference counts and zero; stale quote cannot replace new one',
      () async {
    final delayed = Completer<http.Response>(), seen = Completer<void>();
    var calls = 0;
    final s = await station((r) async {
      expect(r.url.path, '/ai/generate-image/request-price');
      expect(r.headers['Authorization'], 'Bearer test-key');
      final b = jsonDecode(r.body);
      final p = b['parameters'];
      expect([
        b['model'],
        b['action'],
        p['width'],
        p['height'],
        p['steps'],
        p['n_samples']
      ], [
        'nai-diffusion-5-full',
        'generate',
        1024,
        1024,
        28,
        1
      ]);
      expect(r.body, isNot(contains('private-fixture')));
      calls++;
      if (calls == 1) {
        expect(p['director_reference_images'], isNull);
        seen.complete();
        return delayed.future;
      }
      expect(p['director_reference_images'], hasLength(3));
      return http.Response(
          jsonEncode({
            'price': calls == 2
                ? 215
                : calls == 3
                    ? 0
                    : -1,
            'creditUnit': 'points',
            'officialAnlas': false
          }),
          200);
    });
    addTearDown(s.dispose);
    final old = s.refreshGenerationQuote();
    await seen.future;
    s.extras.preciseReferences =
        List.filled(3, const PreciseReferenceItem(base64: 'private-fixture'));
    s.batchCount = 2;
    await s.refreshGenerationQuote();
    expect(s.stationPerImage! * s.stationCount, 430);
    delayed.complete(http.Response(
        '{"price":35,"creditUnit":"points","officialAnlas":false}', 200));
    await old;
    expect(s.stationPerImage, 215);
    await s.refreshGenerationQuote();
    expect(s.stationPerImage, 0);
    await s.refreshGenerationQuote();
    expect(s.stationPerImage, isNull);
    expect(calls, 4);
  });
  for(final cancelRoute in [true,false]){
    test('holds unfinished queue on 404 until explicit action; cancel=$cancelRoute',()async{
      var posts=0;
      final s=await station((r)async{
        if(r.method=='GET')return http.Response('{"subscription":{"active":true,"tier":1}}',200);
        if(r.url.path.endsWith('request-price'))return http.Response('{"price":1,"creditUnit":"points"}',200);
        posts++;return http.Response(posts==1?'{"error":{"message":"Invalid URL"}}':'',posts==1?404:403);
      });
      addTearDown(s.dispose);s.batchCount=3;final run=s.generate();
      for(var i=0;i<80&&!s.queuePaused;i++){await Future<void>.delayed(const Duration(milliseconds:10));}
      expect(s.queuePaused,true,reason:s.status);await Future<void>.delayed(const Duration(milliseconds:300));expect(posts,1);
      if(cancelRoute){s.cancelGeneration();}else{s.toggleQueuePause();}
      await run;expect(posts,cancelRoute?1:2);
    });
  }
  for (final cancel in [false, true]) {
    test('real mobile queue: deadline never resubmits, cancel=$cancel',
        () async {
      final bodies = <String>[];
      final s = await station((r) async {
        if (r.method == 'GET') {
          return http.Response(
              '{"subscription":{"active":true,"tier":1,"trainingStepsLeft":{"fixedTrainingStepsLeft":1000,"purchasedTrainingSteps":0}}}',
              200);
        }
        expect(r.url.path, '/ai/generate-image');
        bodies.add(r.body);
        return bodies.length == 1
            ? http.Response('{"error":{"code":"QUEUE_FULL"}}', 429,
                headers: {'retry-after': '1'})
            : http.Response('', 403);
      });
      addTearDown(s.dispose);
      final run = s.generate();
      for (var i = 0; i < 100 && s.stationWait == null; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
      }
      expect(s.stationWait?.code, 'QUEUE_FULL', reason: s.status);
      expect(s.stationSeconds, 1);
      s.retryStationManually();
      await s.enqueueGeneration();
      expect(s.generationQueue, isEmpty);
      if (cancel) {
        s.cancelGeneration();
      } else {
        s.params.positivePrompt = 'changed-after-first-post';
        await Future<void>.delayed(const Duration(milliseconds: 1100));
        expect(s.stationSeconds, 0);
        expect(bodies, hasLength(1));
        s.retryStationManually();
        s.retryStationManually();
      }
      await run;
      expect(bodies, hasLength(cancel ? 1 : 2));
      if (!cancel) expect(bodies.first, bodies.last);
      expect(s.stationWait, isNull);
    });
  }
  for (final platform in [TargetPlatform.android, TargetPlatform.iOS]) {
    testWidgets(
        'embedded countdown and manual-only control on ${platform.name}',
        (tester) async {
      await withTestPlatform(tester, platform, () async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        final s = UiState()
          ..settings.autoComplete = false
          ..busy = true
          ..generationQueueRunning = true
          ..queueProgress = const GenerationQueueProgress(total: 1)
          ..stationWait = StationRejection(429, 'QUEUE_TIMEOUT', 18);
        addTearDown(s.dispose);
        await pumpCreate(tester, s);
        await tester.pump();
        expect(
            find.textContaining('排队超时 · 尚未提交，未扣点。建议 18 秒后重试。'), findsWidgets);
        expect(
            tester
                .widget<TextButton>(find.widgetWithText(TextButton, '重试').first)
                .onPressed,
            isNull);
        expect(find.textContaining('取消等待'), findsWidgets);
        s.advance();
        await tester.pump();
        expect(find.textContaining('现在可以手动重试'), findsWidgets);
        expect(
            tester
                .widget<TextButton>(find.widgetWithText(TextButton, '重试').first)
                .onPressed,
            isNotNull);
        expect(tester.takeException(), isNull);
      });
    });
    testWidgets('visible site price + detailed breakdown on ${platform.name}',
        (tester) async {
      await withTestPlatform(tester, platform, () async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        final s = UiState()
          ..settings.autoComplete = false
          ..stationPerImage = 215
          ..batchCount = 2;
        s.extras.preciseReferences =
            List.filled(3, const PreciseReferenceItem(base64: ''));
        addTearDown(s.dispose);
        await pumpCreate(tester, s);
        await tester.pump();
        final selector =
            platform == TargetPlatform.android ? '预计消耗 430 站内积分' : '报价明细';
        final button = find.text(selector).first;
        await tester.ensureVisible(button);
        await tester.tap(button);
        await tester.pumpAndSettle();
        expect(find.textContaining('精准参考 3 张'), findsWidgets);
        expect(find.textContaining('215 积分/张 × 2 张'), findsWidgets);
        expect(find.textContaining('询价不提交生成'), findsWidgets);
        expect(tester.takeException(), isNull);
      });
    });
  }
}
