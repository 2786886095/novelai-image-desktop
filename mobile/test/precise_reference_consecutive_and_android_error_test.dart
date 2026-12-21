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
import 'package:novelai_mobile/services/nai_api.dart';
import 'package:novelai_mobile/services/nai_stream.dart';
import 'package:novelai_mobile/services/novelai_account_api.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:novelai_mobile/ui/android/android_tokens.dart';
import 'package:novelai_mobile/ui/compact_workbench.dart';
import 'package:novelai_mobile/ui/studio_theme.dart';

import 'accounttests/accounts_test.dart' show memoryVault;

final _png = Uint8List.fromList(im.encodePng(im.Image(width: 64, height: 96)));

Map<String, dynamic> _parseMultipartRequest(http.Request request) {
  final contentType = request.headers['content-type'] ?? '';
  final boundary = RegExp(r'boundary="?([^";]+)').firstMatch(contentType)!.group(1)!;
  final fields = <String, String>{};
  final raw = latin1.decode(request.bodyBytes);
  for (final piece in raw.split('--$boundary')) {
    final cut = piece.indexOf('\r\n\r\n');
    if (cut < 0) continue;
    final name =
        RegExp(r'name="([^"]+)"').firstMatch(piece.substring(0, cut))?.group(1);
    if (name == null) continue;
    fields[name] = piece.substring(cut + 4).replaceFirst(RegExp(r'\r\n$'), '');
  }
  return {
    'request': jsonDecode(fields['request']!) as Map<String, dynamic>,
    'partNames': fields.keys.toList(),
    'directorRef0Bytes': fields['director_ref_0']?.codeUnits,
  };
}

class _FakeFailingPreciseApi extends NaiApi {
  int generateCalls = 0;
  int nextStatusCode = 402;
  String nextErrorMessage =
      'POST /ai/generate-image · HTTP 402（余额不足；精准参考每张需额外消耗 5 Anlas）；未自动重试或回退';

  @override
  Future<AccountSummary> fetchAccount(String token, AppSettings settings) async =>
      const AccountSummary(
        hasToken: true,
        tierName: 'Opus',
        tierLevel: 3,
        anlasBalance: 0,
        hasActiveSubscription: true,
      );

  @override
  Future<(List<Uint8List>, int)> generate(
    String token,
    AppSettings settings,
    GenerateParams params,
    GenerateExtras extras, {
    void Function(NaiGenerationPreview preview)? onPreview,
  }) async {
    generateCalls++;
    if (nextStatusCode >= 400) {
      throw NaiHttpException(nextStatusCode, nextErrorMessage);
    }
    return ([_png], 123456);
  }
}

class _MemoryStorage extends Storage {
  final Directory _dir;
  _MemoryStorage(this._dir);

  @override
  Future<String?> getToken() async => 'fake-token';

  @override
  Future<AppSettings> getSettings() async => AppSettings(
        language: 'zh-CN',
        saveToGallery: false,
        autoComplete: false,
      );

  @override
  Future<HistoryItem> saveImage(
    Uint8List bytes,
    GenerateParams p,
    int seed, {
    String feature = 't2i',
    String? model,
    int? width,
    int? height,
    String? groupId,
    List<CharCaptionItem>? charCaptions,
  }) async {
    final file = File(
        '${_dir.path}/img_${DateTime.now().microsecondsSinceEpoch}.png');
    file.writeAsBytesSync(bytes);
    return HistoryItem(
      id: 'h-${DateTime.now().microsecondsSinceEpoch}',
      filePath: file.path,
      date: '2026-12-21',
      createdAt: '2026-12-21T00:00:00Z',
      seed: seed,
      model: model ?? p.model,
      width: width ?? p.width,
      height: height ?? p.height,
      prompt: p.positivePrompt,
      feature: feature,
      groupId: groupId,
    );
  }
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test(
      'consecutive V5 precise reference generations mint fresh cache_secret_key, keep Accept header, and reuse prepared bytes',
      () async {
    final vault = await memoryVault(legacy: 'official-A');
    final requests = <http.Request>[];
    final api = NovelAiAccountApi(
      vault,
      clientFactory: (_, __) => MockClient((request) async {
        requests.add(request);
        return http.Response.bytes(_png, 200);
      }),
    );

    final params = GenerateParams(
      model: 'nai-diffusion-5-full',
      effort: 'high',
      positivePrompt: '1girl, solo',
    );
    final extras = GenerateExtras(
      preciseReferences: [
        PreciseReferenceItem(
          base64: base64Encode(_png),
          type: 'character',
          strength: 1.0,
        ),
      ],
    );

    await api.generate('official-A', AppSettings(), params, extras);
    await api.generate('official-A', AppSettings(), params, extras);

    expect(requests, hasLength(2));
    final first = _parseMultipartRequest(requests[0]);
    final second = _parseMultipartRequest(requests[1]);

    for (final req in requests) {
      expect(req.url.path, '/ai/generate-image');
      expect(req.headers['Accept'], 'application/zip, application/octet-stream');
    }
    expect(first['partNames'], containsAll(['request', 'director_ref_0']));
    expect(second['partNames'], containsAll(['request', 'director_ref_0']));
    expect(second['directorRef0Bytes'], equals(first['directorRef0Bytes']));

    final firstKey =
        ((first['request']['parameters']['director_reference_images_cached']
                as List)
            .single as Map)['cache_secret_key'] as String;
    final secondKey =
        ((second['request']['parameters']['director_reference_images_cached']
                as List)
            .single as Map)['cache_secret_key'] as String;
    expect(firstKey, matches(RegExp(r'^[a-f0-9]{64}$')));
    expect(secondKey, matches(RegExp(r'^[a-f0-9]{64}$')));
    expect(secondKey, isNot(equals(firstKey)),
        reason: 'Each multipart upload must mint a fresh cache_secret_key');
  });

