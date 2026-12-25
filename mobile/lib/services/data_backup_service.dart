import 'backup_snapshot.dart';
import 'batch_backup_assets.dart';
import 'android_backup_rescue.dart';
import 'legacy_backup_preferences.dart';
import 'segmented_preference_archive.dart';
import 'package:flutter/services.dart' show MissingPluginException;
import '../images/image_file_access.dart';
import 'unified_storage.dart';
import 'bounded_backup_archive.dart';
import 'dart:async';
import 'dart:convert';
import 'dart:isolate';
import 'compatible_image_backup.dart';
import 'dart:io';
import '../batch/batch_sources.dart';
import '../batch/batch_backup_restore.dart';
export '../batch/batch_backup_restore.dart' show BatchRestorePolicy, BatchRestoreResult;
import 'dart:math';

import 'package:archive/archive.dart';
import 'package:crypto/crypto.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'platform_share.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../agent/agent_merge.dart';
import '../agent/agent_models.dart';
import '../models/nai_models.dart';
import '../prompts/negative_prompt_library.dart';
import '../prompts/positive_prompt_presets.dart';
import '../prompts/prompt_mode.dart';
import '../prompts/template_library.dart';
import '../references/reference_presets.dart';
import 'storage.dart';
import 'portable_projects.dart';

Future<String> _sha256BytesAsync(Uint8List bytes) async {
  if (bytes.length <= 64 * 1024) {
    return sha256.convert(bytes).toString();
  }
  final transfer = TransferableTypedData.fromList([bytes]);
  return Isolate.run<String>(() {
    return sha256.convert(transfer.materialize().asUint8List()).toString();
  });
}

Future<String> _sha256FileAsync(String path) => Isolate.run<String>(() async {
      final digest = await sha256.bind(File(path).openRead()).first;
      return digest.toString();
    });

Future<Map<String, String>> _hashFilesByPath(List<String> paths) async {
  final result = <String, String>{};
  for (final path in paths) {
    try {
      final file = File(path);
      final digest = await sha256.bind(file.openRead()).first;
      result[path] = digest.toString();
    } catch (_) {}
  }
  return result;
}

// Only small JSON and disk paths cross the isolate boundary. Image libraries
// are hashed and streamed entry-by-entry instead of duplicated in RAM.
Future<void> _writeBackupArchive(({Archive archive,Map<String,String> sources,String output,Set<String> staged}) job) async {
 final output=OutputFileStream(job.output);
 final encoder=ZipEncoder()..startEncode(output);
 try {
   for(final file in job.archive.files) {
     final source=job.sources[file.name];
     if(source==null) {encoder.add(file);continue;}
     final disk=File(source);
     final expected=file.name.split('/').last.split('.').first;
     if(await disk.length()!=file.size || (!job.staged.contains(file.name) && (await sha256.bind(disk.openRead()).first).toString()!=expected)) {
       throw const FileSystemException('Backup source changed; original data retained.');
     }
     final input=InputFileStream(source,bufferSize:64*1024);
     try {
       encoder.add(ArchiveFile.stream(file.name,input)..compression=CompressionType.none);
     } finally {input.closeSync();}
   }
   encoder.endEncode();
 } finally {output.closeSync();}
}

/// Canonical categories shared with the Electron archive implementation.
enum DataBackupCategory {
  tavernAgent('tavernAgent'),
  styleLab('styleLab'),
  configuration('configuration'),
  apiCredentials('apiCredentials'),
  artistLibrary('artistLibrary'),
  textHistory('textHistory'),
  referencePresets('referencePresets'),
  imageHistory('imageHistory'),
  promptPresets('promptPresets'),
  agentWorkspace('agentWorkspace'),
  workspaceData('workspaceData');

  final String id;
  const DataBackupCategory(this.id);

  static DataBackupCategory? parse(Object? value) {
    for (final category in values) {
      if (category.id == value) return category;
    }
    return null;
  }
}

class DataBackupCategorySummary {
  final DataBackupCategory category;
  final int items;
  final int bytes;

  const DataBackupCategorySummary({
    required this.category,
    required this.items,
    required this.bytes,
  });

  Map<String, dynamic> toJson() => {
        'category': category.id,
        'items': items,
        'bytes': bytes,
      };
}

class DataBackupInspection {
  final String path;
  final DateTime createdAt;
  final String sourcePlatform;
  final String sourceVersion;
  final List<DataBackupCategorySummary> categories;

  final String? batchDigest;
  final bool batchConflict;

  const DataBackupInspection({
    this.batchDigest,
    this.batchConflict = false,
    required this.path,
    required this.createdAt,
    required this.sourcePlatform,
    required this.sourceVersion,
    required this.categories,
  });
}

class DataBackupImportReport {
  final int imported;
  final int skipped;
  final int renamed;
  final String rescueBackupPath;
  final int retainedNativeArchives;

  final BatchRestoreResult batchProject;

  const DataBackupImportReport({
    this.batchProject = BatchRestoreResult.notIncluded,
    required this.imported,
    required this.skipped,
    required this.renamed,
    required this.rescueBackupPath,
    this.retainedNativeArchives = 0,
  });
}

class DataBackupStatus {
  final String directory;
  final bool usingFallbackDirectory;
  final int count;
  final int totalBytes;
  final DateTime? latest;
  final bool due;

  const DataBackupStatus({
    required this.directory,
    required this.usingFallbackDirectory,
    required this.count,
    required this.totalBytes,
    required this.latest,
    required this.due,
  });
}

class _Counters {
  int imported = 0;
  int skipped = 0;
  int renamed = 0;
}

class _ArchiveBundle {
  final Archive archive;
  final Map<String, dynamic> manifest;
  final BoundedBackupArchive backing;
  final Directory snapshotDirectory;
  const _ArchiveBundle(
      this.archive, this.manifest, this.backing, this.snapshotDirectory);
  Future<void> close() async {
    backing.close();
    // This is an app-created createTemp directory, never the selected source.
    await snapshotDirectory.delete(recursive: true);
  }
}

/// Cross-device, non-destructive data archive service.
///
/// The archive intentionally contains both canonical category payloads and a
/// mobile-only typed preference layer. Electron can consume the canonical
/// files; Android/iOS use those same files plus mobile-state.json to preserve
/// tool projects that have no desktop equivalent yet.
class DataBackupService {
  static final _assetSources=Expando<Map<String,String>>();
  static final _assetStages=Expando<Directory>();
  static const format = 'langbai-novelai-studio-backup';
  static const formatVersion = 1;
  static const _maxJsonBytes = BoundedBackupArchive.maxJsonBytes;
  static const _maxAssetBytes = BoundedBackupArchive.maxAssetBytes;
  static const _artistPreferenceKeys = <String, String>{
    'random': 'artist_lab_random_v1_favorites',
    'v5-repair': 'v5_artist_repair_v1_favorites',
    'artist-string-draw': 'v5_artist_draw_v1_favorites',
  };
  static const _canonicalPreferenceKeys = <String>{
    'gen_params',
    'history_index_v2',
    'history_groups',
    'app_settings',
    'local_favorites_v1',
    'texttool_convert_history_v1',
    'texttool_reverse_history_v1',
    'reference_preset_library_v1',
    'agent_workspace_v1',
    'agent_always_allowed_tools_v1',
  };
  static const _disposableCacheKeys = <String>{
    'artist_lab_popular_pool_v2',
    'artist_lab_popular_pool_saved_at_v2',
    'artist_lab_online_cursor_pool_v3',
    'artist_lab_online_cursor_saved_at_v3',
    'artist_ranking_count_cache_v1',
    'artist_identity_index_v1',
  };
  static const _apiSettingKeys = <String>{
    'imageProvider',
    'compatibleImage',
    'apiBaseUrl',
    'imageBaseUrl',
    'allowCustomEndpoint',
    'visionApiUrl',
    'visionApiModel',
    'convertApiUrl',
    'convertApiModel',
    'agentApiProtocol',
    'agentApiBaseUrl',
    'agentApiModel',
    'savedAgentModels',
    'agentReasoningEffort',
    'agentProviderName',
    'agentContextWindow',
    'agentMaxOutputTokens',
    'agentAutoCompact',
    'agentAutoCompactThreshold',
    'agentVisionEnabled',
    'tagServerEnabled',
    'tagServerUrl',
    'tagServerType',
    'tagServerTool',
    'tagServerRelatedTool',
    'tagServerArtistTool',
    'mcpForCapsule',
    'mcpForReverse',
    'mcpForConvert',
    'translateProvider',
    'baiduAppId',
  };
  static const _promptSettingKeys = <String>{
    'promptShortcuts',
    'stylePromptPresets',
    'stylePromptPresetGroups',
    'positivePromptPresets',
    'positivePromptPresetGroups',
    'negativePromptPresets',
  };

  final Storage storage;
  final MobileTemplateLibrary? templateLibrary;
  final Random _random = Random.secure();

  final Future<Directory> Function()? temporaryDirectoryProvider;
  DataBackupService(this.storage,
      {this.templateLibrary, this.temporaryDirectoryProvider});

  Future<Directory> _snapshotRoot() async {
    if (temporaryDirectoryProvider != null) {
      return temporaryDirectoryProvider!();
    }
    try {
      return await getTemporaryDirectory();
    } on MissingPluginException {
      if (Platform.isAndroid || Platform.isIOS) rethrow;
      return Directory
          .systemTemp; // command-line tests / desktop without plugin
    }
  }

  static const mobileSaveMemoryLimit = 16 * 1024 * 1024;
  static const sharedBackupResult = 'native-share-sheet-opened';

  String _id() =>
      '${DateTime.now().microsecondsSinceEpoch}-${_random.nextInt(1 << 30)}';

  Future<Directory> _defaultBackupDirectory() async {
    final documents = await UnifiedStorage.documents();
    final directory =
        Directory('${documents.path}${Platform.pathSeparator}backups');
    if (!await directory.exists()) await directory.create(recursive: true);
    return directory.absolute;
  }

  Future<Directory> backupDirectory({AppSettings? settings}) async {
    final current = settings ?? await storage.getSettings();
    final configured = current.backupDir.trim();
    if (configured.isNotEmpty) {
      try {
        final directory = Directory(configured);
        if (!await directory.exists()) await directory.create(recursive: true);
        return directory.absolute;
      } catch (_) {
        // Never lose an automatic or import-rescue backup merely because a
        // removable/custom folder is temporarily unavailable.
      }
    }
    return _defaultBackupDirectory();
  }

  Future<String?> chooseBackupDirectory({String? dialogTitle}) async {
    final mobile = Platform.isAndroid || Platform.isIOS;
    final configured = mobile ? '' : (await storage.getSettings()).backupDir.trim();
    final selected = await FilePicker.platform.getDirectoryPath(
      dialogTitle: dialogTitle,
      initialDirectory: configured.isEmpty ? null : configured,
    );
    if (selected == null) return null;
    return Directory(selected.trim()).absolute.path;
  }

  String _stamp() =>
      DateTime.now().toUtc().toIso8601String().replaceAll(RegExp(r'[:.]'), '-');

  String _basename(String value) =>
      value
          .replaceAll('\\', '/')
          .split('/')
          .where((part) => part.isNotEmpty)
          .lastOrNull ??
      'image.png';

  String _extension(String value) {
    final base = _basename(value);
    final index = base.lastIndexOf('.');
    if (index <= 0 || base.length - index > 9) return '.png';
    final extension = base.substring(index).toLowerCase();
    return RegExp(r'^\.[a-z0-9]{1,8}$').hasMatch(extension)
        ? extension
        : '.png';
  }

  String _safeName(String value, {String fallback = 'image.png'}) {
    var source = _basename(value)
        .replaceAll(RegExp(r'[\\/:*?"<>|\x00-\x1f]'), '-')
        .replaceFirst(RegExp(r'^\.+'), '')
        .trim();
    if (source.isEmpty) source = fallback;
    if (source.length > 150) {
      final extension = _extension(source);
      source = '${source.substring(0, 140)}$extension';
    }
    return source;
  }

  String _safeFolder(String value, {String fallback = 'Imported'}) {
    final result = value
        .replaceAll(RegExp(r'[\\/:*?"<>|\x00-\x1f]'), '-')
        .replaceFirst(RegExp(r'^\.+'), '')
        .trim();
    if (result.isEmpty) return fallback;
    return result.substring(0, min(80, result.length));
  }

  Uint8List _entryBytes(ArchiveFile file) => readBoundedBackupEntry(file);

