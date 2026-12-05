import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart' show compute;
import 'package:path/path.dart' as p;

import '../services/unified_storage.dart';
import 'batch_redraw_models.dart';

/// Only a digest and byte count cross the persistence boundary. Picker paths
/// may disappear, and paths supplied by a portable project are never trusted.
abstract final class BatchSources {
  static const maxCount = 300, maxImage = 32 << 20, maxTotal = 256 << 20;
  static const maxJson = (maxTotal * 4 ~/ 3) + (16 << 20);
  static final _digest = RegExp(r'^[0-9a-f]{64}$');

  static Future<Directory> root() async {
    final docs = await UnifiedStorage.documents();
    final parent = Directory(p.join(docs.path, 'imported-sources'));
    final dir = Directory(p.join(parent.path, 'batch-v1'));
    for (final component in [parent, dir]) {
      final type =
          await FileSystemEntity.type(component.path, followLinks: false);
      if (type != FileSystemEntityType.directory &&
          type != FileSystemEntityType.notFound) {
        throw StateError('批量原图目录不是普通目录');
      }
    }
    return dir;
  }

  static void checkBudget(int count, int size, int total) {
    if (count > maxCount || size <= 0 || size > maxImage || total > maxTotal) {
      throw const FormatException('批量原图超限：最多 300 张，单张 32 MiB，合计 256 MiB');
    }
  }

  // Called only by the importer with editing reserved and the current
  // manifest flushed. Never delete picker files or follow links.
  static Future<void> prune(BatchRedrawProject project) async {
    final dir = await root();
    if (!await dir.exists() ||
        project.items.any((item) => item.sourceId.isEmpty)) return;
    final live = project.items.map((item) => item.sourceId).toSet();
    await for (final entry in dir.list(followLinks: false)) {
      final name = p.basename(entry.path);
      if (entry is File && _digest.hasMatch(name) && !live.contains(name)) {
        await entry.delete();
      }
    }
  }

  static int inlineSize(String value) {
    if (value.length > ((maxImage + 2) ~/ 3) * 4) {
      throw const FormatException('批量原图过大');
    }
    return value.length * 3 ~/ 4 -
        (value.endsWith('==')
            ? 2
            : value.endsWith('=')
                ? 1
                : 0);
  }

  static File resolve(Directory dir, String id) {
    if (id.length != 64 || !_digest.hasMatch(id)) {
      throw const FormatException('批量原图标识无效');
    }
    return File(p.join(dir.path, id));
  }

  static Future<void> bind(BatchRedrawItem item, Directory dir) async {
    final f = resolve(dir, item.sourceId);
    if (await FileSystemEntity.type(f.path, followLinks: false) !=
            FileSystemEntityType.file ||
        await f.length() != item.sourceSize) throw StateError('批量原图缺失或长度不符');
    item.sourcePath = f.path;
  }

  static Future<void> put(
      BatchRedrawItem item, Uint8List bytes, Directory dir) async {
    checkBudget(1, bytes.length, bytes.length);
    final id = sha256.convert(bytes).toString(), file = resolve(dir, id);
    await dir.create(recursive: true);
    if (await FileSystemEntity.type(file.path, followLinks: false) ==
        FileSystemEntityType.notFound) {
      // Write and verify a private temporary file first. Interrupted migration
      // cannot turn a partial blob into a committed source.
      final stage = await dir.createTemp('.ingest-');
      try {
        final tmp = File(p.join(stage.path, 'source'));
        await tmp.writeAsBytes(bytes, flush: true);
        if ((await sha256.bind(tmp.openRead()).first).toString() != id) {
          throw StateError('原图回读失败');
        }
        await tmp.rename(file.path);
      } finally {
        await stage.delete(recursive: true);
      }
    } else if (await FileSystemEntity.type(file.path, followLinks: false) !=
            FileSystemEntityType.file ||
        await file.length() != bytes.length ||
        (await sha256.bind(file.openRead()).first).toString() != id) {
      throw StateError('批量原图校验失败，原项目未替换');
    }
    item
      ..sourceId = id
      ..sourceSize = bytes.length
      ..sourcePath = file.path
      ..base64 = '';
  }

