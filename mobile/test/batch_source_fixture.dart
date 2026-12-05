import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:path_provider_platform_interface/path_provider_platform_interface.dart';

class _BatchPaths extends PathProviderPlatform {
  final Directory root;
  _BatchPaths(this.root);
  @override
  Future<String?> getApplicationDocumentsPath() async => root.path;
  @override
  Future<String?> getTemporaryPath() async => root.path;
}

Future<Directory> isolateBatchSources() async {
  final root = await Directory.systemTemp.createTemp('batch-source-test-');
  final previous = PathProviderPlatform.instance;
  PathProviderPlatform.instance = _BatchPaths(root);
  addTearDown(() async {
    PathProviderPlatform.instance = previous;
    await root.delete(recursive: true);
  });
  return root;
}
