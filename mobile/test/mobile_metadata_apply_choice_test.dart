import 'dart:io';
import 'dart:convert';
import 'package:image/image.dart' as img;
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'package:novelai_mobile/ui/image_actions_menu.dart';
import 'issues_42_46_test.dart' show fixture;

void main() {
  testWidgets(
      'preview Apply opens a selective sheet before mutating the workbench',
      (t) async {
    SharedPreferences.setMockInitialValues({});
    final dir = Directory.systemTemp.createTempSync();
    final path = File('${dir.path}/metadata.png')..writeAsBytesSync(fixture());
    final app = AppState(storage: Storage());
    app.settings.language = 'en-US';
    addTearDown(() {
      app.dispose();
      dir.deleteSync(recursive: true);
    });
    await t.pumpWidget(ChangeNotifierProvider.value(
        value: app,
        child: MaterialApp(
            home: Scaffold(
                body: Builder(
                    builder: (c) => TextButton(
                        onPressed: () => showLocalImageActions(c, path.path),
                        child: const Text('options')))))));
    await t.tap(find.text('options'));
    await t.pumpAndSettle();
    await t.tap(find.text('Apply to generation'));
    await t.pumpAndSettle();
    for (var i = 0;
        i < 40 &&
            find
                .byKey(const ValueKey('confirm-image-import'))
                .evaluate()
                .isEmpty;
        i++) {
      await t.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 10)));
      await t.pump(const Duration(milliseconds: 50));
    }
    expect(find.byKey(const ValueKey('confirm-image-import')), findsOneWidget);
    await t.pumpAndSettle();
    expect(app.workbenchImage, isNull);
    await t.tap(find.byType(CloseButton));
    await t.pumpAndSettle();
    expect(app.workbenchImage, isNull);
  });
  for (final current in ['high', 'medium']) {
    test(
        'retain $current and seed, remember choices across fresh app instances',
        () async {
      SharedPreferences.setMockInitialValues({});
      final dir = Directory.systemTemp.createTempSync();
      addTearDown(() => dir.deleteSync(recursive: true));
      final other = current == 'medium' ? 'high' : 'medium';
      File make(String name, int seed) {
        final model = other == 'medium'
            ? 'nai-diffusion-5-full-medium'
            : 'nai-diffusion-5-full';
        return File('${dir.path}/$name.png')
          ..writeAsBytesSync(
              img.encodePng(img.Image(width: 20, height: 20, textData: {
            'Software': 'NovelAI',
            'Comment': jsonEncode(
                {'model': model, 'prompt': name, 'steps': 14, 'seed': seed})
          })));
      }

      final first = make('first', 22), second = make('second', 33);
      var app = AppState(storage: Storage());
      try {
        app.params
          ..effort = current
          ..seedMode = 'random'
          ..seed = 777;
        final a = await app.previewImageImport(first.path, explicitApply: true);
        expect(a.remembered, containsAll(['model', 'steps', 'seed', 'effort']));
        final selected = {...a.remembered}..removeAll(['effort', 'seed']);
        await app.confirmImageImport(a, ImageImportUse.image, selected);
        expect(app.params.effort, current);
        expect(app.params.seedMode, 'random');
        expect(app.params.seed, 777);
        app.dispose();
        app = AppState(storage: Storage());
        app.params.effort = current;
        final b =
            await app.previewImageImport(second.path, explicitApply: true);
        expect(b.remembered, isNot(contains('effort')));
        expect(b.remembered, isNot(contains('seed')));
        await app.storage.rememberMetadataFields({'steps'}, {'steps'});
        expect(
            await app.storage
                .selectedMetadataFields({'seed', 'effort', 'steps'}),
            {'steps'});
        await app.confirmImageImport(
            b, ImageImportUse.parameters, {...b.remembered, 'effort', 'seed'});
        expect(app.params.effort, other);
        expect(app.params.seed, 33);
        expect(app.params.positivePrompt, 'second');
      } finally {
        app.dispose();
      }
    });
  }
}