  static Future<void> materialize(BatchRedrawProject project) async {
    if (project.items.isEmpty) return;
    var total = 0;
    for (final item in project.items) {
      final size =
          item.base64.isEmpty ? item.sourceSize : inlineSize(item.base64);
      total += size;
      checkBudget(project.items.length, size, total);
    }
    final dir = await root();
    for (final item in project.items) {
      if (item.base64.isNotEmpty) {
        await put(item, base64Decode(item.base64), dir);
      } else {
        await bind(item, dir);
      }
    }
  }

  static Future<Uint8List> read(String id, String inline) async =>
      _read(id.isEmpty ? Directory('.') : await root(), id, inline);

  static Future<Uint8List> readBoundedFile(File file, int limit) async {
    final handle = await file.open();
    try {
      final size = await handle.length();
      if (size <= 0 || size > limit) throw const FormatException('文件大小超限');
      final bytes = await handle.read(size);
      if (bytes.length != size || await handle.length() != size) {
        throw StateError('文件在读取中已变化');
      }
      return bytes;
    } finally {
      await handle.close();
    }
  }

  static Future<Uint8List> _read(
      Directory dir, String id, String inline) async {
    if (id.isEmpty) {
      checkBudget(1, inlineSize(inline), 0);
      return base64Decode(inline);
    }
    // Resolve from the active root rather than any caller-supplied path.
    final file = resolve(dir, id);
    if (await FileSystemEntity.type(file.path, followLinks: false) !=
        FileSystemEntityType.file) throw StateError('批量原图不存在');
    final bytes = await readBoundedFile(file, maxImage);
    if (sha256.convert(bytes).toString() != id) throw StateError('批量原图校验失败');
    return bytes;
  }

  /// Keep the historical, self-contained project.batch.json format, but emit
  /// one item at a time rather than materializing all portable images at once.
  static Future<void> writePortable(
      File output, BatchRedrawProject project) async {
    final data = project.toJson();
    final dir = await root();
    await compute(_writePortable, (output.path, dir.path, data));
  }

  static Future<void> _writePortable(
      (String, String, Map<String, dynamic>) args) async {
    final (filename, rootPath, data) = args;
    final rows = data.remove('items') as List;
    final sink = File(filename).openWrite();
    var total = 0, written = 0;
    void emit(String value) {
      final bytes = utf8.encode(value);
      if ((written += bytes.length) > maxJson) throw StateError('工程文件过大');
      sink.add(bytes);
    }

    try {
      final header = jsonEncode(data);
      emit('${header.substring(0, header.length - 1)},"items":[');
      for (var i = 0; i < rows.length; i++) {
        final row = rows[i] as Map<String, dynamic>;
        final id = row.remove('sourceId') as String? ?? '';
        final size = row.remove('sourceSize') as int? ??
            inlineSize(row['base64'] as String);
        total += size;
        checkBudget(rows.length, size, total);
        final bytes = await _read(
            Directory(rootPath), id, row.remove('base64') as String? ?? '');
        final fields = jsonEncode(row);
        emit(
            '${i == 0 ? '' : ','}${fields.substring(0, fields.length - 1)},"base64":"');
        // A multiple of three avoids padding except in the last chunk.
        const chunk = 48 * 1024;
        for (var pos = 0; pos < bytes.length; pos += chunk) {
          emit(base64Encode(Uint8List.sublistView(
              bytes, pos, (pos + chunk).clamp(0, bytes.length))));
          await sink.flush();
        }
        emit('"}');
      }
      emit(']}');
      await sink.flush();
    } finally {
      await sink.close();
    }
  }
}
