import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/artist/artist_recipe.dart';
import 'package:novelai_mobile/prompts/v5_artist_weight_repair.dart';

void main() {
  test(
      'fixed weights survive edits; random tags replace rather than nest weights',
      () {
    const pool = '1.653::watercolor ::, sketch, 2::ink ::, grain';
    expect(toggleCustomTagInPool(pool, 'sketch'), contains('1.653::watercolor'));
    const modes = {'ink': 'random', 'grain': 'random'};
    final batches = [
      drawArtistRecipes(
          pool: const [ArtistTagRecord(1, 'fixture', 100)],
          count: 1,
          drawSeed: 4,
          customTagPool: pool,
          customTagModes: modes,
          minCustomTagWeight: .4,
          maxCustomTagWeight: .4,
          minRandomCustomTags: 2,
          maxRandomCustomTags: 2),
      randomizeArtistWeights(
          artistPrompt: 'artist:fixture',
          count: 1,
          drawSeed: 4,
          customTagPool: pool,
          customTagModes: modes,
          minCustomTagWeight: .4,
          maxCustomTagWeight: .4,
          minRandomCustomTags: 2,
          maxRandomCustomTags: 2),
      drawAllV5ArtistWeights(
          input: 'artist:fixture',
          count: 1,
          drawSeed: 4,
          customTagPool: pool,
          customTagModes: modes,
          minWeight: .4,
          maxWeight: .4,
          minRandomCustomTags: 2,
          maxRandomCustomTags: 2),
    ];
    for (final rows in batches) {
      final recipe = rows.single;
      for (final prompt in [
        recipe.prompt,
        fullArtistRecipePrompt(recipe, 'base')
      ]) {
        final tags = prompt.split(',').map((s) => s.trim()).toList();
        for (final token in [
          '1.653::watercolor ::',
          '0.4::sketch ::',
          '0.4::ink ::',
          '0.4::grain ::'
        ]) {
          expect(tags.where((s) => s == token), hasLength(1), reason: prompt);
        }
      }
    }
  });

  test('a numeric prefix without closing markers is not part of the tag name',
      () {
    final entry = customPoolEntries('1.653::watercolor').values.single;
    expect(entry.name, 'watercolor');
    expect(entry.weight, 1.653);
  });

  test('redrawing the same random tag is independent of its saved weight', () {
    List<String> roll(String weight) => drawAllV5ArtistWeights(
          input: 'artist:fixture',
          count: 8,
          drawSeed: 42,
          customTagPool: '$weight::watercolor ::',
          customTagModes: const {'watercolor': 'random'},
          minWeight: .2,
          maxWeight: 1.2,
        ).map((r) => r.prompt.split(',').last.trim()).toList();
    expect(roll('9'), roll('0.01'));
    expect(roll('9').toSet().length, greaterThan(1));
  });
}
