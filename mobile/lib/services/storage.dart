import 'works_batch_file_access.dart';
import '../images/image_file_access.dart';
import 'works_batch.dart';
import 'openai_image_edit.dart';
import 'unified_storage.dart';
import 'openai_images.dart';
import 'compatible_image_backup.dart';
import 'ios_output_folder.dart';
import 'dart:convert';
import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:archive/archive.dart';
import 'package:gal/gal.dart';
import 'package:path_provider/path_provider.dart';
import 'package:path/path.dart' as path_util;

import '../agent/agent_models.dart';
import '../batch/batch_redraw_models.dart';
import '../batch/batch_sources.dart';
import '../batch/batch_backup_restore.dart';
import '../comic/comic_models.dart';
import '../history/history_archive.dart';
import '../history/converted_history.dart';
import '../i18n/runtime_text.dart';
import '../images/png_metadata.dart';
import '../images/webp_output.dart';
import '../models/nai_models.dart';
import '../prompts/prompt_mode.dart';
import '../references/reference_presets.dart';

// Run history JSON (de)serialisation on a background isolate once the payload is
// large, so a big library never janks the UI thread at boot or on a save. Small
// payloads stay inline — spawning an isolate isn't worth it.
const int _kIsolateJsonThreshold = 64 * 1024;
String _encodeJsonList(List<dynamic> data) => jsonEncode(data);

class CorruptHistoryException implements Exception {
  final String message;
  final Object? cause;
  final String? forensicBackupPath;
  final bool partialForensicFailed;
  CorruptHistoryException(
    this.message, {
    this.cause,
    this.forensicBackupPath,
    this.partialForensicFailed = false,
  });
  @override
  String toString() => forensicBackupPath == null
      ? message
      : '$message ($forensicBackupPath)';
}

Object? _freezeJsonValue(Object? value) {
  if (value is Map) {
    return <String, dynamic>{
      for (final entry in value.entries)
        entry.key.toString(): _freezeJsonValue(entry.value),
    };
  }
  if (value is List) {
    return List<dynamic>.generate(
      value.length,
      (i) => _freezeJsonValue(value[i]),
      growable: false,
    );
  }
  return value;
}

int _estimateJsonStringUtf8Bytes(String value, int budget) {
  var total = 2; // surrounding quotes
  final units = value.codeUnits;
  for (var i = 0; i < units.length; i++) {
    final unit = units[i];
    if (unit < 0x20) {
      // \b, \t, \n, \f, \r encode to 2 bytes; other ASCII control chars to \u00XX (6 bytes).
      total += (unit == 0x08 ||
              unit == 0x09 ||
              unit == 0x0A ||
              unit == 0x0C ||
              unit == 0x0D)
          ? 2
          : 6;
    } else if (unit == 0x22 || unit == 0x5C) {
      total += 2; // \" or \\
    } else if (unit <= 0x7F) {
      total += 1;
    } else if (unit <= 0x7FF) {
      total += 2;
    } else if (unit >= 0xD800 && unit <= 0xDBFF) {
      // Valid UTF-16 surrogate pair encodes to 4 UTF-8 bytes; lone high
      // surrogate escapes to \uD8XX (6 JSON ASCII bytes in dart:convert).
      if (i + 1 < units.length &&
          units[i + 1] >= 0xDC00 &&
          units[i + 1] <= 0xDFFF) {
        total += 4;
        i++;
      } else {
        total += 6;
      }
    } else if (unit >= 0xDC00 && unit <= 0xDFFF) {
      // Lone low surrogate escapes to \uDCXX (6 JSON ASCII bytes).
      total += 6;
    } else {
      // BMP non-ASCII (e.g., CJK / Chinese) encodes to 3 UTF-8 bytes.
      total += 3;
    }
    if (total >= budget) return total;
  }
  return total;
}

int _estimateJsonUtf8Bytes(Object? value, [int budget = _kIsolateJsonThreshold]) {
  if (budget <= 0) return 0;
  if (value == null || value is bool || value is num) return 8;
  if (value is String) return _estimateJsonStringUtf8Bytes(value, budget);
  var total = 2;
  if (value is List) {
    for (final item in value) {
      total += _estimateJsonUtf8Bytes(item, budget - total) + 1;
      if (total >= budget) return total;
    }
    return total;
  }
  if (value is Map) {
    for (final entry in value.entries) {
      total += _estimateJsonStringUtf8Bytes(entry.key.toString(), budget - total) + 2;
      if (total >= budget) return total;
      total += _estimateJsonUtf8Bytes(entry.value, budget - total);
      if (total >= budget) return total;
    }
    return total;
  }
  return 8;
}

@visibleForTesting
bool shouldEncodeSettingsInIsolate(Map<String, dynamic> map) =>
    _estimateJsonUtf8Bytes(map) >= _kIsolateJsonThreshold;

@visibleForTesting
int settingsIsolateEncodeCountForTest = 0;

({List<HistoryItem> items, int quarantinedCount}) _decodeHistoryItems(
    String raw) {
  if (raw.trim().isEmpty) {
    throw CorruptHistoryException('历史记录索引为空或已截断，已保留原数据未覆盖');
  }
  final Object? decoded;
  try {
    decoded = jsonDecode(raw);
  } catch (error) {
    throw CorruptHistoryException('历史记录索引 JSON 损坏，已保留原数据未覆盖', cause: error);
  }
  if (decoded is! List) {
    throw CorruptHistoryException('历史记录索引结构异常，已保留原数据未覆盖');
  }
  if (decoded.isEmpty) {
    return (items: const <HistoryItem>[], quarantinedCount: 0);
  }
  final valid = <HistoryItem>[];
  var quarantined = 0;
  for (final entry in decoded) {
    if (entry is! Map) {
      quarantined++;
      continue;
    }
    try {
      valid.add(HistoryItem.fromJson(Map<String, dynamic>.from(entry)));
    } catch (_) {
      // Quarantine only the single damaged record instead of discarding the
      // entire history index; caller preserves a forensic raw copy before any write.
      quarantined++;
    }
  }
  if (valid.isEmpty) {
    throw CorruptHistoryException('历史记录索引条目均无法解析，已保留原数据未覆盖');
  }
  return (items: valid, quarantinedCount: quarantined);
}

Object? _decodeJsonPayload(String raw) => jsonDecode(raw);

String _encodeJsonMap(Map<String, dynamic> map) => jsonEncode(map);

Future<Object?> _decodeJsonAsync(String raw) => raw.length > _kIsolateJsonThreshold
    ? compute(_decodeJsonPayload, raw)
    : Future<Object?>.value(jsonDecode(raw));

class SavedImageHistoryException implements Exception {
  final HistoryItem item;
  SavedImageHistoryException(this.item);
  @override
  String toString() => 'Image saved but history could not be persisted';
}

// Reserve the final name atomically. Existence checks alone race across Storage
// instances and must not treat an existing directory or symlink as a free name.
Future<File> writeUniqueImageFile(Directory directory, String baseName,
    String extension, List<int> bytes) async {
  var file = File('${directory.path}/$baseName.$extension');
  var suffix = 1;
  while (true) {
    try {
      await file.create(exclusive: true);
      break;
    } on PathExistsException {
      // The OS's exclusive-create result is authoritative even while another
      // writer's open/truncate makes a concurrent metadata lookup transient.
      file = File('${directory.path}/$baseName-${suffix++}.$extension');
    } on FileSystemException {
      if (await FileSystemEntity.type(file.path, followLinks: false) ==
          FileSystemEntityType.notFound) rethrow;
      file = File('${directory.path}/$baseName-${suffix++}.$extension');
    }
  }
  try {
    await file.writeAsBytes(bytes, flush: true);
    return file;
  } catch (_) {
    // This call owns only its successfully reserved path, never an old output.
    try { await file.delete(); } catch (_) {}
    rethrow;
  }
}

Uint8List _encodeWebpForSave((Uint8List, bool) input) =>
    encodeSavedImage(input.$1, format: 'webp', keepMetadata: input.$2);

Future<StagedBatchRestore> _stageBatchRestore((String,String) input) =>
    StagedBatchRestore.prepare(input.$1,Directory(input.$2));

class Storage {
  // A coarse/frozen clock is a supported test input, never image identity.
  final DateTime Function() _imageClock;
  static final String _imageProcessNonce = List.generate(4,
      (_) => Random.secure().nextInt(1 << 32).toRadixString(16).padLeft(8, '0')).join();
  static int _imageIdentitySequence = 0;
  static String _newImageId(DateTime now) =>
      '${now.microsecondsSinceEpoch}-$_imageProcessNonce-${++_imageIdentitySequence}';
  final ImageFileReader _imageReader;
  final WorksBatchFileAccess? _worksFileAccess;
  final NativeConvertedHistoryLookup? _convertedWebpLookup;
  final Map<String,WorksRenameCopy> _renameCopies={};
  Storage({DateTime Function()? imageClock, ImageFileReader? imageReader, WorksBatchFileAccess? fileAccess, NativeConvertedHistoryLookup? convertedWebpLookup})
      : _imageClock = imageClock ?? DateTime.now,
        _imageReader = imageReader ?? ImageFiles.reader,
        _convertedWebpLookup = convertedWebpLookup,
        _worksFileAccess = fileAccess ?? (Platform.isIOS ? IosWorksBatchFileAccess() : null);
  Future<Uint8List> readImage(String path, {int maxBytes = 64 * 1024 * 1024}) =>
      _imageReader.read(path, maxBytes: maxBytes);
  String? metadataInspectorSourcePath;
  void associateMetadataInspectorSource(String? path) { metadataInspectorSourcePath = path; }