  int _addJson(Archive archive, String name, Object? value) {
    final bytes = utf8.encode(jsonEncode(value));
    if(bytes.length>_maxJsonBytes) throw const FormatException('Backup JSON exceeds 16 MiB mobile limit. Split the backup into categories; original data retained.');
    _addBackupEntry(archive, name, bytes);
    return bytes.length;
  }

  // In low-memory mode, retain only paths and sizes after serializing each
  // section. The ZIP worker never receives copies of those byte lists.
  final _lowMemoryEntries = Expando<Set<String>>();

  void _addBackupEntry(Archive archive, String name, List<int> bytes) {
    final staged = _lowMemoryEntries[archive];
    if (staged == null) {
      archive.addFile(ArchiveFile(name, bytes.length, bytes));
      return;
    }
    final path = '${_assetStages[archive]!.path}/entry-${staged.length}';
    File(path).writeAsBytesSync(bytes);
    (_assetSources[archive] ??= <String, String>{})[name] = path;
    staged.add(name);
    archive.addFile(ArchiveFile.noData(name)..size = bytes.length);
  }

  Future<Map<String, dynamic>?> _addAsset(
    Archive archive,
    Map<String, Map<String, dynamic>> assets,
    String? filePath, {
    required bool includeAssets,
    bool isImage = true,
  }) async {
    if (!includeAssets || filePath == null || filePath.isEmpty) return null;
    final file = File(filePath);
    String sourcePath=file.path;
    int size;
    String digest;
    if(isImage&&Platform.isIOS) {
      if(!ImageFiles.keepVisible(file.path)) return null;
      final bytes=await ImageFiles.read(file.path,maxBytes:_maxAssetBytes);
      size=bytes.length; digest=await _sha256BytesAsync(bytes);
      final stage=_assetStages[archive]!;
      final staged=File('${stage.path}/$digest');
      await staged.writeAsBytes(bytes,flush:true);
      sourcePath=staged.path;
    } else {
      if(isImage&&!ImageFiles.keepVisible(file.path)) return null;
      if(!await file.exists()) return null;
      size=await file.length();
      if(size<=0) return null;
      if(size>_maxAssetBytes) throw const FormatException('Backup image/attachment exceeds 64 MiB mobile limit; original data retained.');
      digest=size > 64 * 1024
          ? await _sha256FileAsync(file.path)
          : (await sha256.bind(file.openRead()).first).toString();
    }
    final previous=assets[digest];
    if(previous!=null) return Map<String,dynamic>.from(previous);
    final assetPath='assets/$digest${_extension(file.path)}';
    final reference=<String,dynamic>{'asset':assetPath,'sha256':digest,
      'bytes':size,'originalName':_safeName(file.path)};
    archive.addFile(ArchiveFile.noData(assetPath)..size=size..compression=CompressionType.none);
    (_assetSources[archive]??=<String,String>{})[assetPath]=sourcePath;
    assets[digest] = reference;
    return Map<String, dynamic>.from(reference);
  }

  Future<Map<String, dynamic>> _portableHistory(
    HistoryItem item,
    Archive archive,
    Map<String, Map<String, dynamic>> assets, {
    required bool includeAssets,
  }) async {
    final result = Map<String, dynamic>.from(item.toJson());
    result['filePath'] = '';
    // Electron calls this field actualSeed. Keep both names for older mobile
    // archives and forward compatibility.
    result['actualSeed'] = item.seed;
    result['asset'] = await _addAsset(
      archive,
      assets,
      item.filePath,
      includeAssets: includeAssets,
    );
    return result;
  }

  Future<Map<String, dynamic>> _portableFavorite(
    Map<String, dynamic> favorite,
    Archive archive,
    Map<String, Map<String, dynamic>> assets, {
    required bool includeAssets,
  }) async {
    final cloned = jsonDecode(jsonEncode(favorite)) as Map<String, dynamic>;
    final recipeValue = cloned['recipe'];
    if (recipeValue is Map) {
      final recipe = Map<String, dynamic>.from(recipeValue);
      // Artist cards are nested on mobile but flattened on Electron. Export a
      // canonical flattened record while retaining the nested recipe so older
      // mobile builds can still read the same archive losslessly.
      for (final key in const [
        'id',
        'pairId',
        'variant',
        'prompt',
        'basePrompt',
        'artistPrompt',
        'mutations',
        'franchiseStyles',
      ]) {
        if (recipe.containsKey(key)) cloned[key] = recipe[key];
      }
      cloned['artists'] = _canonicalArtists(recipe);
      cloned['auxiliary'] = recipe['auxiliary'] is List
          ? List<dynamic>.from(recipe['auxiliary'] as List)
          : const <dynamic>[];
      if (cloned['seed'] != null) cloned['generationSeed'] = cloned['seed'];
    }
    final image = cloned['image'];
    if (image is Map) {
      try {
        cloned['image'] = await _portableHistory(
          HistoryItem.fromJson(Map<String, dynamic>.from(image)),
          archive,
          assets,
          includeAssets: includeAssets,
        );
      } on ImageAccessException { rethrow; }
      catch (_) {
        cloned['image'] = null;
      }
    }
    return cloned;
  }

  Future<Map<String, dynamic>> _portableAgentAttachment(
    AgentAttachment attachment,
    Archive archive,
    Map<String, Map<String, dynamic>> assets, {
    required bool includeAssets,
  }) async {
    final json = Map<String, dynamic>.from(attachment.toJson());
    json['filePath'] = '';
    json.remove('fileUrl');
    json['asset'] = await _addAsset(
      archive,
      assets,
      attachment.filePath,
      includeAssets: includeAssets,
      isImage: attachment.kind == 'image' || attachment.mime.startsWith('image/'),
    );
    return json;
  }

  Future<Map<String, dynamic>> _portableAgentWorkspace(
    AgentWorkspace workspace,
    Archive archive,
    Map<String, Map<String, dynamic>> assets, {
    required bool includeAssets,
  }) async {
    final json = Map<String, dynamic>.from(workspace.toJson());
    final conversations = <Map<String, dynamic>>[];
    for (final conversation in workspace.conversations) {
      final portable = Map<String, dynamic>.from(conversation.toJson())
        ..remove('runtimeSessionId')
        ..['status'] = 'idle';
      portable['draftAttachments'] = [
        for (final attachment in conversation.draftAttachments)
          await _portableAgentAttachment(
            attachment,
            archive,
            assets,
            includeAssets: includeAssets,
          ),
      ];
      final messages = <Map<String, dynamic>>[];
      for (final message in conversation.messages) {
        final messageJson = Map<String, dynamic>.from(message.toJson())
          ..remove('runtimeMessageId');
        messageJson['attachments'] = [
          for (final attachment in message.attachments)
            await _portableAgentAttachment(
              attachment,
              archive,
              assets,
              includeAssets: includeAssets,
            ),
        ];
        final toolJson = <Map<String, dynamic>>[];
        for (final tool in message.tools) {
          final value = Map<String, dynamic>.from(tool.toJson());
          value['generatedImages'] = [
            for (final attachment in tool.generatedImages)
              await _portableAgentAttachment(
                attachment,
                archive,
                assets,
                includeAssets: includeAssets,
              ),
          ];
          toolJson.add(value);
        }
        messageJson['tools'] = toolJson;
        messages.add(messageJson);
      }
      portable['messages'] = messages;
      conversations.add(portable);
    }
    json['conversations'] = conversations;
    return json;
  }

  int _agentAssetBytes(Object? value) {
    final hashes = <String>{};
    var bytes = 0;
    void visit(Object? node) {
      if (node is List) {
        for (final item in node) {
          visit(item);
        }
        return;
      }
      if (node is! Map) return;
      final map = Map<String, dynamic>.from(node);
      final asset = map['asset'];
      if (asset is Map) {
        final reference = Map<String, dynamic>.from(asset);
        final hash = reference['sha256']?.toString() ?? '';
        if (hash.isNotEmpty && hashes.add(hash)) {
          bytes += (reference['bytes'] as num?)?.round() ?? 0;
        }
      }
      for (final child in map.values) {
        visit(child);
      }
    }

    visit(value);
    return bytes;
  }

  List<Map<String, dynamic>> _canonicalArtists(Map<String, dynamic> recipe) {
    final weights = <String, double>{};
    final artistPrompt = recipe['artistPrompt']?.toString() ??
        recipe['prompt']?.toString() ??
        '';
    final weighted = RegExp(
      r'(-?\d+(?:\.\d+)?)\s*::\s*artist\s*:\s*([^,]+?)\s*::',
      caseSensitive: false,
    );
    for (final match in weighted.allMatches(artistPrompt)) {
      final name = match.group(2)?.trim() ?? '';
      final weight = double.tryParse(match.group(1) ?? '');
      if (name.isNotEmpty && weight != null) {
        weights[name.toLowerCase().replaceAll(' ', '_')] = weight;
      }
    }
    return (recipe['artists'] as List? ?? const [])
        .map((value) {
          if (value is Map) {
            final artist = Map<String, dynamic>.from(value);
            final name = artist['name']?.toString().trim() ?? '';
            if (name.isEmpty) return null;
            return <String, dynamic>{
              'name': name,
              'weight': (artist['weight'] as num?)?.toDouble() ??
                  weights[name.toLowerCase().replaceAll(' ', '_')] ??
                  1.0,
            };
          }
          final name = value.toString().trim();
          if (name.isEmpty) return null;
          return <String, dynamic>{
            'name': name,
            'weight': weights[name.toLowerCase().replaceAll(' ', '_')] ?? 1.0,
          };
        })
        .whereType<Map<String, dynamic>>()
        .toList();
  }

  static final Object _archivedCorruptHistoryZoneKey = Object();

  Future<File> createBackup(
    Set<DataBackupCategory> requested, {
    bool includeAssets = true,
    bool lowMemory = false,
    String prefix = 'manual',
    bool internal = false,
  }) async {
    if (Platform.isAndroid && lowMemory && !internal &&
        UnifiedStorage.backupSnapshot == null) {
      try {
        await SharedPreferences.getInstance();
      } catch (error) {
        if (!isBackupMemoryFailure(error)) rethrow;
        return LegacyBackupPreferences.withNativeSnapshot((snapshot) =>
            UnifiedStorage.withBackupSnapshot(snapshot, () =>
                _createBackup(requested, includeAssets: includeAssets,
                    lowMemory: true, prefix: prefix, internal: false)));
      }
    }
    return _createBackup(requested, includeAssets: includeAssets,
        lowMemory: lowMemory, prefix: prefix, internal: internal);
  }

