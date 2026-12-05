import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:crypto/crypto.dart';
import 'package:image/image.dart' as img;
import '../models/nai_models.dart';
import 'batch_sources.dart';
import 'batch_redraw_models.dart';

enum BatchRestorePolicy { keep, replace }

enum BatchRestoreResult { notIncluded, kept, restored, replaced }

/// A mounted editor must drain debounced/in-flight writes before the rescue
/// snapshot and stay reserved until the verified manifest has been published.
abstract interface class BatchRestoreEditor {
  bool get pendingBatchEdits;
  Future<void> reserveBatchRestore();
  void finishBatchRestore(BatchRedrawProject? installed);
}

class BatchRestorePlan {
  final Future<BatchRestoreResult> Function() _commit;
  final Future<void> Function() _release;
  bool _used = false;
  BatchRestorePlan(this._commit, this._release);

  Future<BatchRestoreResult> commit() async {
    if (_used) throw StateError('恢复检查已结束');
    _used = true;
    return _commit();
  }

  Future<void> release() {
    _used = true;
    return _release();
  }
}

/// Build immutable originals away from the live project. Only the manifest
/// switch makes the replacement visible. Never infer a source from a path in
/// the backup, and verify legacy (checksum-less) images by decoding them.
class StagedBatchRestore {
  final Directory stage;
  final BatchRedrawProject project;
  final String manifest;
  StagedBatchRestore(this.stage, this.project, this.manifest);

  /// A backup authenticates originals, never local result paths or history IDs.
  /// Clean the same map used for both the live editor and the persisted manifest.
  static void stripUntrustedOutputs(Map<String, dynamic> manifest) {
    final rows = manifest['items'];
    if (rows is! List) throw const FormatException('批量工程备份结构无效');
    manifest.remove('historyGroupId');
    for (final row in rows) {
      if (row is! Map) throw const FormatException('批量工程备份结构无效');
      row
        ..remove('sourcePath')
        ..remove('outputPath')
        ..remove('historyItemId')
        ..remove('candidates')
        ..remove('selectedCandidateId');
      if (row['status'] == 'done' || row['status'] == 'generating') {
        row['status'] = 'pending';
      }
    }
  }

  static Future<StagedBatchRestore> prepare(String raw, Directory stage) async {
    if (raw.length > BatchSources.maxJson) {
      throw const FormatException('批量工程备份过大');
    }
    final data = jsonDecode(raw);
    if (data is! Map<String, dynamic> ||
        data['items'] is! List ||
        (data['schemaVersion'] != null &&
            ![1, 2].contains(data['schemaVersion']))) {
      throw const FormatException('批量工程备份结构无效，原工程未替换');
    }
    final rows = data['items'] as List;
    if (rows.length > BatchSources.maxCount) {
      throw const FormatException('批量原图过多');
    }
    stripUntrustedOutputs(data);
    var total = 0;
    for (final row in rows) {
      if (row is! Map || row['base64'] is! String || row['sourceId'] != null) {
        throw const FormatException('备份中的批量原图不完整');
      }
      final n = BatchSources.inlineSize(row['base64'] as String);
      BatchSources.checkBudget(rows.length, n, total += n);
    }
    final project =
        BatchRedrawProject.fromJson(data, GenerateParams());
    if (project.items.length != rows.length) {
      throw const FormatException('批量工程缺少原图');
    }
    for (var i = 0; i < rows.length; i++) {
      final row = rows[i] as Map,
          item = project.items[i],
          bytes = base64Decode(item.base64);
      if ((row.containsKey('sourceSha256') &&
              row['sourceSha256'] != sha256.convert(bytes).toString()) ||
          (row.containsKey('sourceSize') &&
              row['sourceSize'] != bytes.length)) {
        throw const FormatException('批量原图校验失败');
      }
      _validateImage(bytes);
      await BatchSources.put(item, bytes, stage);
      row
        ..remove('base64')
        ..remove('sourceSha256')
        ..['sourceId'] = item.sourceId
        ..['sourceSize'] = item.sourceSize;
    }
    return StagedBatchRestore(stage, project, jsonEncode(data));
  }

  static void _validateImage(Uint8List bytes) {
    final decoder = img.findDecoderForData(bytes);
    final info = decoder?.startDecode(bytes);
    if (info == null ||
        info.width <= 0 ||
        info.height <= 0 ||
        info.width * info.height > 40000000 ||
        decoder!.decodeFrame(0) == null) {
      throw const FormatException('批量原图无法解码，原工程未替换');
    }
  }

  Future<void> installBlobs(Directory root) async {
    for (final item in project.items) {
      final file = BatchSources.resolve(root, item.sourceId);
      if (await FileSystemEntity.type(file.path, followLinks: false) ==
          FileSystemEntityType.notFound) {
        // stage and root share a filesystem; put() already verified its bytes.
        await BatchSources.resolve(stage, item.sourceId).rename(file.path);
      }
      await BatchSources.bind(item, root);
      if ((await sha256.bind(file.openRead()).first).toString() !=
          item.sourceId) {
        throw const FormatException('批量原图回读校验失败，原工程未替换');
      }
    }
  }
}
