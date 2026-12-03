import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'android_prompt_editor_test.dart' show openEditor;

void main() {
  for (final platform in [TargetPlatform.android, TargetPlatform.iOS]) {
    testWidgets(
        'find in current prompt and return to second literal match: $platform',
        (t) async {
      debugDefaultTargetPlatformOverride = platform;
      final c = TextEditingController(text: '🟦蓝发, [Blue.*], [BLUE.*]'),
          revision = ValueNotifier(0);
      final writes = <String>[];
      try {
        await openEditor(t, c, revision, onChanged: writes.add);
        await t.tap(find.byTooltip('在当前提示词中查找'));
        await t.pumpAndSettle();
        await t.enterText(find.byType(TextField).first, 'missing');
        await t.pump();
        expect(find.text('没有匹配项'), findsOneWidget);
        await t.enterText(find.byType(TextField).first, '[blue.*]');
        await t.pump();
        expect(find.text('1/2'), findsOneWidget);
        await t.tap(find.byTooltip('上一处'));
        await t.pump();
        expect(find.text('2/2'), findsOneWidget);
        await t.tap(find.byTooltip('下一处'));
        await t.pump();
        expect(find.text('1/2'), findsOneWidget);
        await t.tap(find.byTooltip('下一处'));
        await t.pump();
        await t.tap(find.byTooltip('返回编辑'));
        await t.pumpAndSettle();
        expect(c.selection.textInside(c.text), '[BLUE.*]');
        expect(writes, isEmpty);
        // Reopen at the selected tag, edit it without dismissing find.
        await t.tap(find.byTooltip('在当前提示词中查找'));
        await t.pumpAndSettle();
        expect(find.text('2/2'), findsOneWidget);
        final body = find.byType(TextField).last;
        final bodyController = t.widget<TextField>(body).controller!;
        const changed = '🟦蓝发, [Blue.*], green, tail';
        await t.showKeyboard(body);
        t.testTextInput.updateEditingValue(const TextEditingValue(
            text: changed, selection: TextSelection.collapsed(offset: 23)));
        await t.pump();
        expect(find.text('1/1'), findsOneWidget);
        expect(c.text, changed);
        expect(writes.last, changed);
        expect(bodyController.selection.extentOffset, 23);
        bodyController.selection = const TextSelection.collapsed(offset: 19);
        await t.pageBack();
        await t.pumpAndSettle();
        expect(c.selection.extentOffset, 19);
        expect(c.text, changed);
      } finally {
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
        c.dispose();
        revision.dispose();
        debugDefaultTargetPlatformOverride = null;
      }
    });
  }
}