  Future<File> _createBackup(Set<DataBackupCategory> requested, {
    required bool includeAssets, required bool lowMemory,
    required String prefix, required bool internal,
  }) async {
    final selected = DataBackupCategory.values
        .where(requested.contains)
        .toList(growable: false);
    if (selected.isEmpty) throw ArgumentError('Select at least one category.');
    final archive = Archive();
    final stage=await (await getTemporaryDirectory()).createTemp('issue81-backup-stage-');
    _assetStages[archive]=stage;
    if (lowMemory) _lowMemoryEntries[archive] = <String>{};
    try {
    final summaries = <DataBackupCategorySummary>[];
    final assets = <String, Map<String, dynamic>>{};
    final needsSettings = UnifiedStorage.backupSnapshot == null || internal ||
        requested.any({DataBackupCategory.configuration, DataBackupCategory.apiCredentials,
          DataBackupCategory.promptPresets}.contains);
    final settings = needsSettings ? await storage.getSettings() : null;
    final settingsJson = settings?.toJson() ?? <String, dynamic>{};

    if (requested.contains(DataBackupCategory.configuration)) {
      final configuration = Map<String, dynamic>.from(settingsJson)
        ..removeWhere((key, _) =>
            _apiSettingKeys.contains(key) || _promptSettingKeys.contains(key));
      final params = await storage.getParams();
      final bytes = _addJson(
              archive, 'data/configuration.json', configuration) +
          _addJson(archive, 'data/generation-params.json', params.toJson()) +
          _addJson(archive, 'data/mobile-configuration.json', {
            'settings': configuration,
            'params': params.toJson(),
          });
      summaries.add(DataBackupCategorySummary(
        category: DataBackupCategory.configuration,
        items: configuration.length + 1,
        bytes: bytes,
      ));
    }

    if (requested.contains(DataBackupCategory.apiCredentials)) {
      final image = await storage.readCompatibleApiState();
      final imageConfig = Map<String, dynamic>.from(image['config'] as Map)
        ..remove('enabled');
      final apiSettings = <String, dynamic>{
        for (final key in _apiSettingKeys)
          if (settingsJson.containsKey(key)) key: settingsJson[key],
        'visionApiKey': await storage.getVisionKey() ?? '',
        'convertApiKey': await storage.getConvertKey() ?? '',
        'agentApiKey': await storage.getAgentApiKey() ?? '',
        ...exportImageSettings({
          'imageProvider':
              image['config']['enabled'] == true ? 'openai-images' : 'novelai',
          'compatibleImage': imageConfig,
          'imageApiKey': image['secret']
        }),
        'tagServerApiKey': await storage.getTagKey() ?? '',
        'baiduSecret': await storage.getBaiduSecret() ?? '',
      };
      final vault = await storage.exportNovelAiAccountsBackup();
      final payload = {
        if (vault != null) 'novelAiAccounts': vault,
        'token': await storage.getToken() ?? '',
        'account': null,
        'settings': apiSettings,
      };
      final bytes = _addJson(archive, 'data/api-credentials.json', payload);
      summaries.add(DataBackupCategorySummary(
        category: DataBackupCategory.apiCredentials,
        items: apiSettings.length + 1,
        bytes: bytes,
      ));
    }

    if (requested.contains(DataBackupCategory.imageHistory)) {
      List<HistoryItem> history;
      try {
        history = await storage.getHistory();
      } on CorruptHistoryException catch (error) {
        if (error.partialForensicFailed) rethrow;
        // Preserve raw corrupt history payload forensically so rescue backups
        // and explicit restore flows can still complete safely. Fail loudly if
        // the raw corrupt payload itself cannot be read so nothing overwrites it.
        final rawCorrupt = await storage.readRawHistoryForRescue();
        if (rawCorrupt == null || rawCorrupt.isEmpty) {
          throw StateError('损坏的历史记录原文无法读取，已中止备份以保护原数据。');
        }
        final rawBytes = utf8.encode(rawCorrupt);
        archive.addFile(ArchiveFile(
            'data/corrupt-image-history.raw.txt', rawBytes.length, rawBytes));
        (Zone.current[_archivedCorruptHistoryZoneKey] as List<String>?)
            ?.add(rawCorrupt);
        history = const <HistoryItem>[];
      }
      final items = <Map<String, dynamic>>[];
      var assetBytes = 0;
      for (final item in history) {
        final portable = await _portableHistory(
          item,
          archive,
          assets,
          includeAssets: includeAssets,
        );
        assetBytes +=
            ((portable['asset'] as Map?)?['bytes'] as num?)?.toInt() ?? 0;
        items.add(portable);
      }
      final bytes = _addJson(archive, 'data/image-history.json', {
        'groups':
            (await storage.getGroups()).map((group) => group.toJson()).toList(),
        'items': items,
      });
      summaries.add(DataBackupCategorySummary(
        category: DataBackupCategory.imageHistory,
        items: items.length,
        bytes: bytes + assetBytes,
      ));
    }

    if (requested.contains(DataBackupCategory.textHistory)) {
      final convert = await storage.getConvertHistory();
      final reverse = <Map<String, dynamic>>[];
      var assetBytes = 0;
      for (final item in await storage.getReverseHistory()) {
        final json = Map<String, dynamic>.from(item.toJson());
        json['sourceImagePath'] = item.sourceImagePath == null ? null : '';
        json['sourceAsset'] = await _addAsset(
          archive,
          assets,
          item.sourceImagePath,
          includeAssets: includeAssets,
        );
        assetBytes +=
            ((json['sourceAsset'] as Map?)?['bytes'] as num?)?.toInt() ?? 0;
        reverse.add(json);
      }
      final bytes = _addJson(archive, 'data/text-history.json', {
        'convert': convert.map((item) => item.toJson()).toList(),
        'reverse': reverse,
      });
      summaries.add(DataBackupCategorySummary(
        category: DataBackupCategory.textHistory,
        items: convert.length + reverse.length,
        bytes: bytes + assetBytes,
      ));
    }

    if (requested.contains(DataBackupCategory.artistLibrary)) {
      final prefs = await UnifiedStorage.preferences();
      final collections = <String, List<Map<String, dynamic>>>{};
      var total = 0;
      var assetBytes = 0;
      for (final entry in _artistPreferenceKeys.entries) {
        final values = <Map<String, dynamic>>[];
        List decoded = const [];
        try {
          final raw = jsonDecode(prefs.getString(entry.value) ?? '[]');
          if (raw is List) decoded = raw;
        } on FormatException {
          // Malformed legacy artist JSON has no usable records.
        }
        for (final item in decoded.whereType<Map>()) {
          final favorite = await _portableFavorite(
            Map<String, dynamic>.from(item), archive, assets,
            includeAssets: includeAssets,
          );
          assetBytes += (((favorite['image'] as Map?)?['asset']
                      as Map?)?['bytes'] as num?)?.toInt() ?? 0;
          values.add(favorite);
        }
        collections[entry.key] = values;
        total += values.length;
      }
      final bytes = _addJson(archive, 'data/artist-library.json', {
        'version': 1,
        'updatedAt': DateTime.now().toUtc().toIso8601String(),
        'collections': collections,
      });
      summaries.add(DataBackupCategorySummary(
        category: DataBackupCategory.artistLibrary,
        items: total,
        bytes: bytes + assetBytes,
      ));
    }

    if (requested.contains(DataBackupCategory.referencePresets)) {
      final library = await storage.getReferencePresetLibrary();
      final presets = <Map<String, dynamic>>[];
      var assetBytes = 0;
      for (final preset in library.presets) {
        final json = Map<String, dynamic>.from(preset.toJson());
        json['filePath'] = '';
        json['asset'] = await _addAsset(
          archive,
          assets,
          preset.filePath,
          includeAssets: includeAssets,
        );
        assetBytes += ((json['asset'] as Map?)?['bytes'] as num?)?.toInt() ?? 0;
        presets.add(json);
      }
      final bytes = _addJson(archive, 'data/reference-presets.json', {
        'groups': library.groups,
        'presets': presets,
      });
      summaries.add(DataBackupCategorySummary(
        category: DataBackupCategory.referencePresets,
        items: presets.length,
        bytes: bytes + assetBytes,
      ));
    }

    if (requested.contains(DataBackupCategory.promptPresets)) {
      final styles = <Map<String, dynamic>>[];
      final positivePrompts = <Map<String, dynamic>>[];
      var assetBytes = 0;
      for (final preset in settings!.stylePromptPresets) {
        final json = Map<String, dynamic>.from(preset.toJson());
        final previews = <Map<String, dynamic>>[];
        for (final preview in preset.previewImages) {
          final previewJson = Map<String, dynamic>.from(preview.toJson());
          previewJson['filePath'] = '';
          previewJson['asset'] = await _addAsset(
            archive,
            assets,
            preview.filePath,
            includeAssets: includeAssets,
          );
          assetBytes +=
              ((previewJson['asset'] as Map?)?['bytes'] as num?)?.toInt() ?? 0;
          previews.add(previewJson);
        }
        json['previewImages'] = previews;
        styles.add(json);
      }
      for (final preset in settings.positivePromptPresets) {
        final json = Map<String, dynamic>.from(preset.toJson());
        final previews = <Map<String, dynamic>>[];
        for (final preview in preset.previewImages) {
          final previewJson = Map<String, dynamic>.from(preview.toJson());
          previewJson['filePath'] = '';
          previewJson['asset'] = await _addAsset(
            archive,
            assets,
            preview.filePath,
            includeAssets: includeAssets,
          );
          assetBytes +=
              ((previewJson['asset'] as Map?)?['bytes'] as num?)?.toInt() ?? 0;
          previews.add(previewJson);
        }
        json['previewImages'] = previews;
        positivePrompts.add(json);
      }
      final templateBytes = await (templateLibrary ?? MobileTemplateLibrary()).backupRaw();
      Map<String, dynamic>? templateMetadata;
      if (templateBytes != null) {
        if (templateBytes.length > 16 * 1024 * 1024) {
          throw const FormatException('Template library backup exceeds 16 MiB.');
        }
        // Preserve exact bytes even if the library is corrupt, so rescue backups
        // do not silently discard the evidence needed to recover user templates.
        _addBackupEntry(archive, 'data/prompt-template-library.json', templateBytes);
        templateMetadata = {'file':'data/prompt-template-library.json',
          'bytes':templateBytes.length,'sha256':sha256.convert(templateBytes).toString()};
      }
      final negativePrompts =
          normalizeNegativePromptPresets(settings.negativePromptPresets);
      final payload = {
        if (templateMetadata != null) 'templateLibrary': templateMetadata,
        // Desktop calls the same record PromptTemplate.
        'promptTemplates': settings.promptShortcuts
            .map((template) => template.toJson())
            .toList(),
        'stylePromptPresetGroups': settings.stylePromptPresetGroups,
        'stylePromptPresets': styles,
        'positivePromptPresetGroups': settings.positivePromptPresetGroups,
        'positivePromptPresets': positivePrompts,
        'negativePromptPresets': negativePrompts,
      };
      final bytes = _addJson(archive, 'data/prompt-presets.json', payload);
      summaries.add(DataBackupCategorySummary(
        category: DataBackupCategory.promptPresets,
        items: settings.promptShortcuts.length +
            styles.length +
            positivePrompts.length +
            negativePrompts.length +
            (templateBytes == null ? 0 : 1),
        bytes: bytes + assetBytes + (templateBytes?.length ?? 0),
      ));
    }

    if (requested.contains(DataBackupCategory.agentWorkspace)) {
      final workspace = await storage.getAgentWorkspace();
      final portable = await _portableAgentWorkspace(
        workspace,
        archive,
        assets,
        includeAssets: includeAssets,
      );
      final bytes = _addJson(archive, 'data/agent-workspace.json', portable);
      final itemCount = workspace.conversations.length +
          workspace.characters.length +
          workspace.personas.length +
          workspace.lorebooks.length +
          workspace.samplerPresets.length +
          workspace.conversations.fold<int>(
            0,
            (sum, item) => sum + item.messages.length,
          );
      summaries.add(DataBackupCategorySummary(
        category: DataBackupCategory.agentWorkspace,
        items: itemCount,
        bytes: bytes + _agentAssetBytes(portable),
      ));
    }

    if (requested.contains(DataBackupCategory.workspaceData)) {
      final prefs = await UnifiedStorage.preferences();
      final snapshot = UnifiedStorage.backupSnapshot;
      var readBytes = 0;
      final mobileState = <String, dynamic>{};
      final portableRenderer = <String, String>{};
      const batchKey = BatchBackupAssets.key;
      var batchAssetBytes = 0;
      final batch = snapshot == null ? prefs.getString(batchKey) : null;
      for (final key in {...prefs.getKeys(), if(batch != null) batchKey}) {
        if (_canonicalPreferenceKeys.contains(key) ||
            _artistPreferenceKeys.values.contains(key) ||
            _disposableCacheKeys.contains(key)) {
          continue;
        }
        if (snapshot != null &&
            (readBytes += snapshot.byteCost(key)) > LegacyBackupPreferences.maxValueBytes) {
          throw const LegacyBackupValueUnavailable('workspace');
        }
        final raw = key == batchKey && batch != null ? batch : prefs.get(key);
        var value = raw;
        if (key == batchKey && raw is String) {
          final inputs = await stage.createTemp('batch-inputs-');
          final (manifest, sizes) = await compute(BatchBackupAssets.export,
              (raw, (await BatchSources.root()).path, inputs.path));
          value = manifest;
          for (final source in sizes.entries) {
            final name = BatchBackupAssets.entry(source.key);
            archive.addFile(ArchiveFile.noData(name)..size = source.value
                ..compression = CompressionType.none);
            (_assetSources[archive] ??= <String,String>{})[name] =
                BatchSources.resolve(inputs, source.key).path;
            batchAssetBytes += source.value;
          }
        }
        if (value is String ||
            value is bool ||
            value is int ||
            value is double ||
            value is List<String>) {
          mobileState[key] = value;
        }
        if (key.startsWith('langbai.') && value != null) {
          portableRenderer[key] = value is String ? value : jsonEncode(value);
        }
      }
      final bytes = _addJson(archive, 'data/mobile-state.json', mobileState) +
          _addJson(archive, 'data/workspace.json', portableRenderer);
      summaries.add(DataBackupCategorySummary(
        category: DataBackupCategory.workspaceData,
        items: mobileState.length,
        bytes: bytes + batchAssetBytes,
      ));
    }

    if (includeAssets) {
      await PortableProjects.export(
          archive, requested.map((c) => c.id).toSet(),
          addEntry: (name, bytes) => _addBackupEntry(archive, name, bytes));
    }
    summaries.addAll(_nativeSummaries(archive));
    final manifest = {
      'format': format,
      'version': formatVersion,
      'createdAt': DateTime.now().toUtc().toIso8601String(),
      'source': {
        'platform': Platform.operatingSystem,
        'appVersion': appVersion
      },
      'categories': summaries.map((summary) => summary.toJson()).toList(),
    };
    _addJson(archive, 'manifest.json', manifest);
    if(archive.files.where((e)=>e.name.endsWith('.json')).fold<int>(0,(sum,e)=>sum+e.size)>48*1024*1024 ||
       archive.files.fold<int>(0,(sum,e)=>sum+e.size)>BoundedBackupArchive.maxFileBytes-16*1024*1024) {
      throw const FormatException('Backup exceeds mobile resource limits. Split categories; original data retained.');
    }
    final directory = internal
        ? await backupDirectory(settings: settings)
        : await getTemporaryDirectory();
    final file = File('${directory.path}${Platform.pathSeparator}$prefix-${_stamp()}-${DateTime.now().microsecondsSinceEpoch}.naisbackup');
    final temporary=File('${file.path}.tmp');
    try {
      await compute(_writeBackupArchive,(archive:archive,sources:_assetSources[archive]??<String,String>{},output:temporary.path,staged:_lowMemoryEntries[archive]??<String>{}),debugLabel:'data-backup-zip');
      await temporary.rename(file.path);
    } catch(_) {if(await temporary.exists()) await temporary.delete();rethrow;}
    return file;
    } finally {
      _assetSources[archive]?.clear();
      // This exact directory was created by createTemp above, never user input.
      if(await stage.exists()) await stage.delete(recursive:true);
    }
  }

