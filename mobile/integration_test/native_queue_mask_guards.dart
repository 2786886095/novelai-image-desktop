// Android-only debug target: build with -PstudioFieldParityQa; install only in
// a fresh .fieldparityqa sandbox. Flutter UI gestures + actual loopback HTTP.
// ignore_for_file: avoid_print
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:archive/archive.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_foreground_task/flutter_foreground_task.dart';
import 'package:image/image.dart' as im;
import 'package:novelai_mobile/screens/generate_screen.dart';
import 'package:novelai_mobile/screens/tools_screen.dart';
import 'package:novelai_mobile/services/background_queue_service.dart';
import 'native_foreground.dart';
import 'native_scenario_support.dart';
import 'native_ui_actions.dart';

class _Loopback extends HttpOverrides {
  @override
  HttpClient createHttpClient(SecurityContext? context) =>
      super.createHttpClient(context)
        ..connectionFactory = (uri, proxy, port) {
          require(uri.host == '127.0.0.1' && proxy == null,
              'Non-loopback connection blocked');
          return Socket.startConnect(InternetAddress.loopbackIPv4, uri.port);
        };
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final errors = <String>[];
  FlutterError.onError = (e) {
    errors.add(e.exceptionAsString());
    print('GUARD_FRAMEWORK: ${e.exceptionAsString()}');
  };
  ui.PlatformDispatcher.instance.onError = (e, s) {
    errors.add(e.toString());
    print('GUARD_ASYNC: $e');
    return true;
  };
  try {
    require(
        Platform.isAndroid &&
            (await File('/proc/self/cmdline').readAsString())
                    .split('\x00')
                    .first ==
                'com.codex.novelai.novelai_mobile.fieldparityqa',
        'Test package required');
    HttpOverrides.global = _Loopback();
    await nativeForegroundBarrier();
    FlutterForegroundTask.initCommunicationPort();
    BackgroundQueueService.initialize();
    await scenarios(errors).timeout(const Duration(minutes: 15));
    require(errors.isEmpty, 'Unexpected framework or fixture error');
    print('GUARD_DONE PASS');
  } catch (e, s) {
    print('GUARD_DONE FAIL: $e\n$s');
  }
}

Future<Element> target(bool Function(Widget) matcher, String label) async {
  await nativeUiWait(() => nativeUiElements(matcher).isNotEmpty, label,
      frames: 180);
  return nativeUiElements(matcher).last;
}

Future<Element> keyed(String k) => target((w) => w.key == ValueKey(k), k);
Future<void> icon(IconData i) async => nativeUiTap(
    await target((w) => w is Icon && w.icon == i, 'icon ${i.codePoint}'));

Future<void> paintAt(double x) async {
  await nativeUiTap(await keyed('edit-inpaint-mask'));
  final canvas = await keyed('inpaint-mask-canvas');
  await Future<void>.delayed(const Duration(milliseconds: 450));
  final box = canvas.findRenderObject() as RenderBox;
  final start =
      box.localToGlobal(Offset(box.size.width * x, box.size.height * .35));
  final end =
      box.localToGlobal(Offset(box.size.width * x, box.size.height * .65));
  final binding = GestureBinding.instance, id = x < .5 ? 8111 : 8112;
  binding.handlePointerEvent(PointerDownEvent(pointer: id, position: start));
  var prev = start;
  for (var n = 1; n <= 12; n++) {
    final p = Offset.lerp(start, end, n / 12)!;
    binding.handlePointerEvent(
        PointerMoveEvent(pointer: id, position: p, delta: p - prev));
    prev = p;
    await frame();
  }
  binding.handlePointerEvent(PointerUpEvent(pointer: id, position: end));
  await nativeUiTap(await keyed('inpaint-mask-done'));
  await frame();
}