  test(
      'NovelAiAccountApi surfaces clear actionable HTTP 402 and 429 hints without leaking raw body or retrying',
      () async {
    final vault = await memoryVault(legacy: 'official-A');
    for (final entry in const [
      (402, '余额不足'),
      (429, '请求过于频繁'),
    ]) {
      var calls = 0;
      final api = NovelAiAccountApi(
        vault,
        clientFactory: (_, __) => MockClient((_) async {
          calls++;
          return http.Response('secret upstream detail', entry.$1);
        }),
      );
      await expectLater(
        api.generate(
          'official-A',
          AppSettings(),
          GenerateParams(positivePrompt: '1girl'),
          GenerateExtras(),
        ),
        throwsA(isA<NaiHttpException>()
            .having((e) => e.statusCode, 'statusCode', entry.$1)
            .having((e) => e.message, 'hint', contains(entry.$2))
            .having((e) => e.message, 'redacted', isNot(contains('secret')))),
      );
      expect(calls, 1);
    }
  });

  testWidgets(
      'Android compact mode surfaces generation failure via SnackBar and dismissible banner without growing idle dock',
      (tester) async {
    final previous = debugDefaultTargetPlatformOverride;
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    final tempDir = Directory.systemTemp.createTempSync('nai-compact-err-');
    final fakeApi = _FakeFailingPreciseApi();
    final chrome = WorkbenchChromeController();
    final state = AppState(
      api: fakeApi,
      storage: _MemoryStorage(tempDir),
      preloadCompletedImage: (_) async {},
      attachRelayChannel: false,
    )
      ..booted = true
      ..settings.language = 'zh-CN'
      ..settings.autoComplete = false
      ..account = const AccountSummary(
        hasToken: true,
        tierName: 'Opus',
        tierLevel: 3,
        anlasBalance: 0,
        hasActiveSubscription: true,
      )
      ..params.model = 'nai-diffusion-5-full'
      ..params.positivePrompt = '1girl'
      ..extras.preciseReferences.add(
        PreciseReferenceItem(base64: base64Encode(_png)),
      );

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

      // Idle compact dock stays <= 80dp and no error banner is rendered.
      expect(
        tester
            .getRect(find.byKey(const ValueKey('android-create-operation-dock')))
            .height,
        lessThanOrEqualTo(80),
      );
      expect(
        find.byKey(const ValueKey('android-generation-error-banner')),
        findsNothing,
      );

      // Trigger failing generation (e.g. HTTP 402 after Anlas depleted).
      await tester.runAsync(() => state.generate());
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(fakeApi.generateCalls, 1);
      expect(
        find.byKey(const ValueKey('android-generation-error-banner')),
        findsOneWidget,
      );
      expect(find.byType(SnackBar), findsOneWidget);
      expect(find.textContaining('HTTP 402'), findsWidgets);

      // Opening the queue sheet in compact mode also exposes the latest status.
      await tester.tap(find.byTooltip('任务队列 · 0'));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const ValueKey('android-queue-sheet-status')),
        findsOneWidget,
      );
      await tester.tap(find.byTooltip('关闭').last);
      await tester.pumpAndSettle();

      // Dismissing banner hides it cleanly.
      await tester
          .tap(find.byKey(const ValueKey('android-generation-error-dismiss')));
      await tester.pump();
      expect(
        find.byKey(const ValueKey('android-generation-error-banner')),
        findsNothing,
      );

      // Next failure surfaces again; subsequent success clears the banner.
      await tester.runAsync(() => state.generate());
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(
        find.byKey(const ValueKey('android-generation-error-banner')),
        findsOneWidget,
      );

      fakeApi.nextStatusCode = 200;
      await tester.runAsync(() => state.generate());
      await tester.pump();
      expect(
        find.byKey(const ValueKey('android-generation-error-banner')),
        findsNothing,
      );
      expect(tester.takeException(), isNull);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      state.dispose();
      chrome.dispose();
      tester.view.reset();
      debugDefaultTargetPlatformOverride = previous;
      if (tempDir.existsSync()) tempDir.deleteSync(recursive: true);
    }
  });
}
