import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:novelai_mobile/screens/generate_screen.dart';

void main() {
  testWidgets('position canvas follows active img2img input and output size',
      (t) async {
    SharedPreferences.setMockInitialValues({});
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(430, 2800);
    addTearDown(t.view.reset);
    final s = AppState();
    addTearDown(s.dispose);
    const original = WorkingImage(
        filePath: 'assets/icon/app_icon.png', width: 1216, height: 832);
    const latest = WorkingImage(
        filePath: './assets/icon/app_icon.png', width: 832, height: 1216);
    s.i2iOriginalImage = original;
    s.workbenchImage = latest;
    s.extras.charCaptions = [
      CharCaptionItem(prompt: 'alice', x: .3, y: .4, useCoords: true)
    ];
    await t.pumpWidget(ChangeNotifierProvider.value(
        value: s, child: const MaterialApp(home: GenerateScreen())));
    final canvas = find.byKey(const ValueKey('character-position-canvas'));
    await t.scrollUntilVisible(canvas, 400,
        scrollable: find.byType(Scrollable).first, maxScrolls: 20);
    await t.pumpAndSettle();
    Finder layer(String path) => find.descendant(
        of: canvas, matching: find.byKey(ValueKey('character-source:$path')));
    expect(layer(original.filePath), findsOneWidget);
    final image = layer(original.filePath);
    final opacity =
        find.ancestor(of: image, matching: find.byType(Opacity)).first;
    expect(t.widget<Opacity>(opacity).opacity, 0.55);
    expect(t.getRect(image), t.getRect(canvas));
    final rect = t.getRect(canvas);
    final marker =
        t.getCenter(find.byKey(const ValueKey('character-position-marker-0')));
    expect(marker.dx, closeTo(rect.left + rect.width * .3, 0.1));
    expect(marker.dy, closeTo(rect.top + rect.height * .4, 0.1));
    final size = t.getSize(canvas), output = s.i2iOutputSize;
    expect(size.aspectRatio, closeTo(output.$1 / output.$2, .005));
    s.setI2ISourceMode('latest');
    await t.pumpAndSettle();
    expect(layer(original.filePath), findsNothing);
    expect(layer(latest.filePath), findsOneWidget);
    s.setI2ISizeMode('custom');
    s.setParam((p) {
      p.width = 768;
      p.height = 1344;
    });
    await t.pumpAndSettle();
    expect(t.getSize(canvas).aspectRatio, closeTo(768 / 1344, .005));
    expect(s.extras.charCaptions.single.x, .3);
    expect(s.extras.charCaptions.single.y, .4);
    s.workbenchImage = null;
    s.setI2ISourceMode('original');
    await t.pumpAndSettle();
    expect(layer(original.filePath), findsNothing);
    expect(layer(latest.filePath), findsNothing);
    expect(canvas, findsOneWidget);
  });
}
