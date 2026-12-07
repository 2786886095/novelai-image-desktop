// Pure bridge result/path admission only. No platform-channel replacement or
// picker simulation; these tests are not native bookmark/IO acceptance.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/services/ios_output_folder.dart';

void main() {
  test('a real granted canonical folder result is required', () {
    final value = {
      'path': '/private/Files/Originals',
      'available': true,
      'bookmarkSaved': true
    };
    expect(IosOutputFolder.selectedPath(value), '/private/Files/Originals');
    for (final invalid in <Object?>[
      null,
      '',
      {},
      {...value, 'available': false},
      {...value, 'bookmarkSaved': false},
      {...value, 'path': 'relative'},
      {...value, 'path': '/'},
      {...value, 'path': '/private//Files'},
      {...value, 'path': '/private/../Files'},
      {...value, 'path': '/private/./Files'},
      {...value, 'path': '/private/Files/'},
      {...value, 'path': '/private/\u0000Files'},
      {...value, 'path': '/private/\nFiles'}
    ]) {
      expect(() => IosOutputFolder.selectedPath(invalid), throwsFormatException,
          reason: '$invalid');
    }
  });
  test('returned output stays strictly inside the selected root', () {
    const root = '/private/Files/输出';
    expect(
        IosOutputFolder.isWithin(root, '$root/2026-10-17/group/图.png'), isTrue);
    for (final file in [
      root,
      '$root/',
      '$root-other/image.png',
      '/elsewhere/a.png',
      '$root/../a.png',
      '$root/./a.png',
      '$root//a.png',
      '$root/a.png\u0000'
    ]) {
      expect(IosOutputFolder.isWithin(root, file), isFalse, reason: file);
    }
    expect(IosOutputFolder.isWithin('/a/../b', '/a/../b/image.png'), isFalse);
    expect(
      IosOutputFolder.isWithin(
        '/var/mobile/Containers/Data/Application/UUID/Documents/images',
        '/private/var/mobile/Containers/Data/Application/UUID/Documents/images/2026-12-07/a.png',
      ),
      isTrue,
    );
    expect(
      IosOutputFolder.isWithin(
        '/private/var/mobile/Containers/Data/Application/UUID/Documents/images',
        '/var/mobile/Containers/Data/Application/UUID/Documents/images/2026-12-07/a.png',
      ),
      isTrue,
    );
    expect(
      IosOutputFolder.isWithin(
        '/var/mobile/Containers/Data/Application/UUID/Documents/images',
        '/private/var/mobile/Containers/Data/Application/UUID/Documents/images/../escape.png',
      ),
      isFalse,
    );
  });

  test('iOS OutputFolderBridge handles /private/var aliases, NSTemporaryDirectory and app-sandbox bookmarks (Issue #102)', () {
    final swift = File('ios/Runner/OutputFolderBridge.swift').readAsStringSync();
    expect(swift, contains('private func sameLogicalSpelling('));
    expect(swift, contains('private func stripPrivateSystemPrefix('));
    expect(swift, contains('raw.hasPrefix("/private/var/") || raw.hasPrefix("/private/tmp/")'));
    expect(swift, contains('guard sameLogicalSpelling(file.path, raw)'));
    expect(swift, contains('self.sameLogicalSpelling(record.file.path, path)'));
    expect(swift, contains('sameLogicalSpelling(authorized.standardizedFileURL.path, root)'));
    expect(swift, contains('private func appReadAuthorization(for raw: String)'));
    expect(swift, contains('NSTemporaryDirectory()'));
    expect(swift, contains('FileManager.default.temporaryDirectory'));
    expect(swift, contains('hasNoNestedSymlink(under: realRoot, suffix: suffix)'));
    expect(swift, contains('let isAppOwned = canonicalAppURL(root) != nil'));
    expect(swift, contains('let logicalPath = ([root] + folders + [name]).joined(separator: "/")'));
    expect(swift, contains('let reportedPath = logicalParent == "/" ? "/" + logical.lastPathComponent : logicalParent + "/" + logical.lastPathComponent'));
    final readBody = swift.substring(swift.indexOf('private func read('));
    expect(
      readBody.indexOf('if let appRead = appReadAuthorization(for: raw)'),
      lessThan(readBody.indexOf('else if let root = matchingRememberedRoot(for: raw)')),
    );
  });
}