  // All instances share one settings transaction queue. Secure-key writes and
  // preference commits cannot interleave with UI, Agent or backup writes.
  static Future<void>? _historyTail;
  static final Object _historyZone=Object();
  Future<T> historyTransaction<T>(Future<T> Function() work) {
    if(Zone.current[_historyZone]==true)return work();
    final previous=_historyTail,done=Completer<void>();_historyTail=done.future;
    return (() async {if(previous!=null)await previous;try{return await runZoned(work,zoneValues:{_historyZone:true});}
      finally {if(identical(_historyTail,done.future))_historyTail=null;done.complete();}})();
  }
  Future<List<HistoryItem>> mutateHistory(List<HistoryItem> Function(List<HistoryItem>) change) => historyTransaction(() async {
    final next=change(List.of(await getHistory()));await writeHistory(next);return next;
  });
  Future<WorksBatchFiles> worksFiles() async {
    final settings=await getSettings();return WorksBatchFiles([await imagesDir(),
      if(settings.imageOutputDir.trim().isNotEmpty)Directory(settings.imageOutputDir.trim())],fileAccess:_worksFileAccess);
  }
  Future<List<HistoryItem>> moveHistoryItems(Set<String> ids,String? group) => historyTransaction(() async {
    if(group!=null && group.isNotEmpty && !(await getGroups()).any((g)=>g.id==group))throw StateError('Group no longer exists');
    return mutateHistory((rows)=>rows.map((h)=>ids.contains(h.id)?HistoryItem.fromJson({...h.toJson(),'groupId':group}):h).toList());
  });
  Future<WorksBatchResult> deleteHistoryItems(Set<String> ids) => historyTransaction(() async {
    final rows=await getHistory();final result=await (await worksFiles()).delete(rows,ids);
    await writeHistory(rows.where((h)=>!result.removedIds.contains(h.id)).toList());return result;
  });
  List<String>? _historyReconcileCycle;
  int _historyReconcileOffset = 0;
  bool get historyReconcilePending => _historyReconcileCycle != null;
  Future<Set<String>> reconcileMissingHistory() => historyTransaction(() async {
    final policy = await worksFiles(), rows = await getHistory(), removed = <String>{};
    final byId = {for (final row in rows) row.id: row};
    final cycle = _historyReconcileCycle ??= rows.map((row) => row.id).toList();
    final scan = ConvertedHistoryScan(), replacements = <String, HistoryItem>{};
    while (_historyReconcileOffset < cycle.length && scan.canInspect) {
      final item = byId[cycle[_historyReconcileOffset]];
      if (item == null) { _historyReconcileOffset++; continue; } // never revive a deleted row
      if (!scan.canLookup(_imageReader.coordinated)) break;
      _historyReconcileOffset++; scan.rows++;
      final availability = _imageReader.coordinated
          ? await _imageReader.probe(item.filePath)
          : await policy.conclusivelyMissing(item.filePath, directoryAvailable: scan.directoryAvailable)
              ? ImageAvailability.missing : ImageAvailability.available;
      if (availability == ImageAvailability.available) continue;
      final converted = await findConvertedHistoryWebp(item,
          roots: policy.roots, coordinated: _imageReader.coordinated,
          nativeLookup: _convertedWebpLookup, scan: scan);
      if (converted.state == ConvertedHistoryState.recovered) {
        replacements[item.id] = HistoryItem.fromJson({...item.toJson(), 'filePath': converted.path!});
      } else if ((converted.state == ConvertedHistoryState.missing || converted.state == ConvertedHistoryState.notApplicable) && availability == ImageAvailability.missing) {
        removed.add(item.id);
      }
      // Unavailable, invalid, ambiguous or budget-deferred rows remain intact.
    }
    if (replacements.isNotEmpty || removed.isNotEmpty) {
      await writeHistory([for (final row in rows) if (!removed.contains(row.id)) replacements[row.id] ?? row]);
    }
    if (_historyReconcileOffset >= cycle.length) { _historyReconcileCycle = null; _historyReconcileOffset = 0; }
    return removed;
  });

  static Future<void>? _settingsTail;
  static final Object _settingsZone = Object(), _imageCommitZone = Object();
  Future<T> _settingsTransaction<T>(Future<T> Function() work) {
    if (Zone.current[_settingsZone] == true) return work();
    final previous = _settingsTail, done = Completer<void>();
    _settingsTail = done.future;
    return (() async {
      if (previous != null) await previous;
      try {
        return await runZoned(work, zoneValues: {_settingsZone: true});
      } finally {
        if (identical(_settingsTail, done.future)) _settingsTail = null;
        done.complete();
      }
    })();
  }

  void resetDataCaches() {
    _historyCache = null;
    _convertHistoryCache = null;
    _reverseHistoryCache = null;
  }

  static const _kParams = 'gen_params';
  static const _kHistory = 'history_index_v2';
  static const _kGroups = 'history_groups';
  static const _kSettings = 'app_settings';
  static const _kComicProject = 'comic_project_v2';
  static const _kBatchRedrawProject = 'batch_redraw_project_v1';
  static const _kNetworkOnboarding = 'network_onboarding_seen';
  static const _kToken = 'nai_token';
  static const _kVisionKey = 'vision_api_key';
  static const _kConvertKey = 'convert_api_key';
  static const _kTagKey = 'tag_server_key';
  static const _kAgentApiKey = 'agent_api_key';
  static const _kAgentWorkspace = 'agent_workspace_v1';
  static const _kAgentAlwaysAllowedTools = 'agent_always_allowed_tools_v1';
  static const _kConvertHistory = 'texttool_convert_history_v1';
  static const _kReverseHistory = 'texttool_reverse_history_v1';
  static const _kAitagCompatibleParams = 'aitag_compatible_params_v1';
  static const _kReferencePresetLibrary = 'reference_preset_library_v1';

  final _secure = const FlutterSecureStorage();
  int _saveSequence = 0;
  // In-memory mirror of the history index. saveImage/deleteHistory previously
  // re-decoded the whole list from prefs on every call (and re-encoded it),
  // which is O(N) per save → O(M·N) during a batch. The cache keeps reads free;
  // only writeHistory touches disk. All persists go through writeHistory, so the
  // cache never drifts.
  static int _historyRevision = 0;
  int _cacheRevision = -1;
  List<HistoryItem>? _historyCache;
  List<TextToolHistoryItem>? _convertHistoryCache;
  List<TextToolHistoryItem>? _reverseHistoryCache;
  ({File file, String name})? _metadataInspectorSession;
  Future<UnifiedPreferences> get _prefs => UnifiedStorage.preferences();

  bool protectExistingDataOnBootFailure = false;
  static final _explicitRestoreZone = Object();

  Future<T> runExplicitRestore<T>(Future<T> Function() action) =>
      runZoned(action, zoneValues: {_explicitRestoreZone: true});

  void _assertWritable() {
    if (protectExistingDataOnBootFailure &&
        Zone.current[_explicitRestoreZone] != true) {
      throw StateError(
          '启动读取本机数据失败，已暂停写入以保护原数据。请先重试读取或通过备份恢复。');
    }
  }

  /// Sensitive backup hooks. Plain legacy Storage does not silently import a vault.
  Future<Map<String, dynamic>?> exportNovelAiAccountsBackup() async => null;
  Future<Future<void> Function()> prepareNovelAiAccountsRestore(
      Object? value) async {
    throw const FormatException(
        'NovelAI account storage is required to restore this backup');
  }

  Future<String?> getToken() => _secure.read(key: _kToken);
  Future<void> setToken(String token) =>
      _secure.write(key: _kToken, value: token);
  Future<void> clearToken() => _secure.delete(key: _kToken);

  // Versioned secrets bind an immutable credential to one configuration snapshot.
  // Older snapshots can finish while a newer endpoint/key is being saved.
  Future<String?> getCompatibleImageKey(String id) async {
    if (!RegExp(r'^[0-9]+-[a-z0-9]+$').hasMatch(id)) return null;
    return _secure.read(key: 'compatible_image_key_$id');
  }

  Future<void> saveCompatibleConfiguration(AppSettings next, String apiKey,
      {String? expectedCredentialId}) {
    final requested = AppSettings.fromJson(
        jsonDecode(jsonEncode(next.toJson())) as Map<String, dynamic>);
    return _settingsTransaction(() async {
      final c = requested.compatibleImage;
      final config = CompatibleImageConfig(
          baseUrl: c['baseUrl'] as String,
          model: c['model'] as String,
          apiKey: apiKey,
          responseFormat: c['responseFormat'] as String? ?? 'auto');
      compatibleImageEndpoint(config.baseUrl);
      compatibleImageBody(config,
          prompt: 'configuration validation',
          size: c['size'] as String,
          n: 1,
          extensions: Map<String, Object?>.from(c['extensions'] as Map? ?? {}));
      if (apiKey.trim().isEmpty ||
          RegExp(r'[\r\n\x00]').hasMatch(apiKey) ||
          apiKey.length > 8192) {
        throw const FormatException('Invalid image key');
      }
      final before = await readCompatibleApiState();
      if (expectedCredentialId != null &&
          before['binding'] != expectedCredentialId) {
        throw StateError('图片服务配置已变化，请重新读取后保存');
      }
      final saved = await writeCompatibleApiState(
          before,
          {
            'enabled': requested.imageProvider == 'openai-images',
            'baseUrl': config.baseUrl.trim(),
            'model': config.model.trim(),
            'size': c['size'],
            'responseFormat': config.responseFormat,
            'extensions':
                Map<String, Object?>.from(c['extensions'] as Map? ?? {})
          },
          apiKey.trim());
      next.compatibleImage = saved.compatibleImage;
      next.imageProvider = saved.imageProvider;
    });
  }

  Future<Map<String, dynamic>> readCompatibleApiState() =>
      _settingsTransaction(() async {
        final settings = await getSettings(), c = settings.compatibleImage;
        final id = c['credentialId'] as String? ?? '';
        return {
          'config': {
            'enabled': settings.imageProvider == 'openai-images',
            'baseUrl': c['baseUrl'] ?? '',
            'model': c['model'] ?? '',
            'size': c['size'] ?? '1024x1024',
            'responseFormat': c['responseFormat'] ?? 'auto',
            'extensions':
                jsonDecode(jsonEncode(c['extensions'] ?? <String, dynamic>{}))
          },
          'secret': await getCompatibleImageKey(id) ?? '',
          'binding': id
        };
      });

  Future<AppSettings> writeCompatibleApiState(Map<String, dynamic> before,
          Map<String, dynamic> config, String secret) =>
      _writeCompatibleApiState(before, config, secret);

  /// Backup overwrite is explicit and restores a cleared-key state without enabling generation.
  Future<void> restoreCompatibleImageBackup(AppSettings next,
      Map<String, dynamic> api, Map<String, dynamic> before) async {
    final profile = readImageSettingsBackup(api);
    if (profile == null) {
      throw const FormatException('Missing image backup profile');
    }
    final config = Map<String, dynamic>.from(profile['compatibleImage'] as Map)
      ..['enabled'] = profile['imageProvider'] == 'openai-images';
    final saved = await _writeCompatibleApiState(
        before, config, profile['imageApiKey'] as String,
        restoredSettings: next);
    next.compatibleImage = saved.compatibleImage;
    next.imageProvider = saved.imageProvider;
  }