  Future<void> shareBackup(File file) => shareFilesSafely(
        [
          XFile(
            file.path,
            mimeType: 'application/x-naisbackup',
            name: _basename(file.path),
          )
        ],
        text: 'Langbai NovelAI Studio data backup',
      );

  /// Opens the native Save As flow. Mobile file pickers write [bytes]
  /// directly to the selected document URI; desktop pickers only return a
  /// path, so the service completes the write atomically there.
  Future<String?> saveBackupFile(File file, {String? dialogTitle}) async {
    final mobile = Platform.isAndroid || Platform.isIOS;
    if (mobile && await file.length() > mobileSaveMemoryLimit) {
      await shareBackup(
          file); // XFile: native file-based save/share, no giant byte list
      return sharedBackupResult;
    }
    final selected = await FilePicker.platform.saveFile(
      dialogTitle: dialogTitle,
      fileName: _basename(file.path),
      type: FileType.custom,
      allowedExtensions: const ['naisbackup'],
      bytes: mobile ? await file.readAsBytes() : null,
    );
    if (selected == null || mobile) return selected;
    final target = File(selected);
    if (target.absolute.path == file.absolute.path) return selected;
    final temporary = File('$selected.${_id()}.tmp');
    final previous = File('$selected.${_id()}.previous');
    var rotated = false;
    try {
      await file.openRead().pipe(temporary.openWrite());
      if (await target.exists()) {
        await target.rename(previous.path);
        rotated = true;
      }
      await temporary.rename(target.path);
      if (rotated) await previous.delete();
      return target.path;
    } catch (_) {
      if (rotated && !await target.exists()) await previous.rename(target.path);
      rethrow;
    } finally {
      if (await temporary.exists()) await temporary.delete();
    }
  }

  Future<String?> pickBackupFile() async {
    // Several Android document providers hide unknown custom extensions when a
    // MIME-constrained picker is used. Let mobile users select any document and
    // validate its manifest in [_loadArchive] instead; desktop keeps the useful
    // extension filter.
    final mobile = Platform.isAndroid || Platform.isIOS;
    final result = await FilePicker.platform.pickFiles(
      allowMultiple: false,
      type: mobile ? FileType.any : FileType.custom,
      allowedExtensions: mobile ? null : const ['naisbackup', 'zip'],
    );
    return result?.files.single.path;
  }

  Future<_ArchiveBundle> _loadArchive(String filePath, {String? password}) async {
    final kind = await SegmentedPreferenceArchive.identify(File(filePath));
    if (kind == SegmentedPreferenceArchive.rescueMagic) {
      throw const FormatException('legacy_preferences_rescue_only');
    }
    if (kind == SegmentedPreferenceArchive.fullMagic) {
      if (password == null) {
        throw const FormatException('segmented_backup_password_required');
      }
      return AndroidBackupRescue.withFullBackup(
          filePath, password, _loadZipArchive);
    }
    return _loadZipArchive(filePath);
  }

  Future<_ArchiveBundle> _loadZipArchive(String filePath) async {
    final root = await _snapshotRoot();
    final stage = await root.createTemp('studio-backup-import-');
    final path = '${stage.path}${Platform.pathSeparator}snapshot.naisbackup';
    BoundedBackupArchive? backing;
    try {
      final manifest = await compute(prepareBackupSnapshot, (filePath, path));
      backing = await BoundedBackupArchive.open(path);
      return _ArchiveBundle(backing.archive, manifest, backing, stage);
    } catch (_) {
      backing?.close();
      if (await stage.exists()) await stage.delete(recursive: true);
      rethrow;
    }
  }

  dynamic _readJson(_ArchiveBundle bundle, String name, [dynamic fallback]) {
    final file = bundle.archive.findFile(name);
    if (file == null || !file.isFile) return fallback;
    final bytes = _entryBytes(file);
    if (bytes.length > _maxJsonBytes) {
      throw FormatException('$name is too large.');
    }
    return jsonDecode(utf8.decode(bytes));
  }

  List<DataBackupCategorySummary> _nativeSummaries(Archive archive) {
    final capsules =
        PortableProjects.inspect(archive, {'tavernAgent', 'styleLab'});
    final stats = <DataBackupCategory, List<int>>{};
    for (final entry in capsules.entries) {
      final category = entry.key.startsWith('agent-')
          ? DataBackupCategory.tavernAgent
          : DataBackupCategory.styleLab;
      final zip = ZipDecoder().decodeBytes(entry.value);
      final data = jsonDecode(
              utf8.decode(zip.findFile('manifest.json')!.content as List<int>))
          as Map;
      final counts = stats.putIfAbsent(category, () => [0, 0]);
      for (final file in data['files'] as List) {
        counts[0]++;
        counts[1] += (file['bytes'] as int);
      }
    }
    return stats.entries
        .map((e) => DataBackupCategorySummary(
            category: e.key, items: e.value[0], bytes: e.value[1]))
        .toList();
  }

  static const _batchKey = BatchBackupAssets.key;
  String? _incomingBatch(_ArchiveBundle bundle) {
    String? raw;
    for (final layer in ['data/mobile-state.json','data/workspace.json']) {
      final state = _readJson(bundle,layer);
      if (state is! Map || !state.containsKey(_batchKey)) continue;
      final value=state[_batchKey];
      if (value is! String || (raw!=null && raw!=value)) throw const FormatException('备份中的批量工程无效或重复冲突');
      raw=value;
    }
    return raw;
  }

  Future<DataBackupInspection> inspect(String filePath, {String? password}) async {
    final bundle = await _loadArchive(filePath, password: password);
    try {
    final source = bundle.manifest['source'] is Map
        ? Map<String, dynamic>.from(bundle.manifest['source'] as Map)
        : const <String, dynamic>{};
    final summaries = <DataBackupCategorySummary>[];
    for (final raw in bundle.manifest['categories'] as List? ?? const []) {
      if (raw is! Map) continue;
      final json = Map<String, dynamic>.from(raw);
      final category = DataBackupCategory.parse(json['category']);
      if (category == null) continue;
      summaries.add(DataBackupCategorySummary(
        category: category,
        items: (json['items'] as num?)?.toInt() ?? 0,
        bytes: (json['bytes'] as num?)?.toInt() ?? 0,
      ));
    }
    summaries.removeWhere((s) =>
        s.category == DataBackupCategory.tavernAgent ||
        s.category == DataBackupCategory.styleLab);
    summaries.addAll(_nativeSummaries(bundle.archive));
    final batch=summaries.any((s)=>s.category==DataBackupCategory.workspaceData)?_incomingBatch(bundle):null;
    return DataBackupInspection(
      batchDigest: batch==null?null:sha256.convert(utf8.encode(batch)).toString(),
      batchConflict: batch!=null && await storage.hasBatchForRestore(),
      path: filePath,
      createdAt:
          DateTime.tryParse(bundle.manifest['createdAt']?.toString() ?? '') ??
              DateTime.fromMillisecondsSinceEpoch(0, isUtc: true),
      sourcePlatform: source['platform']?.toString() ?? 'unknown',
      sourceVersion: source['appVersion']?.toString() ?? 'unknown',
      categories: summaries,
    );
    } finally {await bundle.close();}
  }

  Map<String, dynamic>? _assetReference(Object? raw) {
    if (raw is! Map) return null;
    final value = Map<String, dynamic>.from(raw);
    final asset = value['asset']?.toString() ?? '';
    final hash = value['sha256']?.toString() ?? '';
    final bytes = (value['bytes'] as num?)?.toInt() ?? 0;
    if (!RegExp(r'^assets/[a-f0-9]{64}\.[a-z0-9]{1,8}$').hasMatch(asset) ||
        !RegExp(r'^[a-f0-9]{64}$').hasMatch(hash) ||
        bytes <= 0 ||
        bytes > _maxAssetBytes) {
      return null;
    }
    return value;
  }

  Future<Uint8List?> _assetBytesAsync(_ArchiveBundle bundle, Object? raw) async {
    final reference = _assetReference(raw);
    if (reference == null) return null;
    final file = bundle.archive.findFile(reference['asset'].toString());
    if (file == null || !file.isFile) return null;
    final bytes = _entryBytes(file);
    if (bytes.isEmpty ||
        bytes.length > _maxAssetBytes ||
        await _sha256BytesAsync(bytes) != reference['sha256']) {
      throw const FormatException('Backup asset checksum failed.');
    }
    return bytes;
  }

  Future<Map<String, List<HistoryItem>>> _historyHashes(
    Iterable<HistoryItem> items, {
    Set<int>? allowedByteLengths,
  }) async {
    final result = <String, List<HistoryItem>>{};
    if (allowedByteLengths != null && allowedByteLengths.isEmpty) {
      return result;
    }
    final candidates = <HistoryItem>[];
    for (final item in items) {
      try {
        if (!ImageFiles.keepVisible(item.filePath)) continue;
        if (allowedByteLengths != null && !ImageFiles.reader.coordinated) {
          final length = await File(item.filePath).length();
          if (!allowedByteLengths.contains(length)) continue;
        }
        candidates.add(item);
      } catch (_) {}
    }
    if (candidates.isEmpty) return result;
    if (!ImageFiles.reader.coordinated) {
      final uniquePaths =
          candidates.map((item) => item.filePath).toSet().toList();
      final digests = await compute(_hashFilesByPath, uniquePaths);
      for (final item in candidates) {
        final digest = digests[item.filePath];
        if (digest != null) {
          result.putIfAbsent(digest, () => []).add(item);
        }
      }
      return result;
    }
    for (final item in candidates) {
      try {
        final bytes = await ImageFiles.read(item.filePath);
        if (allowedByteLengths != null &&
            !allowedByteLengths.contains(bytes.length)) {
          continue;
        }
        final digest = await _sha256BytesAsync(bytes);
        result.putIfAbsent(digest, () => []).add(item);
      } catch (_) {}
    }
    return result;
  }

  void _collectAssetSizesFromRecord(Object? raw, Set<int> sizes) {
    if (raw is! Map) return;
    final ref = _assetReference(raw['asset']);
    if (ref == null) return;
    final bytes = (ref['bytes'] as num?)?.toInt() ?? 0;
    if (bytes > 0) sizes.add(bytes);
  }

  Future<File> _uniqueFile(Directory directory, String requested) async {
    if (!directory.existsSync()) directory.createSync(recursive: true);
    final safe = _safeName(requested);
    final extension = _extension(safe);
    final stem = safe.substring(0, safe.length - extension.length);
    var file = File('${directory.path}${Platform.pathSeparator}$safe');
    var index = 1;
    while (file.existsSync()) {
      file = File(
          '${directory.path}${Platform.pathSeparator}$stem (${index++})$extension');
    }
    return file;
  }

  String _dateFolder(Object? value) {
    final date = value?.toString() ?? '';
    return RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(date)
        ? date
        : DateTime.now().toIso8601String().substring(0, 10);
  }

