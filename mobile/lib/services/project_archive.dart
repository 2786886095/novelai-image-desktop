import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:archive/archive_io.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:image/image.dart' as img;
import 'package:path/path.dart' as p;

import '../images/image_file_access.dart';

typedef ArchiveImage = ({
  String stem,
  String source,
  Map<String, dynamic> mapping
});

/// Shared batch/comic exporter. Caller owns the private staging directory.
abstract final class ProjectArchive {
  static const maxImage = 32 << 20, maxTotal = 256 << 20, maxEntries = 300;
  static const maxText = 16 << 20;

  static Future<String> build(Directory stage, List<ArchiveImage> images,
      Map<String, String> texts, Map<String, String> files,
      {bool imageMap = false, required void Function() check}) async {
    if (images.length > maxEntries) throw StateError('导出图片过多');
    final sources = <ArchiveImage>[];
    var staged = 0;
    check();
    for (final image in images) {
      if (Platform.isIOS) {
        check();
        // External providers require a coordinated native read on the platform
        // isolate. Never open their path directly from the archive worker.
        final bytes = await ImageFiles.read(image.source,
            maxBytes: min(maxImage, maxTotal - staged));
        staged += bytes.length;
        final file = File(p.join(stage.path, 'input-${sources.length}'));
        await file.writeAsBytes(bytes, flush: true);
        sources
            .add((stem: image.stem, source: file.path, mapping: image.mapping));
      } else {
        sources.add(image);
      }
    }
    final path = p.join(stage.path, 'archive.zip');
    final digest =
        await compute(_build, (path, sources, texts, files, imageMap));
    check();
    return digest;
  }

  static Future<String> _build(
      (
        String,
        List<ArchiveImage>,
        Map<String, String>,
        Map<String, String>,
        bool
      ) job) async {
    final (path, images, texts, files, imageMap) = job;
    final expected = <String, (int, String)>{},
        mapping = <Map<String, dynamic>>[];
    final output = OutputFileStream(path), encoder = ZipEncoder();
    var total = 0;
    try {
      encoder.startEncode(output);
      void addBytes(String name, Uint8List bytes) {
        expected[name] = (bytes.length, sha256.convert(bytes).toString());
        encoder.add(
            ArchiveFile.bytes(name, bytes)..compression = CompressionType.none);
      }

      for (final image in images) {
        final file = File(image.source);
        if (file.statSync().type != FileSystemEntityType.file ||
            FileSystemEntity.typeSync(file.path, followLinks: false) !=
                FileSystemEntityType.file) throw StateError('图片不存在或不是普通文件');
        final handle = file.openSync();
        late Uint8List bytes;
        try {
          final size = handle.lengthSync();
          if (size <= 0 || size > maxImage || (total += size) > maxTotal) {
            throw StateError('导出图片大小超限');
          }
          bytes = handle.readSync(size);
          if (bytes.length != size || handle.lengthSync() != size) {
            throw StateError('导出时图片已变化');
          }
        } finally {
          handle.closeSync();
        }
        final ext = _imageExtension(bytes);
        final name = '${image.stem}.$ext';
        addBytes(name, bytes);
        if (imageMap) {
          mapping.add(
              {...image.mapping, 'file': name, 'sha256': expected[name]!.$2});
        }
      }
      var textBytes = 0;
      for (final entry in {
        ...texts,
        if (imageMap) 'images.json': jsonEncode(mapping)
      }.entries) {
        if (entry.value.length > maxText) throw StateError('导出文本过大');
        final bytes = utf8.encode(entry.value);
        if ((textBytes += bytes.length) > maxText) throw StateError('导出文本过大');
        addBytes(entry.key, bytes);
      }
      for (final entry in files.entries) {
        final file = File(entry.value), length = await file.length();
        if (length > 384 << 20) throw StateError('工程文件过大');
        expected[entry.key] =
            (length, (await sha256.bind(file.openRead()).first).toString());
        final stream = InputFileStream(file.path);
        try {
          encoder.add(
              ArchiveFile.stream(entry.key, stream)
                ..compression = CompressionType.none,
              autoClose: false);
        } finally {
          stream.closeSync();
        }
      }
      encoder.endEncode();
    } finally {
      output.closeSync();
    }
    await verify(File(path), expected);
    return (await sha256.bind(File(path).openRead()).first).toString();
  }

  static String _imageExtension(Uint8List bytes) {
    try {
      final decoder = img.findDecoderForData(bytes),
          info = decoder?.startDecode(bytes);
      if (decoder == null ||
          info == null ||
          info.width <= 0 ||
          info.height <= 0 ||
          info.width * info.height > 16000000 ||
          decoder.decodeFrame(0) == null) throw const FormatException();
      return decoder.format.name;
    } catch (_) {
      throw StateError('图片格式或尺寸无效，请重新选择');
    }
  }

  /// Read back STORED entries in bounded chunks. archive's verify flag alone
  /// does not check CRCs. Also match the exact names, sizes and source SHA-256.
  static Future<void> verify(
      File file, Map<String, (int, String)> expected) async {
    final input = InputFileStream(file.path);
    try {
      final decoder = ZipDecoder(), archive = decoder.decodeStream(input);
      if (decoder.directory.fileHeaders.length != expected.length ||
          archive.length != expected.length) throw StateError('归档目录校验失败');
      for (final entry in archive.files) {
        final spec = expected[entry.name];
        if (spec == null ||
            !entry.isFile ||
            entry.compression != CompressionType.none ||
            entry.size != spec.$1) throw StateError('归档条目校验失败');
        final stream = entry.rawContent!.getStream(decompress: false);
        var crc = 0;
        Stream<List<int>> chunks() async* {
          if (stream.length != entry.size) throw StateError('归档长度校验失败');
          while (!stream.isEOS) {
            final chunk =
                stream.readBytes(min(64 << 10, stream.length)).toUint8List();
            crc = getCrc32(chunk, crc);
            yield chunk;
          }
        }

        final digest = (await sha256.bind(chunks()).first).toString();
        if (digest != spec.$2 || crc != entry.crc32) {
          throw StateError('归档内容校验失败');
        }
      }
    } finally {
      input.closeSync();
    }
  }

  static Future<String> _fileDigest(String path) async =>
      (await sha256.bind(File(path).openRead()).first).toString();

  static Future<void> publish(
      File staged, File target, String digest, void Function() check) async {
    check();
    await target.create(exclusive: true);
    try {
      final sink = target.openWrite();
      try {
        await sink.addStream(staged.openRead());
        await sink.flush();
      } finally {
        await sink.close();
      }
      if (await compute(_fileDigest, target.path) != digest) {
        throw StateError('导出文件回读校验失败');
      }
      check();
    } catch (_) {
      await target.delete();
      rethrow;
    }
  }
}
