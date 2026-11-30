import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:novelai_mobile/services/update_service.dart';
import 'package:novelai_mobile/services/apk_update.dart';
import 'package:novelai_mobile/services/ios_update.dart';

const page =
    'https://github.com/2786886095/novelai-image-desktop/releases/latest';
void main() {
  for (final ios in [false, true]) {
    for (final mode in [
      'ok',
      'blocked',
      'bad hash',
      'wrong version',
      'duplicate',
      'wrong file',
      'unsafe redirect'
    ]) {
      test('${ios ? 'iOS' : 'Android'} API 403 / $mode', () async {
        final name = ios ? 'novelai-mobile-unsigned.ipa' : 'app-release.apk';
        final calls = <Uri>[];
        final client = MockClient((req) async {
          final url = req.url;
          calls.add(url);
          if (url.path.endsWith('latest.yml')) {
            return http.Response('version: 99.0.0', 200);
          }
          if (url.host == 'api.github.com' || mode == 'blocked') {
            return http.Response('', 403);
          }
          expect(url.toString(),
              'https://github.com/2786886095/novelai-image-desktop/releases/download/v99.0.0/verification.json');
          if (mode == 'unsafe redirect') {
            return http.Response('', 302,
                headers: {'location': 'https://example.org/file'});
          }
          final asset = {
            'name': mode == 'wrong file' ? 'other' : name,
            'size': 23,
            'sha256': mode == 'bad hash' ? 'bad' : 'a' * 64
          };
          return http.Response(
              jsonEncode({
                'version': mode == 'wrong version' ? '98.0.0' : '99.0.0',
                'assets': [asset, if (mode == 'duplicate') asset]
              }),
              200);
        });
        try {
          final r = await checkAppUpdateWithClient(client,
              isAndroid: !ios, isIOS: ios);
          expect(r.hasUpdate, isTrue);
          expect(r.latestVersion, '99.0.0');
          expect(r.error, isNull);
          expect(calls.length, 3);
          if (mode == 'ok') {
            ios ? validateIpaUpdateInfo(r) : validateApkUpdateInfo(r);
            expect(ios ? r.ipaSize : r.apkSize, 23);
          } else {
            expect(r.releaseUrl, page);
            expect(r.apkSha256, isNull);
            expect(r.ipaUrl, isNull);
            expect(
                () => ios ? validateIpaUpdateInfo(r) : validateApkUpdateInfo(r),
                throwsFormatException);
          }
        } finally {
          client.close();
        }
      });
    }
  }
}
