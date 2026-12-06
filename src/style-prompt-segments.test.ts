import { describe, expect, it } from "vitest";
import {
  adjustStyleSegmentWeight,
  adjustStyleSubItemWeight,
  isPresetInStylePrompt,
  parseStylePromptSegments,
  removePresetFromStylePrompt,
  removeStylePromptSegment,
  removeStyleSubItem,
  splitStylePromptAtoms,
  unwrapStyleWeight,
} from "./style-prompt-segments";
import type { StylePromptPreset } from "./types";

const PRESETS: StylePromptPreset[] = [
  {
    id: "p1",
    name: "风格1",
    prompt: "0.25::artist:mx2j ::, 0.95::freng ::, 0.86::mikozinn ::",
    group: "Default",
    createdAt: "2026-01-01T00:00:00Z",
    previewImages: [{ id: "img1", name: "cover.png", filePath: "/cover.png", fileUrl: "local-media://cover.png", createdAt: "2026-01-01T00:00:00Z" }],
  },
  {
    id: "p2",
    name: "风格2",
    prompt: "0.9::artist:wlop::",
    group: "Default",
    createdAt: "2026-01-01T00:00:00Z",
    previewImages: [],
  },
];

describe("style-prompt-segments", () => {
  it("splits top-level commas while preserving commas inside weights and brackets", () => {
    expect(splitStylePromptAtoms("0.85::artist:a, artist:b::, {artist:c, artist:d}, 0.25::artist:mx2j ::")).toEqual([
      "0.85::artist:a, artist:b::",
      "{artist:c, artist:d}",
      "0.25::artist:mx2j ::",
    ]);
  });

  it("unwraps spaced and accidentally nested weights cleanly without producing double wrappers", () => {
    expect(unwrapStyleWeight("0.25::artist:mx2j ::")).toEqual({ weight: 0.25, content: "artist:mx2j" });
    expect(unwrapStyleWeight("1.1::0.25::artist:mx2j ::")).toEqual({ weight: 0.28, content: "artist:mx2j" });
    expect(unwrapStyleWeight("year 2026::")).toEqual({ weight: null, content: "year 2026" });
  });

  it("groups multi-artist presets into one expandable segment with children and keeps matching after sub-item weight tweaks", () => {
    const prompt = "0.25::artist:mx2j ::, 0.95::freng ::, 0.86::mikozinn ::, 0.9::artist:wlop::";
    const segments = parseStylePromptSegments(prompt, PRESETS);
    expect(segments).toHaveLength(2);
    expect(segments[0]).toMatchObject({ label: "风格1", coverUrl: "local-media://cover.png" });
    expect(segments[0].children).toHaveLength(3);
    expect(segments[0].children[0]).toMatchObject({ label: "mx2j", weight: 0.25 });
    expect(segments[0].children[1]).toMatchObject({ label: "freng", weight: 0.95 });

    // Tweak second child artist weight: preset must stay grouped!
    const tweaked = adjustStyleSubItemWeight(prompt, 0, 1, 0.05, PRESETS);
    expect(tweaked).toBe("0.25::artist:mx2j::, freng, 0.86::mikozinn::, 0.9::artist:wlop::");
    const afterTweak = parseStylePromptSegments(tweaked, PRESETS);
    expect(afterTweak).toHaveLength(2);
    expect(afterTweak[0].preset?.id).toBe("p1");
    expect(afterTweak[0].children[1]).toMatchObject({ label: "freng", weight: null });
    expect(isPresetInStylePrompt(tweaked, PRESETS[0], PRESETS)).toBe(true);
  });

  it("adjusts all child weights together when tweaking a multi-artist preset without nesting ::", () => {
    const prompt = "0.25::artist:mx2j ::, 0.95::freng ::, 0.86::mikozinn ::";
    const bumped = adjustStyleSegmentWeight(prompt, 0, 0.05, PRESETS);
    expect(bumped).toBe("0.3::artist:mx2j::, freng, 0.91::mikozinn::");
    expect(bumped).not.toMatch(/::[^,]*::[^,]*::/);
  });

  it("removes a single child artist from inside an expanded preset and keeps remaining artists grouped", () => {
    const prompt = "0.25::artist:mx2j ::, 0.95::freng ::, 0.86::mikozinn ::, 0.9::artist:wlop::";
    const afterRemove = removeStyleSubItem(prompt, 0, 1, PRESETS);
    expect(afterRemove).toBe("0.25::artist:mx2j ::, 0.86::mikozinn ::, 0.9::artist:wlop::");
    const parsed = parseStylePromptSegments(afterRemove, PRESETS);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].preset?.id).toBe("p1");
    expect(parsed[0].children).toHaveLength(2);
  });

  it("removes a whole preset or segment cleanly without dangling commas", () => {
    const prompt = "0.25::artist:mx2j ::, 0.95::freng ::, 0.86::mikozinn ::, 0.9::artist:wlop::";
    expect(removeStylePromptSegment(prompt, 0, PRESETS)).toBe("0.9::artist:wlop::");
    expect(removePresetFromStylePrompt(prompt, PRESETS[0], PRESETS)).toBe("0.9::artist:wlop::");
  });
});
