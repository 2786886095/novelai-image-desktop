import '../images/image_file_access.dart';
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:path/path.dart' as p;

import '../models/nai_models.dart';
import 'ios_output_folder.dart';
import 'unified_storage.dart';
import 'favorite_view.dart';
export 'favorite_view.dart' show FavoriteView;

const localFavoritesKey = 'local_favorites_v1';

class LocalFavorite {
  final String id, sourceId, prefix, name, extension, fileName, sha256;
  final int bytes;
  final String? savedAt, generatedAt, generatedAtSource;
  const LocalFavorite(
      {required this.id,
      required this.sourceId,
      required this.prefix,
      required this.name,
      required this.extension,
      required this.fileName,
      required this.sha256,
      required this.bytes,
      this.savedAt, this.generatedAt, this.generatedAtSource});

  factory LocalFavorite.fromJson(Map<String, dynamic> raw) {
    String field(String key) => raw[key] is String ? raw[key] as String : '';
    final item = LocalFavorite(
        id: field('id'),
        sourceId: field('sourceId'),
        prefix: field('prefix'),
        name: field('name'),
        extension: field('extension'),
        fileName: field('fileName'),
        sha256: field('sha256'),
        bytes: raw['bytes'] is int ? raw['bytes'] as int : -1,
        savedAt: favoriteSortTimestamp(raw['savedAt'])==null?null:raw['savedAt'] as String,
        generatedAt: raw['generatedAtSource']=='local-completion'&&favoriteSortTimestamp(raw['generatedAt'])!=null?raw['generatedAt'] as String:null,
        generatedAtSource: raw['generatedAtSource']=='local-completion'&&favoriteSortTimestamp(raw['generatedAt'])!=null?'local-completion':null);
    if (item.id.isEmpty ||
        item.sourceId.isEmpty ||
        !RegExp(r'^\d{8}_\d+x\d+_\d{2,}$').hasMatch(item.prefix) ||
        !{'.png', '.jpg', '.jpeg', '.webp'}.contains(item.extension) ||
        item.name.length > 100 ||
        RegExp(r'[/\\:*?"<>|\r\n]').hasMatch(item.name) ||
        !RegExp(r'^[a-f0-9]{64}$').hasMatch(item.sha256) ||
        item.bytes < 0 ||
        item.fileName !=
            '${item.prefix}${item.name.isEmpty ? '' : '_${item.name}'}${item.extension}' ||
        p.basename(item.fileName) != item.fileName) {
      throw const FormatException('Invalid local favorite index');
    }
    return item;
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'sourceId': sourceId,
        'prefix': prefix,
        'name': name,
        'extension': extension,
        'fileName': fileName,
        'sha256': sha256,
        'bytes': bytes,
        if(savedAt!=null)'savedAt': savedAt,
        if(generatedAt!=null&&generatedAtSource=='local-completion')...{
          'generatedAt':generatedAt,'generatedAtSource':generatedAtSource},
      };
  LocalFavorite renamed(String suffix) => LocalFavorite(
      id: id,
      sourceId: sourceId,
      prefix: prefix,
      name: suffix,
      extension: extension,
      fileName: '$prefix${suffix.isEmpty ? '' : '_$suffix'}$extension',
      sha256: sha256,
      bytes: bytes, savedAt: savedAt, generatedAt: generatedAt, generatedAtSource: generatedAtSource);
}

class LocalFavoriteLibrary {
  final String directory;
  final List<LocalFavorite> items;
  final FavoriteView view;
  const LocalFavoriteLibrary(this.directory, this.items,{this.view=const FavoriteView()});
}

/// Copies the original encoded image, never a thumbnail or re-encoded bitmap.
/// The index uses UnifiedPreferences so Android storage migration and backup
/// carry it with the other user data; default images live under images/.
class MobileLocalFavorites extends ChangeNotifier {
  static final instance = MobileLocalFavorites();
  final Directory? rootOverride;
  Future<void> _tail = Future.value();
  MobileLocalFavorites({this.rootOverride});

  Future<T> _serial<T>(Future<T> Function() operation) {
    final task = _tail.then((_) => operation());
    _tail = task.then<void>((_) {}, onError: (Object _) {});
    return task;
  }

  Future<Directory> _root() => rootOverride == null
      ? UnifiedStorage.documents()
      : Future.value(rootOverride!);
  Future<Directory> _defaultDirectory() async =>
      Directory(p.join((await _root()).path, 'images', 'favorites'));

  static final _iosContainerDocsRe = RegExp(
      r'^(/private)?/var/mobile/Containers/Data/Application/[^/]+/Documents(/.*)?$');

  static String _stripPrivateVar(String path) =>
      path.startsWith('/private/var/') ? path.substring('/private'.length) : path;

