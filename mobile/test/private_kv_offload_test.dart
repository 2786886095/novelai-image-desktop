import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/services/artist_identity_index.dart';
import 'package:novelai_mobile/services/gallery_favorites.dart';
import 'package:novelai_mobile/services/unified_storage.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late Directory temp;
  late Directory privateKv;

  setUp(() async {
    temp = await Directory.systemTemp.createTemp('private-kv-offload-');
    privateKv = Directory(p.join(temp.path, 'private_kv'));
    SharedPreferences.setMockInitialValues({});
    UnifiedStorage.active = null;
    UnifiedStorage.privateKvDir = privateKv;
  });

  tearDown(() async {
    await UnifiedPreferences.flushWrites();
    UnifiedStorage.active = null;
    UnifiedStorage.privateKvDir = null;
    if (await temp.exists()) await temp.delete(recursive: true);
  });

  test('spills large priority and general keys to private_kv while keeping small keys inline', () async {
    final rawPrefs = await SharedPreferences.getInstance();
    final prefs = UnifiedPreferences(rawPrefs);

    // Small values stay inline in SharedPreferences for zero overhead & test compatibility.
    expect(await prefs.setString('artist_lab_random_v1_favorites', '[{"id":"small"}]'), isTrue);
    expect(rawPrefs.getString('artist_lab_random_v1_favorites'), '[{"id":"small"}]');
    expect(await privateKv.exists(), isFalse);

    // Priority key >= 16 KiB spills to private_kv with only a tiny sentinel in SharedPreferences.
    final bigHistory = jsonEncode(List.generate(220, (i) => {'id': 'img-$i', 'prompt': '1girl, masterpiece, ${'tag_' * 20}'}));
    expect(utf8.encode(bigHistory).length, greaterThanOrEqualTo(UnifiedStorage.privateKvPriorityThresholdBytes));
    expect(await prefs.setString('history_index_v2', bigHistory), isTrue);

    final historyId = UnifiedStorage.privateKvId('history_index_v2');
    expect(rawPrefs.getString('history_index_v2'), '${UnifiedStorage.privateKvPrefix}$historyId');
    expect(File(p.join(privateKv.path, '$historyId.val')).readAsStringSync(), bigHistory);
    expect(File(p.join(privateKv.path, '$historyId.key')).readAsStringSync(), 'history_index_v2');
    expect(prefs.getString('history_index_v2'), bigHistory);
    expect(prefs.get('history_index_v2'), bigHistory);
    expect(prefs.getKeys(), contains('history_index_v2'));

    // Non-priority key >= 64 KiB also spills.
    final bigOther = 'Z' * (65 * 1024);
    expect(await prefs.setString('custom_large_blob', bigOther), isTrue);
    final otherId = UnifiedStorage.privateKvId('custom_large_blob');
    expect(rawPrefs.getString('custom_large_blob'), '${UnifiedStorage.privateKvPrefix}$otherId');
    expect(prefs.getString('custom_large_blob'), bigOther);

    // Shrinking a spilled key back below threshold moves it back inline and cleans up files.
    expect(await prefs.setString('history_index_v2', '[]'), isTrue);
    expect(rawPrefs.getString('history_index_v2'), '[]');
    expect(File(p.join(privateKv.path, '$historyId.val')).existsSync(), isFalse);
    expect(File(p.join(privateKv.path, '$historyId.key')).existsSync(), isFalse);

    // remove() cleans up both SharedPreferences sentinel and private_kv files.
    expect(await prefs.remove('custom_large_blob'), isTrue);
    expect(rawPrefs.containsKey('custom_large_blob'), isFalse);
    expect(File(p.join(privateKv.path, '$otherId.val')).existsSync(), isFalse);
  });

  test('SharedPreferences.clear invalidates spilled sentinels without leaking stale data', () async {
    final rawPrefs = await SharedPreferences.getInstance();
    final prefs = UnifiedPreferences(rawPrefs);
    final payload = jsonEncode({'items': List.generate(300, (i) => 'entry-$i-${'x' * 60}')});
    await prefs.setString('agent_workspace_v1', payload);
    expect(prefs.getString('agent_workspace_v1'), payload);

    await rawPrefs.clear();
    expect(prefs.getString('agent_workspace_v1'), isNull);
    expect(prefs.getKeys(), isEmpty);
  });

  test('reads native-offloaded sentinels and preserves private presets across UnifiedStorage active/rollback', () async {
    final settingsId = UnifiedStorage.privateKvId('app_settings');
    final historyId = UnifiedStorage.privateKvId('history_index_v2');
    await privateKv.create(recursive: true);

    final privateSettings = jsonEncode({
      'theme': 'dark',
      'stylePromptPresets': [
        {'id': 'private-style', 'name': 'Private', 'prompt': 'p' * (20 * 1024)},
      ],
    });
    final privateHistory = jsonEncode([
      {'id': 'legacy-1', 'prompt': 'h' * (20 * 1024)},
    ]);
    await File(p.join(privateKv.path, '$settingsId.val')).writeAsString(privateSettings);
    await File(p.join(privateKv.path, '$settingsId.key')).writeAsString('app_settings');
    await File(p.join(privateKv.path, '$historyId.val')).writeAsString(privateHistory);
    await File(p.join(privateKv.path, '$historyId.key')).writeAsString('history_index_v2');

    SharedPreferences.setMockInitialValues({
      'app_settings': '${UnifiedStorage.privateKvPrefix}$settingsId',
      'history_index_v2': '${UnifiedStorage.privateKvPrefix}$historyId',
    });

    final rawPrefs = await SharedPreferences.getInstance();
    final prefs = UnifiedPreferences(rawPrefs);
    expect(prefs.getString('app_settings'), privateSettings);
    expect(prefs.getString('history_index_v2'), privateHistory);

    // Activate UnifiedStorage and edit app_settings: must preserve private presets in private_kv
    // without blowing up SharedPreferences or crashing on sentinel JSON decode.
    final unifiedDir = Directory(p.join(temp.path, 'LangbaiStudio'));
    await Directory(p.join(unifiedDir.path, 'presets')).create(recursive: true);
    await Directory(p.join(unifiedDir.path, 'data')).create(recursive: true);
    await File(p.join(unifiedDir.path, 'presets', 'prompt-presets.json')).writeAsString(
      jsonEncode({'stylePromptPresets': [{'id': 'shared-style', 'name': 'Shared', 'prompt': 'shared'}]}),
    );
    await File(p.join(unifiedDir.path, 'data', 'image-history.json')).writeAsString('[{"id":"unified-1"}]');
    await File(p.join(unifiedDir.path, 'storage-manifest.json')).writeAsString('{"format":1,"files":[]}');

    UnifiedStorage.active = unifiedDir;
    final merged = jsonDecode(prefs.getString('app_settings')!) as Map<String, dynamic>;
    expect((merged['stylePromptPresets'] as List).single['id'], 'shared-style');
    merged['theme'] = 'light';
    expect(await prefs.setString('app_settings', jsonEncode(merged)), isTrue);
    expect(rawPrefs.getString('app_settings'), '${UnifiedStorage.privateKvPrefix}$settingsId');

    // Roll back UnifiedStorage -> private_kv preserves original private presets & history.
    UnifiedStorage.active = null;
    final restoredSettings = jsonDecode(prefs.getString('app_settings')!) as Map<String, dynamic>;
    expect(restoredSettings['theme'], 'light');
    expect((restoredSettings['stylePromptPresets'] as List).single['id'], 'private-style');
    expect(prefs.getString('history_index_v2'), privateHistory);
  });

  test('GalleryFavoritesStore and ArtistIdentityIndex read and write through spilled private_kv', () async {
    final store = GalleryFavoritesStore();
    final longPrompt = 'masterpiece, ' * 1600;
    await store.toggle(GalleryFavorite(
      source: 'danbooru',
      id: '999',
      title: 'Large favorite',
      prompt: longPrompt,
      savedAt: 1700000000000,
    ));

    final rawPrefs = await SharedPreferences.getInstance();
    final favId = UnifiedStorage.privateKvId(galleryFavoritesKey);
    expect(rawPrefs.getString(galleryFavoritesKey), '${UnifiedStorage.privateKvPrefix}$favId');

    final reloaded = GalleryFavoritesStore();
    await reloaded.load();
    expect(reloaded.items.length, 1);
    expect(reloaded.items.single.prompt, longPrompt);

    final index = ArtistIdentityIndex();
    final rows = List.generate(
      220,
      (i) => (
        id: i + 1,
        tag: 'artist_tag_$i',
        urls: ['https://www.pixiv.net/users/${100000 + i}'],
        savedAt: 1700000000000 + i,
        source: 'danbooru',
      ),
    );
    await index.merge(rows);
    final idxId = UnifiedStorage.privateKvId('artist_identity_index_v1');
    expect(rawPrefs.getString('artist_identity_index_v1'), '${UnifiedStorage.privateKvPrefix}$idxId');
    final loadedRows = await index.load();
    expect(loadedRows.length, 220);
  });
}