Future<void> scenarios(List<String> errors) async {
  final c = await NativeContext.create('queue-mask'), s = c.app;
  final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
  final quote = Completer<void>(), img = Completer<void>();
  var quotes = 0, holdQuote = true;
  final wire = <Map<String, dynamic>>[];
  server.listen((r) async {
    try {
      require(r.headers.value('authorization') == 'Bearer $syntheticToken',
          'Fixture credential mismatch');
      final path = r.uri.path, body = await utf8.decoder.bind(r).join();
      if (path == '/user/data' && r.method == 'GET') {
        r.response.headers.contentType = ContentType.json;
        r.response.write(
            '{"subscription":{"tier":3,"active":true,"trainingStepsLeft":{"fixedTrainingStepsLeft":100000,"purchasedTrainingSteps":0}}}');
      } else if (path == '/ai/generate-image/request-price' &&
          r.method == 'POST') {
        quotes++;
        if (holdQuote) await quote.future;
        r.response.headers.contentType = ContentType.json;
        r.response.write('{"price":3}');
      } else if (path == '/ai/generate-image' && r.method == 'POST') {
        final b = jsonDecode(body) as Map, p = b['parameters'] as Map;
        final row = <String, dynamic>{'action': b['action']};
        wire.add(row);
        if (b['action'] == 'img2img') await img.future;
        if (b['action'] == 'infill') {
          final src = im.decodePng(base64Decode(p['image']))!,
              m = im.decodePng(base64Decode(p['mask']))!;
          row['sourceRed'] =
              src.getPixel(src.width ~/ 2, src.height ~/ 2).r.toInt();
          row['selectedLeft'] =
              m.where((px) => px.x < m.width ~/ 2 && px.r > 127).length;
          row['selectedRight'] =
              m.where((px) => px.x >= m.width ~/ 2 && px.r > 127).length;
        }
        print('GUARD_WIRE count=${wire.length} ${jsonEncode(row)}');
        final bytes = png(p['width'], p['height'], 160);
        r.response.add(ZipEncoder().encode(
            Archive()..addFile(ArchiveFile('0.png', bytes.length, bytes))));
      } else {
        throw StateError('Unexpected fixture route ${r.method} $path');
      }
    } catch (e) {
      errors.add(e.toString());
      r.response.statusCode = 500;
    } finally {
      await r.response.close();
    }
  });
  try {
    final base = 'http://127.0.0.1:${server.port}';
    s.settings
      ..apiBaseUrl = base
      ..imageBaseUrl = base;
    await c.storage.setSettings(s.settings);
    await c.storage.setToken(syntheticToken);
    s.account = await c.api.fetchAccount(syntheticToken, s.settings);
    s.params
      ..model = 'nai-diffusion-4-5-full'
      ..width = 256
      ..height = 256;
    await mount(s, const GenerateScreen());
    await icon(Icons.play_arrow);
    await nativeUiWait(
        () => s.preparingGeneration && quotes > 0, 'held request-price');
    await icon(Icons.stop);
    holdQuote = false;
    quote.complete();
    await nativeUiWait(
        () => !s.busy && !s.preparingGeneration, 'cancel settled');
    print(
        'GUARD_QUOTE quotes=$quotes generationPosts=${wire.length} history=${s.history.length} reserved=${s.queueReservedAnlas}');
    require(wire.isEmpty && s.history.isEmpty && s.queueReservedAnlas == 0,
        'Paid submit or reservation after cancel');

    final a = File('${c.root.path}/a.png'), b = File('${c.root.path}/b.png');
    await a.writeAsBytes(png(256, 256, 40));
    await b.writeAsBytes(png(256, 256, 210));
    s.batchCount = 3;
    await s.setWorkbenchPath(a.path);
    await icon(Icons.image_search);
    await nativeUiWait(() => wire.isNotEmpty, 'first img2img POST');
    require(s.queueProgress?.total == 3, 'Expected three queued items');
    await icon(Icons.playlist_play);
    await icon(Icons.playlist_remove);
    require(
        s.queueProgress?.total == 1, 'Clear did not drop two pending items');
    img.complete();
    await nativeUiWait(
        () => !s.busy && !s.generationQueueRunning, 'image queue settled');
    final saved = await c.storage.getHistory();
    print(
        'GUARD_QUEUE planned=3 afterClear=1 posts=${wire.length} action=${wire.first['action']} history=${saved.length}');
    require(
        wire.length == 1 &&
            wire.first['action'] == 'img2img' &&
            saved.length == 1 &&
            await File(saved.single.filePath).exists(),
        'Cleared queue mismatch');

    await icon(Icons.close);
    await frame();
    s.batchCount = 1;
    s.inpaintPositivePrompt = 'synthetic edit';
    await s.setWorkbenchPath(a.path);
    await mount(s, const ToolsScreen(kind: ToolPageKind.inpaint));
    await paintAt(.265625);
    bool enabled(Element e) => (e.widget as FilledButton).onPressed != null;
    require(
        enabled(await keyed('run-inpaint')), 'Old mask did not enable redraw');
    await s.setWorkbenchPath(b.path);
    await frame();
    final submit = await keyed('run-inpaint'), oldEnabled = enabled(submit);
    final before = wire.length;
    await nativeUiTap(submit);
    if (oldEnabled) {
      await nativeUiWait(
          () => wire.length > before, 'old-mask request reached fixture');
    }
    await nativeUiWait(() => !s.busy, 'old-mask attempt settled');
    final oldPosts = wire.length - before;
    print(
        'GUARD_SWITCH size=256x256 oldMaskEnabled=$oldEnabled oldMaskPosts=$oldPosts wire=${jsonEncode(wire.skip(before).toList())}');
    // Test the positive path independently even if the negative guard regresses.
    final clear = await keyed('clear-inpaint-mask');
    if ((clear.widget as OutlinedButton).onPressed != null) {
      await nativeUiTap(clear);
    }
    await paintAt(.765625);
    require(
        enabled(await keyed('run-inpaint')), 'New mask did not enable redraw');
    final start = wire.length;
    await nativeUiTap(await keyed('run-inpaint'));
    await nativeUiWait(
        () => !s.busy && wire.length > start, 'new-mask redraw settled');
    final fresh = wire.last;
    print(
        'GUARD_MASK newPosts=${wire.length - start} ${jsonEncode(fresh)} saved=${(await c.storage.getHistory()).length}');
    require(
        !oldEnabled &&
            oldPosts == 0 &&
            wire.length - start == 1 &&
            fresh['action'] == 'infill' &&
            fresh['sourceRed'] == 210 &&
            fresh['selectedLeft'] == 0 &&
            fresh['selectedRight'] > 0 &&
            s.history.first.feature == 'inpaint',
        'Wrong source/mask or submit count');
  } finally {
    if (!quote.isCompleted) quote.complete();
    if (!img.isCompleted) img.complete();
    await server.close(force: true);
  }
}
