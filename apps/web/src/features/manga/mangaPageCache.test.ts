import { afterEach, describe, expect, it, vi } from "vitest";

import { buildPrefetchPlan, MangaPageCache } from "./mangaPageCache";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("buildPrefetchPlan", () => {
  it("prioritizes next two spreads ahead then previous spread in double-page mode", () => {
    expect(buildPrefetchPlan(2, 2, 10)).toEqual([4, 5, 6, 7, 1, 0]);
  });

  it("clamps cleanly at boundaries", () => {
    expect(buildPrefetchPlan(0, 2, 4)).toEqual([2, 3]);
    expect(buildPrefetchPlan(3, 1, 4)).toEqual([2]);
  });
});

describe("MangaPageCache", () => {
  it("deduplicates concurrent loads, evicts LRU pages, and revokes ObjectURLs", async () => {
    let seq = 0;
    const createUrl = vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:page-${++seq}`);
    const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const pageFetcher = vi.fn(async (_t: string, _v: number, idx: number) => ({
      page: { img_width: 800, img_height: 1200, blocks: [] },
      revision: idx + 1,
    }));
    const imageFetcher = vi.fn(async () => new Blob([new Uint8Array(100)], { type: "image/webp" }));

    const cache = new MangaPageCache("tok", 7, {
      maxPages: 2,
      fetchers: { page: pageFetcher, image: imageFetcher },
    });

    const [a, b] = await Promise.all([cache.load(0), cache.load(0)]);
    expect(a.url).toBe("blob:page-1");
    expect(b.url).toBe("blob:page-1");
    expect(pageFetcher).toHaveBeenCalledTimes(1);
    expect(imageFetcher).toHaveBeenCalledTimes(1);

    await cache.load(1);
    await cache.load(2);

    // Page 0 should have been evicted and its ObjectURL revoked.
    expect(cache.has(0)).toBe(false);
    expect(cache.has(1)).toBe(true);
    expect(cache.has(2)).toBe(true);
    expect(revokeUrl).toHaveBeenCalledWith("blob:page-1");

    cache.clear();
    expect(revokeUrl).toHaveBeenCalledTimes(3);
    expect(createUrl).toHaveBeenCalledTimes(3);
  });

  it("updates OCR data in place without refetching the image", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:keep-me");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const cache = new MangaPageCache("tok", 9, {
      fetchers: {
        page: async () => ({ page: { img_width: 800, img_height: 1200, blocks: [] }, revision: 1 }),
        image: async () => new Blob(["img"]),
      },
    });

    await cache.load(3);
    cache.updatePageData(3, { page: { img_width: 800, img_height: 1200, blocks: [] }, revision: 2 });
    expect(cache.get(3)?.page.revision).toBe(2);
    expect(cache.get(3)?.url).toBe("blob:keep-me");
    cache.clear();
  });

  it("hydrates all OCR metadata via batch pagesMeta and avoids per-page JSON requests", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:batch");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const pageFetcher = vi.fn(async () => ({
      page: { img_width: 800, img_height: 1200, blocks: [] },
      revision: 99,
    }));
    const pagesMetaFetcher = vi.fn(async () => ({
      volumeId: 11,
      pages: [
        { index: 0, page: { img_width: 800, img_height: 1200, blocks: [] }, revision: 1 },
        { index: 1, page: { img_width: 800, img_height: 1200, blocks: [] }, revision: 2 },
      ],
    }));
    const imageFetcher = vi.fn(async () => new Blob(["webp"], { type: "image/webp" }));

    const cache = new MangaPageCache("tok", 11, {
      fetchers: { page: pageFetcher, pagesMeta: pagesMetaFetcher, image: imageFetcher },
    });

    void cache.preloadMeta();
    const [p0, p1] = await Promise.all([cache.load(0), cache.load(1)]);
    expect(p0.page.revision).toBe(1);
    expect(p1.page.revision).toBe(2);
    expect(pagesMetaFetcher).toHaveBeenCalledTimes(1);
    expect(pageFetcher).toHaveBeenCalledTimes(0);
    expect(imageFetcher).toHaveBeenCalledTimes(2);
    cache.clear();
  });
});