  Future<AppSettings> _writeCompatibleApiState(
      Map<String, dynamic> before, Map<String, dynamic> config, String secret,
      {AppSettings? restoredSettings}) {
    // Freeze caller-owned maps before queuing: later UI edits cannot mutate the transaction.
    final restored = restoredSettings == null
        ? null
        : AppSettings.fromJson(jsonDecode(jsonEncode(restoredSettings.toJson()))
            as Map<String, dynamic>);
    final expected = jsonEncode(before);
    final desired =
        Map<String, dynamic>.from(jsonDecode(jsonEncode(config)) as Map);
    return _settingsTransaction(() async {
      final current = await readCompatibleApiState();
      if (jsonEncode(current) != expected) throw StateError('图片服务配置已变化，请重新读取');
      if (secret.length > 8192 || RegExp(r'[\r\n\x00]').hasMatch(secret)) {
        throw StateError('图片密钥格式无效');
      }
      final enabled = desired['enabled'] == true;
      final unchanged = desired.keys.where((k) => k != 'enabled').every(
          (k) => jsonEncode(desired[k]) == jsonEncode(current['config'][k]));
      if (restored == null &&
          (!unchanged || enabled && current['config']['enabled'] != true)) {
        final c = CompatibleImageConfig(
            baseUrl: desired['baseUrl'] as String,
            model: desired['model'] as String,
            apiKey: secret,
            responseFormat: desired['responseFormat'] as String);
        compatibleImageEndpoint(c.baseUrl);
        compatibleImageBody(c,
            prompt: 'configuration validation',
            size: desired['size'] as String,
            n: 1,
            extensions:
                Map<String, Object?>.from(desired['extensions'] as Map));
      }
      if (restored == null &&
          enabled &&
          current['config']['enabled'] != true &&
          secret.trim().isEmpty) throw StateError('请先通过私密输入保存独立图片密钥');
      final latest = await getSettings();
      final next = AppSettings.fromJson((restored ?? latest).toJson())
        ..imageProvider = enabled ? 'openai-images' : 'novelai';
      final id =
          '${DateTime.now().microsecondsSinceEpoch}-${Random.secure().nextInt(1 << 32).toRadixString(36)}';
      // Whitelist projection: keys are never copied into preferences or ordinary backups.
      next.compatibleImage = {
        for (final k in [
          'baseUrl',
          'model',
          'size',
          'responseFormat',
          'extensions'
        ])
          k: desired[k],
        'credentialId': id
      };
      if (secret.isNotEmpty) {
        await _secure.write(key: 'compatible_image_key_$id', value: secret);
      }
      try {
        await runZoned(() => setSettings(next),
            zoneValues: {_imageCommitZone: true});
      } catch (_) {
        // A platform write can report an error after updating its pointer. Do not
        // delete the key still referenced by that pointer (or an unreadable one).
        try {
          if ((await getSettings()).compatibleImage['credentialId'] != id) {
            await _secure.delete(key: 'compatible_image_key_$id');
          }
        } catch (_) {
          /* Keep the version when persistence outcome is uncertain. */
        }
        rethrow;
      }
      // Explicit credential clearing also removes obsolete versions. Requests
      // that already read a key own that snapshot; no request is redirected.
      if (secret.isEmpty) {
        final keys = await _secure.readAll();
        for (final name in keys.keys
            .where((k) =>
                RegExp(r'^compatible_image_key_[0-9]+-[a-z0-9]+$').hasMatch(k))
            .toList()) {
          await _secure.delete(key: name);
        }
      }
      return next;
    });
  }

  Future<String?> getOpenAIEditKey(String id) => id.isEmpty ? Future.value(null)
      : _secure.read(key: 'openai_edit_key_$id');

  Future<Map<String,dynamic>> saveOpenAIEditConfiguration(Map<String,dynamic> config,
      String secret, {required String expectedId}) => _settingsTransaction(() async {
    _assertWritable();
    final current=await getSettings();
    if((current.openAIEdit['credentialId'] ?? '')!=expectedId) throw StateError('Edit configuration changed');
    imageEditEndpoint(OpenAIEditConfig.fromJson(config).baseUrl);
    if(secret.trim().isEmpty || secret.length>8192 || RegExp(r'[\r\n\x00]').hasMatch(secret)) throw const FormatException('Invalid edit key');
    final id='${DateTime.now().microsecondsSinceEpoch}-${Random.secure().nextInt(1<<32)}';
    final next={...OpenAIEditConfig.fromJson(config).toJson(),'credentialId':id};
    await _secure.write(key:'openai_edit_key_$id',value:secret.trim());
    try {
      current.openAIEdit=next;
      if(!await (await _prefs).setString(_kSettings,jsonEncode(current.toJson()))) throw StateError('Edit settings not saved');
    } catch (_) {await _secure.delete(key:'openai_edit_key_$id');rethrow;}
    // A failed cleanup cannot turn a successfully committed configuration into a retry.
    if(expectedId.isNotEmpty) {try {await _secure.delete(key:'openai_edit_key_$expectedId');} catch (_) {}}
    return next;
  });

  Future<String?> getVisionKey() => _secure.read(key: _kVisionKey);
  Future<void> setVisionKey(String value) =>
      _secure.write(key: _kVisionKey, value: value);
  Future<String?> getConvertKey() => _secure.read(key: _kConvertKey);
  Future<void> setConvertKey(String value) =>
      _secure.write(key: _kConvertKey, value: value);
  Future<String?> getTagKey() => _secure.read(key: _kTagKey);
  Future<void> setTagKey(String value) =>
      _secure.write(key: _kTagKey, value: value);
  Future<String?> getAgentApiKey() => _secure.read(key: _kAgentApiKey);
  Future<void> setAgentApiKey(String value) => value.trim().isEmpty
      ? _secure.delete(key: _kAgentApiKey)
      : _secure.write(key: _kAgentApiKey, value: value.trim());
  Future<String?> getBaiduSecret() => _secure.read(key: 'baidu_secret');
  Future<void> setBaiduSecret(String value) =>
      _secure.write(key: 'baidu_secret', value: value);

  static bool _isFatalStorageReadError(Object error) =>
      error is OutOfMemoryError ||
      error is FileSystemException ||
      error is PlatformException;

  Future<AppSettings> getSettings() async {
    final raw = await (await _prefs).getStringAsync(_kSettings);
    if (raw == null) return AppSettings();
    try {
      final decoded = await _decodeJsonAsync(raw);
      return AppSettings.fromJson(Map<String, dynamic>.from(decoded as Map));
    } catch (error) {
      if (_isFatalStorageReadError(error) ||
          UnifiedStorage.active != null ||
          UnifiedStorage.backupSnapshot != null) rethrow;
      return AppSettings();
    }
  }

  Future<void> setSettings(AppSettings settings) {
    _assertWritable();
    // Deep-freeze mutable lists/maps synchronously BEFORE entering the settings
    // transaction queue so later in-place mutations on `settings` can never
    // contaminate an earlier queued save snapshot.
    final capturedJson =
        _freezeJsonValue(settings.toJson()) as Map<String, dynamic>;
    final imageCommit = Zone.current[_imageCommitZone] == true;
    return _settingsTransaction(() async {
      final snapshot = AppSettings.fromJson(capturedJson);
      final current = await getSettings();
      // An unrelated settings save queued with an old image revision must not
      // resurrect an old key/endpoint or undo an Agent provider change.
      if (!imageCommit &&
          (current.compatibleImage['credentialId'] as String? ?? '')
              .isNotEmpty &&
          current.compatibleImage['credentialId'] !=
              snapshot.compatibleImage['credentialId']) {
        snapshot.compatibleImage = Map<String, dynamic>.from(current.compatibleImage);
        snapshot.imageProvider = current.imageProvider;
      }
      if (current.openAIEdit['credentialId'] != snapshot.openAIEdit['credentialId']) {
        snapshot.openAIEdit = Map<String, dynamic>.from(current.openAIEdit);
      }
      final outMap = snapshot.toJson();
      final isLarge = shouldEncodeSettingsInIsolate(outMap);
      if (isLarge) settingsIsolateEncodeCountForTest++;
      final encoded = isLarge
          ? await compute(_encodeJsonMap, outMap)
          : _encodeJsonMap(outMap);
      if (!await (await _prefs).setString(_kSettings, encoded)) {
        throw StateError('Settings could not be saved.');
      }
      settings.compatibleImage = snapshot.compatibleImage;
      settings.imageProvider = snapshot.imageProvider;
      settings.openAIEdit = snapshot.openAIEdit;
    });
  }

  Future<AgentWorkspace> getAgentWorkspace() async {
    final raw = await (await _prefs).getStringAsync(_kAgentWorkspace);
    if (raw == null || raw.trim().isEmpty) return AgentWorkspace();
    try {
      final decoded = await _decodeJsonAsync(raw);
      return AgentWorkspace.fromJson(
        Map<String, dynamic>.from(decoded as Map),
      );
    } catch (error) {
      if (_isFatalStorageReadError(error) ||
          UnifiedStorage.active != null ||
          UnifiedStorage.backupSnapshot != null) rethrow;
      return AgentWorkspace();
    }
  }

  Future<AgentWorkspace> getAgentWorkspaceStrict() async {
    final raw = await (await _prefs).getStringAsync(_kAgentWorkspace);
    if (raw == null || raw.trim().isEmpty) return AgentWorkspace();
    try {
      final decoded = await _decodeJsonAsync(raw);
      return AgentWorkspace.fromJson(
          Map<String, dynamic>.from(decoded as Map));
    } catch (_) {
      throw StateError('本机酒馆资料格式错误，请在软件内检查备份；未用空资料替代。');
    }
  }

  Future<void> setAgentWorkspace(AgentWorkspace workspace) async {
    _assertWritable();
    workspace.updatedAt = agentNow();
    final saved = await (await _prefs)
        .setString(_kAgentWorkspace, jsonEncode(workspace.toJson()));
    if (!saved) throw StateError('Agent workspace could not be saved.');
  }

  Future<Set<String>> getAgentAlwaysAllowedTools() async =>
      ((await _prefs).getStringList(_kAgentAlwaysAllowedTools) ?? const [])
          .where((item) => item.trim().isNotEmpty)
          .toSet();

  Future<void> setAgentAlwaysAllowedTools(Set<String> tools) async {
    _assertWritable();
    await (await _prefs).setStringList(
      _kAgentAlwaysAllowedTools,
      tools.toList()..sort(),
    );
  }

  Future<Directory> agentWorkspaceDirectory() async {
    final documents = await UnifiedStorage.documents();
    final directory = Directory(
      '${documents.path}${Platform.pathSeparator}LangbaiWorkspace',
    );
    if (!directory.existsSync()) directory.createSync(recursive: true);
    return directory;
  }

  Future<Directory> agentAttachmentsDirectory([String? conversationId]) async {
    final root = await agentWorkspaceDirectory();
    final directory = Directory([
      root.path,
      'attachments',
      if (conversationId != null && conversationId.trim().isNotEmpty)
        conversationId.trim(),
    ].join(Platform.pathSeparator));
    if (!directory.existsSync()) directory.createSync(recursive: true);
    return directory;
  }

  Future<({File file, String name})> saveMetadataInspectorImage(
    Uint8List bytes,
    String originalName,
  ) async {
    // Metadata inspection is deliberately session-scoped. Keep a temporary
    // copy so switching pages preserves the current report, but never write a
    // path/name into SharedPreferences (a full app restart must reset it).
    final root = await getTemporaryDirectory();
    final directory =
        Directory('${root.path}${Platform.pathSeparator}metadata-inspector');
    if (!directory.existsSync()) directory.createSync(recursive: true);
    final extensionMatch =
        RegExp(r'\.([a-zA-Z0-9]{2,5})$').firstMatch(originalName);
    final extension = (extensionMatch?.group(1) ?? 'png').toLowerCase();
    final safeExtension =
        const {'png', 'jpg', 'jpeg', 'webp'}.contains(extension)
            ? extension
            : 'png';
    final file = File(
        '${directory.path}${Platform.pathSeparator}last-image.$safeExtension');
    for (final entity in directory.listSync()) {
      if (entity is File && entity.path != file.path) {
        try {
          entity.deleteSync();
        } catch (_) {}
      }
    }
    await file.writeAsBytes(bytes, flush: true);
    final snapshot = (file: file, name: originalName);
    _metadataInspectorSession = snapshot;
    metadataInspectorSourcePath = null;
    return snapshot;
  }

