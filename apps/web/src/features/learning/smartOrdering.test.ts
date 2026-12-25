import { describe, expect, it } from "vitest";
import { extractKanjiChars, orderLearnItems, requeueWithMicroSpacing } from "./smartOrdering";

describe("requeueWithMicroSpacing", () => {
  it("reinserts a missed card 3 positions ahead instead of the very end", () => {
    expect(requeueWithMicroSpacing([0, 1, 2, 3, 4, 5, 6], 3)).toEqual([1, 2, 3, 0, 4, 5, 6]);
  });

  it("clamps cleanly near the end of the session", () => {
    expect(requeueWithMicroSpacing([0, 1], 3)).toEqual([1, 0]);
    expect(requeueWithMicroSpacing([0], 3)).toEqual([0]);
  });
});

describe("orderLearnItems (SRS + Kanji Graph)", () => {
  const deck = [
    { flashcardId: 1, term: "cat" },
    { flashcardId: 2, term: "学校" },
    { flashcardId: 3, term: "dog" },
    { flashcardId: 4, term: "学生" },
    { flashcardId: 5, term: "大学" },
    { flashcardId: 6, term: "先生" },
  ];

  it("extracts unique CJK Kanji characters", () => {
    expect(extractKanjiChars("学校・学生")).toEqual(["学", "校", "生"]);
    expect(extractKanjiChars("english 123")).toEqual([]);
  });

  it("surfaces due SRS cards first, then weak cards, then clusters by strongest root Kanji", () => {
    const ordered = orderLearnItems(deck, {
      dueCardIds: [3],
      weakCardIds: [1],
      prioritizeSrs: true,
      kanjiGraphMode: true,
    });
    // Due card 3 first, weak card 1 second, then the '学' hub (2, 4, 5), then '生' (6)
    expect(ordered.map((x) => x.flashcardId)).toEqual([3, 1, 2, 4, 5, 6]);
  });
});