  Future<String> _canonicalDirectoryPath(String directory) async {
    try {
      final dir = Directory(directory);
      if (await dir.exists()) {
        return p.normalize(await dir.resolveSymbolicLinks());
      }
    } catch (_) {}
    return p.normalize(directory);
  }

  Future<bool> isDefaultDirectory(String directory) async {
    final defaultDir = await _defaultDirectory();
    if (p.normalize(directory) == p.normalize(defaultDir.path)) return true;
    if (_stripPrivateVar(p.normalize(directory)) ==
        _stripPrivateVar(p.normalize(defaultDir.path))) {
      return true;
    }
    final resolvedA = await _canonicalDirectoryPath(directory);
    final resolvedB = await _canonicalDirectoryPath(defaultDir.path);
    return resolvedA == resolvedB ||
        (Platform.isIOS && resolvedA.toLowerCase() == resolvedB.toLowerCase());
  }

  /// Remaps stale iOS container UUID paths (after reinstall/update/backup) and
  /// foreign-device paths (when no local copies exist yet) back to the current
  /// app-owned Documents directory so iOS OutputFolderBridge never rejects them.
  Future<String> _resolveStoredDirectory(
      String custom, Directory defaultDirectory, bool hasItems) async {
    if (custom.isEmpty) return defaultDirectory.path;
    final currentDocs = await _root();
    final containerMatch = _iosContainerDocsRe.firstMatch(custom);
    if (containerMatch != null) {
      final currentDocsNorm = _stripPrivateVar(p.normalize(currentDocs.path));
      final customNorm = _stripPrivateVar(p.normalize(custom));
      if (!customNorm.startsWith('$currentDocsNorm/') &&
          customNorm != currentDocsNorm) {
        final suffix = containerMatch.group(2) ?? '';
        final remapped = suffix.isEmpty
            ? defaultDirectory.path
            : p.normalize('${currentDocs.path}$suffix');
        return remapped;
      }
    }
    if (Platform.isIOS && !hasItems) {
      if (await isDefaultDirectory(custom)) return defaultDirectory.path;
      final currentDocsNorm = _stripPrivateVar(p.normalize(currentDocs.path));
      final customNorm = _stripPrivateVar(p.normalize(custom));
      final insideApp = customNorm == currentDocsNorm ||
          customNorm.startsWith('$currentDocsNorm/');
      if (!insideApp) {
        try {
          final grants = await IosOutputFolder.status();
          final hasActiveGrant = grants.any((row) {
            if (row['available'] != true || row['path'] is! String) return false;
            final root = _stripPrivateVar(p.normalize(row['path'] as String));
            return customNorm == root || customNorm.startsWith('$root/');
          });
          if (!hasActiveGrant) return defaultDirectory.path;
        } catch (_) {
          // Non-native test host or unavailable bridge: fall back safely when empty.
          if (custom.startsWith('/storage/') ||
              RegExp(r'^[A-Za-z]:[/\\]').hasMatch(custom)) {
            return defaultDirectory.path;
          }
        }
      }
    } else if (!hasItems &&
        (RegExp(r'^[A-Za-z]:[/\\]').hasMatch(custom) ||
            (!Platform.isAndroid && custom.startsWith('/storage/')))) {
      return defaultDirectory.path;
    }
    return Platform.isIOS ? _stripPrivateVar(custom) : custom;
  }

  Future<LocalFavoriteLibrary> _read() async {
    final prefs = await UnifiedStorage.preferences();
    final raw = prefs.getString(localFavoritesKey);
    final defaultDirectory = await _defaultDirectory();
    if (raw == null) {
      return LocalFavoriteLibrary(defaultDirectory.path, const []);
    }
    final value = jsonDecode(raw);
    if (value is! Map ||
        value['version'] != 1 ||
        value['directory'] is! String ||
        value['items'] is! List) {
      throw const FormatException('Invalid local favorite index');
    }
    final custom = value['directory'] as String;
    final items = (value['items'] as List)
        .map((entry) =>
            LocalFavorite.fromJson(Map<String, dynamic>.from(entry as Map)))
        .toList();
    if (items.map((e) => e.id).toSet().length != items.length ||
        items.map((e) => e.fileName).toSet().length != items.length) {
      throw const FormatException('Duplicate local favorite');
    }
    if (custom.isNotEmpty && !p.isAbsolute(custom)) {
      if (items.isEmpty) {
        return LocalFavoriteLibrary(defaultDirectory.path, items,
            view: FavoriteView.fromJson(value['view']));
      }
      throw const FormatException('Invalid local favorite directory');
    }
    final resolvedDirectory =
        await _resolveStoredDirectory(custom, defaultDirectory, items.isNotEmpty);
    return LocalFavoriteLibrary(
        resolvedDirectory, items, view: FavoriteView.fromJson(value['view']));
  }