  Future<({File file, String name})?> getMetadataInspectorImage() async {
    final snapshot = _metadataInspectorSession;
    if (snapshot == null) return null;
    final file = snapshot.file;
    if (!file.existsSync()) {
      _metadataInspectorSession = null;
      return null;
    }
    return snapshot;
  }

  Future<Directory> _stylePromptPreviewRoot() async {
    final root = await UnifiedStorage.documents();
    final directory =
        Directory('${root.path}${Platform.pathSeparator}style-prompt-previews');
    if (!directory.existsSync()) directory.createSync(recursive: true);
    return directory;
  }

  String _safeStylePresetId(String value) {
    final safe = value.trim().replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
    return safe.isEmpty ? 'style' : safe.substring(0, min(96, safe.length));
  }

  Future<StylePromptPreviewImage?> copyStylePromptPreviewImage({
    required String presetId,
    required String sourcePath,
    required String sourceName,
  }) async {
    final source = File(sourcePath);
    if (!ImageFiles.keepVisible(sourcePath)) return null;
    final lower = sourceName.toLowerCase();
    final extension = lower.endsWith('.jpeg')
        ? '.jpeg'
        : lower.endsWith('.jpg')
            ? '.jpg'
            : lower.endsWith('.webp')
                ? '.webp'
                : lower.endsWith('.png')
                    ? '.png'
                    : '';
    if (extension.isEmpty) return null;
    final root = await _stylePromptPreviewRoot();
    final directory = Directory(
        '${root.path}${Platform.pathSeparator}${_safeStylePresetId(presetId)}');
    if (!directory.existsSync()) directory.createSync(recursive: true);
    final id =
        '${DateTime.now().microsecondsSinceEpoch}-${Random().nextInt(1 << 20)}';
    final destination =
        File('${directory.path}${Platform.pathSeparator}$id$extension');
    await destination.writeAsBytes(await readImage(source.path), flush: true);
    return StylePromptPreviewImage(
      id: id,
      name: sourceName,
      filePath: destination.path,
      createdAt: DateTime.now().toIso8601String(),
    );
  }

  Future<void> deleteStylePromptPreviewImage(
      String presetId, StylePromptPreviewImage image) async {
    final root = (await _stylePromptPreviewRoot()).absolute.path;
    final presetRoot = Directory(
            '$root${Platform.pathSeparator}${_safeStylePresetId(presetId)}')
        .absolute
        .path;
    final candidate = File(image.filePath).absolute.path;
    if (!candidate.startsWith('$presetRoot${Platform.pathSeparator}')) return;
    try {
      final file = File(candidate);
      if (file.existsSync()) await file.delete();
    } catch (_) {}
  }

  Future<void> deleteStylePromptPreviewImages(String presetId) async {
    final root = await _stylePromptPreviewRoot();
    final directory = Directory(
        '${root.path}${Platform.pathSeparator}${_safeStylePresetId(presetId)}');
    try {
      if (directory.existsSync()) await directory.delete(recursive: true);
    } catch (_) {}
  }

  Future<Directory> _referencePresetRoot() async {
    final root = await UnifiedStorage.documents();
    final directory =
        Directory('${root.path}${Platform.pathSeparator}reference-presets');
    if (!directory.existsSync()) directory.createSync(recursive: true);
    return directory;
  }

  String _safeReferencePresetId(String value) {
    final safe = value.trim().replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
    return safe.isEmpty ? 'reference' : safe.substring(0, min(96, safe.length));
  }

  String _referenceImageExtension(String sourcePath) {
    final lower = sourcePath.toLowerCase();
    if (lower.endsWith('.jpeg')) return '.jpeg';
    if (lower.endsWith('.jpg')) return '.jpg';
    if (lower.endsWith('.webp')) return '.webp';
    return '.png';
  }

  Future<ReferencePresetLibrary> getReferencePresetLibrary() async {
    final raw = await (await _prefs).getStringAsync(_kReferencePresetLibrary);
    if (raw == null || raw.isEmpty) return const ReferencePresetLibrary();
    try {
      final decoded = await _decodeJsonAsync(raw);
      final library = ReferencePresetLibrary.fromJson(
          Map<String, dynamic>.from(decoded as Map));
      if (UnifiedStorage.backupSnapshot != null) return library;
      final valid = library.presets
          .where((preset) => ImageFiles.keepVisible(preset.filePath))
          .toList();
      if (valid.length != library.presets.length) {
        final repaired =
            ReferencePresetLibrary(groups: library.groups, presets: valid);
        if (!protectExistingDataOnBootFailure) {
          await setReferencePresetLibrary(repaired);
        }
        return repaired;
      }
      return library;
    } catch (error) {
      if (_isFatalStorageReadError(error) ||
          UnifiedStorage.backupSnapshot != null) rethrow;
      return const ReferencePresetLibrary();
    }
  }

  Future<void> setReferencePresetLibrary(ReferencePresetLibrary library) =>
      _saveVerifiedString(
          _kReferencePresetLibrary, jsonEncode(library.toJson()), '参考图预设保存失败');

  Future<String> persistReferencePresetImage({
    required String presetId,
    required List<int> bytes,
    String sourcePath = '',
  }) async {
    final root = await _referencePresetRoot();
    final extension = _referenceImageExtension(sourcePath);
    final file = File(
        '${root.path}${Platform.pathSeparator}${_safeReferencePresetId(presetId)}$extension');
    try {
      await file.writeAsBytes(bytes, flush: true);
      return file.path;
    } catch (_) {
      try {
        if (await file.exists()) await file.delete();
      } catch (_) {}
      rethrow;
    }
  }

  Future<void> deleteReferencePresetImage(ReferencePreset preset) async {
    final root = (await _referencePresetRoot()).absolute.path;
    final candidate = File(preset.filePath).absolute.path;
    if (!candidate.startsWith('$root${Platform.pathSeparator}')) return;
    try {
      final file = File(candidate);
      if (file.existsSync()) await file.delete();
    } catch (_) {}
  }

  Future<File> exportReferencePresetArchive({
    required List<ReferencePreset> presets,
    required List<String> groups,
    String label = 'reference-presets',
  }) async {
    final archive = Archive();
    final manifestPresets = <Map<String, dynamic>>[];
    for (var index = 0; index < presets.length; index++) {
      final preset = presets[index];
      final source = File(preset.filePath);
      if (!ImageFiles.keepVisible(source.path)) continue;
      final bytes = await readImage(source.path);
      final asset =
          'images/${index + 1}${_referenceImageExtension(source.path)}';
      archive.addFile(ArchiveFile(asset, bytes.length, bytes));
      manifestPresets.add({...preset.toJson(), 'filePath': '', 'asset': asset});
    }
    final manifest = utf8.encode(jsonEncode({
      'format': 'langbai-reference-presets',
      'version': 1,
      'groups': groups,
      'presets': manifestPresets,
    }));
    archive.addFile(ArchiveFile('manifest.json', manifest.length, manifest));
    final encoded = ZipEncoder().encode(archive);
    final temp = await getTemporaryDirectory();
    final safeLabel = sanitizeFolderName(label)
        .replaceAll(RegExp(r'\s+'), '-')
        .replaceAll(RegExp(r'[^a-zA-Z0-9_\-\u4e00-\u9fff]'), '_');
    final file = File(
        '${temp.path}${Platform.pathSeparator}${safeLabel.isEmpty ? 'reference-presets' : safeLabel}-${DateTime.now().millisecondsSinceEpoch}.nairp');
    await file.writeAsBytes(encoded, flush: true);
    return file;
  }

  Future<ReferencePresetImport> importReferencePresetArchive(
      String filePath) async {
    final bytes = await File(filePath).readAsBytes();
    final archive = ZipDecoder().decodeBytes(bytes, verify: true);
    final manifestFile = archive.findFile('manifest.json');
    if (manifestFile == null || !manifestFile.isFile) {
      throw const FormatException('Missing preset manifest.');
    }
    final manifest =
        jsonDecode(utf8.decode(List<int>.from(manifestFile.content as List)))
            as Map<String, dynamic>;
    if (manifest['format'] != 'langbai-reference-presets' ||
        (manifest['version'] as num?)?.toInt() != 1) {
      throw const FormatException('Unsupported preset archive.');
    }
    final groups = (manifest['groups'] as List<dynamic>? ?? const [])
        .map((value) => value.toString().trim())
        .where((value) => value.isNotEmpty)
        .toSet()
        .toList();
    final imported = <ReferencePreset>[];
    try {
      for (final raw in manifest['presets'] as List<dynamic>? ?? const []) {
        if (raw is! Map) continue;
        final json = Map<String, dynamic>.from(raw);
        final asset = json['asset']?.toString() ?? '';
        if (!asset.startsWith('images/') || asset.contains('..')) continue;
        final imageFile = archive.findFile(asset);
        if (imageFile == null || !imageFile.isFile) continue;
        final original = ReferencePreset.fromJson(json);
        if (original.name.isEmpty) continue;
        final id =
            '${DateTime.now().microsecondsSinceEpoch}-${Random().nextInt(1 << 30)}';
        final storedPath = await persistReferencePresetImage(
          presetId: id,
          bytes: List<int>.from(imageFile.content as List),
          sourcePath: asset,
        );
        imported.add(original.copyWith(id: id, filePath: storedPath));
      }
    } catch (_) {
      for (final preset in imported) {
        try {
          await deleteReferencePresetImage(preset);
        } catch (_) {}
      }
      rethrow;
    }
    return ReferencePresetImport(groups: groups, presets: imported);
  }

  // Explicit "Apply to generation" and the metadata inspector share this mask.
  // Store exclusions, not values: first use selects everything, and an image
  // missing a field cannot erase that field's previously confirmed preference.
  static const _excludedMetadataFields = 'metadata_apply_excluded_fields_v1';
  Future<Set<String>> selectedMetadataFields(Set<String> available) async =>
      available.difference((await _prefs).getStringList(_excludedMetadataFields)?.toSet() ?? {});
  Future<void> rememberMetadataFields(Set<String> available, Set<String> selected) async {
    _assertWritable();
    if (available.isEmpty) return;
    final prefs = await _prefs;
    final excluded = (prefs.getStringList(_excludedMetadataFields) ?? []).toSet()
      ..removeAll(available)
      ..addAll(available.difference(selected));
    if (!await prefs.setStringList(_excludedMetadataFields, excluded.toList()..sort())) {
      throw StateError('Could not save metadata field selection.');
    }
  }

