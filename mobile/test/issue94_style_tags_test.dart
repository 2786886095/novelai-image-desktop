import 'package:flutter_test/flutter_test.dart';
import 'package:novelai_mobile/artist/artist_recipe.dart';
import 'package:novelai_mobile/prompts/v5_artist_weight_repair.dart';

void main() {
  test('explicit style weight survives selection edits and all draw paths', () {
    const pool = '1.65::watercolor ::, sketch';
    expect(toggleCustomTagInPool(pool, 'sketch'), contains('1.65::watercolor'));
    for (final mode in ['always', 'random']) {
      final modes = {'watercolor': mode};
      final batches = [
        drawArtistRecipes(
            pool: const [ArtistTagRecord(1, 'fixture', 100)],
            count: 4,
            drawSeed: 4,
            customTagPool: pool,
            customTagModes: modes,
            minRandomCustomTags: 1,
            maxRandomCustomTags: 1),
        randomizeArtistWeights(
            artistPrompt: 'artist:fixture',
            count: 4,
            drawSeed: 4,
            customTagPool: pool,
            customTagModes: modes,
            minRandomCustomTags: 1,
            maxRandomCustomTags: 1),
        drawAllV5ArtistWeights(
            input: 'artist:fixture',
            count: 4,
            drawSeed: 4,
            customTagPool: pool,
            customTagModes: modes,
            minRandomCustomTags: 1,
            maxRandomCustomTags: 1)
      ];
      for (final rows in batches) {
        expect(rows, hasLength(4));
        for (final r in rows) {
          expect(r.prompt, contains('1.65::watercolor ::'));
        }
      }
    }
  });
}
