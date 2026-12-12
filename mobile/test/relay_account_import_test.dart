import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:novelai_mobile/i18n/app_locales.dart';
import 'package:novelai_mobile/main.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/screens/novelai_accounts_screen.dart';
import 'package:novelai_mobile/services/novelai_account_api.dart';
import 'package:novelai_mobile/services/novelai_accounts.dart';
import 'package:novelai_mobile/services/relay_account_import.dart';
import 'package:novelai_mobile/services/relay_link_inbox.dart';
import 'package:novelai_mobile/state/app_state.dart';

Future<({NovelAiAccounts vault, String? Function() disk})> _memoryVault({
  String? legacyToken,
  AppSettings? legacySettings,
}) async {
  String? raw;
  final vault = NovelAiAccounts(
    read: () async => raw,
    write: (v) async => raw = v,
  );
  await vault.load(
    legacyToken: () async => legacyToken,
    legacySettings: () async => legacySettings ?? AppSettings(),
  );
  return (vault: vault, disk: () => raw);
}

class _TestRelayAppState extends AppState {
  _TestRelayAppState({
    super.api,
    super.storage,
    super.preloadCompletedImage,
    super.attachRelayChannel,
  });

  @override
  Future<void> checkUpdate({bool manual = false}) async {}
}

void main() {
  final validCode = 'A' * 43;
  final validUri = 'langbai-novelai://relay/import?code=$validCode';
  const validPayload = <String, Object?>{
    'version': 1,
    'type': 'novelai-relay',
    'name': 'Langbai Novelai生图',
    'apiUrl': 'https://nai.langbai.cc',
    'imageApiUrl': 'https://nai.langbai.cc',
    'apiToken': 'virtual-fixture-key-001',
  };

  group('one-time web relay import (virtual credentials, no provider calls)',
      () {
    test('accepts only the exact single-code protocol URI', () {
      expect(relayImportCode(validUri), validCode);
      expect(relayImportCode(null), isNull);
      expect(relayImportCode(42), isNull);

      final rejected = <String>[
        '$validUri&code=$validCode',
        '$validUri&apiToken=secret',
        '$validUri#frag',
        validUri.replaceFirst('relay/', 'evil/'),
        validUri.replaceFirst('/import', '/x/../import'),
        validUri.replaceFirst('langbai-novelai', 'https'),
        validUri.replaceFirst('relay/', 'relay:80/'),
        validUri.replaceFirst('code=', '%63ode='),
        validUri.replaceFirst('/import', '/%69mport'),
        validUri.replaceFirst('relay/', 'user@relay/'),
        validUri.replaceFirst('A' * 43, 'A' * 42),
        validUri.replaceFirst('A' * 43, 'A' * 44),
        validUri.replaceFirst('code=', 'code=Bearer%20'),
      ];
      for (final bad in rejected) {
        expect(relayImportCode(bad), isNull, reason: 'must reject $bad');
      }
    });

    test('strictly binds exchange response schema and site endpoints', () {
      final ok = parseRelayExchange({
        ...validPayload,
        'imageApiUrl': 'https://nai.langbai.cc/',
      });
      expect(ok.label, relayAccountName);
      expect(ok.apiBaseUrl, relayOrigin);
      expect(ok.imageBaseUrl, relayOrigin);
      expect(ok.token, 'virtual-fixture-key-001');

      for (final override in <Map<String, Object?>>[
        {'version': 2},
        {'version': '1'},
        {'type': 'other'},
        {'name': 'untrusted'},
        {'apiUrl': 'https://evil.invalid'},
        {'imageApiUrl': 'https://nai.langbai.cc/path'},
        {'apiToken': 'bad\r\nheader'},
        {'apiToken': ' padded '},
        {'apiToken': ''},
      ]) {
        expect(
          () => parseRelayExchange({...validPayload, ...override}),
          throwsA(isA<FormatException>()),
          reason: 'must reject $override',
        );
      }
      expect(() => parseRelayExchange('not-a-map'), throwsFormatException);
    });

    test('makes one fixed JSON POST without auth, cookies, or redirects',
        () async {
      var calls = 0;
      http.Request? captured;
      final account = await exchangeRelayCode(
        validCode,
        openClient: (_) => MockClient((request) async {
          calls++;
          captured = request;
          return http.Response(
            jsonEncode(validPayload),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        }),
      );
      expect(calls, 1);
      expect(account.token, 'virtual-fixture-key-001');
      expect(captured!.method, 'POST');
      expect(captured!.url.toString(), relayExchangeUrl);
      expect(captured!.url.hasQuery, isFalse);
      expect(captured!.followRedirects, isFalse);
      expect(captured!.maxRedirects, 0);
      expect(jsonDecode(captured!.body), {'code': validCode});
      expect(captured!.headers['Content-Type'], 'application/json');
      expect(captured!.headers['Accept'], 'application/json');
      expect(captured!.headers.containsKey('Origin'), isFalse);
      expect(captured!.headers.containsKey('Cookie'), isFalse);
      expect(captured!.headers.containsKey('Authorization'), isFalse);
    });

    test('rejects unavailable, non-JSON, redirect, and oversized responses',
        () async {
      for (final status in [404, 501, 503]) {
        var calls = 0;
        await expectLater(
          exchangeRelayCode(
            validCode,
            openClient: (_) => MockClient((_) async {
              calls++;
              return http.Response(
                'secret-server-text-$status',
                status,
                headers: {'content-type': 'text/html'},
              );
            }),
          ),
          throwsA(isA<RelayExchangeUnavailableException>()),
        );
        expect(calls, 1);
      }

      var htmlCalls = 0;
      await expectLater(
        exchangeRelayCode(
          validCode,
          openClient: (_) => MockClient((_) async {
            htmlCalls++;
            return http.Response(
              '<html>not ready</html>',
              200,
              headers: {'content-type': 'text/html'},
            );
          }),
        ),
        throwsA(isA<RelayExchangeUnavailableException>()),
      );
      expect(htmlCalls, 1);

      var redirectCalls = 0;
      await expectLater(
        exchangeRelayCode(
          validCode,
          openClient: (_) => MockClient((_) async {
            redirectCalls++;
            return http.Response(
              'redirect-body-secret',
              302,
              headers: {'location': 'https://evil.invalid'},
            );
          }),
        ),
        throwsA(isA<RelayExchangeFailedException>()),
      );
      expect(redirectCalls, 1);

      var bigCalls = 0;
      await expectLater(
        exchangeRelayCode(
          validCode,
          openClient: (_) => MockClient((_) async {
            bigCalls++;
            return http.Response(
              'x' * 65537,
              200,
              headers: {'content-type': 'application/json'},
            );
          }),
        ),
        throwsA(isA<RelayExchangeFailedException>()),
      );
      expect(bigCalls, 1);
    });

    test('stores, selects, refreshes, and reuses same endpoint+key accounts',
        () async {
      final fixture = await _memoryVault();
      var refreshCalls = 0;
      final input = parseRelayExchange(validPayload);
      final first = await fixture.vault.saveRelayAccount(
        input,
        extraBusy: () => false,
        refreshBalance: () async {
          refreshCalls++;
          return true;
        },
      );
      expect(first.status, RelayImportStatus.imported);
      expect(first.selected, isTrue);
      expect(first.reused, isFalse);
      expect(first.balanceRefreshed, isTrue);
      expect(fixture.vault.profiles.length, 1);
      expect(fixture.vault.profiles.first.label, relayAccountName);
      expect(fixture.vault.active?.profile.id, fixture.vault.profiles.first.id);
      expect(fixture.vault.active?.token, 'virtual-fixture-key-001');

      final again = await fixture.vault.saveRelayAccount(
        parseRelayExchange(validPayload),
        extraBusy: () => false,
        refreshBalance: () async {
          refreshCalls++;
          return true;
        },
      );
      expect(again.status, RelayImportStatus.imported);
      expect(again.reused, isTrue);
      expect(fixture.vault.profiles.length, 1);
      expect(refreshCalls, 2);
    });

    test('reuses a manually added native relay account for the same key',
        () async {
      final fixture = await _memoryVault();
      final manual = await fixture.vault.addVerified(
        label: '我手动加的中转',
        method: 'relay',
        token: 'virtual-fixture-key-001',
        apiBaseUrl: 'https://nai.langbai.cc',
        imageBaseUrl: 'https://nai.langbai.cc',
        relayProtocol: 'native',
        verify: (_) async => const AccountSummary(hasToken: true, stale: false),
      );
      await fixture.vault.activate(null);

      final notice = await fixture.vault.saveRelayAccount(
        parseRelayExchange(validPayload),
        extraBusy: () => false,
        refreshBalance: () async => true,
      );
      expect(notice.status, RelayImportStatus.imported);
      expect(notice.reused, isTrue);
      expect(fixture.vault.profiles.length, 1);
      expect(fixture.vault.active?.profile.id, manual.id);
    });

    test('uses smallest available label suffix and never overwrites accounts',
        () async {
      final fixture = await _memoryVault();
      await fixture.vault.add(
        label: 'Langbai Novelai生图',
        method: 'relay',
        token: 'virtual-old-0',
        apiBaseUrl: relayOrigin,
        imageBaseUrl: relayOrigin,
      );
      await fixture.vault.add(
        label: 'Langbai Novelai生图2',
        method: 'relay',
        token: 'virtual-old-2',
        apiBaseUrl: relayOrigin,
        imageBaseUrl: relayOrigin,
      );

      await fixture.vault.saveRelayAccount(
        parseRelayExchange(validPayload),
        extraBusy: () => false,
        refreshBalance: () async => true,
      );
      expect(
        fixture.vault.profiles.map((p) => p.label).toList(),
        ['Langbai Novelai生图', 'Langbai Novelai生图2', 'Langbai Novelai生图1'],
      );

      await fixture.vault.saveRelayAccount(
        parseRelayExchange({...validPayload, 'apiToken': 'virtual-next-002'}),
        extraBusy: () => false,
        refreshBalance: () async => true,
      );
      expect(fixture.vault.profiles.last.label, 'Langbai Novelai生图3');
    });

    test(
        'saves without selecting during an active vault lease or busy task and preserves snapshot',
        () async {
      final fixture = await _memoryVault();
      final old = await fixture.vault.add(
        label: 'Old Active',
        method: 'relay',
        token: 'virtual-active-token',
        apiBaseUrl: relayOrigin,
        imageBaseUrl: relayOrigin,
      );
      await fixture.vault.activate(old.id);
      var refreshCalls = 0;

      await fixture.vault.operation((snapshot) async {
        final notice = await fixture.vault.saveRelayAccount(
          parseRelayExchange(validPayload),
          extraBusy: () => false,
          refreshBalance: () async {
            refreshCalls++;
            return true;
          },
        );
        expect(notice.status, RelayImportStatus.savedBusy);
        expect(notice.selected, isFalse);
        expect(notice.reused, isFalse);
        expect(fixture.vault.active?.profile.id, old.id);
        expect(snapshot.token, 'virtual-active-token');
        expect(fixture.vault.profiles.length, 2);
      });
      expect(refreshCalls, 0);

      final extraBusyNotice = await fixture.vault.saveRelayAccount(
        parseRelayExchange({...validPayload, 'apiToken': 'virtual-third-key'}),
        extraBusy: () => true,
        refreshBalance: () async {
          refreshCalls++;
          return true;
        },
      );
      expect(extraBusyNotice.status, RelayImportStatus.savedBusy);
      expect(extraBusyNotice.selected, isFalse);
      expect(fixture.vault.active?.profile.id, old.id);
      expect(fixture.vault.profiles.length, 3);
      expect(refreshCalls, 0);
    });

    test('keeps saved account selected when balance refresh fails', () async {
      final fixture = await _memoryVault();
      final notice = await fixture.vault.saveRelayAccount(
        parseRelayExchange(validPayload),
        extraBusy: () => false,
        refreshBalance: () async => throw StateError('balance unavailable'),
      );
      expect(notice.status, RelayImportStatus.imported);
      expect(notice.selected, isTrue);
      expect(notice.balanceRefreshed, isFalse);
      expect(fixture.vault.active?.profile.id, fixture.vault.profiles.first.id);
    });

    test('redacts links, codes, and reopened vault credentials', () async {
      const restoredToken = 'virtual-restored-secret-99887766';
      final rawVault = jsonEncode({
        'version': 1,
        'activeId': 'restored-1',
        'accounts': [
          {
            'id': 'restored-1',
            'label': 'Restored',
            'method': 'relay',
            'apiBaseUrl': relayOrigin,
            'imageBaseUrl': relayOrigin,
            'token': restoredToken,
          },
        ],
      });
      final reopened = NovelAiAccounts(
        read: () async => rawVault,
        write: (_) async {},
      );
      await reopened.load(
        legacyToken: () async => null,
        legacySettings: () async => AppSettings(),
      );
      expect(
        redactRelayImportSecrets('HTTP 401 Bearer $restoredToken'),
        'HTTP 401 Bearer [redacted]',
      );
      expect(
        redactRelayImportSecrets('Opened $validUri failed'),
        'Opened [relay-import-link] failed',
      );
      expect(
        redactRelayImportSecrets('query ?code=$validCode'),
        'query ?code=[redacted]',
      );
    });

    test(
        'queues links before readiness, suppresses duplicates, and persists SHA-256 journal without retrying failures',
        () async {
      final tempDir = await Directory.systemTemp.createTemp('relay-journal-');
      addTearDown(() => tempDir.delete(recursive: true));
      final journalFile = File('${tempDir.path}${Platform.pathSeparator}seen.json');
      final markSeen = createRelayCodeJournal(resolveFile: () => journalFile);

      var exchangeCalls = 0;
      final notices = <RelayImportNotice>[];
      final inbox1 = RelayLinkInbox(
        markSeen: markSeen,
        exchange: (code) async {
          exchangeCalls++;
          throw RelayExchangeFailedException('failure $code');
        },
        save: (_) async => throw UnimplementedError(),
        notify: notices.add,
      );

      // Duplicate deliveries before ready() must buffer and collapse to one.
      inbox1.receive(validUri);
      inbox1.receive(validUri);
      expect(exchangeCalls, 0);
      inbox1.ready();
      await inbox1.settled();
      expect(exchangeCalls, 1);
      expect(notices.single.status, RelayImportStatus.failed);

      // New inbox reading the same durable journal must NEVER retry the failed code.
      final inbox2 = RelayLinkInbox(
        markSeen: markSeen,
        exchange: (_) async {
          exchangeCalls++;
          return parseRelayExchange(validPayload);
        },
        save: (_) async => throw UnimplementedError(),
        notify: notices.add,
      );
      inbox2.receive(validUri);
      inbox2.ready();
      await inbox2.settled();
      expect(exchangeCalls, 1);
      expect(notices.length, 2);
      expect(notices.last.status, RelayImportStatus.failed);

      final diskContent = await journalFile.readAsString();
      expect(diskContent, isNot(contains(validCode)));
      expect(
        diskContent,
        contains(sha256.convert(utf8.encode(validCode)).toString()),
      );
    });

    test(
        'fails closed on corrupt/full/unwritable journal and expires queued codes after 90s',
        () async {
      final tempDir = await Directory.systemTemp.createTemp('relay-corrupt-');
      addTearDown(() => tempDir.delete(recursive: true));
      final corruptFile = File('${tempDir.path}${Platform.pathSeparator}corrupt.json');
      await corruptFile.writeAsString('{"bad": true}');

      var exchangeCalls = 0;
      final notices = <RelayImportNotice>[];
      final corruptInbox = RelayLinkInbox(
        markSeen: createRelayCodeJournal(resolveFile: () => corruptFile),
        exchange: (_) async {
          exchangeCalls++;
          return parseRelayExchange(validPayload);
        },
        save: (_) async => throw UnimplementedError(),
        notify: notices.add,
      );
      corruptInbox.receive(validUri);
      corruptInbox.ready();
      await corruptInbox.settled();
      expect(exchangeCalls, 0);
      expect(notices.single.status, RelayImportStatus.failed);

      final fullFile = File('${tempDir.path}${Platform.pathSeparator}full.json');
      final fullList = List<String>.generate(
        relayImportJournalMaxEntries,
        (i) => i.toRadixString(16).padLeft(64, '0'),
      );
      await fullFile.writeAsString(jsonEncode(fullList));
      final fullInbox = RelayLinkInbox(
        markSeen: createRelayCodeJournal(resolveFile: () => fullFile),
        exchange: (_) async {
          exchangeCalls++;
          return parseRelayExchange(validPayload);
        },
        save: (_) async => throw UnimplementedError(),
        notify: notices.add,
      );
      fullInbox.receive(validUri);
      fullInbox.ready();
      await fullInbox.settled();
      expect(exchangeCalls, 0);
      expect(notices.last.status, RelayImportStatus.failed);

      var clock = DateTime.utc(2026, 12, 11, 12, 0, 0);
      var markCalls = 0;
      final expiredInbox = RelayLinkInbox(
        markSeen: (_) {
          markCalls++;
          return true;
        },
        exchange: (_) async {
          exchangeCalls++;
          return parseRelayExchange(validPayload);
        },
        save: (_) async => throw UnimplementedError(),
        notify: notices.add,
        now: () => clock,
      );
      expiredInbox.receive(validUri);
      clock = clock.add(const Duration(seconds: 91));
      expiredInbox.ready();
      await expiredInbox.settled();
      expect(markCalls, 0);
      expect(exchangeCalls, 0);
      expect(notices.last.status, RelayImportStatus.failed);
    });

    test(
        'AppState cold-start relay import selects new account without boot refresh lock and respects active agent busy state',
        () async {
      SharedPreferences.setMockInitialValues({});
      final fixture = await _memoryVault(legacyToken: 'old-official-token');
      final oldAccountId = fixture.vault.active!.profile.id;
      var oldBalanceRequests = 0;
      var relayBalanceRequests = 0;
      final api = NovelAiAccountApi(
        fixture.vault,
        clientFactory: (_, uri) => MockClient((request) async {
          if (request.url.host == 'nai.langbai.cc') {
            relayBalanceRequests++;
            return http.Response(
              '{"subscription":{"tier":0,"trainingStepsLeft":888}}',
              200,
              headers: {'content-type': 'application/json'},
            );
          }
          oldBalanceRequests++;
          return http.Response('unreachable', 503);
        }),
      );
      final app = AppState(
        storage: NovelAiAccountStorage(fixture.vault),
        api: api,
        preloadCompletedImage: (_) async {},
        attachRelayChannel: false,
        takeInitialRelayLinks: () async => [validUri],
        relayMarkSeen: (_) => true,
        relayExchange: (_) async => parseRelayExchange(validPayload),
      );
      addTearDown(app.dispose);

      await app.load();
      await app.waitForRelayImportSettled();

      expect(app.lastRelayImportNotice?.status, RelayImportStatus.imported);
      expect(app.lastRelayImportNotice?.selected, isTrue);
      expect(app.naiAccounts.active?.profile.label, relayAccountName);
      expect(app.naiAccounts.active?.profile.id, isNot(oldAccountId));
      expect(oldBalanceRequests, 0);
      expect(relayBalanceRequests, greaterThanOrEqualTo(1));

      // While an Agent request is active, warm-start import saves without switching.
      final secondCode = 'B' * 43;
      final activeBeforeBusy = app.naiAccounts.active!.profile.id;
      app.beginAgentActivity();
      try {
        final busyApp = AppState(
          storage: NovelAiAccountStorage(fixture.vault),
          api: api,
          preloadCompletedImage: (_) async {},
          attachRelayChannel: false,
          relayMarkSeen: (_) => true,
          relayExchange: (_) async => parseRelayExchange({
            ...validPayload,
            'apiToken': 'virtual-agent-busy-key',
          }),
        );
        addTearDown(busyApp.dispose);
        await busyApp.load();
        busyApp.beginAgentActivity();
        busyApp.receiveRelayImportLink(
            'langbai-novelai://relay/import?code=$secondCode');
        await busyApp.waitForRelayImportSettled();
        expect(
          busyApp.lastRelayImportNotice?.status,
          RelayImportStatus.savedBusy,
        );
        expect(busyApp.lastRelayImportNotice?.selected, isFalse);
        expect(busyApp.naiAccounts.active?.profile.id, activeBeforeBusy);
        expect(
          busyApp.naiAccounts.profiles.any((p) => p.label == 'Langbai Novelai生图1'),
          isTrue,
        );
        busyApp.endAgentActivity();
      } finally {
        app.endAgentActivity();
      }
    });

    testWidgets('NovelAiAccountsScreen displays localized relay import notice',
        (tester) async {
      SharedPreferences.setMockInitialValues({});
      final fixture = await _memoryVault();
      final app = AppState(
        storage: NovelAiAccountStorage(fixture.vault),
        api: NovelAiAccountApi(fixture.vault),
        preloadCompletedImage: (_) async {},
        attachRelayChannel: false,
      );
      addTearDown(app.dispose);
      app.recordRelayImportNotice(const RelayImportNotice(
        id: 'notice-1',
        status: RelayImportStatus.imported,
        selected: true,
        balanceRefreshed: true,
      ));

      await tester.pumpWidget(ChangeNotifierProvider.value(
        value: app,
        child: const MaterialApp(home: NovelAiAccountsScreen()),
      ));
      await tester.pumpAndSettle();

      expect(
        find.text(relayImportNoticeText('zh-CN', RelayImportStatus.imported)),
        findsNothing, // ExpansionTile starts collapsed; title is visible
      );
      await tester.tap(find.byType(ExpansionTile).first);
      await tester.pumpAndSettle();
      expect(
        find.text(relayImportNoticeText('zh-CN', RelayImportStatus.imported)),
        findsOneWidget,
      );

      for (final locale in supportedAppLocales) {
        for (final status in RelayImportStatus.values) {
          expect(
            relayImportNoticeText(locale.code, status).trim(),
            isNotEmpty,
            reason: 'missing notice copy for ${locale.code} / $status',
          );
        }
      }
    });

    testWidgets('HomeShell shows SnackBar for incoming relay import notices',
        (tester) async {
      SharedPreferences.setMockInitialValues({
        'network_onboarding_seen': true,
        'langbai.notice.v5-model-migration.seen': true,
      });
      final fixture = await _memoryVault();
      final app = _TestRelayAppState(
        storage: NovelAiAccountStorage(fixture.vault),
        api: NovelAiAccountApi(fixture.vault),
        preloadCompletedImage: (_) async {},
        attachRelayChannel: false,
      )
        ..booted = true
        ..needsNetworkOnboarding = false;

      await tester.pumpWidget(ChangeNotifierProvider<AppState>.value(
        value: app,
        child: const NovelAIApp(),
      ));
      await tester.pumpAndSettle();

      app.recordRelayImportNotice(const RelayImportNotice(
        id: 'notice-invalid',
        status: RelayImportStatus.invalidLink,
        selected: false,
      ));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(
        find.text(relayImportNoticeText('zh-CN', RelayImportStatus.invalidLink)),
        findsOneWidget,
      );

      app.recordRelayImportNotice(const RelayImportNotice(
        id: 'notice-ok',
        status: RelayImportStatus.imported,
        selected: true,
        balanceRefreshed: true,
      ));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));

      expect(
        find.text(relayImportNoticeText('zh-CN', RelayImportStatus.imported)),
        findsOneWidget,
      );

      await tester.pumpWidget(const SizedBox());
      await tester.pump();
      app.dispose();
    });

    test('wires Android and iOS native protocol registration and channels', () {
      final manifest = File('android/app/src/main/AndroidManifest.xml')
          .readAsStringSync();
      final mainActivity = File(
              'android/app/src/main/kotlin/com/codex/novelai/novelai_mobile/MainActivity.kt')
          .readAsStringSync();
      final infoPlist = File('ios/Runner/Info.plist').readAsStringSync();
      final appDelegate =
          File('ios/Runner/AppDelegate.swift').readAsStringSync();

      expect(manifest, contains('android:scheme="langbai-novelai"'));
      expect(manifest, contains('android:host="relay"'));
      expect(manifest, contains('android:path="/import"'));
      expect(manifest, contains('android.intent.action.VIEW'));
      expect(manifest, contains('android.intent.category.BROWSABLE'));

      expect(mainActivity, contains('langbai.novelai/relay_import'));
      expect(mainActivity, contains('takeInitialRelayLinks'));
      expect(mainActivity, contains('relayLinkReceived'));
      expect(mainActivity, contains('handleIncomingRelayIntent'));
      expect(mainActivity, contains('clearConsumedIncomingIntent'));

      expect(infoPlist, contains('<key>CFBundleURLTypes</key>'));
      expect(infoPlist, contains('<string>langbai-novelai</string>'));

      expect(appDelegate, contains('langbai.novelai/relay_import'));
      expect(appDelegate, contains('takeInitialRelayLinks'));
      expect(appDelegate, contains('relayLinkReceived'));
      expect(appDelegate, contains('receiveIncomingRelayLink'));
    });
  });
}