  // Separate from online-gallery filters. Only stable field IDs, never values.
  static const _importFields = 'workbench_image_import_fields_v1';
  Future<Set<String>> getImageImportFields() async =>
      (await _prefs).getStringList(_importFields)?.toSet() ?? <String>{};

  Future<void> setImageImportFields(Set<String> fields) async {
    _assertWritable();
    if (!await (await _prefs).setStringList(_importFields, fields.toList()..sort())) {
      throw StateError('Could not save image import field selection.');
    }
  }

  Future<Set<String>?> getAitagCompatibleParams() async {
    final values = (await _prefs).getStringList(_kAitagCompatibleParams);
    return values?.toSet();
  }

  Future<void> setAitagCompatibleParams(Set<String> values) async {
    _assertWritable();
    await (await _prefs).setStringList(_kAitagCompatibleParams, values.toList());
  }

  Future<bool> hasSeenNetworkOnboarding() async =>
      (await _prefs).getBool(_kNetworkOnboarding) ?? false;

  Future<void> markNetworkOnboardingSeen() async {
    _assertWritable();
    await (await _prefs).setBool(_kNetworkOnboarding, true);
  }

  /// Read before normalizing old params: missing differs from intentionally empty.
  /// Legacy locks are only a migration fallback, not a second live text source.
  Future<({String? stylePrompt, String? negativePrompt})> getRetainedPrompts(
      AppSettings settings) async {
    Map<String, dynamic> raw = {};
    try {
      final stored = await (await _prefs).getStringAsync(_kParams);
      if (stored != null) raw = jsonDecode(stored) as Map<String, dynamic>;
    } on FormatException {
      // Recover the legacy text when the old params JSON is damaged.
    } on TypeError {
      // A non-object legacy value contains no usable prompt fields.
    }
    return (
      stylePrompt: raw['stylePrompt'] is String
          ? raw['stylePrompt'] as String
          : settings.lockStylePrompt
              ? settings.savedStylePrompt
              : null,
      negativePrompt: raw['negativePrompt'] is String
          ? raw['negativePrompt'] as String
          : settings.lockNegativePrompt
              ? settings.savedNegativePrompt
              : null,
    );
  }

  Future<GenerateParams> getParams() async {
    final raw = await (await _prefs).getStringAsync(_kParams);
    Map<String, dynamic> decoded = {};
    try {
      if (raw != null) decoded = jsonDecode(raw) as Map<String, dynamic>;
    } on FormatException {
      // Keep legacy prompt recovery available for damaged parameter JSON.
    } on TypeError {
      // Non-object values have no generation fields.
    }
    final repaired = GenerateParams.fromJson(decoded);
    if (decoded['stylePrompt'] is! String ||
        decoded['negativePrompt'] is! String) {
      final retained = await getRetainedPrompts(await getSettings());
      repaired.stylePrompt = retained.stylePrompt ?? repaired.stylePrompt;
      repaired.negativePrompt =
          retained.negativePrompt ?? repaired.negativePrompt;
    }
    if (!protectExistingDataOnBootFailure &&
        UnifiedStorage.backupSnapshot == null &&
        (raw == null || jsonEncode(decoded) != jsonEncode(repaired.toJson()))) {
      await setParams(repaired);
    }
    return repaired;
  }

  Future<void> setParams(GenerateParams p) async {
    _assertWritable();
    if (!await (await _prefs)
        .setString(_kParams, jsonEncode(p.normalized().toJson()))) {
      throw StateError('Generation parameters could not be saved.');
    }
  }

  Future<List<CharCaptionItem>> getCharacterPrompts() async {
    final raw = await (await _prefs).getStringAsync('character_prompts_v1');
    if (raw == null) return [];
    try {
      final list = jsonDecode(raw);
      if (list is! List) return [];
      return list
          .whereType<Map>()
          .take(32)
          .map((v) => CharCaptionItem.fromJson(Map<String, dynamic>.from(v)))
          .toList();
    } catch (error) {
      if (_isFatalStorageReadError(error)) rethrow;
      return [];
    }
  }

  Future<void> setCharacterPrompts(List<CharCaptionItem> captions) {
    _assertWritable();
    // Snapshot before awaiting preferences so rapid edits cannot mutate an in-flight write.
    final value = jsonEncode(captions.map((c) => c.toJson()).toList());
    return _prefs.then((prefs) async {
      await prefs.setString('character_prompts_v1', value);
    });
  }

  Future<ComicProject> getComicProject(GenerateParams fallbackParams) async {
    final prefs = await _prefs;
    await prefs.private.reload();
    final raw = await prefs.getStringAsync(_kComicProject);
    if (raw == null) return ComicProject.empty(fallbackParams);
    // Preserve malformed original data instead of replacing it with an empty project.
    final decoded = await _decodeJsonAsync(raw);
    return ComicProject.fromJson(
        Map<String, dynamic>.from(decoded as Map), fallbackParams,
        trustOutputs: true);
  }

  Future<void> _saveVerifiedString(
      String key, String value, String error) async {
    _assertWritable();
    final prefs = await _prefs;
    try {
      if (!await prefs.setString(key, value)) throw StateError(error);
      await prefs.private.reload();
      if (await prefs.getStringAsync(key) != value) throw StateError('$error：回读不一致');
    } catch (_) {
      await prefs.private.reload();
      rethrow;
    }
  }

  Future<void> setComicProject(ComicProject project) {
    final value = jsonEncode(project.toJson());
    return _saveVerifiedString(_kComicProject, value, '漫画工程保存失败');
  }

  Future<void> setComicBackup(ComicProject project) {
    final value = jsonEncode(project.toJson());
    return _saveVerifiedString(
        'comic_project_agent_backup_v1', value, '漫画工程备份失败');
  }

  Future<Map<String, dynamic>?> getComicRun() async {
    final raw = await (await _prefs).getStringAsync('comic_run_v1');
    return raw == null
        ? null
        : Map<String, dynamic>.from(await _decodeJsonAsync(raw) as Map);
  }

  Future<void> setComicRun(Map<String, dynamic> run) {
    _assertWritable();
    final value = jsonEncode(run);
    return _prefs.then((prefs) async {
      if (!await prefs.setString('comic_run_v1', value)) {
        throw StateError('漫画任务记录保存失败');
      }
    });
  }

  // The Japanese tool owns independent project/run/draft keys. The original
  // tag-comic keys and overridable APIs remain unchanged for existing callers.
  Future<ComicProject> getJapaneseComicProject(GenerateParams fallbackParams) async {
    final prefs = await _prefs;
    await prefs.private.reload();
    final raw = await prefs.getStringAsync('japanese_comic_project_v1');
    if (raw == null) return ComicProject.empty(fallbackParams);
    final decoded = await _decodeJsonAsync(raw);
    return ComicProject.fromJson(Map<String, dynamic>.from(decoded as Map), fallbackParams, trustOutputs: true);
  }

  Future<void> setJapaneseComicProject(ComicProject project) => _saveVerifiedString(
      'japanese_comic_project_v1', jsonEncode(project.toJson()), 'Japanese comic project save failed');

  Future<ComicProject?> getJapaneseComicBackup(GenerateParams fallbackParams) async {
    final prefs = await _prefs;
    await prefs.private.reload();
    final raw = await prefs.getStringAsync('japanese_comic_project_backup_v1');
    if (raw == null) return null;
    final decoded = await _decodeJsonAsync(raw);
    return ComicProject.fromJson(Map<String, dynamic>.from(decoded as Map), fallbackParams, trustOutputs: true);
  }

  Future<void> setJapaneseComicBackup(ComicProject project) => _saveVerifiedString(
      'japanese_comic_project_backup_v1', jsonEncode(project.toJson()), 'Japanese comic backup failed');

  Future<Map<String, dynamic>?> getJapaneseComicRun() async {
    final prefs = await _prefs;
    await prefs.private.reload();
    final raw = await prefs.getStringAsync('japanese_comic_run_v1');
    return raw == null ? null : Map<String, dynamic>.from(jsonDecode(raw) as Map);
  }

  Future<void> setJapaneseComicRun(Map<String, dynamic> run) => _saveVerifiedString(
      'japanese_comic_run_v1', jsonEncode(run), 'Japanese comic run save failed');

  String _comicDraftKey(String owner) {
    if (!['japanese', 'convert'].contains(owner)) throw ArgumentError('Invalid comic draft owner');
    return 'comic_prompt_draft_${owner}_v1';
  }

  Future<String?> getComicPromptDraft(String owner) async {
    final key = _comicDraftKey(owner), prefs = await _prefs;
    await prefs.private.reload();
    return prefs.getStringAsync(key);
  }

  Future<void> setComicPromptDraft(String owner, String raw) => _saveVerifiedString(
      _comicDraftKey(owner), raw, 'Comic prompt draft save failed');

  BatchRestoreEditor? batchRestoreEditor;
  static Future<void>? _batchWrites;
  static int _batchGeneration = 0;
  int _batchViewGeneration = _batchGeneration;
  static Future<T> _batchIO<T>(Future<T> Function() work) {
    final previous = _batchWrites, done = Completer<void>();
    _batchWrites = done.future;
    return (() async {
      try {
        if (previous != null) await previous;
        return await work();
      } finally {
        if (identical(_batchWrites, done.future)) _batchWrites = null;
        done.complete();
      }
    })();
  }
  Future<bool> hasBatchForRestore() async =>
      batchRestoreEditor?.pendingBatchEdits == true ||
      await (await _prefs).getStringAsync(_kBatchRedrawProject) != null;

  Future<BatchRedrawProject> getBatchRedrawProject(
      GenerateParams fallbackParams) => _batchIO(() async {
    final raw = await (await _prefs).getStringAsync(_kBatchRedrawProject);
    _batchViewGeneration = _batchGeneration;
    if (raw == null) return BatchRedrawProject.empty(fallbackParams);
    return _loadBatchManifest(raw, fallbackParams);
  });

  Future<bool> restoreBatchBackup(String raw) async {
    final plan = await prepareBatchRestore(raw, BatchRestorePolicy.keep);
    try { return await plan.commit() == BatchRestoreResult.restored; }
    finally { await plan.release(); }
  }

