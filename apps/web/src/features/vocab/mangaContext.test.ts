import { describe, expect, it } from "vitest";
import {
  buildMangaDeepLink,
  buildYouTubeClipUrl,
  formatVideoTimestamp,
  highlightTermInSentence,
} from "./MangaContextPanel";

describe("MangaContextPanel helpers", () => {
  it("highlights all occurrences of a Japanese or English term inside a manga sentence", () => {
    expect(highlightTermInSentence("あなたは、この家の異常さがわかるだろうか", "異常")).toEqual([
      { text: "あなたは、この家の", hit: false },
      { text: "異常", hit: true },
      { text: "さがわかるだろうか", hit: false },
    ]);

    expect(highlightTermInSentence("Hello world, hello!", "HELLO")).toEqual([
      { text: "Hello", hit: true },
      { text: " world, ", hit: false },
      { text: "hello", hit: true },
      { text: "!", hit: false },
    ]);
  });

  it("builds a clean deep-link URL with volume, page, block, and query", () => {
    const url = buildMangaDeepLink(
      {
        volumeId: 12,
        classId: 0,
        title: "ngoi nha la",
        volume: "Tập 1",
        pageIndex: 2,
        pageNumber: 3,
        blockIndex: 1,
        sentence: "異常さがわかるだろうか",
        box: [0, 0, 100, 100],
      },
      "異常",
    );
    expect(url).toBe("/manga?volume=12&page=2&block=1&q=%E7%95%B0%E5%B8%B8");
  });

  it("formats video cue timestamps and builds clipped YouTube embed URLs", () => {
    expect(formatVideoTimestamp(0)).toBe("00:00");
    expect(formatVideoTimestamp(84.7)).toBe("01:24");
    expect(formatVideoTimestamp(3665)).toBe("1:01:05");

    const clip = buildYouTubeClipUrl("abc123XYZ00", 42.6, 46.2);
    expect(clip).toContain("https://www.youtube-nocookie.com/embed/abc123XYZ00?");
    expect(clip).toContain("start=42");
    expect(clip).toContain("end=48");
    expect(clip).toContain("autoplay=1");
  });
});
