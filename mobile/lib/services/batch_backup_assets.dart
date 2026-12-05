import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:archive/archive.dart';
import 'package:crypto/crypto.dart';
import 'package:image/image.dart' as img;
import '../batch/batch_backup_restore.dart';
import '../batch/batch_redraw_models.dart';
import '../batch/batch_sources.dart';
import '../models/nai_models.dart';
import 'bounded_backup_archive.dart';

/// Mandatory project inputs, independent of optional history/gallery images.
/// The archive marker never reaches live preferences. Only digest-derived
/// names from a private staging directory are used as filesystem paths.
abstract final class BatchBackupAssets {
  static const key = 'batch_redraw_project_v1';
  static const marker = 'batchSourceArchiveVersion';
  static String entry(String digest) => 'assets/$digest.batch';

  static Never _invalid() => throw const FormatException('批量备份原图或清单无效，原工程未替换');
  static bool _digest(dynamic s) =>
      s is String && s.length == 64 && RegExp(r'^[a-f0-9]{64}$').hasMatch(s);
  static bool isAssetManifest(String raw) {
    final value = jsonDecode(raw);
    return value is Map && value.containsKey(marker);
  }

  static List _rows(Map data) {
    if ((data['schemaVersion'] != null &&
            ![1, 2].contains(data['schemaVersion'])) ||
        data['items'] is! List ||
        (data['items'] as List).length > BatchSources.maxCount) _invalid();
    return data['items'] as List;
  }

  static void validateImage(Uint8List bytes) {
    final decoder = img.findDecoderForData(bytes);
    final info = decoder?.startDecode(bytes);
    if (info == null ||
        info.width <= 0 ||
        info.height <= 0 ||
        info.width * info.height > 40000000 ||
        decoder!.decodeFrame(0) == null) _invalid();
  }

  /// Worker: stage verified bytes once per digest. The writer only receives
  /// the small manifest and lengths, never a list of original image bytes.
  static Future<(String, Map<String, int>)> export(
      (String, String, String) args) async {
    final (raw, root, stage) = args;
    if (raw.length > BatchSources.maxJson) _invalid();
    final data = jsonDecode(raw);
    if (data is! Map || data.containsKey(marker)) _invalid();
    if (!data.containsKey('items')) {
      return (raw, <String, int>{}); // opaque legacy metadata
    }
    final rows = _rows(data);
    final sizes = <String, int>{};
    var total = 0;
    for (final row in rows) {
      if (row is! Map || row.containsKey('sourceAsset')) _invalid();
      final id = row['sourceId'], inline = row['base64'];
      final int size;
      if (id != null) {
        if (!_digest(id) || inline != null || row['sourceSize'] is! int) {
          _invalid();
        }
        size = row['sourceSize'] as int;
      } else {
        if (inline is! String) _invalid();
        size = BatchSources.inlineSize(inline);
      }
      BatchSources.checkBudget(rows.length, size, total += size);
      String digest;
      if (id != null && sizes.containsKey(id)) {
        digest = id as String;
      } else {
        final Uint8List bytes;
        if (id == null) {
          bytes = base64Decode(inline as String);
        } else {
          final f = BatchSources.resolve(Directory(root), id as String);
          if (await FileSystemEntity.type(f.path, followLinks: false) !=
                  FileSystemEntityType.file ||
              await f.length() != size) _invalid();
          bytes = await BatchSources.readBoundedFile(f, size);
        }
        digest = sha256.convert(bytes).toString();
        if (bytes.length != size || (id != null && id != digest)) _invalid();
        if (!sizes.containsKey(digest)) {
          validateImage(bytes);
          await BatchSources.resolve(Directory(stage), digest)
              .writeAsBytes(bytes, flush: true);
          sizes[digest] = size;
        }
      }
      if (sizes[digest] != size ||
          (row.containsKey('sourceSize') && row['sourceSize'] != size) ||
          (row.containsKey('sourceSha256') && row['sourceSha256'] != digest)) {
        _invalid();
      }
      row
        ..remove('sourceId')
        ..remove('base64')
        ..remove('sourceSize')
        ..remove('sourceSha256')
        ..['sourceAsset'] = {
          'asset': entry(digest),
          'sha256': digest,
          'bytes': size
        };
    }
    data[marker] = 1;
    return (jsonEncode(data), sizes);
  }

  /// Reject dangling/ambiguous references and over-budget logical projects
  /// from ZIP directory metadata, before inflating any original.
  static Map<String, int> references(Map data, Archive archive) {
    if (data[marker] is! int || data[marker] != 1) _invalid();
    final rows = _rows(data), refs = <String, int>{};
    var total = 0;
    for (final row in rows) {
      if (row is! Map ||
          ['base64', 'sourceId', 'sourceSize', 'sourceSha256']
              .any(row.containsKey)) _invalid();
      final ref = row['sourceAsset'];
      if (ref is! Map ||
          !_digest(ref['sha256']) ||
          ref['asset'] != entry(ref['sha256'] as String) ||
          ref['bytes'] is! int) _invalid();
      final size = ref['bytes'] as int, name = ref['asset'] as String;
      BatchSources.checkBudget(rows.length, size, total += size);
      final file = archive.findFile(name);
      if (file == null || !file.isFile || file.size != size) _invalid();
      refs[name] = size;
    }
    return refs;
  }

  /// Called only on the already validated, private snapshot. Re-read and
  /// verify the exact bytes that will be installed by the existing CAS plan.
  static Future<StagedBatchRestore> stage((String, String, String) job) async {
    final (raw, path, dir) = job;
    final backing = await BoundedBackupArchive.open(path);
    try {
      final data = jsonDecode(raw) as Map<String, dynamic>;
      final refs = references(data, backing.archive);
      for (final name in refs.keys) {
        final bytes = readBoundedBackupEntry(backing.archive.findFile(name)!);
        final digest = sha256.convert(bytes).toString();
        if (entry(digest) != name) _invalid();
        validateImage(bytes);
        await BatchSources.resolve(Directory(dir), digest)
            .writeAsBytes(bytes, flush: true);
      }
      data.remove(marker);
      StagedBatchRestore.stripUntrustedOutputs(data);
      final project =
          BatchRedrawProject.fromJson({...data, 'items': []}, GenerateParams());
      for (final row in data['items']) {
        final ref = row.remove('sourceAsset');
        row['sourceId'] = ref['sha256'];
        row['sourceSize'] = ref['bytes'];
        // Do not trust outputs merely to recover a sourceId. Attach only the
        // digest and size independently verified against the staged bytes.
        final item = BatchRedrawItem.fromJson(row, project.globalParams)
          ..sourceId = ref['sha256'] as String
          ..sourceSize = ref['bytes'] as int;
        project.items.add(item);
      }
      // Preserve all unrelated, including unknown, fields in the raw record.
      return StagedBatchRestore(Directory(dir), project, jsonEncode(data));
    } finally {
      backing.close();
    }
  }
}