  /// Compare against the authoritative (possibly unified-storage) manifest,
  /// not the private preference mirror. Reserve the editor across rescue and
  /// commit so a queued autosave can never resurrect the old project.
  Future<BatchRestorePlan> prepareBatchRestore(String raw, BatchRestorePolicy policy,
      {Future<StagedBatchRestore> Function(Directory stage)? prepareAssets}) async {
    final editor=batchRestoreEditor;
    Directory? stage;
    BatchRedrawProject? installed;
    var reserved=false;
    Future<void> release() async {
      if(reserved){ reserved=false; editor!.finishBatchRestore(installed); }
      final dir=stage; stage=null;
      if(dir!=null && await dir.exists()) await dir.delete(recursive:true);
    }
    try {
      if(editor!=null){ await editor.reserveBatchRestore(); reserved=true; }
      final prefs=await _prefs;
      final previous=await _batchIO(() => prefs.getStringAsync(_kBatchRedrawProject));
      if(previous!=null && policy==BatchRestorePolicy.keep){
        return BatchRestorePlan(() async => BatchRestoreResult.kept,release);
      }
      final root=await BatchSources.root();
      await root.create(recursive:true);
      stage=await root.createTemp('.restore-');
      final staged = prepareAssets == null
          ? await compute(_stageBatchRestore,(raw,stage!.path))
          : await prepareAssets(stage!);
      return BatchRestorePlan(() => _batchIO(() async {
        if (!identical(editor,batchRestoreEditor) || await prefs.getStringAsync(_kBatchRedrawProject)!=previous) {
          throw StateError('批量工程在恢复期间已变化，请重新检查');
        }
        await staged.installBlobs(root);
        // A single verified key/file write publishes every item together.
        try {
          await _saveVerifiedString(_kBatchRedrawProject,staged.manifest,'批量工程恢复失败');
        } catch (_) {
          if (await prefs.getStringAsync(_kBatchRedrawProject)==staged.manifest) {
            if(previous!=null) {
              await _saveVerifiedString(_kBatchRedrawProject,previous,'批量工程回滚失败');
            } else if(UnifiedStorage.active==null){
              await prefs.remove(_kBatchRedrawProject);
            } else {
              await File(path_util.join(UnifiedStorage.active!.path,UnifiedStorage.dataKeys[_kBatchRedrawProject]!)).delete();
            }
          }
          rethrow;
        }
        _batchViewGeneration = ++_batchGeneration;
        installed=staged.project;
        return previous==null?BatchRestoreResult.restored:BatchRestoreResult.replaced;
      }),release);
    } catch (_) {await release();rethrow;}
  }

  Future<BatchRedrawProject> _loadBatchManifest(
      String raw, GenerateParams fallback) async {
    if (raw.length > BatchSources.maxJson) {
      throw const FormatException('批量工程过大，原记录已保留');
    }
    final json = Map<String, dynamic>.from(await _decodeJsonAsync(raw) as Map);
    final rows = json['items'] as List? ?? const [];
    if (rows.length > BatchSources.maxCount) {
      throw const FormatException('批量原图过多');
    }
    final project =
        BatchRedrawProject.fromJson(json, fallback, trustOutputs: true);
    if (rows.length != project.items.length) {
      throw const FormatException('批量工程缺少原图，原记录已保留');
    }
    final migrate = project.items.any((item) => item.base64.isNotEmpty);
    await BatchSources.materialize(project);
    if (migrate) {
      // Preserve unknown legacy fields and candidate/status metadata verbatim.
      // Publish the manifest only after every original has a verified file.
      for (var i = 0; i < rows.length; i++) {
        final item = project.items[i];
        (rows[i] as Map)
          ..remove('base64')
          ..['sourceId'] = item.sourceId
          ..['sourceSize'] = item.sourceSize;
      }
      await _saveVerifiedString(
          _kBatchRedrawProject, jsonEncode(json), '批量工程迁移失败');
    }
    return project;
  }

  Future<void> setBatchRedrawProject(BatchRedrawProject project) => _batchIO(() async {
    if (_batchViewGeneration != _batchGeneration) throw StateError('批量工程已恢复，请重新读取后再保存');
    await BatchSources.materialize(project);
    await _saveVerifiedString(
        _kBatchRedrawProject, jsonEncode(project.toJson()), '批量工程保存失败');
  });

  Future<Map<String, dynamic>?> getBatchRun() async {
    final raw = await (await _prefs).getStringAsync('batch_run_v1');
    return raw == null
        ? null
        : Map<String, dynamic>.from(await _decodeJsonAsync(raw) as Map);
  }

  Future<void> setBatchRun(Map<String, dynamic> run) =>
      _saveVerifiedString('batch_run_v1', jsonEncode(run), '批量任务记录保存失败');

  String? _lastForensicCorruptHistoryRaw;
  String? _lastForensicCorruptHistoryPath;

  Future<Directory?> _resolveForensicDirectory() async {
    final preferred = UnifiedStorage.active ?? UnifiedStorage.privateKvDir;
    if (preferred != null) return preferred;
    try {
      final support = await getApplicationSupportDirectory();
      return Directory(path_util.join(support.path, 'forensic'));
    } catch (_) {
      return null;
    }
  }

  Future<({bool preserved, String? path})> _preserveCorruptHistoryForensicCopy(
      String raw) async {
    if (raw == _lastForensicCorruptHistoryRaw &&
        _lastForensicCorruptHistoryPath != null &&
        await File(_lastForensicCorruptHistoryPath!).exists()) {
      return (preserved: true, path: _lastForensicCorruptHistoryPath);
    }
    final dir = await _resolveForensicDirectory();
    if (dir == null) return (preserved: false, path: null);
    try {
      await dir.create(recursive: true);
      final ts = DateTime.now().toUtc().millisecondsSinceEpoch;
      final file = File(path_util.join(dir.path, 'history-corrupt-$ts.json'));
      await file.writeAsString(raw, flush: true);
      _lastForensicCorruptHistoryRaw = raw;
      _lastForensicCorruptHistoryPath = file.path;
      return (preserved: true, path: file.path);
    } catch (_) {
      return (preserved: false, path: null);
    }
  }

  Future<String?> readRawHistoryForRescue() async {
    // Do NOT swallow storage read failures as null: rescue backup & recovery
    // flows must fail loudly if the raw corrupt payload cannot be read.
    return (await _prefs).getStringAsync(_kHistory);
  }

  /// Atomically merges [added] into the latest history inside [historyTransaction].
  /// If the live history is still corrupt AND matches [expectedCorruptRaw]
  /// (confirming the exact raw payload was preserved in a rescue backup),
  /// replaces it with [added]; if a concurrent operation already repaired or
  /// modified history, performs a normal non-destructive merge instead.
  Future<void> mergeOrRecoverHistory(
    List<HistoryItem> added, {
    required String Function() nextId,
    String? expectedCorruptRaw,
  }) =>
      historyTransaction(() async {
        _assertWritable();
        List<HistoryItem> latest;
        try {
          latest = await getHistory();
        } on CorruptHistoryException catch (error) {
          if (error.partialForensicFailed ||
              expectedCorruptRaw == null ||
              expectedCorruptRaw.isEmpty) {
            rethrow;
          }
          final currentRaw = await readRawHistoryForRescue();
          if (currentRaw != expectedCorruptRaw) {
            throw StateError(
              '损坏的历史记录在导入期间已变化，已中止覆盖以保留最新数据。',
            );
          }
          // Defense-in-depth: never destructively replace a mixed-corrupt array
          // that still contains surviving valid history records!
          var hasValidRecords = false;
          try {
            final probe = _decodeHistoryItems(currentRaw!);
            hasValidRecords = probe.items.isNotEmpty;
          } on CorruptHistoryException {
            // Confirmed root-corrupt (0 valid items); proceed with authorized recovery.
          }
          if (hasValidRecords) {
            throw StateError('历史索引仍包含有效记录，已中止整体覆盖。');
          }
          final sorted = List<HistoryItem>.of(added)
            ..sort((left, right) => right.createdAt.compareTo(left.createdAt));
          await _writeHistory(sorted);
          return;
        }
        final existingIds = latest.map((item) => item.id).toSet();
        final merged = List<HistoryItem>.of(latest);
        for (final item in added) {
          if (existingIds.add(item.id)) {
            merged.add(item);
          } else if (!latest.any((row) => row.filePath == item.filePath)) {
            final freshId = nextId();
            existingIds.add(freshId);
            merged.add(HistoryItem.fromJson({...item.toJson(), 'id': freshId}));
          }
        }
        merged.sort((left, right) => right.createdAt.compareTo(left.createdAt));
        await _writeHistory(merged);
      });

  Future<List<HistoryItem>> getHistory() async {
    if (UnifiedStorage.backupSnapshot != null) {
      final raw = await (await _prefs).getStringAsync(_kHistory);
      if (raw == null) return [];
      final decoded = raw.length > _kIsolateJsonThreshold
          ? await compute(_decodeHistoryItems, raw)
          : _decodeHistoryItems(raw);
      return decoded.items;
    }
    while (true) {
      final readRevision = _historyRevision;
      if (_cacheRevision != readRevision) _historyCache = null;
      _cacheRevision = readRevision;
      if (_historyCache != null) return List.of(_historyCache!);
      final raw = await (await _prefs).getStringAsync(_kHistory);
      if (raw == null) {
        if (_historyRevision != readRevision) continue;
        _historyCache = const [];
        return [];
      }
      ({List<HistoryItem> items, int quarantinedCount}) decoded;
      try {
        // Large parsing and model mapping yield to a worker isolate. A
        // same-instance or cross-instance commit may install a newer snapshot
        // while this read waits; recheck revision before throwing or caching.
        decoded = raw.length > _kIsolateJsonThreshold
            ? await compute(_decodeHistoryItems, raw)
            : _decodeHistoryItems(raw);
      } catch (error) {
        if (_historyRevision != readRevision) continue;
        if (_isFatalStorageReadError(error)) rethrow;
        final forensic = await _preserveCorruptHistoryForensicCopy(raw);
        if (error is CorruptHistoryException) {
          throw CorruptHistoryException(
            error.message,
            cause: error.cause,
            forensicBackupPath: forensic.path ?? error.forensicBackupPath,
          );
        }
        throw CorruptHistoryException(
          '历史记录索引解析失败，已保留原数据未覆盖',
          cause: error,
          forensicBackupPath: forensic.path,
        );
      }
      if (decoded.quarantinedCount > 0) {
        // Preserve the original raw index forensically before caching or
        // allowing any future write to omit damaged entries. If forensic
        // preservation fails (e.g. unwritable or unavailable directory), block
        // caching/overwriting so raw metadata cannot be permanently lost.
        final forensic = await _preserveCorruptHistoryForensicCopy(raw);
        if (!forensic.preserved) {
          throw CorruptHistoryException(
            '历史记录包含损坏条目且无法保存取证副本，已阻止覆盖以保留原始数据',
            partialForensicFailed: true,
          );
        }
      }
      if (_historyRevision != readRevision) continue;
      _historyCache = decoded.items;
      return List.of(decoded.items);
    }
  }

  Future<void> writeHistory(List<HistoryItem> items) => historyTransaction(()=>_writeHistory(items));
  Future<void> _writeHistory(List<HistoryItem> items) async {
    _assertWritable();
    final committed = List<HistoryItem>.of(items);
    final data = committed.map((e) => e.toJson()).toList();
    // Encode off the UI isolate when the list is large enough to matter.
    final raw = items.length > 200
        ? await compute(_encodeJsonList, data)
        : _encodeJsonList(data);
    if (!await (await _prefs).setString(_kHistory, raw)) {
      throw StateError('History could not be saved');
    }
    _cacheRevision = ++_historyRevision;
    _historyCache = committed;
  }