  String _uniqueLabel(
      Set<String> existing, Object? requested, _Counters counters) {
    final base = (requested?.toString().trim().isNotEmpty ?? false)
        ? requested.toString().trim()
        : 'Imported';
    var candidate = base;
    var index = 1;
    while (existing.contains(candidate.toLowerCase())) {
      candidate = '$base (${index++})';
    }
    if (candidate != base) counters.renamed++;
    existing.add(candidate.toLowerCase());
    return candidate;
  }

  String _uniqueBoundedLabel(
      Set<String> existing, Object? requested, int maxLength, _Counters counters) {
    final trimmed = requested?.toString().trim() ?? '';
    final rawBase = trimmed.isNotEmpty ? trimmed : 'Imported';
    final base = rawBase.length <= maxLength ? rawBase : rawBase.substring(0, maxLength);
    var candidate = base;
    var index = 1;
    while (existing.contains(candidate.toLowerCase())) {
      final suffix = ' (${index++})';
      final keep = max(1, maxLength - suffix.length);
      final prefix = (base.length <= keep ? base : base.substring(0, keep)).trimRight();
      candidate = '${prefix.isNotEmpty ? prefix : 'Imported'}$suffix';
    }
    if (candidate != base) counters.renamed++;
    existing.add(candidate.toLowerCase());
    return candidate;
  }

  Object? _canonicalHistoryValue(Object? value) {
    if (value is List) return value.map(_canonicalHistoryValue).toList();
    if (value is Map) {
      final keys = value.keys.map((key) => key.toString()).toList()..sort();
      return {for (final key in keys) key: _canonicalHistoryValue(value[key])};
    }
    return value;
  }

  Map<String, dynamic> _historyRecordShape(
      Map<String, dynamic> raw, String? groupId) {
    final params = raw['params'] is Map
        ? Map<String, dynamic>.from(raw['params'] as Map)
        : <String, dynamic>{};
    return {
      'date': raw['date'],
      'createdAt': raw['createdAt'],
      'seed': (raw['seed'] as num?)?.toInt() ??
          (raw['actualSeed'] as num?)?.toInt() ??
          0,
      'model': raw['model']?.toString() ?? params['model']?.toString() ?? '',
      'width': (raw['width'] as num?)?.toInt() ?? 0,
      'height': (raw['height'] as num?)?.toInt() ?? 0,
      'prompt': raw['prompt']?.toString() ??
          params['positivePrompt']?.toString() ??
          '',
      'feature': raw['feature']?.toString() ?? 't2i',
      'groupId': groupId,
      'params': params,
    };
  }

  bool _sameHistoryRecord(
      HistoryItem item, Map<String, dynamic> raw, String? groupId) {
    if (item.groupId != groupId) return false;
    final existing = _historyRecordShape(item.toJson(), groupId);
    final incoming = _historyRecordShape(raw, groupId);
    // Older archives can omit dates; generated fallback timestamps must not
    // cause duplicate records on a repeated import. Supplied dates stay exact.
    if (raw['createdAt'] is! String) {
      existing.remove('createdAt');
      incoming.remove('createdAt');
    }
    if (!RegExp(r'^\d{4}-\d{2}-\d{2}$')
        .hasMatch(raw['date']?.toString() ?? '')) {
      existing.remove('date');
      incoming.remove('date');
    }
    return jsonEncode(_canonicalHistoryValue(existing)) ==
        jsonEncode(_canonicalHistoryValue(incoming));
  }

  Future<HistoryItem?> _restoreHistoryItem(
    _ArchiveBundle bundle,
    Map<String, dynamic> raw,
    List<HistoryItem> history,
    List<HistoryGroup> groups,
    Map<String, String> groupIds,
    Map<String, List<HistoryItem>> hashes,
    Set<String> ids,
    _Counters counters,
  ) async {
    final reference = _assetReference(raw['asset']);
    final bytes = await _assetBytesAsync(bundle, reference);
    if (reference == null || bytes == null) {
      counters.skipped++;
      return null;
    }
    final digest = reference['sha256'].toString();
    // Same pixels are not necessarily the same generation record.
    final groupId = groupIds[raw['groupId']?.toString() ?? ''];
    final duplicate = (hashes[digest] ?? const <HistoryItem>[])
        .where((item) => _sameHistoryRecord(item, raw, groupId))
        .firstOrNull;
    if (duplicate != null) {
      counters.skipped++;
      return duplicate;
    }
    final group = groups.where((group) => group.id == groupId).firstOrNull;
    final root = await storage.imagesDir();
    final directory = Directory([
      root.path,
      _dateFolder(raw['date']),
      if (group != null) _safeFolder(group.name),
    ].join(Platform.pathSeparator));
    final destination = await _uniqueFile(
      directory,
      reference['originalName']?.toString() ?? 'image.png',
    );
    if (_basename(destination.path) !=
        _safeName(reference['originalName']?.toString() ?? 'image.png')) {
      counters.renamed++;
    }
    await destination.writeAsBytes(bytes, flush: true);
    var id = raw['id']?.toString() ?? '';
    if (id.isEmpty || ids.contains(id)) id = _id();
    ids.add(id);
    final params = raw['params'] is Map
        ? Map<String, dynamic>.from(raw['params'] as Map)
        : <String, dynamic>{};
    final item = HistoryItem(
      id: id,
      filePath: destination.path,
      date: _dateFolder(raw['date']),
      createdAt: raw['createdAt']?.toString() ??
          DateTime.now().toUtc().toIso8601String(),
      seed: (raw['seed'] as num?)?.toInt() ??
          (raw['actualSeed'] as num?)?.toInt() ??
          0,
      model: raw['model']?.toString() ?? params['model']?.toString() ?? '',
      width: (raw['width'] as num?)?.toInt() ?? 0,
      height: (raw['height'] as num?)?.toInt() ?? 0,
      prompt: raw['prompt']?.toString() ??
          params['positivePrompt']?.toString() ??
          '',
      feature: raw['feature']?.toString() ?? 't2i',
      groupId: groupId,
      params: params,
    );
    history.add(item);
    hashes.putIfAbsent(digest, () => []).add(item);
    counters.imported++;
    return item;
  }

  Future<void> _restoreTextHistory(
    _ArchiveBundle bundle,
    Map<String, dynamic> payload,
    _Counters counters,
  ) async {
    Future<void> merge(
        List<TextToolHistoryItem> current,
        Iterable<dynamic> incoming,
        Future<void> Function(List<TextToolHistoryItem>) persist,
        {bool reverse = false}) async {
      final identities = current
          .map((item) =>
              '${item.createdAt}\u241f${item.mode.value}\u241f${item.input}\u241f${item.result}')
          .toSet();
      final ids = current.map((item) => item.id).toSet();
      final documents = await UnifiedStorage.documents();
      final sourceDirectory = Directory(
          '${documents.path}${Platform.pathSeparator}imported-sources');
      for (final value in incoming) {
        if (value is! Map) continue;
        final raw = Map<String, dynamic>.from(value);
        if (reverse && raw['sourceAsset'] != null) {
          final reference = _assetReference(raw['sourceAsset']);
          final bytes = await _assetBytesAsync(bundle, reference);
          if (reference != null && bytes != null) {
            final target = await _uniqueFile(sourceDirectory,
                reference['originalName']?.toString() ?? 'source.png');
            await target.writeAsBytes(bytes, flush: true);
            raw['sourceImagePath'] = target.path;
          }
        }
        raw.remove('sourceAsset');
        if ((raw['id']?.toString() ?? '').isEmpty ||
            ids.contains(raw['id'].toString())) {
          raw['id'] = _id();
        }
        try {
          final item = TextToolHistoryItem.fromJson(raw);
          final identity =
              '${item.createdAt}\u241f${item.mode.value}\u241f${item.input}\u241f${item.result}';
          if (!identities.add(identity)) {
            counters.skipped++;
            continue;
          }
          ids.add(item.id);
          current.add(item);
          counters.imported++;
        } catch (_) {
          counters.skipped++;
        }
      }
      current.sort((left, right) => right.createdAt.compareTo(left.createdAt));
      await persist(current);
    }

    await merge(
      await storage.getConvertHistory(),
      payload['convert'] as List? ?? const [],
      storage.setConvertHistory,
    );
    await merge(
      await storage.getReverseHistory(),
      payload['reverse'] as List? ?? const [],
      storage.setReverseHistory,
      reverse: true,
    );
  }

  Future<void> _restoreReferencePresets(
    _ArchiveBundle bundle,
    Map<String, dynamic> payload,
    _Counters counters,
  ) async {
    final library = await storage.getReferencePresetLibrary();
    final presets = List<ReferencePreset>.from(library.presets);
    final names = presets.map((preset) => preset.name.toLowerCase()).toSet();
    final hashes = <String>{};
    for (final preset in presets) {
      try {
        hashes.add(await _sha256BytesAsync(await ImageFiles.read(preset.filePath)));
      } catch (_) {}
    }
    for (final value in payload['presets'] as List? ?? const []) {
      if (value is! Map) continue;
      final raw = Map<String, dynamic>.from(value);
      final reference = _assetReference(raw['asset']);
      final bytes = await _assetBytesAsync(bundle, reference);
      if (reference == null ||
          bytes == null ||
          hashes.contains(reference['sha256'])) {
        counters.skipped++;
        continue;
      }
      final id = _id();
      final name = _uniqueLabel(names, raw['name'], counters);
      final filePath = await storage.persistReferencePresetImage(
        presetId: id,
        bytes: bytes,
        sourcePath: reference['originalName']?.toString() ?? 'image.png',
      );
      raw
        ..['id'] = id
        ..['name'] = name
        ..['filePath'] = filePath;
      presets.add(ReferencePreset.fromJson(raw));
      hashes.add(reference['sha256'].toString());
      counters.imported++;
    }
    final incomingGroups = (payload['groups'] as List? ?? const [])
        .map((value) => value.toString().trim())
        .where((value) => value.isNotEmpty);
    await storage.setReferencePresetLibrary(ReferencePresetLibrary(
      groups: {...library.groups, ...incomingGroups}.toList(),
      presets: presets,
    ));
  }

  Future<List<StylePromptPreviewImage>> _restoreStylePreviews(
    _ArchiveBundle bundle,
    String presetId,
    List<StylePromptPreviewImage> current,
    Iterable<dynamic> incoming,
    _Counters counters,
  ) async {
    final previews = List<StylePromptPreviewImage>.from(current);
    final hashes = <String>{};
    for (final preview in previews) {
      try {
        hashes.add(await _sha256BytesAsync(await ImageFiles.read(preview.filePath)));
      } catch (_) {}
    }
    final documents = await UnifiedStorage.documents();
    final directory = Directory([
      documents.path,
      'style-prompt-previews',
      _safeFolder(presetId, fallback: 'preset'),
    ].join(Platform.pathSeparator));
    for (final value in incoming) {
      if (previews.length >= 3 || value is! Map) break;
      final raw = Map<String, dynamic>.from(value);
      final reference = _assetReference(raw['asset']);
      final bytes = await _assetBytesAsync(bundle, reference);
      if (reference == null ||
          bytes == null ||
          hashes.contains(reference['sha256'])) {
        counters.skipped++;
        continue;
      }
      final id = _id();
      final file = await _uniqueFile(directory,
          '$id${_extension(reference['originalName']?.toString() ?? '')}');
      await file.writeAsBytes(bytes, flush: true);
      previews.add(StylePromptPreviewImage(
        id: id,
        name: _safeName(
            raw['name']?.toString() ?? reference['originalName'].toString()),
        filePath: file.path,
        createdAt: raw['createdAt']?.toString() ??
            DateTime.now().toUtc().toIso8601String(),
      ));
      hashes.add(reference['sha256'].toString());
      counters.imported++;
    }
    return previews;
  }

