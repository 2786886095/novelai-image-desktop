import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/style_prompt_segments.dart';

void main() {
  final presets = [
    StylePromptPreset(
      id: 'p1',
      name: '风格1',
      prompt: '0.25::artist:mx2j ::, 0.95::freng ::, 0.86::mikozinn ::',
      group: 'Default',
      createdAt: '2026-01-01T00:00:00Z',
    ),
    StylePromptPreset(
      id: 'p2',
      name: '风格2',
      prompt: '0.9::artist:wlop::',
      group: 'Default',
      createdAt: '2026-01-01T00:00:00Z',
    ),
  ];

  test('unwraps spaced and accidentally nested weights cleanly', () {
    final spaced = unwrapStyleWeight('0.25::artist:mx2j ::');
    expect(spaced.weight, 0.25);
    expect(spaced.content, 'artist:mx2j');

    final nested = unwrapStyleWeight('1.1::0.25::artist:mx2j ::');
    expect(nested.weight, 0.28);
    expect(nested.content, 'artist:mx2j');
  });

  test('groups multi-artist preset and stays grouped after sub-item weight tweaks', () {
    const prompt =
        '0.25::artist:mx2j ::, 0.95::freng ::, 0.86::mikozinn ::, 0.9::artist:wlop::';
    final segments = parseStylePromptSegments(prompt, presets);
    expect(segments, hasLength(2));
    expect(segments.first.label, '风格1');
    expect(segments.first.children, hasLength(3));
    expect(segments.first.children.first.label, 'mx2j');
    expect(segments.first.children.first.weight, 0.25);

    final tweaked = adjustStyleSubItemWeight(prompt, 0, 1, 0.05, presets);
    expect(tweaked,
        '0.25::artist:mx2j::, freng, 0.86::mikozinn::, 0.9::artist:wlop::');
    final after = parseStylePromptSegments(tweaked, presets);
    expect(after, hasLength(2));
    expect(after.first.preset?.id, 'p1');
    expect(isPresetInStylePrompt(tweaked, presets.first, presets), isTrue);
  });

  test('adjusts all child weights without illegal nested :: wrappers', () {
    const prompt = '0.25::artist:mx2j ::, 0.95::freng ::, 0.86::mikozinn ::';
    final bumped = adjustStyleSegmentWeight(prompt, 0, 0.05, presets);
    expect(bumped, '0.3::artist:mx2j::, freng, 0.91::mikozinn::');
  });

  test('removes single sub-artist or whole preset cleanly', () {
    const prompt =
        '0.25::artist:mx2j ::, 0.95::freng ::, 0.86::mikozinn ::, 0.9::artist:wlop::';
    final afterSub = removeStyleSubItem(prompt, 0, 1, presets);
    expect(afterSub,
        '0.25::artist:mx2j ::, 0.86::mikozinn ::, 0.9::artist:wlop::');
    expect(parseStylePromptSegments(afterSub, presets).first.preset?.id, 'p1');

    final afterPreset = removePresetFromStylePrompt(prompt, presets.first, presets);
    expect(afterPreset, '0.9::artist:wlop::');
  });
}
