import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/novelai_accounts.dart';
import 'package:novelai_mobile/services/novelai_account_api.dart';
import 'package:novelai_mobile/services/nai_api.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:http/testing.dart';
import 'package:http/http.dart' as http;

class _Storage extends NovelAiAccountStorage {
  final AppSettings saved;
  _Storage(super.accounts, this.saved);
  @override
  Future<void> ready() => accounts.load(
      legacyToken: () async => 'synthetic-relay',
      legacySettings: () async => saved);
  @override
  Future<AppSettings> getSettings() async =>
      AppSettings.fromJson(saved.toJson());
  @override
  Future<List<HistoryItem>> getHistory() async => [
        HistoryItem.fromJson({
          'id': 'kept-image',
          'filePath': 'test.png',
          'date': '2026',
          'createdAt': 'now'
        })
      ];
  @override
  Future<List<HistoryGroup>> getGroups() async => [
        const HistoryGroup(
            id: 'kept-group', name: 'test group', createdAt: 'now')
      ];
}

class _Boot extends AppState {
  _Boot(_Storage storage, NaiApi api) : super(storage: storage, api: api);
  @override
  Future<void> checkUpdate({bool manual = false}) async {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
      'disabled legacy relay preserves local history on migration and next cold boot without sending credentials',
      () async {
    SharedPreferences.setMockInitialValues({});
    String? document;
    const relay = 'https://old-relay.invalid/nai';
    final saved = AppSettings(
        allowCustomEndpoint: false,
        imageBaseUrl: relay,
        apiBaseUrl: relay,
        inpaintPositivePrompt: 'keep my draft',
        persistInpaintParams: true);
    var requests = 0;
    for (var i = 0; i < 2; i++) {
      final vault = NovelAiAccounts(
          read: () async => document,
          write: (v) async {
            document = v;
          });
      final storage = _Storage(vault, saved);
      final app = _Boot(
          storage,
          NovelAiAccountApi(vault,
              clientFactory: (_, __) => MockClient((_) async {
                    requests++;
                    return http.Response('unexpected', 403);
                  })));
      try {
        await app.load();
        final history = app.history.map((v) => v.id).toList();
        final groups = app.groups.map((v) => v.id).toList();
        // ignore: avoid_print
        print(
            'BOOT $i history=$history groups=$groups active=${vault.active != null} requests=$requests');
        expect(history, ['kept-image'], reason: app.status);
        expect(groups, ['kept-group']);
        expect(app.inpaintPositivePrompt, 'keep my draft');
        expect(vault.active, isNull);
        expect(vault.profiles.single.method, 'relay');
        expect(await storage.getToken(), isNull);
        expect(app.settings.allowCustomEndpoint, isFalse);
        expect(app.settings.imageBaseUrl, relay);
        expect(app.settings.apiBaseUrl, relay);
        expect(
            () => resolveNovelAiBaseUrl(
                relay, 'https://image.novelai.net', app.settings),
            throwsFormatException);
        expect(requests, 0);
      } finally {
        await Future<void>.delayed(Duration.zero);
        app.dispose();
      }
    }
  });
}