  Future<AppSettings> _restorePromptPresets(
    _ArchiveBundle bundle,
    Map<String, dynamic> payload,
    AppSettings settings,
    _Counters counters, {
    List<dynamic>? legacyNegativePromptPresets,
  }) async {
    final prompts = List<PromptShortcutTemplate>.from(settings.promptShortcuts);
    final promptIds = prompts.map((item) => item.id).toSet();
    final promptNames = prompts.map((item) => item.name.toLowerCase()).toSet();
    final promptIdentity = prompts
        .map((item) =>
            '${item.name}\u241f${item.prefix}\u241f${item.suffix}\u241f${item.negativePrompt}')
        .toSet();
    for (final value in payload['promptTemplates'] as List? ?? const []) {
      if (value is! Map) continue;
      final raw = Map<String, dynamic>.from(value);
      final identity =
          '${raw['name']}\u241f${raw['prefix']}\u241f${raw['suffix']}\u241f${raw['negativePrompt']}';
      final sourceId = raw['id']?.toString() ?? '';
      final existingBySourceId = sourceId.isEmpty
          ? null
          : prompts
              .where((item) =>
                  item.id == sourceId &&
                  item.prefix == (raw['prefix']?.toString() ?? '') &&
                  item.suffix == (raw['suffix']?.toString() ?? '') &&
                  item.negativePrompt ==
                      (raw['negativePrompt']?.toString() ?? ''))
              .firstOrNull;
      if (!promptIdentity.add(identity) || existingBySourceId != null) {
        counters.skipped++;
        continue;
      }
      raw['name'] = _uniqueLabel(promptNames, raw['name'], counters);
      if ((raw['id']?.toString() ?? '').isEmpty ||
          promptIds.contains(raw['id'])) {
        raw['id'] = _id();
      }
      promptIds.add(raw['id'].toString());
      prompts.add(PromptShortcutTemplate.fromJson(raw));
      counters.imported++;
    }

    final styles = List<StylePromptPreset>.from(settings.stylePromptPresets);
    final styleIds = styles.map((item) => item.id).toSet();
    final styleNames = styles.map((item) => item.name.toLowerCase()).toSet();
    for (final value in payload['stylePromptPresets'] as List? ?? const []) {
      if (value is! Map) continue;
      final raw = Map<String, dynamic>.from(value);
      final name = raw['name']?.toString() ?? '';
      final prompt = raw['prompt']?.toString() ?? '';
      final incomingPreviews = raw['previewImages'] as List? ?? const [];
      if (name.isEmpty || prompt.isEmpty) continue;
      var index = styles.indexWhere((item) =>
          item.prompt == prompt &&
          (item.name == name ||
              ((raw['id']?.toString() ?? '').isNotEmpty &&
                  item.id == raw['id']?.toString())));
      if (index < 0) {
        raw['name'] = _uniqueLabel(styleNames, name, counters);
        if ((raw['id']?.toString() ?? '').isEmpty ||
            styleIds.contains(raw['id'])) {
          raw['id'] = _id();
        }
        styleIds.add(raw['id'].toString());
        raw['previewImages'] = const [];
        styles.add(StylePromptPreset.fromJson(raw));
        index = styles.length - 1;
        counters.imported++;
      }
      styles[index].previewImages = await _restoreStylePreviews(
        bundle,
        styles[index].id,
        styles[index].previewImages,
        incomingPreviews,
        counters,
      );
    }
    settings.promptShortcuts = prompts;
    settings.stylePromptPresets = styles;
    settings.stylePromptPresetGroups = {
      'Default',
      ...settings.stylePromptPresetGroups,
      ...(payload['stylePromptPresetGroups'] as List? ?? const [])
          .map((value) => value.toString().trim())
          .where((value) => value.isNotEmpty),
      ...styles.map((style) => style.group),
    }.toList();

    final positivePrompts =
        List<PositivePromptPreset>.from(settings.positivePromptPresets);
    final positiveIds = positivePrompts.map((item) => item.id).toSet();
    final positiveNames =
        positivePrompts.map((item) => item.name.toLowerCase()).toSet();
    for (final value in payload['positivePromptPresets'] as List? ?? const []) {
      if (value is! Map) continue;
      final raw = Map<String, dynamic>.from(value);
      final name = raw['name']?.toString() ?? '';
      final prompt = raw['prompt']?.toString() ?? '';
      final incomingPreviews = raw['previewImages'] as List? ?? const [];
      if (name.isEmpty || prompt.trim().isEmpty) continue;
      final captions = _backupPositiveCaptions(raw['captions']);
      final captionIdentity = _positiveCaptionIdentity(captions);
      final sourceId = raw['id']?.toString() ?? '';
      final collisionId = 'backup-positive-${sha256.convert(utf8.encode(
        jsonEncode([sourceId, name, prompt, captionIdentity])))}';
      var index = positivePrompts.indexWhere((item) =>
          item.prompt == prompt &&
          jsonEncode(_positiveCaptionIdentity(item.captions)) == jsonEncode(captionIdentity) &&
          (item.name == name || (sourceId.isNotEmpty && item.id == sourceId) ||
              item.id == collisionId || item.id.startsWith('$collisionId-')));
      final incomingGroup =
          normalizePositivePromptPresetGroup(raw['group']?.toString());
      if (index < 0) {
        raw['name'] = _uniqueLabel(positiveNames, name, counters);
        if ((raw['id']?.toString() ?? '').isEmpty ||
            positiveIds.contains(raw['id'])) {
          var id = collisionId;
          for (var suffix = 1; positiveIds.contains(id); suffix++) {
            id = '$collisionId-$suffix';
          }
          raw['id'] = id;
        }
        positiveIds.add(raw['id'].toString());
        raw['group'] = incomingGroup;
        raw['captions'] = captions.map((caption) => caption.toJson()).toList();
        raw['previewImages'] = const [];
        positivePrompts.add(PositivePromptPreset.fromJson(raw));
        index = positivePrompts.length - 1;
        counters.imported++;
      } else if (positivePrompts[index].group.trim().isEmpty &&
          incomingGroup.isNotEmpty) {
        positivePrompts[index].group = incomingGroup;
      }
      positivePrompts[index].previewImages = await _restoreStylePreviews(
        bundle,
        positivePromptPresetStorageId(positivePrompts[index].id),
        positivePrompts[index].previewImages,
        incomingPreviews,
        counters,
      );
    }
    settings.positivePromptPresets = positivePrompts;
    settings.positivePromptPresetGroups = collectPositivePromptPresetGroups(
      [
        ...settings.positivePromptPresetGroups,
        ...(payload['positivePromptPresetGroups'] as List? ?? const [])
            .map((value) => value.toString()),
      ],
      positivePrompts,
    );

    final incomingNegatives = payload['negativePromptPresets'] is List
        ? payload['negativePromptPresets'] as List
        : legacyNegativePromptPresets;
    if (incomingNegatives != null) {
      final negatives = settings.negativePromptPresets
          .map((item) => Map<String, String>.from(item))
          .toList();
      final negativeNames = negatives
          .map((item) => (item['name'] ?? '').toLowerCase())
          .toSet();
      final negativeIds = negatives.map((item) => item['id'] ?? '').toSet();
      for (final value in incomingNegatives) {
        if (value is! Map) continue;
        final rawName = value['name'];
        final rawPrompt = value['prompt'];
        if (rawName is! String ||
            rawName.trim().isEmpty ||
            rawPrompt is! String ||
            rawPrompt.trim().isEmpty ||
            rawPrompt.length > 100000) {
          continue;
        }
        final trimmedName = rawName.trim();
        final boundedName =
            trimmedName.length <= 100 ? trimmedName : trimmedName.substring(0, 100);
        final rawId = value['id'];
        final sourceId = rawId is String && rawId.isNotEmpty && rawId.length <= 100
            ? rawId
            : '';
        if (negatives.any((item) =>
            item['prompt'] == rawPrompt &&
            (item['name'] == boundedName ||
                (sourceId.isNotEmpty && item['id'] == sourceId)))) {
          counters.skipped++;
          continue;
        }
        if (negatives.length >= 2000) {
          counters.skipped++;
          continue;
        }
        final name = _uniqueBoundedLabel(negativeNames, boundedName, 100, counters);
        final id = sourceId.isNotEmpty && !negativeIds.contains(sourceId)
            ? sourceId
            : _id();
        negativeIds.add(id);
        final createdAt = value['createdAt'] is String
            ? value['createdAt'] as String
            : DateTime.now().toUtc().toIso8601String();
        negatives.add(<String, String>{
          'id': id,
          'name': name,
          'prompt': rawPrompt,
          'createdAt': createdAt,
        });
        counters.imported++;
      }
      settings.negativePromptPresets = negatives;
    }

    return settings;
  }

  List<CharCaptionItem> _backupPositiveCaptions(dynamic value) {
    if (value is! List) return [];
    return value.whereType<Map>().take(32).map((raw) =>
        CharCaptionItem.fromJson(Map<String, dynamic>.from(raw))).toList();
  }

  List<Object> _positiveCaptionIdentity(List<CharCaptionItem> captions) {
    String coordinate(double value) {
      final bytes = ByteData(8)..setFloat64(0, value == 0 ? 0 : value, Endian.big);
      return bytes.buffer.asUint8List().map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    }
    return captions.take(32).map((caption) => <Object>[
      caption.enabled, caption.name.trim().isEmpty ? '' :
        caption.name.trim().substring(0, min(64, caption.name.trim().length)),
      caption.prompt, caption.negativePrompt, caption.useCoords,
      coordinate(caption.x), coordinate(caption.y),
    ]).toList();
  }

  String _favoriteIdentity(Map<String, dynamic> value) {
    final recipe = value['recipe'];
    if (recipe is Map && (recipe['id']?.toString() ?? '').isNotEmpty) {
      return 'recipe:${recipe['id']}';
    }
    final direct = value['id']?.toString() ?? '';
    if (direct.isNotEmpty) return 'recipe:$direct';
    return 'json:${jsonEncode(value)}';
  }

  Map<String, dynamic> _mobileFavorite(Map<String, dynamic> portable) {
    final favorite = jsonDecode(jsonEncode(portable)) as Map<String, dynamic>;
    final nested = favorite['recipe'];
    final recipe =
        nested is Map ? Map<String, dynamic>.from(nested) : <String, dynamic>{};

    String readRecipeText(String key, [String fallback = '']) {
      final nestedValue = recipe[key]?.toString() ?? '';
      if (nestedValue.isNotEmpty) return nestedValue;
      final directValue = favorite[key]?.toString() ?? '';
      return directValue.isNotEmpty ? directValue : fallback;
    }

    final prompt = readRecipeText('prompt');
    final basePrompt = readRecipeText('basePrompt', prompt);
    final artists =
        (recipe['artists'] as List? ?? favorite['artists'] as List? ?? const [])
            .map((value) => value is Map
                ? value['name']?.toString().trim() ?? ''
                : value.toString().trim())
            .where((value) => value.isNotEmpty)
            .toList();
    var artistPrompt = readRecipeText('artistPrompt');
    if (artistPrompt.isEmpty) {
      final source = favorite['artists'] as List? ?? const [];
      artistPrompt = source
          .map((value) {
            if (value is! Map) return value.toString().trim();
            final name = value['name']?.toString().trim() ?? '';
            final weight = (value['weight'] as num?)?.toDouble() ?? 1.0;
            if (name.isEmpty) return '';
            final formatted = weight == weight.roundToDouble()
                ? weight.toInt().toString()
                : weight
                    .toStringAsFixed(2)
                    .replaceFirst(RegExp(r'0+$'), '')
                    .replaceFirst(RegExp(r'\.$'), '');
            return '$formatted::artist:$name ::';
          })
          .where((value) => value.isNotEmpty)
          .join(', ');
    }

    favorite['recipe'] = {
      'id': readRecipeText('id'),
      'prompt': prompt,
      'basePrompt': basePrompt,
      'artistPrompt': artistPrompt.isEmpty ? basePrompt : artistPrompt,
      'pairId': readRecipeText('pairId', readRecipeText('id')),
      'variant': readRecipeText(
        'variant',
        (favorite['mutations'] as List? ?? const []).isEmpty
            ? 'plain'
            : 'mutated',
      ),
      'artists': artists,
      'mutations': recipe['mutations'] as List? ??
          favorite['mutations'] as List? ??
          const [],
      'franchiseStyles': recipe['franchiseStyles'] as List? ??
          favorite['franchiseStyles'] as List? ??
          const [],
    };
    favorite['seed'] ??= favorite['generationSeed'];
    favorite['status'] = favorite['status']?.toString().isNotEmpty == true
        ? favorite['status']
        : 'done';
    favorite['liked'] = true;
    return favorite;
  }

  Future<void> _restoreArtistLibrary(
    _ArchiveBundle bundle,
    Map<String, dynamic> payload,
    List<HistoryItem> history,
    List<HistoryGroup> groups,
    Map<String, String> groupIds,
    Map<String, List<HistoryItem>> hashes,
    Set<String> historyIds,
    _Counters counters,
  ) async {
    final prefs = await UnifiedStorage.preferences();
    final collections = payload['collections'] is Map
        ? Map<String, dynamic>.from(payload['collections'] as Map)
        : const <String, dynamic>{};
    for (final entry in _artistPreferenceKeys.entries) {
      final current = <Map<String, dynamic>>[];
      try {
        current.addAll(
            (jsonDecode(prefs.getString(entry.value) ?? '[]') as List)
                .whereType<Map>()
                .map((item) => Map<String, dynamic>.from(item)));
      } on FormatException {
        // Malformed legacy artist favorites JSON falls back to incoming records.
      } on TypeError {
        // Non-list legacy artist favorites value falls back to incoming records.
      }
      final identities = current.map(_favoriteIdentity).toSet();
      for (final value in collections[entry.key] as List? ?? const []) {
        if (value is! Map) continue;
        final portable = Map<String, dynamic>.from(value);
        final identity = _favoriteIdentity(portable);
        // Check identity before restoring the referenced image. Otherwise an
        // already-present favorite could leave an orphan history entry behind.
        if (identities.contains(identity)) {
          counters.skipped++;
          continue;
        }
        final favorite = _mobileFavorite(portable);
        final image = favorite['image'];
        if (image is Map) {
          final restored = await _restoreHistoryItem(
            bundle,
            Map<String, dynamic>.from(image),
            history,
            groups,
            groupIds,
            hashes,
            historyIds,
            counters,
          );
          favorite['image'] = restored?.toJson();
        }
        identities.add(_favoriteIdentity(favorite));
        current.add(favorite);
        counters.imported++;
      }
      await prefs.setString(entry.value, jsonEncode(current));
    }
  }

  Future<void> _restoreWorkspace(
      Map<String, dynamic> payload, _Counters counters) async {
    final prefs = await UnifiedStorage.preferences();
    for (final entry in payload.entries) {
      final key = entry.key;
      if (key == _batchKey) continue; // Handled once, outside generic preference merging.
      if (key.isEmpty ||
          _canonicalPreferenceKeys.contains(key) ||
          _artistPreferenceKeys.values.contains(key) ||
          _disposableCacheKeys.contains(key) ||
          prefs.containsKey(key)) {
        counters.skipped++;
        continue;
      }
      final value = entry.value;
      if (value is String) {
        await prefs.setString(key, value);
      } else if (value is bool) {
        await prefs.setBool(key, value);
      } else if (value is int) {
        await prefs.setInt(key, value);
      } else if (value is double) {
        await prefs.setDouble(key, value);
      } else if (value is List && value.every((item) => item is String)) {
        await prefs.setStringList(key, value.cast<String>());
      } else {
        counters.skipped++;
        continue;
      }
      counters.imported++;
    }
  }

  Future<Map<String, dynamic>?> _restoreAgentAttachment(
    _ArchiveBundle bundle,
    Map<String, dynamic> raw,
    Directory directory,
    Map<String, String> restored,
  ) async {
    final reference = _assetReference(raw['asset']);
    final bytes = await _assetBytesAsync(bundle, reference);
    if (reference == null || bytes == null) return null;
    final hash = reference['sha256'].toString();
    var filePath = restored[hash];
    if (filePath == null) {
      final requested = reference['originalName']?.toString() ??
          raw['name']?.toString() ??
          'attachment';
      var extension = _extension(requested).toLowerCase();
      if (!RegExp(r'^\.[a-z0-9]{1,8}$').hasMatch(extension)) extension = '.bin';
      final file =
          File('${directory.path}${Platform.pathSeparator}$hash$extension');
      if (!file.existsSync()) await file.writeAsBytes(bytes, flush: true);
      filePath = file.path;
      restored[hash] = filePath;
    }
    final json = Map<String, dynamic>.from(raw)
      ..remove('asset')
      ..remove('fileUrl')
      ..['filePath'] = filePath
      ..['size'] = bytes.length;
    return json;
  }

  Future<AgentMergeResult> _restoreAgentWorkspace(
    _ArchiveBundle bundle,
    Map<String, dynamic> payload,
  ) async {
    final directory = Directory(
      '${(await storage.agentAttachmentsDirectory()).path}${Platform.pathSeparator}restored',
    );
    if (!directory.existsSync()) directory.createSync(recursive: true);
    final restored = <String, String>{};
    final conversations = <Map<String, dynamic>>[];
    for (final value in payload['conversations'] as List? ?? const []) {
      if (value is! Map) continue;
      final conversation = Map<String, dynamic>.from(value)
        ..remove('runtimeSessionId')
        ..['status'] = 'idle';
      final drafts = <Map<String, dynamic>>[];
      for (final attachment
          in conversation['draftAttachments'] as List? ?? const []) {
        if (attachment is! Map) continue;
        final item = await _restoreAgentAttachment(
          bundle,
          Map<String, dynamic>.from(attachment),
          directory,
          restored,
        );
        if (item != null) drafts.add(item);
      }
      conversation['draftAttachments'] = drafts;
      final messages = <Map<String, dynamic>>[];
      for (final messageValue
          in conversation['messages'] as List? ?? const []) {
        if (messageValue is! Map) continue;
        final message = Map<String, dynamic>.from(messageValue)
          ..remove('runtimeMessageId');
        final attachments = <Map<String, dynamic>>[];
        for (final attachment in message['attachments'] as List? ?? const []) {
          if (attachment is! Map) continue;
          final item = await _restoreAgentAttachment(
            bundle,
            Map<String, dynamic>.from(attachment),
            directory,
            restored,
          );
          if (item != null) attachments.add(item);
        }
        message['attachments'] = attachments;
        final tools = <Map<String, dynamic>>[];
        for (final toolValue in message['tools'] as List? ?? const []) {
          if (toolValue is! Map) continue;
          final tool = Map<String, dynamic>.from(toolValue);
          final generated = <Map<String, dynamic>>[];
          for (final attachment
              in tool['generatedImages'] as List? ?? const []) {
            if (attachment is! Map) continue;
            final item = await _restoreAgentAttachment(
              bundle,
              Map<String, dynamic>.from(attachment),
              directory,
              restored,
            );
            if (item != null) generated.add(item);
          }
          tool['generatedImages'] = generated;
          tools.add(tool);
        }
        message['tools'] = tools;
        messages.add(message);
      }
      conversation['messages'] = messages;
      conversations.add(conversation);
    }
    payload['conversations'] = conversations;
    final incoming = AgentWorkspace.fromJson(payload);
    final result = mergeAgentWorkspaces(
      await storage.getAgentWorkspace(),
      incoming,
    );
    await storage.setAgentWorkspace(result.workspace);
    return result;
  }

  Future<DataBackupImportReport> importBackup(
    String filePath,
    Set<DataBackupCategory> requested, {
    required bool confirmConfigurationOverwrite,
    BatchRestorePolicy batchPolicy = BatchRestorePolicy.keep,
    String? inspectedBatchDigest,
    String? password,
  }) =>
      storage.runExplicitRestore(() => _importBackupUnlocked(
            filePath,
            requested,
            confirmConfigurationOverwrite: confirmConfigurationOverwrite,
            batchPolicy: batchPolicy,
            inspectedBatchDigest: inspectedBatchDigest,
            password: password,
          ));

  Future<DataBackupImportReport> _importBackupUnlocked(
    String filePath,
    Set<DataBackupCategory> requested, {
    required bool confirmConfigurationOverwrite,
    BatchRestorePolicy batchPolicy = BatchRestorePolicy.keep,
    String? inspectedBatchDigest,
    String? password,
  }) async {
    if (requested.isEmpty) throw ArgumentError('Select at least one category.');
    if ((requested.contains(DataBackupCategory.configuration) ||
            requested.contains(DataBackupCategory.apiCredentials)) &&
        !confirmConfigurationOverwrite) {
      throw StateError(
          'Configuration overwrite requires a second confirmation.');
    }
    final imageBefore = await storage.readCompatibleApiState();
    final bundle = await _loadArchive(filePath, password: password);
    BatchRestorePlan? batchPlan;
    try {
    if(requested.contains(DataBackupCategory.workspaceData)){
      final raw=_incomingBatch(bundle);
      if(inspectedBatchDigest!=null && (raw==null || sha256.convert(utf8.encode(raw)).toString()!=inspectedBatchDigest)) {
        throw StateError('备份中的批量工程已变化，请重新检查');
      }
      if (raw != null) {
        final path = '${bundle.snapshotDirectory.path}/snapshot.naisbackup';
        batchPlan = await storage.prepareBatchRestore(raw, batchPolicy,
            prepareAssets: BatchBackupAssets.isAssetManifest(raw)
                ? (stage) => compute(BatchBackupAssets.stage, (raw, path, stage.path))
                : null);
      }
    }
    Map<String, dynamic>? imageBackup;
    Future<void> Function()? accountRestore;
    if (requested.contains(DataBackupCategory.apiCredentials)) {
      final payload = _readJson(bundle, 'data/api-credentials.json');
      if (payload is! Map || payload['settings'] is! Map) {
        throw const FormatException('Backup has no valid API settings.');
      }
      imageBackup = readImageSettingsBackup(
          Map<String, dynamic>.from(payload['settings'] as Map));
      if (payload.containsKey('novelAiAccounts')) {
        accountRestore = await storage
            .prepareNovelAiAccountsRestore(payload['novelAiAccounts']);
        final vault = payload['novelAiAccounts'];
        if (vault is Map &&
            (vault['accounts'] as List).isEmpty &&
            payload['token'] is String &&
            (payload['token'] as String).trim().isNotEmpty) {
          accountRestore = null;
        }
      }
    }
    MobileTemplateLibrary? incomingTemplateLibrary;
    List<int>? incomingTemplateBytes;
    if (requested.contains(DataBackupCategory.promptPresets)) {
      final raw = bundle.archive.findFile('data/prompt-template-library.json');
      if (raw != null) {
        final bytes = _entryBytes(raw);
        if (bytes.length > 16 * 1024 * 1024) throw const FormatException('Template library backup exceeds 16 MiB.');
        final presets = _readJson(bundle, 'data/prompt-presets.json', const {});
        final metadata = presets is Map ? presets['templateLibrary'] : null;
        if (metadata is! Map || metadata['bytes'] != bytes.length ||
            metadata['sha256'] != sha256.convert(bytes).toString()) {
          throw const FormatException('Template library backup checksum failed.');
        }
        final library = templateLibrary ?? MobileTemplateLibrary();
        if (!library.loaded) await library.load();
        library.validateBackupRaw(bytes); // Entire imported library, before any writes.
        if (library.readOnly) throw StateError(library.error ?? 'Current template library is unavailable; original retained.');
        incomingTemplateLibrary = library;
        incomingTemplateBytes = bytes;
      }
    }
    final portable = PortableProjects.inspect(
        bundle.archive, requested.map((c) => c.id).toSet());
    // No write is permitted until a complete rescue archive reaches disk.
    // Merge-only lightweight imports (e.g. prompt presets only) do not touch
    // gallery image files, so omit full gallery image blobs from their rescue
    // archive while keeping full JSON/index/configuration rescue intact.
    final includeRescueImageAssets =
        requested.contains(DataBackupCategory.configuration) ||
            requested.contains(DataBackupCategory.imageHistory) ||
            requested.contains(DataBackupCategory.artistLibrary);
    final archivedCorruptRaw = <String>[];
    final rescue = await runZoned(
      () => createBackup(
        DataBackupCategory.values.toSet(),
        includeAssets: includeRescueImageAssets,
        lowMemory: Platform.isAndroid || Platform.isIOS,
        prefix: 'before-import',
        internal: true,
      ),
      zoneValues: {_archivedCorruptHistoryZoneKey: archivedCorruptRaw},
    );
    await PortableProjects.restore(portable);
    final counters = _Counters();
    var settings = await storage.getSettings();

    if (requested.contains(DataBackupCategory.configuration)) {
      final canonical = _readJson(bundle, 'data/configuration.json');
      if (canonical is! Map) {
        throw const FormatException(
            'Backup has no valid configuration payload.');
      }
      final current = settings.toJson();
      final incoming = Map<String, dynamic>.from(canonical);
      // Configuration is the only overwrite category, but device-specific
      // output paths, API values, and merge-only preset libraries stay intact.
      incoming['imageOutputDir'] = current['imageOutputDir'];
      incoming['onlineGalleryDownloadDir'] =
          current['onlineGalleryDownloadDir'];
      incoming['backupDir'] = current['backupDir'];
      for (final key in _apiSettingKeys) {
        incoming[key] = current[key];
      }
      for (final key in _promptSettingKeys) {
        incoming[key] = current[key];
      }
      settings = AppSettings.fromJson(incoming);
      dynamic incomingParams = _readJson(bundle, 'data/generation-params.json');
      if (incomingParams is! Map) {
        final mobile = _readJson(bundle, 'data/mobile-configuration.json');
        incomingParams = mobile is Map ? mobile['params'] : null;
      }
      if (incomingParams is Map) {
        await storage.setParams(
            GenerateParams.fromJson(Map<String, dynamic>.from(incomingParams)));
      }
      counters.imported += incoming.length;
    }

    final groups = await storage.getGroups();
    final groupIds = <String, String>{};
    final historyPayload =
        _readJson(bundle, 'data/image-history.json', const {});
    if (requested.contains(DataBackupCategory.imageHistory) &&
        historyPayload is Map) {
      final names = {
        for (final group in groups) group.name.toLowerCase(): group
      };
      final ids = groups.map((group) => group.id).toSet();
      for (final value in historyPayload['groups'] as List? ?? const []) {
        if (value is! Map) continue;
        final raw = Map<String, dynamic>.from(value);
        final sourceId = raw['id']?.toString() ?? '';
        final name = raw['name']?.toString().trim() ?? '';
        if (name.isEmpty) continue;
        final existing = names[name.toLowerCase()];
        if (existing != null) {
          groupIds[sourceId] = existing.id;
          continue;
        }
        var id = sourceId;
        if (id.isEmpty || ids.contains(id)) id = _id();
        final group = HistoryGroup(
          id: id,
          name: name,
          createdAt: raw['createdAt']?.toString() ??
              DateTime.now().toUtc().toIso8601String(),
        );
        groups.add(group);
        names[name.toLowerCase()] = group;
        ids.add(id);
        groupIds[sourceId] = id;
      }
      await storage.writeGroups(groups);
    }

    final addedHistory = <HistoryItem>[];
    var historyWasCorrupt = false;
    final touchesHistory =
        requested.contains(DataBackupCategory.imageHistory) ||
            requested.contains(DataBackupCategory.artistLibrary);
    Map<String, dynamic>? artistPayload;
    final incomingAssetSizes = <int>{};
    if (requested.contains(DataBackupCategory.imageHistory) &&
        historyPayload is Map) {
      for (final value in historyPayload['items'] as List? ?? const []) {
        _collectAssetSizesFromRecord(value, incomingAssetSizes);
      }
    }
    if (requested.contains(DataBackupCategory.artistLibrary)) {
      final rawArtist = _readJson(bundle, 'data/artist-library.json', const {});
      if (rawArtist is Map) {
        artistPayload = Map<String, dynamic>.from(rawArtist);
        final collections = artistPayload['collections'];
        if (collections is Map) {
          for (final key in _artistPreferenceKeys.keys) {
            for (final value in collections[key] as List? ?? const []) {
              if (value is Map && value['image'] is Map) {
                _collectAssetSizesFromRecord(value['image'], incomingAssetSizes);
              }
            }
          }
        }
      }
    }

    var existingHistory = <HistoryItem>[];
    String? corruptHistoryRawSnapshot;
    Map<String, List<HistoryItem>> historyHashes = {};
    Set<String> historyIds = {};
    if (touchesHistory && incomingAssetSizes.isNotEmpty) {
      try {
        existingHistory = await storage.getHistory();
      } on CorruptHistoryException catch (error) {
        if (error.partialForensicFailed ||
            !requested.contains(DataBackupCategory.imageHistory)) {
          rethrow;
        }
        // Bind overwrite authorization strictly to the EXACT raw payload
        // archived into the pre-import rescue ZIP above — never re-read from
        // disk later to fabricate fresh authorization if history mutated after rescue.
        corruptHistoryRawSnapshot =
            archivedCorruptRaw.isNotEmpty ? archivedCorruptRaw.last : null;
        if (corruptHistoryRawSnapshot == null ||
            corruptHistoryRawSnapshot.isEmpty) {
          throw StateError('损坏的历史记录未能匹配救援归档副本，已中止导入覆盖。');
        }
        historyWasCorrupt = true;
        existingHistory = <HistoryItem>[];
      }
      historyHashes = await _historyHashes(
        existingHistory,
        allowedByteLengths: incomingAssetSizes,
      );
      historyIds = existingHistory.map((item) => item.id).toSet();
    }

    if (requested.contains(DataBackupCategory.imageHistory) &&
        historyPayload is Map) {
      for (final value in historyPayload['items'] as List? ?? const []) {
        if (value is Map) {
          await _restoreHistoryItem(
            bundle,
            Map<String, dynamic>.from(value),
            addedHistory,
            groups,
            groupIds,
            historyHashes,
            historyIds,
            counters,
          );
        }
      }
    }

    if (requested.contains(DataBackupCategory.textHistory)) {
      final payload = _readJson(bundle, 'data/text-history.json', const {});
      if (payload is Map) {
        await _restoreTextHistory(
            bundle, Map<String, dynamic>.from(payload), counters);
      }
    }

    if (artistPayload != null) {
      await _restoreArtistLibrary(
        bundle,
        artistPayload,
        addedHistory,
        groups,
        groupIds,
        historyHashes,
        historyIds,
        counters,
      );
    }

    if (requested.contains(DataBackupCategory.referencePresets)) {
      final payload =
          _readJson(bundle, 'data/reference-presets.json', const {});
      if (payload is Map) {
        await _restoreReferencePresets(
            bundle, Map<String, dynamic>.from(payload), counters);
      }
    }

    if (requested.contains(DataBackupCategory.promptPresets)) {
      final payload = _readJson(bundle, 'data/prompt-presets.json', const {});
      if (payload is Map) {
        final presetMap = Map<String, dynamic>.from(payload);
        List<dynamic>? legacyNegatives;
        if (presetMap['negativePromptPresets'] is! List) {
          final legacyConfig = _readJson(bundle, 'data/configuration.json');
          if (legacyConfig is Map && legacyConfig['negativePromptPresets'] is List) {
            legacyNegatives = legacyConfig['negativePromptPresets'] as List;
          } else {
            final mobileConfig = _readJson(bundle, 'data/mobile-configuration.json');
            if (mobileConfig is Map &&
                mobileConfig['settings'] is Map &&
                (mobileConfig['settings'] as Map)['negativePromptPresets'] is List) {
              legacyNegatives =
                  (mobileConfig['settings'] as Map)['negativePromptPresets'] as List;
            }
          }
        }
        settings = await _restorePromptPresets(
          bundle,
          presetMap,
          settings,
          counters,
          legacyNegativePromptPresets: legacyNegatives,
        );
      }
      if (incomingTemplateLibrary != null && incomingTemplateBytes != null) {
        counters.imported += await incomingTemplateLibrary.restoreRaw(incomingTemplateBytes);
      }
    }

    if (requested.contains(DataBackupCategory.apiCredentials)) {
      final payload = _readJson(bundle, 'data/api-credentials.json');
      if (payload is! Map) {
        throw const FormatException('Backup has no valid API payload.');
      }
      final json = Map<String, dynamic>.from(payload);
      final api = json['settings'] is Map
          ? Map<String, dynamic>.from(json['settings'] as Map)
          : <String, dynamic>{};
      final merged = settings.toJson();
      for (final key in _apiSettingKeys) {
        if (key == "imageProvider" || key == "compatibleImage") continue;
        if (api.containsKey(key)) merged[key] = api[key];
      }
      settings = AppSettings.fromJson(merged);

      // Logged-out exports contain no credential, not a request to create or
      // clear an account. Nonempty tokens still use verify-before-save.
      final token = json['token'];
      if (accountRestore == null &&
          token is String &&
          token.trim().isNotEmpty) {
        await storage.setToken(token);
      }
      if (api['visionApiKey'] is String) {
        await storage.setVisionKey(api['visionApiKey'] as String);
      }
      if (api['convertApiKey'] is String) {
        await storage.setConvertKey(api['convertApiKey'] as String);
      }
      if (api['agentApiKey'] is String) {
        await storage.setAgentApiKey(api['agentApiKey'] as String);
      }
      if (api['tagServerApiKey'] is String) {
        await storage.setTagKey(api['tagServerApiKey'] as String);
      }
      if (api['baiduSecret'] is String) {
        await storage.setBaiduSecret(api['baiduSecret'] as String);
      }
      counters.imported += api.length + 1;
    }

    if (imageBackup != null) {
      // Retain the legacy endpoint and private key for export/rollback, but
      // never reactivate the retired independent generator from an old backup.
      await storage.restoreCompatibleImageBackup(
          settings, {...imageBackup, 'imageProvider': 'novelai'}, imageBefore);
    } else {
      await storage.setSettings(settings);
    }
    if (addedHistory.isNotEmpty) {
      // Atomically merge against latest history inside historyTransaction. Even
      // when history started corrupt, re-check inside the lock so a concurrent
      // recovery or generation is merged instead of overwritten.
      await storage.mergeOrRecoverHistory(
        addedHistory,
        nextId: _id,
        expectedCorruptRaw: historyWasCorrupt ? corruptHistoryRawSnapshot : null,
      );
    }

    if (requested.contains(DataBackupCategory.workspaceData)) {
      final mobile = _readJson(bundle, 'data/mobile-state.json');
      if (mobile is Map) {
        await _restoreWorkspace(Map<String, dynamic>.from(mobile), counters);
      }
      {
        // Restore both layers. A desktop round-trip can carry mobile-state
        // alongside newly added renderer projects; neither may be discarded.
        final renderer = _readJson(bundle, 'data/workspace.json', const {});
        if (renderer is Map) {
          await _restoreWorkspace(
              Map<String, dynamic>.from(renderer), counters);
        }
      }
    }

    if (requested.contains(DataBackupCategory.agentWorkspace)) {
      final payload = _readJson(bundle, 'data/agent-workspace.json');
      if (payload is Map) {
        final result = await _restoreAgentWorkspace(
          bundle,
          Map<String, dynamic>.from(payload),
        );
        counters
          ..imported += result.imported
          ..skipped += result.skipped
          ..renamed += result.renamed;
      }
    }

    if (accountRestore != null) await accountRestore();
    final batchResult=await batchPlan?.commit() ?? BatchRestoreResult.notIncluded;
    if(batchResult==BatchRestoreResult.kept) counters.skipped++;
    if(batchResult==BatchRestoreResult.restored || batchResult==BatchRestoreResult.replaced) counters.imported++;
    return DataBackupImportReport(
      batchProject: batchResult,
      imported: counters.imported,
      skipped: counters.skipped,
      renamed: counters.renamed,
      rescueBackupPath: rescue.path,
      retainedNativeArchives: portable.length,
    );
    } finally {try {await batchPlan?.release();} finally {await bundle.close();}}
  }

  Future<List<File>> _automaticFiles([Directory? root]) async {
    final directory = root ?? await backupDirectory();
    final files = <File>[];
    await for (final entity in directory.list()) {
      if (entity is File &&
          _basename(entity.path).startsWith('auto-') &&
          entity.path.endsWith('.naisbackup')) {
        files.add(entity);
      }
    }
    files.sort((left, right) =>
        right.lastModifiedSync().compareTo(left.lastModifiedSync()));
    return files;
  }

  Future<DataBackupStatus> status() async {
    final settings = await storage.getSettings();
    final directory = await backupDirectory(settings: settings);
    final files = await _automaticFiles(directory);
    final configured = settings.backupDir.trim();
    final usingFallbackDirectory = configured.isNotEmpty &&
        Directory(configured).absolute.path != directory.absolute.path;
    final latest = files.isEmpty ? null : files.first.lastModifiedSync();
    final due = latest == null ||
        DateTime.now().difference(latest).inMinutes >=
            settings.autoBackupIntervalHours * 60;
    var bytes = 0;
    for (final file in files) {
      try {
        bytes += await file.length();
      } catch (_) {}
    }
    return DataBackupStatus(
      directory: directory.path,
      usingFallbackDirectory: usingFallbackDirectory,
      count: files.length,
      totalBytes: bytes,
      latest: latest,
      due: due,
    );
  }

  Future<File?> runAutomaticBackup({bool force = false}) async {
    final settings = await storage.getSettings();
    if (!settings.autoBackupEnabled && !force) return null;
    final current = await status();
    if (!force && !current.due) return null;
    final file = await createBackup(
      DataBackupCategory.values.toSet(),
      includeAssets: settings.autoBackupIncludeImages,
      lowMemory: Platform.isAndroid || Platform.isIOS,
      prefix: 'auto',
      internal: true,
    );
    final files = await _automaticFiles();
    final keep = settings.autoBackupRetentionCount.clamp(1, 100).toInt();
    for (final obsolete in files.skip(keep)) {
      try {
        await obsolete.delete();
      } catch (_) {}
    }
    return file;
  }
}

extension<T> on Iterable<T> {
  T? get firstOrNull {
    final iterator = this.iterator;
    return iterator.moveNext() ? iterator.current : null;
  }

  T? get lastOrNull {
    if (isEmpty) return null;
    return last;
  }
}
