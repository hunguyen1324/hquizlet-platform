import { mangaApi, type MangaPageResponse, type MangaPagesMetaResponse } from "../../lib/api/manga";

export type CachedMangaPage = {
  page: MangaPageResponse;
  url: string;
  bytes: number;
};

type Fetchers = {
  page: (token: string, volumeId: number, index: number, signal?: AbortSignal) => Promise<MangaPageResponse>;
  pagesMeta?: (token: string, volumeId: number, signal?: AbortSignal) => Promise<MangaPagesMetaResponse>;
  image: (token: string, volumeId: number, index: number, signal?: AbortSignal) => Promise<Blob>;
};

const defaultFetchers: Fetchers = {
  page: mangaApi.page,
  pagesMeta: mangaApi.pagesMeta,
  image: mangaApi.image,
};

function predecodeImage(url: string) {
  if (typeof Image === "undefined") return;
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  if (typeof img.decode === "function") {
    void img.decode().catch(() => {});
  }
}

/**
 * Computes ordered page indices to prefetch around the current spread:
 * next 2 spreads forward first, then 1 spread back for instant page flips.
 */
export function buildPrefetchPlan(index: number, spread: number, pageCount: number): number[] {
  const step = Math.max(1, spread);
  const visible = new Set<number>();
  for (let i = 0; i < step; i++) visible.add(index + i);

  const candidates: number[] = [];
  // Next 2 spreads ahead (4 pages in 2-page mode, 3 pages in 1-page mode)
  const aheadCount = step === 1 ? 3 : step * 2;
  for (let offset = step; offset < step + aheadCount; offset++) {
    candidates.push(index + offset);
  }
  // Previous spread behind
  for (let offset = 1; offset <= step; offset++) {
    candidates.push(index - offset);
  }

  const seen = new Set<number>();
  const result: number[] = [];
  for (const n of candidates) {
    if (n < 0 || n >= pageCount || visible.has(n) || seen.has(n)) continue;
    seen.add(n);
    result.push(n);
  }
  return result;
}

/**
 * Per-volume bounded LRU cache for decoded manga pages (OCR JSON + ObjectURL).
 * Deduplicates concurrent fetches so prefetching and active rendering share
 * the exact same network request, and revokes ObjectURLs only upon eviction
 * or reader teardown.
 */
export class MangaPageCache {
  private entries = new Map<number, CachedMangaPage>();
  private inflight = new Map<number, Promise<CachedMangaPage>>();
  private metaMap = new Map<number, MangaPageResponse>();
  private metaPromise: Promise<void> | null = null;
  private totalBytes = 0;
  private disposed = false;

  constructor(
    private readonly token: string,
    private readonly volumeId: number,
    private readonly options: { maxPages?: number; maxBytes?: number; fetchers?: Fetchers } = {},
  ) {}

  private get maxPages() {
    return this.options.maxPages ?? 24;
  }

  private get maxBytes() {
    return this.options.maxBytes ?? 64 * 1024 * 1024;
  }

  private get fetchers() {
    return this.options.fetchers ?? defaultFetchers;
  }

  get(index: number): CachedMangaPage | undefined {
    const entry = this.entries.get(index);
    if (!entry) return undefined;
    // Refresh LRU position.
    this.entries.delete(index);
    this.entries.set(index, entry);
    return entry;
  }

  has(index: number): boolean {
    return this.entries.has(index);
  }

  updatePageData(index: number, page: MangaPageResponse) {
    this.metaMap.set(index, page);
    const entry = this.entries.get(index);
    if (!entry) return;
    this.entries.delete(index);
    this.entries.set(index, { ...entry, page });
  }

