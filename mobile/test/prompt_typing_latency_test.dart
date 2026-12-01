import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/state/app_state.dart';

class CountingStorage extends Storage {
  final writes = <String>[];
  @override
  Future<void> setParams(GenerateParams p) async {
    writes.add(p.positivePrompt);
  }
}

void main() {
  testWidgets('long Android prompt: latest text is live, side effects coalesce',
      (t) async {
    final store = CountingStorage(), state = AppState(storage: store);
    var signals = 0;
    state.addListener(() => signals++);
    var value = 'blue hair, ' * 2000;
    try {
      for (var i = 0; i < 24; i++) {
        value += '${i % 10}';
        state.setTypingParam((p) => p.positivePrompt = value);
        expect(state.params.positivePrompt, value);
        await t.pump(const Duration(milliseconds: 16));
      }
      final during = store.writes.length;
      await t.pump(const Duration(milliseconds: 600));
      expect(store.writes.last, value);
      expect(during, 0);
      expect(store.writes.length, 1);
      expect(signals, 1);
      state.setTypingParam((p) => p.positivePrompt = 'final');
      state.flushPromptTyping();
      expect(store.writes.last, 'final');
      await t.pump(const Duration(seconds: 1));
      expect(store.writes.length, 2);
    } finally {
      state.dispose();
    }
  });
}