  Future<List<TextToolHistoryItem>> getConvertHistory() => _getTextToolHistory(
      _kConvertHistory,
      () => _convertHistoryCache,
      (v) => _convertHistoryCache = v);

  Future<void> setConvertHistory(List<TextToolHistoryItem> items) =>
      _setTextToolHistory(
          _kConvertHistory, items, (v) => _convertHistoryCache = v);

  Future<List<TextToolHistoryItem>> getReverseHistory() => _getTextToolHistory(
      _kReverseHistory,
      () => _reverseHistoryCache,
      (v) => _reverseHistoryCache = v);

  Future<void> setReverseHistory(List<TextToolHistoryItem> items) =>
      _setTextToolHistory(
          _kReverseHistory, items, (v) => _reverseHistoryCache = v);

  Future<List<TextToolHistoryItem>> _getTextToolHistory(
    String key,
    List<TextToolHistoryItem>? Function() readCache,
    void Function(List<TextToolHistoryItem>) writeCache,
  ) async {
    if (UnifiedStorage.backupSnapshot != null) {
      final raw = await (await _prefs).getStringAsync(key);
      if (raw == null) return [];
      final list = await _decodeJsonAsync(raw) as List<dynamic>;
      return list.map((e) => TextToolHistoryItem.fromJson(e as Map<String, dynamic>)).toList();
    }
    final cached = readCache();
    if (cached != null) return List.of(cached);
    final raw = await (await _prefs).getStringAsync(key);
    if (raw == null) {
      writeCache([]);
      return [];
    }
    try {
      final list = await _decodeJsonAsync(raw) as List<dynamic>;
      final items = list
          .map((e) => TextToolHistoryItem.fromJson(e as Map<String, dynamic>))
          .toList();
      writeCache(items);
      return List.of(items);
    } catch (error) {
      if (_isFatalStorageReadError(error)) rethrow;
      writeCache([]);
      return [];
    }
  }

  Future<void> _setTextToolHistory(
    String key,
    List<TextToolHistoryItem> items,
    void Function(List<TextToolHistoryItem>) writeCache,
  ) async {
    _assertWritable();
    writeCache(List.of(items));
    final data = items.map((e) => e.toJson()).toList();
    await (await _prefs).setString(key, jsonEncode(data));
  }

