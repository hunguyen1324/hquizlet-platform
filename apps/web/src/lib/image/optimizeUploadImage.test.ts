import { describe, expect, it } from "vitest";
import { fitDimensions, optimizeUploadImage, replaceExtWithWebp } from "./optimizeUploadImage";

describe("optimizeUploadImage helpers", () => {
  it("scales dimensions down proportionally when exceeding maxDimension", () => {
    expect(fitDimensions(3200, 1600, 1600)).toEqual({ width: 1600, height: 800, resized: true });
    expect(fitDimensions(1200, 2400, 1600)).toEqual({ width: 800, height: 1600, resized: true });
    expect(fitDimensions(1024, 768, 1600)).toEqual({ width: 1024, height: 768, resized: false });
  });

  it("replaces image extension with .webp cleanly", () => {
    expect(replaceExtWithWebp("flashcard.png")).toBe("flashcard.webp");
    expect(replaceExtWithWebp("my.photo.JPEG")).toBe("my.photo.webp");
    expect(replaceExtWithWebp("untitled")).toBe("untitled.webp");
  });

  it("passes non-compressible formats (GIF/SVG) through unchanged", async () => {
    const gif = new File([new Uint8Array([1, 2, 3])], "anim.gif", { type: "image/gif" });
    expect(await optimizeUploadImage(gif)).toBe(gif);

    const svg = new File(["<svg/>"], "icon.svg", { type: "image/svg+xml" });
    expect(await optimizeUploadImage(svg)).toBe(svg);
  });
});
