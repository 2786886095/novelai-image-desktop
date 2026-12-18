import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:msgpack_dart/msgpack_dart.dart' as msgpack;
import 'package:novelai_mobile/images/memory_image_cache.dart';
import 'package:novelai_mobile/inpaint/inpaint_mask.dart';
import 'package:novelai_mobile/services/nai_stream.dart';
import 'package:novelai_mobile/ui/managed_dialog.dart';

// Minimal valid 1x1 PNG image.
const _tinyPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

void main() {
  setUp(() {
    MemoryImageBytesCache.clear();
  });

  test('MemoryImageBytesCache memoizes decoded base64 and data URLs safely', () {
    final first = MemoryImageBytesCache.decodeBase64(_tinyPngBase64);
    final second = MemoryImageBytesCache.decodeBase64(_tinyPngBase64);
    expect(first, isNotNull);
    expect(identical(first, second), isTrue);

    final fromDataUrl = MemoryImageBytesCache.decodeDataUrl(
        'data:image/png;base64,$_tinyPngBase64');
    expect(identical(first, fromDataUrl), isTrue);

    expect(MemoryImageBytesCache.decodeBase64('not-valid-base64!!!'), isNull);
    expect(MemoryImageBytesCache.decodeDataUrl('https://example.com/a.png'),
        isNull);
  });

  test('consumeNaiGenerationStream decodes fragmented MessagePack chunks',
      () async {
    final pngBytes = base64Decode(_tinyPngBase64);
    final payload = msgpack.serialize({
      'event_type': 'final',
      'samp_ix': 0,
      'step_ix': 27,
      'image': pngBytes,
    });
    final framed = Uint8List(4 + payload.length);
    ByteData.sublistView(framed, 0, 4).setUint32(0, payload.length, Endian.big);
    framed.setRange(4, framed.length, payload);

    // Split across tiny 7-byte chunks to verify O(N) ring/growing buffer reassembly.
    final controller = StreamController<List<int>>();
    final previews = <NaiGenerationPreview>[];
    final future = consumeNaiGenerationStream(
      controller.stream,
      totalSteps: 28,
      onPreview: previews.add,
    );
    for (var i = 0; i < framed.length; i += 7) {
      final end = (i + 7).clamp(0, framed.length);
      controller.add(framed.sublist(i, end));
    }
    await controller.close();
    final result = await future;
    expect(result.images, hasLength(1));
    expect(result.images.first, pngBytes);
    expect(previews.any((p) => p.finalImage), isTrue);
  });

  test('consumeNaiGenerationStream times out stalled streams via chunkTimeout',
      () async {
    final controller = StreamController<List<int>>();
    addTearDown(controller.close);
    await expectLater(
      consumeNaiGenerationStream(
        controller.stream,
        totalSteps: 28,
        onPreview: (_) {},
        chunkTimeout: const Duration(milliseconds: 50),
      ),
      throwsA(isA<NaiStreamException>()),
    );
  });

  test('InpaintMaskRaster revision tracks mutations accurately', () {
    final raster = InpaintMaskRaster(sourceWidth: 64, sourceHeight: 64);
    expect(raster.revision, 0);
    // Clearing an empty raster is a no-op.
    expect(raster.clear(), isFalse);
    expect(raster.revision, 0);

    final stroke = InpaintStroke(
      brushCells: 1,
      erase: false,
      shape: InpaintBrushShape.square,
      points: const [Offset(0.25, 0.25)],
    );
    expect(raster.applyStroke(stroke), isTrue);
    expect(raster.revision, 1);

    expect(raster.clear(), isTrue);
    expect(raster.revision, 2);
  });

  testWidgets(
      'showManagedDialog keeps TextEditingController alive during exit transition and disposes afterward',
      (tester) async {
    final controller = TextEditingController(text: 'initial');
    String? returned;

    await tester.pumpWidget(MaterialApp(
      home: Builder(
        builder: (context) => Scaffold(
          body: FilledButton(
            onPressed: () async {
              returned = await showManagedDialog<String>(
                context: context,
                disposables: [controller],
                builder: (dialogContext) => AlertDialog(
                  content: TextField(controller: controller),
                  actions: [
                    FilledButton(
                      onPressed: () =>
                          Navigator.pop(dialogContext, controller.text),
                      child: const Text('Save'),
                    ),
                  ],
                ),
              );
            },
            child: const Text('Open'),
          ),
        ),
      ),
    ));

    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'updated');
    await tester.tap(find.text('Save'));
    // Immediately after pop, transition is still running — no exception thrown.
    await tester.pump(const Duration(milliseconds: 50));
    expect(returned, 'updated');
    // Finish transition; controller should now be disposed cleanly.
    await tester.pumpAndSettle();
    expect(() => controller.addListener(() {}), throwsA(isA<FlutterError>()));
  });
}