  Future<List<HistoryGroup>> getGroups() async {
    final raw = await (await _prefs).getStringAsync(_kGroups);
    if (raw == null) return [];
    try {
      final list = await _decodeJsonAsync(raw) as List;
      return list
          .map((e) => HistoryGroup.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (error) {
      if (_isFatalStorageReadError(error)) rethrow;
      return [];
    }
  }

  Future<void> writeGroups(List<HistoryGroup> groups) async {
    _assertWritable();
    final raw = jsonEncode(groups.map((e) => e.toJson()).toList());
    await (await _prefs).setString(_kGroups, raw);
  }

  Future<Directory> imagesDir() async {
    final dir = await UnifiedStorage.documents();
    final imagesDir = Directory('${dir.path}/images');
    if (!imagesDir.existsSync()) imagesDir.createSync(recursive: true);
    return imagesDir;
  }

  // Filesystem-safe folder name for a history group (mirrors the desktop
  // sanitizeGroupFolderName). Falls back to a stable label when empty.
  static String sanitizeFolderName(String name) {
    final cleaned = name
        .trim()
        .replaceAll(RegExp(r'[\\/:*?"<>|\x00-\x1f]'), '_')
        .replaceAll(RegExp(r'\.+$'), '')
        .trim();
    return cleaned.isEmpty ? 'Untitled group' : cleaned;
  }

  // Resolve where a generated image is written: <base>/<date>/<group>/, where
  // base is the user's custom path (if set and writable) or app documents.
  // Mirrors the desktop layout (outputDir/<date>/<folderName>). Falls through to
  // the next base when a target can't be created (e.g. a custom path that is no
  // longer accessible on Android 11+), so a save can never fail outright.
  Future<Directory> _imageSaveDir(
    AppSettings settings,
    String date,
    String? groupId,
  ) async {
    String? groupFolder;
    if (groupId != null && groupId.isNotEmpty) {
      final groups = await getGroups();
      final group = groups.where((g) => g.id == groupId).firstOrNull;
      if (group != null && group.name.trim().isNotEmpty) {
        groupFolder = sanitizeFolderName(group.name);
      }
    }
    final defaultBase = (await imagesDir()).path;
    final custom = settings.imageOutputDir.trim();
    for (final base in <String>[if (custom.isNotEmpty) custom, defaultBase]) {
      final dir = Directory(
        [base, date, if (groupFolder != null) groupFolder].join('/'),
      );
      try {
        if (!dir.existsSync()) dir.createSync(recursive: true);
        return dir;
      } catch (_) {
        // Try the next base (a custom path may be unwritable without all-files
        // access on Android 11+).
      }
    }
    final fallback = Directory(defaultBase);
    if (!fallback.existsSync()) fallback.createSync(recursive: true);
    return fallback;
  }

  Future<File> _writeSavedImage(AppSettings settings, String date,
      String? groupId, String name, Uint8List bytes) async {
    // The extension always follows the real encoded bytes.
    final extension = savedImageExtension(bytes);
    final root = settings.imageOutputDir.trim();
    if (Platform.isIOS && root.isNotEmpty) {
      final folders = <String>[date];
      if (groupId != null && groupId.isNotEmpty) {
        final group = (await getGroups()).where((g) => g.id == groupId).firstOrNull;
        if (group != null && group.name.trim().isNotEmpty) folders.add(sanitizeFolderName(group.name));
      }
      // A stale/revoked external grant fails explicitly. Do not call an app-
      // managed fallback the selected output, or persist a misleading history path.
      return IosOutputFolder.write(root: root, folders: folders, stem: name, bytes: bytes, extension: extension);
    }
    final directory = await _imageSaveDir(settings, date, groupId);
    return writeUniqueImageFile(directory, name, extension, bytes);
  }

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
    final now = _imageClock();
    final date = '${now.year}-${_pad(now.month)}-${_pad(now.day)}';
    final id = _newImageId(now);
    final settings = await getSettings();
    final sequence = ++_saveSequence;
    final baseName = _renderImageName(
      settings.imageNameTemplate,
      p,
      now,
      date,
      sequence,
      seed,
      model ?? p.model,
      feature,
    );
    // Verify privacy removal before any durable image/gallery/history write.
    // Keep mode intentionally preserves the caller's exact bytes.
    final stripped = settings.keepImageMetadata ? bytes : stripPngMetadata(bytes);
    final output = await _encodeForSave(stripped, settings);
    // Save into <base>/<date>/<group>/ (custom path or app documents).
    final file = await _writeSavedImage(settings, date, groupId, baseName, output);
    final filePath = file.path;
    if (settings.saveToGallery) {
      try {
        if (Platform.isIOS) { await Gal.putImageBytes(await readImage(filePath), album: 'Langbai NovelAI Studio'); }
        else { await Gal.putImage(filePath, album: 'Langbai NovelAI Studio'); }
      } catch (_) {
        // The app-private original and history entry remain available even when
        // gallery permission is denied or a device gallery is unavailable.
      }
    }

    final item = HistoryItem(
      id: id,
      filePath: filePath,
      date: date,
      createdAt: now.toIso8601String(),
      seed: seed,
      model: model ?? p.model,
      width: width ?? p.width,
      height: height ?? p.height,
      prompt: p.positivePrompt,
      feature: feature,
      groupId: groupId,
      params: {
        ...p.toJson(),
        if (charCaptions != null)
          'charCaptions': charCaptions.map((e) => e.toJson()).toList(),
        '_langbaiLocalGenerationCompletedAt':DateTime.fromMillisecondsSinceEpoch(DateTime.now().millisecondsSinceEpoch,isUtc:true).toIso8601String(),
        '_langbaiLocalGenerationCompletedSource':'local-completion'},
    );

    try {
      await mutateHistory((rows)=>rows..insert(0,item));
    } catch (_) {
      // The image is already durable; callers must retain it even if indexing fails.
      throw SavedImageHistoryException(item);
    }
    return item;
  }

  /// Lossless WebP when chosen. A failed optional conversion keeps the PNG: a
  /// paid result must never be lost to a format preference.
  Future<Uint8List> _encodeForSave(Uint8List png, AppSettings settings) async {
    if (settings.imageOutputFormat != 'webp') return png;
    final keep = settings.keepImageMetadata;
    try {
      return await compute(_encodeWebpForSave, (png, keep));
    } catch (_) {
      return png;
    }
  }

  Future<HistoryItem> saveCompatibleImage(
      Uint8List bytes, Map<String, Object> request, AppSettings snapshot,
      {String? groupId, String feature = 'openai-images'}) async {
    final output = snapshot.keepImageMetadata ? bytes : stripPngMetadata(bytes);
    final now = _imageClock();
    final date = '${now.year}-${_pad(now.month)}-${_pad(now.day)}';
    final id = _newImageId(now);
    final file = await _writeSavedImage(snapshot, date, groupId, 'compatible-$date-$id', output);
    final filePath = file.path;
    final header =
        bytes.buffer.asByteData(bytes.offsetInBytes, bytes.lengthInBytes);
    final item = HistoryItem(
        id: id,
        filePath: filePath,
        date: date,
        createdAt: now.toIso8601String(),
        seed: -1,
        model: request['model'] as String,
        width: header.getUint32(16),
        height: header.getUint32(20),
        prompt: request['prompt'] as String,
        feature: feature,
        groupId: groupId,
        params: {
          '_langbaiLocalGenerationCompletedAt':DateTime.fromMillisecondsSinceEpoch(DateTime.now().millisecondsSinceEpoch,isUtc:true).toIso8601String(),
          '_langbaiLocalGenerationCompletedSource':'local-completion',
          'generationProvider': 'openai-images',
          'compatibleRequest': request
        });
    try {
      await mutateHistory((rows)=>rows..insert(0,item));
    } catch (_) {
      throw SavedImageHistoryException(item);
    }
    if (snapshot.saveToGallery) {
      try {
        if (Platform.isIOS) { await Gal.putImageBytes(await readImage(filePath), album: 'Langbai NovelAI Studio'); }
        else { await Gal.putImage(filePath, album: 'Langbai NovelAI Studio'); }
      } catch (_) {/* App-private copy remains. */}
    }
    return item;
  }

  Future<HistoryItem> saveArtistLabTemporaryImage(
    Uint8List bytes,
    GenerateParams params,
    int seed, {
    List<CharCaptionItem>? charCaptions,
  }) async {
    final now = _imageClock();
    final date = '${now.year}-${_pad(now.month)}-${_pad(now.day)}';
    final settings = await getSettings();
    final output = settings.keepImageMetadata ? bytes : stripPngMetadata(bytes);
    final root = await getTemporaryDirectory();
    final dir = Directory(
        '${root.path}${Platform.pathSeparator}langbai-novelai-studio${Platform.pathSeparator}artist-lab-random');
    if (!dir.existsSync()) dir.createSync(recursive: true);
    final id = 'artist-lab-temp-${_newImageId(now)}';
    final file = await writeUniqueImageFile(dir, id, 'png', output);
    return HistoryItem(
      id: id,
      filePath: file.path,
      date: date,
      createdAt: now.toIso8601String(),
      seed: seed,
      model: params.model,
      width: params.width,
      height: params.height,
      prompt: params.positivePrompt,
      feature: 'artist-lab-temp',
      params: {
        ...params.toJson(),
        if (charCaptions != null)
          'charCaptions': charCaptions.map((e) => e.toJson()).toList(),
        '_langbaiLocalGenerationCompletedAt':DateTime.fromMillisecondsSinceEpoch(DateTime.now().millisecondsSinceEpoch,isUtc:true).toIso8601String(),
        '_langbaiLocalGenerationCompletedSource':'local-completion'},
    );
  }

  Future<void> deleteArtistLabTemporaryImage(String filePath) async {
    final root = await getTemporaryDirectory();
    final parent = Directory(
            '${root.path}${Platform.pathSeparator}langbai-novelai-studio${Platform.pathSeparator}artist-lab-random')
        .absolute
        .path;
    final candidate = File(filePath).absolute.path;
    if (!candidate.startsWith('$parent${Platform.pathSeparator}')) return;
    try {
      final file = File(candidate);
      if (file.existsSync()) await file.delete();
    } catch (_) {}
  }

  Future<void> deleteHistory(String id) async {
    final result = await deleteHistoryItems({id});
    if (result.failedIds.isNotEmpty) {
      throw const FileSystemException('Image could not be removed; record retained');
    }
  }

  /// Deletes trusted generated outputs and their history entries in one write.
  /// Batch project imports strip output paths, so callers only pass paths that
  /// were persisted by this installation after a successful generation.
  Future<void> deleteHistoryFiles(Iterable<String> filePaths) async {
    final targets = filePaths.where((path) => path.isNotEmpty).toSet();
    if (targets.isEmpty) return;
    if(_worksFileAccess!=null) {
      await historyTransaction(() async {
        final policy=await worksFiles(),descriptions=<WorksFileDescription>[];
        for(final path in targets) {
          final file=await _worksFileAccess.describe(path,policy.managedRoots);
          if(!file.missing && (!file.regular || file.managedRoot==null))throw const FileSystemException('Output is not an owned regular file');
          descriptions.add(file);
        }
        for(final file in descriptions) {if(file.regular)await _worksFileAccess.delete(file);}
        final rows=await getHistory();
        await writeHistory(rows.where((h)=>!targets.contains(h.filePath)).toList());
      });
      return;
    }
    // Reject directories and links before deleting anything. A failed deletion
    // must not silently remove its history entry or be reported as successful.
    for (final path in targets) {
      final type = await FileSystemEntity.type(path, followLinks: false);
      if (type != FileSystemEntityType.file &&
          type != FileSystemEntityType.notFound) {
        throw FileSystemException('Expected a regular image file', path);
      }
    }
    final history = await getHistory();
    for (final path in targets) {
      final file = File(path);
      if (await file.exists()) await file.delete();
    }
    history.removeWhere((item) => targets.contains(item.filePath));
    await writeHistory(history);
  }

  Future<HistoryItem> renameHistoryFile(
    HistoryItem item,
    String requestedName,
  ) async {
    if(_worksFileAccess!=null) {
      if(_renameCopies.length>=512)throw StateError('Too many pending image rename receipts');
      final policy=await worksFiles();
      final source=await _worksFileAccess.describe(item.filePath,policy.managedRoots);
      final stem=safeFileStem(requestedName);
      if(!source.regular)throw StateError('Image unavailable or not a regular file');
      final extension=path_util.posix.extension(item.filePath);
      if(path_util.posix.basename(item.filePath)==stem+(extension.isEmpty?'.png':extension))return item;
      final copy=await _worksFileAccess.copyForRename(source,stem);
      _renameCopies[copy.destination.path]=copy;
      return HistoryItem.fromJson({...item.toJson(),'filePath':copy.destination.path});
    }
    final source = File(item.filePath);
    if (await FileSystemEntity.type(source.path, followLinks: false) !=
        FileSystemEntityType.file) {
      throw StateError('图片已移动或不是普通文件');
    }
    final sourceName = source.uri.pathSegments.last;
    final dot = sourceName.lastIndexOf('.');
    final extension = dot >= 0 ? sourceName.substring(dot) : '.png';
    final stem = safeFileStem(requestedName);
    final directory = source.parent;
    var target = File(path_util.join(directory.path, '$stem$extension'));
    bool samePath(String a, String b) =>
        Platform.isWindows ? a.toLowerCase() == b.toLowerCase() : a == b;
    if (samePath(target.path, source.path)) return item;
    var suffix = 2;
    while (true) {
      try {
        await target.create(exclusive: true);
        break;
      } on FileSystemException {
        if (await FileSystemEntity.type(target.path, followLinks: false) ==
            FileSystemEntityType.notFound) rethrow;
        target =
            File(path_util.join(directory.path, '$stem-${suffix++}$extension'));
      }
    }
    try {
      await target.writeAsBytes(await readImage(source.path), flush: true);
    } catch (_) {
      try {
        await target.delete();
      } catch (_) {}
      rethrow;
    }
    // The caller commits the history index before cleaning up the old path.
    // This also keeps other history rows that share the source image usable.
    return HistoryItem.fromJson({...item.toJson(), 'filePath': target.path});
  }

  /// Cleanup is bounded by the original process-local identity receipt. A
  /// concurrently replaced file must survive both rollback and postcommit cleanup.
  Future<void> discardRenameCopy(HistoryItem renamed) async {
    if(_worksFileAccess==null){await File(renamed.filePath).delete();return;}
    final copy=_renameCopies.remove(renamed.filePath);
    if(copy==null)throw StateError('Rename creation receipt is unavailable');
    await _worksFileAccess.delete(copy.destination);
  }
  Future<bool> finishRenameCopy(HistoryItem original,HistoryItem renamed,{required bool deleteOriginal}) async {
    if(_worksFileAccess==null) {
      if(deleteOriginal){try{await File(original.filePath).delete();}catch(_){return false;}}
      return true;
    }
    final copy=_renameCopies.remove(renamed.filePath);
    if(copy==null || copy.source.path!=original.filePath)return false;
    // Imported/shared files are record-only; a remembered access grant is not ownership.
    if(!deleteOriginal || copy.source.managedRoot==null)return true;
    try {
      final current=await worksFiles();
      if(!current.managedRoots.contains(copy.source.managedRoot))return true;
      await _worksFileAccess.delete(copy.source);return true;
    } catch(_){return false;}
  }

  Future<String> exportHistoryZip(
    List<HistoryItem> items,
    List<HistoryGroup> groups, {
    String archiveName = 'Langbai-NovelAI-Studio',
    Object? language,
  }) async {
    if (items.isEmpty) {
      throw StateError(runtimeTextFor(language, 'history.noExportImages'));
    }
    final bytes = await buildHistoryArchive(
      items,
      groups,
      (path) => readImage(path),
      language,
    );
    final temp = await getTemporaryDirectory();
    final exportDirectory =
        await Directory('${temp.path}/studio-history-export-').createTemp();
    final file =
        File('${exportDirectory.path}/${safeFileStem(archiveName)}.zip');
    await file.writeAsBytes(bytes, flush: true);
    return file.path;
  }

  Future<void> clearAllSecrets() async {
    await _secure.deleteAll();
  }

  String _pad(int n) => n.toString().padLeft(2, '0');

  String _safeFilePrefix(String value) {
    final sanitized = value
        .trim()
        .replaceAll(RegExp(r'[<>:"/\\|?*\x00-\x1f]'), '_')
        .replaceAll(RegExp(r'\s+'), ' ')
        .replaceAll(RegExp(r'[. ]+$'), '');
    if (sanitized.length <= 80) return sanitized;
    return sanitized.substring(0, 80).trimRight();
  }

  String _renderImageName(
    String template,
    GenerateParams params,
    DateTime now,
    String date,
    int sequence,
    int seed,
    String model,
    String feature,
  ) {
    final time = '${_pad(now.hour)}${_pad(now.minute)}${_pad(now.second)}';
    final custom = _safeFilePrefix(params.fileNamePrefix);
    final tokens = <String, String>{
      'date': date,
      'time': time,
      'seq': sequence.toString().padLeft(2, '0'),
      'seed': '$seed',
      'model': _safeFilePrefix(model),
      'type': _safeFilePrefix(feature),
      'name': custom,
      'ts': '${now.millisecondsSinceEpoch}',
    };
    final pattern =
        template.trim().isEmpty ? '{date}_{seq}_{model}' : template.trim();
    var name = pattern.replaceAllMapped(
      RegExp(r'\{(\w+)\}'),
      (match) => tokens[match.group(1)] ?? '',
    );
    if (custom.isNotEmpty && !pattern.contains('{name}')) {
      name = '${custom}_$name';
    }
    name = _safeFilePrefix(name.replaceAll(' ', '_'));
    return name.isEmpty ? '${now.millisecondsSinceEpoch}-$sequence' : name;
  }

  Future<File> saveOnlineGalleryImage(
    List<int> bytes, {
    required String source,
    required String itemId,
    required String title,
    required String imageId,
    required String extension,
  }) async {
    final settings = await getSettings();
    final defaultBase = (await imagesDir()).path;
    final custom = settings.onlineGalleryDownloadDir.trim();
    final safeSource =
        sanitizeFolderName(source.trim().isEmpty ? 'gallery' : source);
    final safeFolder =
        sanitizeFolderName('${title.trim().isEmpty ? 'work' : title}-$itemId');
    Directory? output;
    for (final base in <String>[if (custom.isNotEmpty) custom, defaultBase]) {
      try {
        final candidate = Directory([
          base,
          'Online Gallery',
          safeSource,
          safeFolder
        ].join(Platform.pathSeparator));
        if (!candidate.existsSync()) candidate.createSync(recursive: true);
        output = candidate;
        break;
      } catch (_) {
        // A revoked custom Android folder falls back to app-managed storage.
      }
    }
    output ??= Directory(defaultBase)..createSync(recursive: true);
    final normalizedExtension = RegExp(r'^(png|jpe?g|webp|gif|avif)$',
                caseSensitive: false)
            .hasMatch(extension)
        ? (extension.toLowerCase() == 'jpeg' ? 'jpg' : extension.toLowerCase())
        : 'jpg';
    final baseName = _safeFilePrefix(imageId.trim().isEmpty
        ? DateTime.now().microsecondsSinceEpoch.toString()
        : imageId);
    return writeUniqueImageFile(output, baseName, normalizedExtension, bytes);
  }
}

extension _FirstOrNull<T> on Iterable<T> {
  T? get firstOrNull => isEmpty ? null : first;
}
