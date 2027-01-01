import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../models/nai_models.dart';
import 'proxy_http_client.dart';

class UpdateInfo {
  final bool hasUpdate;
  final String currentVersion;
  final String? latestVersion;
  final String? releaseUrl;
  final String? source;
  final String? error;
  final bool browserOnly;
  final String? apkSha256;
  final int? apkSize;
  final String? ipaUrl;
  final String? ipaSha256;
  final int? ipaSize;

  const UpdateInfo({
    required this.hasUpdate,
    required this.currentVersion,
    this.latestVersion,
    this.releaseUrl,
    this.source,
    this.error,
    this.browserOnly = false,
    this.apkSha256,
    this.apkSize,
    this.ipaUrl,
    this.ipaSha256,
    this.ipaSize,
  });
}

List<String> updateSourceOrder(String preferredSource) =>
    preferredSource == 'cnb' ? const ['cnb', 'github'] : const ['github', 'cnb'];

int compareVersions(String left, String right) {
  List<int> parts(String value) => value
      .replaceFirst(RegExp(r'^v'), '')
      .split(RegExp(r'[.+-]'))
      .map((value) => int.tryParse(value) ?? 0)
      .toList();
  final a = parts(left);
  final b = parts(right);
  final length = a.length > b.length ? a.length : b.length;
  for (var index = 0; index < length; index++) {
    final x = index < a.length ? a[index] : 0;
    final y = index < b.length ? b[index] : 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

Future<UpdateInfo> checkAppUpdate(AppSettings settings) async {
  final client = createProxyHttpClient(settings, scope: ProxyScope.update);
  try {
    return await checkAppUpdateWithClient(
      client,
      preferredSource: settings.updateSource,
    );
  } finally {
    client.close();
  }
}

Future<UpdateInfo> checkAppUpdateFromSource(
    AppSettings settings, String source) async {
  final client = createProxyHttpClient(settings, scope: ProxyScope.update);
  try {
    return await checkAppUpdateWithClient(
      client,
      preferredSource: source,
      allowFailover: false,
    );
  } finally {
    client.close();
  }
}

const githubReleaseUrl =
    'https://github.com/2786886095/novelai-image-desktop/releases/latest';
const _githubReleaseUrl = githubReleaseUrl;
const _githubLatestYmlUrl =
    'https://github.com/2786886095/novelai-image-desktop/releases/latest/download/latest.yml';
const _githubReleaseApiUrl =
    'https://api.github.com/repos/2786886095/novelai-image-desktop/releases/latest';

const cnbReleaseUrl =
    'https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/latest';
const _cnbLatestYmlUrl =
    'https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/latest/download/latest.yml';
const _cnbDownloadBase =
    'https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/download';

String? parseLatestYmlVersion(String source) {
  final match = RegExp(
    r'''^\s*version\s*:\s*["']?v?([^\s"']+)''',
    caseSensitive: false,
    multiLine: true,
  ).firstMatch(source);
  return match?.group(1)?.trim();
}

Future<http.Response> _getWithRetry(
  http.Client client,
  Uri uri, {
  Map<String, String>? headers,
}) async {
  Object? lastError;
  for (var attempt = 0; attempt < 2; attempt++) {
    try {
      final response = await client
          .get(uri, headers: headers)
          .timeout(const Duration(seconds: 8));
      if (response.statusCode < 500 || attempt == 1) return response;
      lastError = Exception('HTTP ${response.statusCode}');
    } catch (error) {
      lastError = error;
    }
    await Future<void>.delayed(const Duration(milliseconds: 350));
  }
  throw lastError ?? Exception('update check failed');
}

final _versionPattern = RegExp(r'^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$');
String _tagAsset(String version, String name, {bool cnb = false}) => cnb
    ? '$_cnbDownloadBase/v$version/$name'
    : '${_githubReleaseUrl.substring(0, _githubReleaseUrl.lastIndexOf('/'))}/download/v$version/$name';

UpdateInfo? _platformAsset(String version, bool ios, Object? entries,
    {required bool verification, bool cnb = false}) {
  final name = ios ? 'novelai-mobile-unsigned.ipa' : 'app-release.apk';
  if (entries is! List) return null;
  final rows = entries.whereType<Map>().where((r) => r['name'] == name);
  if (rows.length != 1) return null;
  final row = rows.single, size = row['size'];
  final raw = verification ? row['sha256'] : row['digest'];
  final digest = raw is String && (verification || raw.startsWith('sha256:'))
      ? (verification ? raw : raw.substring(7)).toLowerCase()
      : '';
  final pinned = _tagAsset(version, name, cnb: cnb);
  final url = verification ? pinned : row['browser_download_url'];
  final releasePage = cnb ? cnbReleaseUrl : _githubReleaseUrl;
  if ((url != pinned &&
          url != pinned.replaceFirst('/download/v', '/download/')) ||
      size is! int ||
      size <= 0 ||
      size > 1024 * 1024 * 1024 ||
      !RegExp(r'^[a-f0-9]{64}$').hasMatch(digest)) return null;
  return UpdateInfo(
      hasUpdate: true,
      currentVersion: appVersion,
      latestVersion: version,
      releaseUrl: ios ? releasePage : url as String,
      source: cnb ? 'cnb' : 'github',
      apkSha256: ios ? null : digest,
      apkSize: ios ? null : size,
      ipaUrl: ios ? url as String : null,
      ipaSha256: ios ? digest : null,
      ipaSize: ios ? size : null);
}

Future<UpdateInfo> _recoverMetadata(
    http.Client client, String version, bool ios,
    {bool cnb = false}) async {
  // The Windows latest.yml hash is NOT an APK or IPA hash. Bind both the
  // verification record and the output URL to the observed, validated tag.
  try {
    final raw = await _verificationRecord(client, version, cnb: cnb)
        .timeout(const Duration(seconds: 8));
    if (raw is Map && raw['version'] == version) {
      final info = _platformAsset(version, ios, raw['assets'],
          verification: true, cnb: cnb);
      if (info != null) return info;
    }
  } on Exception {/* Keep the release notice; no install capability. */}
  return UpdateInfo(
      hasUpdate: true,
      currentVersion: appVersion,
      latestVersion: version,
      releaseUrl: cnb ? cnbReleaseUrl : _githubReleaseUrl,
      source: cnb ? 'cnb' : 'github',
      browserOnly: true);
}

Future<Object?> _verificationRecord(http.Client client, String version,
    {bool cnb = false}) async {
  var uri = Uri.parse(_tagAsset(version, 'verification.json', cnb: cnb));
  final allowedHosts = cnb
      ? const {'cnb.cool', 'asset.cnb.cool'}
      : const {
          'github.com',
          'release-assets.githubusercontent.com',
          'objects.githubusercontent.com'
        };
  final deadline = DateTime.now().add(const Duration(seconds: 8));
  for (var hops = 0; hops <= 5; hops++) {
    if (DateTime.now().isAfter(deadline) ||
        uri.scheme != 'https' ||
        uri.userInfo.isNotEmpty ||
        uri.port != 443 ||
        !allowedHosts.contains(uri.host)) return null;
    final response =
        await client.send(http.Request('GET', uri)..followRedirects = false);
    if (response.statusCode != 200 ||
        (response.contentLength ?? 0) > 256 * 1024) {
      await response.stream.listen(null).cancel();
      final loc = response.headers['location'];
      if (!const {301, 302, 303, 307, 308}.contains(response.statusCode) ||
          loc == null) return null;
      uri = uri.resolve(loc);
      continue;
    }
    final bytes = <int>[];
    await for (final chunk
        in response.stream.timeout(const Duration(seconds: 8))) {
      if (DateTime.now().isAfter(deadline) ||
          bytes.length + chunk.length > 256 * 1024) return null;
      bytes.addAll(chunk);
    }
    return jsonDecode(utf8.decode(bytes));
  }
  return null;
}

Future<UpdateInfo> _checkGithubApi(
  http.Client client, {
  required bool isAndroid,
  bool isIOS = false,
}) async {
  const current = appVersion;
  final response = await _getWithRetry(
    client,
    Uri.parse(_githubReleaseApiUrl),
    headers: const {'Accept': 'application/vnd.github+json'},
  );
  if (response.statusCode == 404) {
    return const UpdateInfo(
        hasUpdate: false, currentVersion: current, source: 'github');
  }
  if (response.statusCode < 200 || response.statusCode >= 300) {
    throw Exception('HTTP ${response.statusCode}');
  }
  final json = jsonDecode(response.body);
  if (json is! Map<String, dynamic>) {
    throw const FormatException('Invalid GitHub release');
  }
  final latest = (json['tag_name']?.toString() ?? '')
      .replaceFirst(RegExp(r'^v'), '')
      .trim();
  if (!_versionPattern.hasMatch(latest)) {
    throw const FormatException('Invalid release version');
  }
  final newer = compareVersions(latest, current) > 0;
  if (newer && (isAndroid || isIOS)) {
    return _platformAsset(latest, isIOS, json['assets'], verification: false) ??
        await _recoverMetadata(client, latest, isIOS);
  }
  return UpdateInfo(
      hasUpdate: newer,
      currentVersion: current,
      latestVersion: latest,
      releaseUrl: _githubReleaseUrl,
      source: 'github');
}

Future<UpdateInfo> _checkGithub(
  http.Client client, {
  required bool isAndroid,
  bool isIOS = false,
}) async {
  const current = appVersion;
  UpdateInfo manifestInfo;
  try {
    final response =
        await _getWithRetry(client, Uri.parse(_githubLatestYmlUrl));
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception('HTTP ${response.statusCode}');
    }
    final latest = parseLatestYmlVersion(response.body);
    if (latest == null || !_versionPattern.hasMatch(latest)) {
      throw Exception('invalid GitHub manifest');
    }
    manifestInfo = UpdateInfo(
      hasUpdate: compareVersions(latest, current) > 0,
      currentVersion: current,
      latestVersion: latest,
      releaseUrl: _githubReleaseUrl,
      source: 'github',
    );
  } catch (_) {
    return _checkGithubApi(client, isAndroid: isAndroid, isIOS: isIOS);
  }
  if ((isAndroid || isIOS) && manifestInfo.hasUpdate) {
    final version = manifestInfo.latestVersion!;
    try {
      final api =
          await _checkGithubApi(client, isAndroid: isAndroid, isIOS: isIOS);
      if (api.latestVersion != null &&
          compareVersions(api.latestVersion!, version) >= 0) return api;
    } on Exception {/* The version in the public manifest is still valid. */}
    return _recoverMetadata(client, version, isIOS);
  }
  return manifestInfo;
}

Future<UpdateInfo> _checkCnb(
  http.Client client, {
  required bool isAndroid,
  bool isIOS = false,
}) async {
  const current = appVersion;
  final response = await _getWithRetry(client, Uri.parse(_cnbLatestYmlUrl));
  if (response.statusCode < 200 || response.statusCode >= 300) {
    throw Exception('HTTP ${response.statusCode}');
  }
  final latest = parseLatestYmlVersion(response.body);
  if (latest == null || !_versionPattern.hasMatch(latest)) {
    throw Exception('invalid CNB manifest');
  }
  final newer = compareVersions(latest, current) > 0;
  if ((isAndroid || isIOS) && newer) {
    return _recoverMetadata(client, latest, isIOS, cnb: true);
  }
  return UpdateInfo(
    hasUpdate: newer,
    currentVersion: current,
    latestVersion: latest,
    releaseUrl: cnbReleaseUrl,
    source: 'cnb',
  );
}

/// Legacy Gitee preferences migrate to GitHub first; when the preferred official
/// source fails, automatically fail over to the other official mirror (GitHub <-> CNB.cool).
Future<UpdateInfo> checkAppUpdateWithClient(http.Client client,
    {String preferredSource = 'github',
    bool? isAndroid,
    bool? isIOS,
    bool allowFailover = true}) async {
  try {
    final android = isAndroid ?? Platform.isAndroid;
    final ios = isIOS ?? Platform.isIOS;
    if (android && ios) {
      throw const FormatException('Conflicting update platform');
    }
    final order = allowFailover
        ? updateSourceOrder(preferredSource)
        : [preferredSource == 'cnb' ? 'cnb' : 'github'];
    Object? lastError;
    for (final source in order) {
      try {
        return source == 'cnb'
            ? await _checkCnb(client, isAndroid: android, isIOS: ios)
            : await _checkGithub(client, isAndroid: android, isIOS: ios);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError ?? Exception('update check failed');
  } catch (_) {
    return const UpdateInfo(
        hasUpdate: false, currentVersion: appVersion, error: 'network');
  }
}
