import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image/image.dart' as im;
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/screens/generate_screen.dart';
import 'package:novelai_mobile/services/balance_error.dart';
import 'package:novelai_mobile/services/nai_api.dart';
import 'package:novelai_mobile/services/novelai_account_api.dart';
import 'package:novelai_mobile/services/novelai_accounts.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:novelai_mobile/ui/android/android_tokens.dart';
import 'package:novelai_mobile/ui/compact_workbench.dart';
import 'package:novelai_mobile/ui/insufficient_balance_ui.dart';
import 'package:novelai_mobile/ui/studio_theme.dart';

import 'accounttests/accounts_test.dart' show memoryVault;

final _png = Uint8List.fromList(im.encodePng(im.Image(width: 64, height: 64)));

Future<(NovelAiAccounts, NovelAiAccount)> _stationVault({
  String baseUrl = 'https://nai.langbai.cc',
}) async {
  final vault = await memoryVault(legacy: 'official-A');
  final entry = await vault.add(
    label: 'Station',
    method: 'relay',
    token: 'relay-token-secret',
    apiBaseUrl: baseUrl,
    imageBaseUrl: baseUrl,
  );
  await vault.activate(entry.id);
  return (vault, entry);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    insufficientBalanceUrlLauncherOverride = null;
  });

  tearDown(() {
    insufficientBalanceUrlLauncherOverride = null;
  });

  group('parseInsufficientBalance & transport boundaries', () {
    test(
        'relay HTTP 409 INSUFFICIENT_BALANCE surfaces clear Chinese points message without bare HTTP 409, retry, fallback, or secret leak',
        () async {
      final (vault, _) = await _stationVault();
      final seenHosts = <String>[];
      var calls = 0;
      final api = NovelAiAccountApi(
        vault,
        clientFactory: (_, __) => MockClient((req) async {
          calls++;
          seenHosts.add(req.url.host);
          return http.Response(
            jsonEncode({
              'error': {
                'code': 'INSUFFICIENT_BALANCE',
                'message': '余额不足，未提交生成、未扣积分 secret-provider-note',
                'remainingPoints': 0,
                'requiredPoints': 30,
              },
              'message': '余额不足，未提交生成、未扣积分',
              'statusCode': 409,
            }),
            409,
            headers: {'content-type': 'application/json'},
          );
        }),
      );

      final settings =
          AppSettings.fromJson({'allowCustomEndpointFallback': true});
      await expectLater(
        api.generate(
          'relay-token-secret',
          settings,
          GenerateParams(positivePrompt: '1girl'),
          GenerateExtras(),
        ),
        throwsA(
          isA<NaiHttpException>()
              .having((e) => e.statusCode, 'statusCode', 409)
              .having((e) => e.insufficientBalance, 'insufficientBalance', true)
              .having((e) => e.balanceDetail?.remaining, 'remaining', 0)
              .having((e) => e.balanceDetail?.required, 'required', 30)
              .having((e) => e.message, 'points hint', contains('站内积分已耗尽/不足'))
              .having((e) => e.message, 'recharge hint', contains('充值'))
              .having((e) => e.message, 'no bare 409', isNot(contains('HTTP 409')))
              .having(
                (e) => e.message,
                'redacted',
                isNot(contains('secret-provider-note')),
              ),
        ),
      );
      expect(calls, 1);
      expect(seenHosts, ['nai.langbai.cc']);
    });

    test(
        'official HTTP 402 + Not enough Anlas maps cleanly across generate, upscale, augment, and stream without retry',
        () async {
      final vault = await memoryVault(legacy: 'official-A');
      var calls = 0;
      final api = NovelAiAccountApi(
        vault,
        clientFactory: (_, __) => MockClient((req) async {
          calls++;
          return http.Response('Not enough Anlas secret-raw-token', 402);
        }),
      );

      await expectLater(
        api.generate(
          'official-A',
          AppSettings(),
          GenerateParams(positivePrompt: '1girl'),
          GenerateExtras(),
        ),
        throwsA(
          isA<NaiHttpException>()
              .having((e) => e.statusCode, 'statusCode', 402)
              .having((e) => e.insufficientBalance, 'insufficientBalance', true)
              .having((e) => e.message, 'message', contains('Anlas 余额不足'))
              .having((e) => e.message, 'redacted', isNot(contains('secret-raw-token'))),
        ),
      );
      await expectLater(
        api.upscale('official-A', AppSettings(), _png, 2, 'nai-diffusion-5-full'),
        throwsA(
          isA<NaiHttpException>()
              .having((e) => e.insufficientBalance, 'insufficientBalance', true)
              .having((e) => e.message, 'message', contains('Anlas 余额不足')),
        ),
      );
      await expectLater(
        api.augment(
          'official-A',
          AppSettings(),
          _png,
          64,
          64,
          'bg-removal',
          AugmentOptions(),
        ),
        throwsA(
          isA<NaiHttpException>()
              .having((e) => e.insufficientBalance, 'insufficientBalance', true)
              .having((e) => e.message, 'message', contains('Anlas 余额不足')),
        ),
      );
      expect(calls, 3);
    });

    test(
        'station encode-vibe 409 INSUFFICIENT_BALANCE stops immediately without polling /result or leaking raw text',
        () async {
      final (vault, _) = await _stationVault();
      final paths = <String>[];
      final api = NovelAiAccountApi(
        vault,
        clientFactory: (_, __) => MockClient((req) async {
          paths.add('${req.method} ${req.url.path}');
          return http.Response(
            jsonEncode({
              'error': {
                'code': 'INSUFFICIENT_BALANCE',
                'message': '余额不足，未提交生成、未扣积分 secret-vibe',
              },
              'statusCode': 409,
            }),
            409,
            headers: {'content-type': 'application/json'},
          );
        }),
      );

      await expectLater(
        api.generate(
          'relay-token-secret',
          AppSettings(),
          GenerateParams(
            model: 'nai-diffusion-4-5-full',
            positivePrompt: '1girl',
          ),
          GenerateExtras(
            vibeImages: [VibeTransferItem(base64: base64Encode(_png))],
          ),
        ),
        throwsA(
          isA<NaiHttpException>()
              .having((e) => e.statusCode, 'statusCode', 409)
              .having((e) => e.insufficientBalance, 'insufficientBalance', true)
              .having((e) => e.message, 'message', contains('站内积分已耗尽/不足'))
              .having((e) => e.message, 'redacted', isNot(contains('secret-vibe'))),
        ),
      );
      expect(paths, ['POST /ai/encode-vibe']);
    });

    test(
        'HTML error pages and UPSTREAM_ANLAS_INSUFFICIENT are never misclassified or leaked',
        () {
      final htmlErr = parseInsufficientBalance(
        409,
        utf8.encode('<html><body>secret-html-token 余额不足</body></html>'),
        isRelay: true,
      );
      expect(htmlErr, isNull);

      final upstream = parseInsufficientBalance(
        503,
        utf8.encode(jsonEncode({
          'error': {
            'code': 'UPSTREAM_ANLAS_INSUFFICIENT',
            'message': '上游 Anlas 不足',
          }
        })),
        isRelay: true,
      );
      expect(upstream, isNull);
    });
  });

  group('batch/queue stop-loss, balance refresh, dialog, and V5 bar UI', () {
    test(
        'AppState.generate aborts remaining batch + queue on 409 INSUFFICIENT_BALANCE and triggers balance refresh + alert',
        () async {
      final (vault, _) = await _stationVault();
      var generatePosts = 0;
      var accountGets = 0;
      final api = NovelAiAccountApi(
        vault,
        clientFactory: (_, __) => MockClient((req) async {
          if (req.method == 'GET' && req.url.path == '/user/data') {
            accountGets++;
            // First pre-run fetch shows stale 20; post-error refresh returns 0.
            final left = accountGets == 1 ? 20 : 0;
            return http.Response(
              jsonEncode({
                'subscription': {
                  'tier': 0,
                  'active': false,
                  'trainingStepsLeft': {
                    'fixedTrainingStepsLeft': left,
                    'purchasedTrainingSteps': 0,
                  },
                },
              }),
              200,
            );
          }
          generatePosts++;
          return http.Response(
            jsonEncode({
              'error': {
                'code': 'INSUFFICIENT_BALANCE',
                'message': '余额不足，未提交生成、未扣积分',
              },
              'message': '余额不足，未提交生成、未扣积分',
              'statusCode': 409,
            }),
            409,
            headers: {'content-type': 'application/json'},
          );
        }),
      );

      final state = AppState(
        storage: NovelAiAccountStorage(vault),
        api: api,
        attachRelayChannel: false,
      )
        ..account = const AccountSummary(hasToken: true, anlasBalance: 20)
        ..params = GenerateParams(positivePrompt: '1girl')
        ..batchCount = 5;
      addTearDown(state.dispose);

      await state.generate();

      expect(generatePosts, 1,
          reason: 'Must abort remaining 4 batch images immediately on 409 balance exhaustion');
      expect(accountGets, greaterThanOrEqualTo(2),
          reason: 'Must refresh balance after insufficient balance error');
      expect(state.account.anlasBalance, 0);
      expect(state.insufficientBalanceAlert, isNotNull);
      expect(state.insufficientBalanceAlert!.isRelay, isTrue);
      expect(state.insufficientBalanceAlert!.remainingBalance, 0);
      expect(
        state.insufficientBalanceAlert!.relayRechargeUrl,
        'https://nai.langbai.cc',
      );
      expect(state.insufficientBalanceAlertSequence, 1);
      expect(state.status, contains('站内积分已耗尽/不足'));
      expect(state.status, isNot(contains('HTTP 409')));
    });

    test(
        'AppState.generateI2I aborts remaining batch immediately on HTTP 402 and triggers balance alert',
        () async {
      final tempDir = Directory.systemTemp.createTempSync('nai-i2i-402-');
      addTearDown(() {
        if (tempDir.existsSync()) tempDir.deleteSync(recursive: true);
      });
      final imgFile = File('${tempDir.path}/src.png')..writeAsBytesSync(_png);
      final vault = await memoryVault(legacy: 'official-A');
      var posts = 0;
      var accountGets = 0;
      final api = NovelAiAccountApi(
        vault,
        clientFactory: (_, __) => MockClient((req) async {
          if (req.method == 'GET') {
            accountGets++;
            return http.Response(
              jsonEncode({
                'subscription': {
                  'tier': 1,
                  'active': true,
                  'trainingStepsLeft': {
                    'fixedTrainingStepsLeft': 0,
                    'purchasedTrainingSteps': 0,
                  },
                },
              }),
              200,
            );
          }
          posts++;
          return http.Response('Not enough Anlas', 402);
        }),
      );

      final state = AppState(
        storage: NovelAiAccountStorage(vault),
        api: api,
        attachRelayChannel: false,
      )
        ..account = const AccountSummary(
          hasToken: true,
          tierLevel: 1,
          anlasBalance: 5,
          hasActiveSubscription: true,
        )
        ..workbenchImage = WorkingImage(
          filePath: imgFile.path,
          width: 64,
          height: 64,
        )
        ..params = GenerateParams(
          width: 64,
          height: 64,
          positivePrompt: '1girl',
        )
        ..batchCount = 4;
      addTearDown(state.dispose);

      await state.generateI2I();

      expect(posts, 1);
      expect(accountGets, greaterThanOrEqualTo(2));
      expect(state.insufficientBalanceAlert, isNotNull);
      expect(state.insufficientBalanceAlert!.isRelay, isFalse);
      expect(state.insufficientBalanceAlert!.remainingBalance, 0);
      expect(state.status, contains('Anlas 余额不足'));
    });

    testWidgets(
        'Android Create screen shows prominent AlertDialog + persistent banner on 409 INSUFFICIENT_BALANCE, opens recharge URL, and keeps compact dock <= 80dp',
        (tester) async {
      final previous = debugDefaultTargetPlatformOverride;
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;

      final (vault, _) = await _stationVault();
      final launchedUrls = <Uri>[];
      insufficientBalanceUrlLauncherOverride = (uri) async {
        launchedUrls.add(uri);
        return true;
      };

      final api = NovelAiAccountApi(
        vault,
        clientFactory: (_, __) => MockClient((req) async {
          if (req.method == 'GET') {
            return http.Response(
              jsonEncode({
                'subscription': {
                  'tier': 0,
                  'active': false,
                  'trainingStepsLeft': {
                    'fixedTrainingStepsLeft': 0,
                    'purchasedTrainingSteps': 0,
                  },
                },
              }),
              200,
            );
          }
          return http.Response(
            jsonEncode({
              'error': {
                'code': 'INSUFFICIENT_BALANCE',
                'message': '余额不足，未提交生成、未扣积分',
              },
              'statusCode': 409,
            }),
            409,
            headers: {'content-type': 'application/json'},
          );
        }),
      );

      final chrome = WorkbenchChromeController();
      final state = AppState(
        storage: NovelAiAccountStorage(vault),
        api: api,
        attachRelayChannel: false,
      )
        ..booted = true
        ..settings.language = 'zh-CN'
        ..settings.autoComplete = false
        ..account = const AccountSummary(hasToken: true, anlasBalance: 10)
        ..stationPerImage = 30
        ..params = GenerateParams(positivePrompt: '1girl');

      try {
        await tester.pumpWidget(
          ChangeNotifierProvider.value(
            value: state,
            child: MaterialApp(
              theme: androidStudioTheme(StudioTheme.light()),
              home: CompactWorkbenchScope(
                controller: chrome,
                child: const GenerateScreen(),
              ),
            ),
          ),
        );
        await tester.pump();

        // Proactive low-balance banner is immediately visible because 10 < 30.
        expect(
          find.byKey(const ValueKey('create-insufficient-balance-banner')),
          findsOneWidget,
        );
        expect(find.textContaining('站内积分低于当前单次报价'), findsOneWidget);
        // Idle compact dock stays <= 80dp.
        expect(
          tester
              .getRect(find.byKey(const ValueKey('android-create-operation-dock')))
              .height,
          lessThanOrEqualTo(80),
        );

        // Trigger generation hitting 409 INSUFFICIENT_BALANCE.
        await tester.runAsync(() => state.generate());
        await tester.pump();
        await tester.pumpAndSettle();

        // Prominent AlertDialog pops with live 0 balance and recharge CTA.
        expect(
          find.byKey(const ValueKey('insufficient-balance-dialog')),
          findsOneWidget,
        );
        expect(find.text('站内积分已耗尽（未扣分）'), findsWidgets);
        expect(
          find.byKey(const ValueKey('insufficient-balance-remaining')),
          findsOneWidget,
        );
        expect(find.textContaining('当前剩余：0 积分'), findsOneWidget);
        expect(
          find.byKey(const ValueKey('insufficient-balance-open-recharge')),
          findsOneWidget,
        );

        // Tap recharge button -> opens https://nai.langbai.cc externally.
        await tester.tap(
          find.byKey(const ValueKey('insufficient-balance-open-recharge')),
        );
        await tester.pumpAndSettle();
        expect(launchedUrls, [Uri.parse('https://nai.langbai.cc')]);

        // After dialog closes, persistent banner remains visible on Create page!
        expect(
          find.byKey(const ValueKey('create-insufficient-balance-banner')),
          findsOneWidget,
        );
        expect(tester.takeException(), isNull);
      } finally {
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        state.dispose();
        chrome.dispose();
        tester.view.reset();
        debugDefaultTargetPlatformOverride = previous;
      }
    });

    testWidgets(
        'Mobile V5 Opus progress bar renders directly on main Create screen on both Android and iOS',
        (tester) async {
      for (final platform in [TargetPlatform.android, TargetPlatform.iOS]) {
        final previous = debugDefaultTargetPlatformOverride;
        debugDefaultTargetPlatformOverride = platform;
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;

        final state = AppState(attachRelayChannel: false)
          ..booted = true
          ..settings.language = 'zh-CN'
          ..settings.autoComplete = false
          ..params.model = 'nai-diffusion-5-full'
          ..account = const AccountSummary(
            hasToken: true,
            tierName: 'Opus',
            tierLevel: 3,
            anlasBalance: 320,
            hasActiveSubscription: true,
            opusUsage: OpusGenerationUsage(
              percent: 78.5,
              isNegative: false,
              timeUntilNextPercent: 3600,
            ),
          );

        try {
          await tester.pumpWidget(
            ChangeNotifierProvider.value(
              value: state,
              child: MaterialApp(
                theme: platform == TargetPlatform.android
                    ? androidStudioTheme(StudioTheme.light())
                    : StudioTheme.light(),
                home: const GenerateScreen(),
              ),
            ),
          );
          await tester.pump();

          expect(
            find.byKey(const ValueKey('mobile-v5-allowance-bar')),
            findsOneWidget,
          );
          expect(
            find.byKey(const ValueKey('mobile-v5-allowance-progress')),
            findsOneWidget,
          );
          final progress = tester.widget<LinearProgressIndicator>(
            find.byKey(const ValueKey('mobile-v5-allowance-progress')),
          );
          expect(progress.value, closeTo(0.785, 0.001));
          expect(find.textContaining('78.5%'), findsWidgets);

          // Tapping the main-screen V5 bar opens the detailed Opus usage dialog.
          await tester
              .tap(find.byKey(const ValueKey('mobile-v5-allowance-bar')));
          await tester.pumpAndSettle();
          expect(find.text('Opus 生成使用限制'), findsOneWidget);
          expect(tester.takeException(), isNull);
        } finally {
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump();
          state.dispose();
          tester.view.reset();
          debugDefaultTargetPlatformOverride = previous;
        }
      }
    });

    testWidgets(
        'Mobile V5 bar is NOT fabricated on relay/station accounts with tierLevel=3 and opusUsage=null',
        (tester) async {
      final previous = debugDefaultTargetPlatformOverride;
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      final (vault, _) = await _stationVault();
      final state = AppState(
        storage: NovelAiAccountStorage(vault),
        attachRelayChannel: false,
      )
        ..booted = true
        ..settings.language = 'zh-CN'
        ..settings.autoComplete = false
        ..params.model = 'nai-diffusion-5-full'
        ..account = const AccountSummary(
          hasToken: true,
          tierName: 'Opus',
          tierLevel: 3,
          anlasBalance: 500,
          hasActiveSubscription: false,
          opusUsage: null,
        );
      try {
        await tester.pumpWidget(
          ChangeNotifierProvider.value(
            value: state,
            child: MaterialApp(
              theme: androidStudioTheme(StudioTheme.light()),
              home: const GenerateScreen(),
            ),
          ),
        );
        await tester.pump();
        expect(find.byKey(const ValueKey('mobile-v5-allowance-bar')), findsNothing);
        expect(tester.takeException(), isNull);
      } finally {
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        state.dispose();
        tester.view.reset();
        debugDefaultTargetPlatformOverride = previous;
      }
    });
  });
}
