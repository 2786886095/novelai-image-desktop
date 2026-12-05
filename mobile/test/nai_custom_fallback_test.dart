import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/nai_api.dart';

class _LocalOnly extends HttpOverrides {
  final int port;
  final opened = <Uri>[];
  _LocalOnly(this.port);
  @override
  HttpClient createHttpClient(SecurityContext? context) => super.createHttpClient(context)
    ..connectionFactory = (uri, proxyHost, proxyPort) {
      opened.add(uri);
      if (uri.host != '127.0.0.1' || uri.port != port) {
        throw StateError('Non-fixture destination blocked');
      }
      return Socket.startConnect(InternetAddress.loopbackIPv4, port);
    };
}

void main() {
  for (final stream in [false, true]) {
    for (final status in [401, 403]) {
      test('legacy settings: relay $status, stream=$stream sends exactly one POST', () async {
        final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
        final paths = <String>[];
        final sub = server.listen((request) async {
          paths.add('${request.method} ${request.uri.path}');
          await request.drain<void>();
          request.response.statusCode = status;
          request.response.write('relay rejected');
          await request.response.close();
        });
        final local = _LocalOnly(server.port);
        final settings = AppSettings.fromJson({
          'allowCustomEndpointFallback': true, 'allowCustomEndpoint': true,
          'imageBaseUrl': 'http://127.0.0.1:${server.port}', 'proxyMode': 'direct',
          'streamPreviewEnabled': stream,
        });
        try {
          await HttpOverrides.runWithHttpOverrides(() async {
            await expectLater(NaiApi().generate('fixture-only',settings,
              GenerateParams(positivePrompt:'test'),GenerateExtras(),
              onPreview:stream ? (_){} : null), throwsA(isA<NaiHttpException>()
                .having((e)=>e.statusCode,'HTTP status',status)));
          },local);
          expect(paths,['POST /ai/generate-image${stream ? '-stream' : ''}']);
          expect(local.opened.map((u)=>u.host),['127.0.0.1']);
        } finally {
          await sub.cancel();
          await server.close(force:true);
        }
      });
    }
  }

  test('legacy fallback flag never redirects a third-party credential', () {
    const relay = 'https://relay.example';
    const official = 'https://image.novelai.net';
    final settings = AppSettings.fromJson({'allowCustomEndpointFallback': true, 'allowCustomEndpoint': true});
    expect(settings.toJson(), isNot(contains("allowCustomEndpointFallback")));
    expect(resolveNovelAiBaseUrl(relay, official, settings),relay);
    settings.allowCustomEndpoint=false;
    expect(()=>resolveNovelAiBaseUrl(relay,official,settings),throwsFormatException);
  });
}
