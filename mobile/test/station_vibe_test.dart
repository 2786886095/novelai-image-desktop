import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:novelai_mobile/services/station_vibe.dart';

void main() {
  final img = Uint8List.fromList([1, 2, 3]);
  test(
      'canonical lookup key matches desktop',
      () => expect(stationVibeKey('test', img, 1),
          'e7c8e618c4b44b52f5b6630a5e9610e8526d0196bce22122fea29e7cc19e50d0'));
  for (final status in [404, 409, 200, 202]) {
    test('ambiguous submission and invalid lookup $status never rePOST',
        () async {
      final e = StationVibeEncoder();
      final calls = <String>[];
      Future<http.Response> send(http.Request r, Duration d) async {
        calls.add(r.method);
        if (r.method == 'POST') {
          expect(d.inMinutes, 10);
          return http.Response('', 504);
        }
        return http.Response('<html>', status,
            headers: {'content-type': 'application/binary'});
      }

      for (var i = 0; i < 2; i++) {
        await expectLater(e.encode('fixture', 'test', img, 1, send, () {}),
            throwsA(predicate((e) => e.toString().contains('未自动重新提交'))));
      }
      expect(calls, ['POST', 'GET', 'GET']);
    });
  }
  test('cancel stops polling after pending', () async {
    final calls = <String>[];
    bool cancelled = false;
    await expectLater(
        StationVibeEncoder().encode('fixture', 'test', img, 1, (r, d) async {
          calls.add(r.method);
          if (r.method == 'POST') throw Exception('offline');
          Future<void>.delayed(const Duration(milliseconds: 5), () {
            cancelled = true;
          });
          return http.Response('{"status":"pending"}', 202, headers: {
            'content-type': 'application/json',
            'retry-after': '1'
          });
        }, () {
          if (cancelled) throw StateError('cancelled');
        }),
        throwsStateError);
    expect(calls, ['POST', 'GET']);
  });
}