  /**
   * Fetches all OCR metadata for the volume in a single gzipped request so
   * subsequent page loads only need to fetch the page image (50% fewer RTTs).
   */
  preloadMeta(signal?: AbortSignal): Promise<void> {
    if (this.metaPromise) return this.metaPromise;
    const fetcher = this.fetchers.pagesMeta;
    if (!fetcher) return Promise.resolve();

    this.metaPromise = fetcher(this.token, this.volumeId, signal)
      .then((res) => {
        if (this.disposed) return;
        for (const item of res.pages ?? []) {
          if (!this.metaMap.has(item.index)) {
            this.metaMap.set(item.index, { page: item.page, revision: item.revision });
          }
        }
      })
      .catch(() => {
        // Best-effort optimization: individual page loads fall back to /pages/{index}.
      });
    return this.metaPromise;
  }

  private async resolvePageMeta(index: number): Promise<MangaPageResponse> {
    const preloaded = this.metaMap.get(index);
    if (preloaded) return preloaded;
    if (this.metaPromise) {
      await this.metaPromise;
      const hydrated = this.metaMap.get(index);
      if (hydrated) return hydrated;
    }
    const fetched = await this.fetchers.page(this.token, this.volumeId, index);
    if (!this.disposed) {
      this.metaMap.set(index, fetched);
    }
    return fetched;
  }

  load(index: number, protectedIndices?: Set<number>): Promise<CachedMangaPage> {
    const cached = this.get(index);
    if (cached) return Promise.resolve(cached);

    const existing = this.inflight.get(index);
    if (existing) return existing;

    const promise = Promise.all([
      this.resolvePageMeta(index),
      this.fetchers.image(this.token, this.volumeId, index),
    ])
      .then(([page, blob]) => {
        if (this.disposed) {
          throw new DOMException("Aborted", "AbortError");
        }
        const url = URL.createObjectURL(blob);
        predecodeImage(url);
        const entry: CachedMangaPage = { page, url, bytes: blob.size || 0 };
        this.insert(index, entry, protectedIndices);
        return entry;
      })
      .finally(() => {
        this.inflight.delete(index);
      });

    this.inflight.set(index, promise);
    return promise;
  }

  async prefetch(
    indices: number[],
    options: { concurrency?: number; protectedIndices?: Set<number>; signal?: AbortSignal } = {},
  ): Promise<void> {
    const concurrency = Math.max(1, options.concurrency ?? 2);
    const queue = indices.filter((n) => !this.entries.has(n) && !this.inflight.has(n));
    if (queue.length === 0) return;

    let cursor = 0;
    const worker = async () => {
      while (cursor < queue.length) {
        if (this.disposed || options.signal?.aborted) return;
        const nextIndex = queue[cursor++]!;
        if (this.entries.has(nextIndex)) continue;
        try {
          await this.load(nextIndex, options.protectedIndices);
        } catch {
          // Prefetch is best-effort; visible page load handles error states.
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()));
  }

  private insert(index: number, entry: CachedMangaPage, protectedIndices?: Set<number>) {
    const previous = this.entries.get(index);
    if (previous) {
      this.totalBytes -= previous.bytes;
      URL.revokeObjectURL(previous.url);
      this.entries.delete(index);
    }
    this.entries.set(index, entry);
    this.totalBytes += entry.bytes;

    while (this.entries.size > this.maxPages || (this.totalBytes > this.maxBytes && this.entries.size > 2)) {
      let evicted = false;
      for (const [candidateKey, candidate] of this.entries) {
        if (candidateKey === index || protectedIndices?.has(candidateKey)) continue;
        this.entries.delete(candidateKey);
        this.totalBytes -= candidate.bytes;
        URL.revokeObjectURL(candidate.url);
        evicted = true;
        break;
      }
      if (!evicted) break;
    }
  }

  clear() {
    this.disposed = true;
    for (const entry of this.entries.values()) {
      URL.revokeObjectURL(entry.url);
    }
    this.entries.clear();
    this.inflight.clear();
    this.metaMap.clear();
    this.metaPromise = null;
    this.totalBytes = 0;
  }
}
