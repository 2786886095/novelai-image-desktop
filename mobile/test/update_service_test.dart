import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:novelai_mobile/services/apk_update.dart';
import 'package:novelai_mobile/services/ios_update.dart';
import 'package:novelai_mobile/services/update_service.dart';
import 'package:novelai_mobile/models/nai_models.dart';

void main() {
  test('parse and compare versions', () {
    expect(parseLatestYmlVersion('version: "v2.3.0"'), '2.3.0');
    expect(parseLatestYmlVersion('path: file'), isNull);
    expect(compareVersions('2.10.0', '2.9.0'), 1);
  });
  test('migrates saved Gitee setting', () {
    expect(
        AppSettings.fromJson({'updateSource': 'gitee'}).updateSource, 'github');
  });
  for (final source in ['github', 'gitee']) {
    test('only GitHub for $source', () async {
      final hosts = <String>[];
      final result = await checkAppUpdateWithClient(MockClient((r) async {
        hosts.add(r.url.host);
        return http.Response('version: 99.0.0', 200);
      }), preferredSource: source, isAndroid: false);
      expect(result.hasUpdate, isTrue);
      expect(hosts, ['github.com']);
    });
  }
  test('Android obtains APK from GitHub assets', () async {
    final hosts = <String>[];
    final result = await checkAppUpdateWithClient(MockClient((r) async {
      hosts.add(r.url.host);
      return r.url.host == 'github.com'
          ? http.Response('version: 99.0.0', 200)
          : http.Response(
              jsonEncode({
                'tag_name': 'v99.0.0',
                'assets': [
                  {
                    'digest': 'sha256:${'b' * 64}', 'size': 64, 'name': 'app-release.apk',
                    'browser_download_url':
                        'https://github.com/2786886095/novelai-image-desktop/releases/download/v99.0.0/app-release.apk'
                  }
                ]
              }),
              200);
    }), isAndroid: true, preferredSource: 'gitee');
    expect(result.releaseUrl, 'https://github.com/2786886095/novelai-image-desktop/releases/download/v99.0.0/app-release.apk');
    expect(hosts, ['github.com', 'api.github.com']);
  });
  test('manifest failure retries GitHub API only', () async {
    final hosts = <String>[];
    final result = await checkAppUpdateWithClient(MockClient((r) async {
      hosts.add(r.url.host);
      return r.url.host == 'github.com'
          ? http.Response('blocked', 403)
          : http.Response('{"tag_name":"v99.0.0"}', 200);
    }), isAndroid: false);
    expect(result.hasUpdate, isTrue);
    expect(hosts, ['github.com', 'api.github.com']);
  });
  test('failure remains visible after both official mirrors fail and never uses removed mirrors', () async {
    final hosts = <String>[];
    final result = await checkAppUpdateWithClient(MockClient((r) async {
      hosts.add(r.url.host);
      return http.Response('blocked', 403);
    }), isAndroid: false);
    expect(result.error, 'network');
    expect(hosts, ['github.com', 'api.github.com', 'cnb.cool']);
    expect(hosts.any((h) => h.contains('gitee')), isFalse);
  });
  test('automatically fails over from GitHub to CNB.cool when GitHub is blocked', () async {
    final hosts = <String>[];
    final result = await checkAppUpdateWithClient(MockClient((r) async {
      hosts.add(r.url.host);
      if (r.url.host == 'github.com' || r.url.host == 'api.github.com') {
        return http.Response('timeout', 503);
      }
      if (r.url.path.endsWith('latest.yml')) {
        return http.Response('version: 99.0.0\n', 200);
      }
      return http.Response(
        jsonEncode({
          'version': '99.0.0',
          'assets': [
            {'name': 'app-release.apk', 'size': 2048, 'sha256': 'd' * 64}
          ],
        }),
        200,
      );
    }), preferredSource: 'github', isAndroid: true, isIOS: false);
    expect(result.hasUpdate, isTrue);
    expect(result.error, isNull);
    expect(result.source, 'cnb');
    expect(result.releaseUrl,
        'https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/download/v99.0.0/app-release.apk');
    expect(() => validateApkUpdateInfo(result), returnsNormally);
    expect(hosts, ['github.com', 'github.com', 'api.github.com', 'api.github.com', 'cnb.cool', 'cnb.cool']);
  });
  test('automatically fails over from CNB.cool to GitHub when CNB.cool is blocked', () async {
    final hosts = <String>[];
    final result = await checkAppUpdateWithClient(MockClient((r) async {
      hosts.add(r.url.host);
      if (r.url.host == 'cnb.cool') {
        return http.Response('blocked', 503);
      }
      return http.Response('version: 99.0.0\n', 200);
    }), preferredSource: 'cnb', isAndroid: false, isIOS: false);
    expect(result.hasUpdate, isTrue);
    expect(result.error, isNull);
    expect(result.source, 'github');
    expect(result.releaseUrl, githubReleaseUrl);
    expect(hosts, ['cnb.cool', 'cnb.cool', 'github.com']);
  });
  test('missing Android APK retains a browser-only update notice', () async {
    final result = await checkAppUpdateWithClient(
        MockClient((r) async => r.url.host == 'github.com'
            ? http.Response('version: 99.0.0', 200)
            : http.Response('{"tag_name":"v99.0.0","assets":[]}', 200)),
        isAndroid: true);
    expect(result.hasUpdate, isTrue); expect(result.browserOnly, isTrue);
    expect(result.apkSha256,isNull);expect(result.error,isNull);
  });
  test('persists explicit CNB.cool update source while migrating Gitee to GitHub', () {
    expect(AppSettings.fromJson({'updateSource': 'cnb'}).updateSource, 'cnb');
    expect(AppSettings.fromJson({'updateSource': 'gitee'}).updateSource, 'github');
    expect(AppSettings.fromJson({'updateSource': 'unknown'}).updateSource, 'github');
  });
  for (final ios in [false, true]) {
    test('CNB.cool ${ios ? 'iOS' : 'Android'} resolves pinned asset via verification.json without touching GitHub', () async {
      final hosts = <String>[];
      final assetName = ios ? 'novelai-mobile-unsigned.ipa' : 'app-release.apk';
      final result = await checkAppUpdateWithClient(MockClient((r) async {
        hosts.add(r.url.host);
        if (r.url.toString() ==
            'https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/latest/download/latest.yml') {
          return http.Response('version: 99.0.0\n', 200);
        }
        if (r.url.toString() ==
            'https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/download/v99.0.0/verification.json') {
          return http.Response('', 302, headers: {
            'location': 'https://asset.cnb.cool/assets/t/mock-verif',
          });
        }
        if (r.url.toString() == 'https://asset.cnb.cool/assets/t/mock-verif') {
          return http.Response(
            jsonEncode({
              'version': '99.0.0',
              'assets': [
                {'name': assetName, 'size': 1024, 'sha256': 'c' * 64}
              ],
            }),
            200,
          );
        }
        return http.Response('unexpected ${r.url}', 404);
      }), preferredSource: 'cnb', isAndroid: !ios, isIOS: ios);
      expect(result.hasUpdate, isTrue);
      expect(result.browserOnly, isFalse);
      expect(result.latestVersion, '99.0.0');
      expect(hosts, ['cnb.cool', 'cnb.cool', 'asset.cnb.cool']);
      if (ios) {
        expect(result.ipaUrl,
            'https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/download/v99.0.0/novelai-mobile-unsigned.ipa');
        expect(result.releaseUrl, cnbReleaseUrl);
        expect(() => validateIpaUpdateInfo(result), returnsNormally);
      } else {
        expect(result.releaseUrl,
            'https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/download/v99.0.0/app-release.apk');
        expect(() => validateApkUpdateInfo(result), returnsNormally);
      }
    });
  }
  test('CNB.cool rejects off-site verification redirect and untrusted APK/IPA URLs', () async {
    final result = await checkAppUpdateWithClient(MockClient((r) async {
      if (r.url.path.endsWith('latest.yml')) {
        return http.Response('version: 99.0.0\n', 200);
      }
      return http.Response('', 302, headers: {
        'location': 'https://evil.example.org/verification.json',
      });
    }), preferredSource: 'cnb', isAndroid: true);
    expect(result.hasUpdate, isTrue);
    expect(result.browserOnly, isTrue);
    expect(result.releaseUrl, cnbReleaseUrl);
    expect(result.apkSha256, isNull);
    expect(
      () => validateApkUpdateInfo(UpdateInfo(
        hasUpdate: true,
        currentVersion: appVersion,
        latestVersion: '99.0.0',
        releaseUrl: 'https://cnb.cool/other-org/repo/-/releases/download/v99.0.0/app-release.apk',
        apkSha256: 'c' * 64,
        apkSize: 1024,
      )),
      throwsFormatException,
    );
    expect(
      () => validateIpaUpdateInfo(UpdateInfo(
        hasUpdate: true,
        currentVersion: appVersion,
        latestVersion: '99.0.0',
        ipaUrl: 'https://cnb.cool/other-org/repo/-/releases/download/v99.0.0/novelai-mobile-unsigned.ipa',
        ipaSha256: 'c' * 64,
        ipaSize: 1024,
      )),
      throwsFormatException,
    );
  });
}
