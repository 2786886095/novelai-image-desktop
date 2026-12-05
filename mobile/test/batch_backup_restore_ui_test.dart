import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:novelai_mobile/screens/data_backup_settings.dart';
import 'package:novelai_mobile/services/data_backup_service.dart';
import 'package:novelai_mobile/state/app_state.dart';
import 'batch_backup_restore_test.dart' show backupWithConflict, password;
import 'batch_source_fixture.dart';

// Keep this a backup UI test: unrelated application boot services are not run.
class _App extends AppState {
  @override
  Future<void> load() async {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  for (final segmented in [false, true]) {
    testWidgets(
        '${segmented ? "segmented" : "full"} restore UI: default keep, explicit replace and result',
        (t) async {
      t.view.devicePixelRatio = 1;
      t.view.physicalSize = const Size(960, 1600);
      addTearDown(t.view.resetPhysicalSize);
      addTearDown(t.view.resetDevicePixelRatio);
      SharedPreferences.setMockInitialValues({});
      FlutterSecureStorage.setMockInitialValues({});
      final app = _App()..settings.language = 'zh-CN';
      addTearDown(app.dispose);
      final file = (await t.runAsync<File>(() async {
        final root = await isolateBatchSources();
        return backupWithConflict(app.storage, root, segmented);
      }))!;
      await t.pumpWidget(ChangeNotifierProvider<AppState>.value(
          value: app,
          child: MaterialApp(
              home: Scaffold(
                  body: SingleChildScrollView(
                      child: DataBackupSettingsPanel(
                          importOnly: true, initialBackupPath: file.path))))));
      Future<void> waitFor(Finder target) async {
        final clock = Stopwatch()..start();
        while (target.evaluate().isEmpty &&
            clock.elapsed < const Duration(seconds: 35)) {
          await t.runAsync(
              () => Future<void>.delayed(const Duration(milliseconds: 45)));
          await t.pump(const Duration(milliseconds: 80));
        }
        expect(target, findsWidgets);
        await t.pump(const Duration(milliseconds: 250));
      }

      Future<void> tap(Finder target) async {
        await waitFor(target);
        await t.ensureVisible(target.last);
        await t.tap(target.last);
        await t.pump();
        await t.pump(const Duration(milliseconds: 300));
      }

      Future<void> unlock() async {
        await waitFor(find.byType(TextField));
        await t.enterText(find.byType(TextField), password);
        await t.pump();
        await tap(find.widgetWithText(FilledButton, '解锁'));
      }

      if (segmented) await unlock();
      final keep = find.byKey(const ValueKey('batch-conflict-keep'));
      final replace = find.byKey(const ValueKey('batch-conflict-replace'));
      await waitFor(keep);
      expect(t.widget<RadioListTile<BatchRestorePolicy>>(keep).groupValue,
          BatchRestorePolicy.keep);
      final submit = find.ancestor(
          of: find.text('导入所选数据'),
          matching: find.byWidgetPredicate(
              (w) => w is FilledButton && w.onPressed != null));
      if (!segmented) {
        await tap(submit);
        await tap(find.widgetWithText(FilledButton, '继续'));
        await waitFor(find.text('批量重绘：已保留本机工程，未替换。'));
      }
      await waitFor(submit);
      await tap(replace);
      expect(t.widget<RadioListTile<BatchRestorePolicy>>(replace).groupValue,
          BatchRestorePolicy.replace);
      await tap(submit);
      await tap(find.widgetWithText(FilledButton, '继续'));
      final confirm = find.widgetWithText(FilledButton, '用备份替换本机工程');
      if (!segmented) {
        await waitFor(confirm);
        await tap(find.widgetWithText(TextButton, '取消'));
        expect(find.text('批量重绘：已保留本机工程，未替换。'), findsOneWidget);
        await tap(submit);
        await tap(find.widgetWithText(FilledButton, '继续'));
      }
      await tap(confirm);
      if (segmented) await unlock();
      await waitFor(find.text('批量重绘：已用备份替换本机工程。'));
      expect(t.widget<RadioListTile<BatchRestorePolicy>>(keep).groupValue,
          BatchRestorePolicy.keep);
      expect(t.takeException(), isNull);
      await t.pumpWidget(const SizedBox.shrink());
    }, timeout: const Timeout(Duration(minutes: 3)));
  }
}