  Future<void> _write(LocalFavoriteLibrary data) async {
    final custom = await isDefaultDirectory(data.directory)
        ? ''
        : data.directory;
    final prefs = await UnifiedStorage.preferences();
    if (!await prefs.setString(
        localFavoritesKey,
        jsonEncode({
          'version': 1,
          'directory': custom,
          'items': data.items.map((e) => e.toJson()).toList(),
          'view':data.view.toJson(),
        }))) throw const FileSystemException('Failed to save local favorites');
    notifyListeners();
  }

  Future<void> resetDirectory() async {
    final defaultDir = await _defaultDirectory();
    await setDirectory(defaultDir.path);
  }

  Future<String> _safeDirectory(String directory) async {
    if (!p.isAbsolute(directory)) {
      throw const FormatException('Directory must be absolute');
    }
    await Directory(directory).create(recursive: true);
    final type = await FileSystemEntity.type(directory, followLinks: false);
    if (type != FileSystemEntityType.directory) {
      throw FileSystemException(
          'Linked favorites directory is not allowed', directory);
    }
    final resolved = await Directory(directory).resolveSymbolicLinks();
    return Platform.isIOS ? _stripPrivateVar(resolved) : resolved;
  }

  Future<LocalFavoriteLibrary> list() => _serial(_read);
  Future<LocalFavoriteLibrary> listSorted({String? sortBy,String? sortDirection})=>_serial(() async {
    final data=await _read();final view=data.view.copyWith(sortBy:sortBy,sortDirection:sortDirection);
    return LocalFavoriteLibrary(data.directory,sortLocalFavoriteItems(data.items,view),view:view);
  });
  Future<void> saveView({String? sortBy,String? sortDirection,String? layout,int? pageSize})=>_serial(() async {
    final data=await _read();
    await _write(LocalFavoriteLibrary(data.directory,data.items,
      view:data.view.copyWith(sortBy:sortBy,sortDirection:sortDirection,layout:layout,pageSize:pageSize)));
  });

  Future<LocalFavorite> add(HistoryItem history) => _serial(() async {
        final source = File(history.filePath);
        if (!Platform.isIOS && await FileSystemEntity.type(source.path, followLinks: false) !=
            FileSystemEntityType.file) {
          throw FileSystemException('Original image unavailable', source.path);
        }
        final extension = p.extension(source.path).toLowerCase();
        if (!{'.png', '.jpg', '.jpeg', '.webp'}.contains(extension)) {
          throw const FormatException('Unsupported original image format');
        }
        if (history.width <= 0 || history.height <= 0) {
          throw const FormatException('Image resolution missing');
        }
        final data = await _read();
        final directory = await _safeDirectory(data.directory);
        final bytes = await ImageFiles.read(source.path);
        final hash = sha256.convert(bytes).toString();
        for (final saved in data.items) {
          if (saved.sourceId == history.id && saved.sha256 == hash) {
            return saved;
          }
        }
        final date = history.date.replaceAll(RegExp(r'[^0-9]'), '');
        if (date.length != 8) throw const FormatException('Invalid image date');
        final base = '${date}_${history.width}x${history.height}';
        var sequence = 1;
        late String prefix;
        late File destination;
        while (true) {
          prefix = '${base}_${sequence.toString().padLeft(2, '0')}';
          destination = File(p.join(directory, '$prefix$extension'));
          if (!data.items.any((e) => e.prefix == prefix) &&
              !await destination.exists()) {
            try {
              await destination.create(exclusive: true);
              break;
            } on FileSystemException {
              // Another writer claimed this name.
            }
          }
          sequence++;
        }
        try {
          await destination.writeAsBytes(bytes, flush: true);
          final copied = await ImageFiles.read(destination.path);
          if (sha256.convert(copied).toString() != hash) {
            throw const FileSystemException(
                'Favorite copy integrity check failed');
          }
          final favorite = LocalFavorite(
              id: '${DateTime.now().microsecondsSinceEpoch}-$sequence',
              sourceId: history.id,
              prefix: prefix,
              name: '',
              extension: extension,
              fileName: '$prefix$extension',
              sha256: hash,
              bytes: bytes.length,
              savedAt: DateTime.fromMillisecondsSinceEpoch(DateTime.now().millisecondsSinceEpoch,isUtc:true).toIso8601String(),
              generatedAt: history.params['_langbaiLocalGenerationCompletedSource']=='local-completion' &&
                  favoriteSortTimestamp(history.params['_langbaiLocalGenerationCompletedAt'])!=null
                ? history.params['_langbaiLocalGenerationCompletedAt'] as String:null,
              generatedAtSource: history.params['_langbaiLocalGenerationCompletedSource']=='local-completion' &&
                  favoriteSortTimestamp(history.params['_langbaiLocalGenerationCompletedAt'])!=null
                ? 'local-completion':null);
          await _write(
              LocalFavoriteLibrary(directory, [...data.items, favorite],view:data.view));
          return favorite;
        } catch (_) {
          await destination.delete().catchError((Object _) => destination);
          rethrow;
        }
      });

  Future<LocalFavorite> rename(String id, String suffix) => _serial(() async {
        final name = suffix.trim();
        if (name.length > 100 || RegExp(r'[/\\:*?"<>|\r\n]').hasMatch(name)) {
          throw const FormatException('Invalid favorite name');
        }
        final data = await _read();
        final index = data.items.indexWhere((e) => e.id == id);
        if (index < 0) throw StateError('Favorite not found');
        final old = data.items[index], next = old.renamed(name);
        if (next.fileName == old.fileName) return old;
        final directory = await _safeDirectory(data.directory);
        final source = File(p.join(directory, old.fileName));
        final target = File(p.join(directory, next.fileName));
        if (await target.exists()) {
          throw const FileSystemException('Favorite name already exists');
        }
        if (!Platform.isIOS && await FileSystemEntity.type(source.path, followLinks: false) !=
            FileSystemEntityType.file) {
          throw FileSystemException('Favorite image unavailable', source.path);
        }
        final bytes = await ImageFiles.read(source.path);
        if (sha256.convert(bytes).toString() != old.sha256) {
          throw const FileSystemException('Favorite image changed on disk');
        }
        await target.create(exclusive: true);
        try {
          await target.writeAsBytes(bytes, flush: true);
          final items = [...data.items]..[index] = next;
          await _write(LocalFavoriteLibrary(directory, items,view:data.view));
        } catch (_) {
          await target.delete().catchError((Object _) => target);
          rethrow;
        }
        // The index now points at the verified new copy. Failure to clean up the
        // old copy must not roll back the committed index or delete its target.
        await source.delete().catchError((Object _) => source);
        return next;
      });

  Future<void> remove(String id) => _serial(() async {
        final data = await _read();
        if (!data.items.any((e) => e.id == id)) {
          throw StateError('Favorite not found');
        }
        await _write(LocalFavoriteLibrary(
            data.directory, data.items.where((e) => e.id != id).toList(),view:data.view));
        // Removing a bookmark never deletes the original or the copied image.
      });

  Future<void> setDirectory(String next) => _serial(() async {
        final data = await _read();
        final destination = await _safeDirectory(next);
        if (data.items.isEmpty) {
          if (await _canonicalDirectoryPath(data.directory) ==
              await _canonicalDirectoryPath(destination)) {
            await _write(LocalFavoriteLibrary(destination, data.items, view: data.view));
            return;
          }
          await _write(LocalFavoriteLibrary(destination, data.items, view: data.view));
          return;
        }
        final source = await _safeDirectory(data.directory);
        if (p.normalize(source) == p.normalize(destination)) return;
        final copied = <File>[];
        try {
          for (final item in data.items) {
            final old = File(p.join(source, item.fileName));
            final target = File(p.join(destination, item.fileName));
            if ((!Platform.isIOS &&
                    await FileSystemEntity.type(old.path, followLinks: false) !=
                        FileSystemEntityType.file) ||
                await target.exists()) {
              throw FileSystemException(
                  'Missing or conflicting favorite image', target.path);
            }
            final bytes = await ImageFiles.read(old.path);
            if (sha256.convert(bytes).toString() != item.sha256) {
              throw FileSystemException(
                  'Favorite image changed on disk', old.path);
            }
            await target.create(exclusive: true);
            copied.add(target);
            await target.writeAsBytes(bytes, flush: true);
          }
          await _write(LocalFavoriteLibrary(destination, data.items,view:data.view));
        } catch (_) {
          for (final file in copied) {
            await file.delete().catchError((Object _) => file);
          }
          rethrow;
        }
      });

  Future<File> file(LocalFavorite item) async {
    final data = await _read();
    if (!data.items.any((e) => e.id == item.id)) {
      throw StateError('Favorite not found');
    }
    return File(p.join(data.directory, item.fileName));
  }
}

List<LocalFavorite> sortLocalFavoriteItems(Iterable<LocalFavorite> items,FavoriteView view)=>
  sortFavoriteRecords(items,view,savedAt:(e)=>e.savedAt,
    generatedAt:(e)=>e.generatedAtSource=='local-completion'?e.generatedAt:null,
    id:(e)=>e.id,fileName:(e)=>e.fileName);
