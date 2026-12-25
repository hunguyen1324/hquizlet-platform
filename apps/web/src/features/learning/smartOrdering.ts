// Smart learning session ordering & short-term micro-spacing (Leitner reinsertion)

const KANJI_RE = /[\u4e00-\u9faf\u3400-\u4dbf]/g;

export function extractKanjiChars(text: string): string[] {
  const matches = text.match(KANJI_RE);
  if (!matches) return [];
  return Array.from(new Set(matches));
}

/**
 * Reinserts a missed card 2–3 cards ahead in the active queue (short-term Leitner
 * micro-spacing) instead of pushing it to the very end of a 20–30 card session,
 * reinforcing short-term recall while the correction is still fresh.
 */
export function requeueWithMicroSpacing(queue: number[], gap = 3): number[] {
  if (queue.length <= 1) return [...queue];
  const [current, ...rest] = queue;
  const insertAt = Math.min(rest.length, Math.max(1, gap));
  return [...rest.slice(0, insertAt), current!, ...rest.slice(insertAt)];
}

export type OrderableLearnCard = {
  flashcardId: number;
  term: string;
};

/**
 * Orders learning items by:
 * 1. SRS due cards first (preserving urgency order from SM-2 due_at ASC)
 * 2. Weak cards (high lapses / low ease_factor)
 * 3. Optional Kanji Graph clustering: groups remaining cards around the
 *    highest-degree shared "root" Kanji hubs in the deck so learners build
 *    associative networks across shared characters.
 */
export function orderLearnItems<T extends OrderableLearnCard>(
  items: T[],
  options: {
    dueCardIds?: number[];
    weakCardIds?: number[];
    prioritizeSrs?: boolean;
    kanjiGraphMode?: boolean;
  } = {},
): T[] {
  if (items.length <= 1) return items;

  const prioritizeSrs = options.prioritizeSrs ?? true;
  const kanjiGraphMode = options.kanjiGraphMode ?? false;

  const dueRank = new Map<number, number>();
  const weakRank = new Map<number, number>();
  if (prioritizeSrs) {
    (options.dueCardIds ?? []).forEach((id, i) => {
      if (!dueRank.has(id)) dueRank.set(id, i);
    });
    (options.weakCardIds ?? []).forEach((id, i) => {
      if (!weakRank.has(id)) weakRank.set(id, i);
    });
  }

  const dueBucket: T[] = [];
  const weakBucket: T[] = [];
  const restBucket: T[] = [];

  for (const item of items) {
    if (dueRank.has(item.flashcardId)) {
      dueBucket.push(item);
    } else if (weakRank.has(item.flashcardId)) {
      weakBucket.push(item);
    } else {
      restBucket.push(item);
    }
  }

  dueBucket.sort((a, b) => (dueRank.get(a.flashcardId) ?? 0) - (dueRank.get(b.flashcardId) ?? 0));
  weakBucket.sort((a, b) => (weakRank.get(a.flashcardId) ?? 0) - (weakRank.get(b.flashcardId) ?? 0));

  if (!kanjiGraphMode) {
    return [...dueBucket, ...weakBucket, ...restBucket];
  }

  return [...dueBucket, ...weakBucket, ...clusterByKanjiGraph(restBucket)];
}

function clusterByKanjiGraph<T extends OrderableLearnCard>(items: T[]): T[] {
  if (items.length <= 2) return items;

  const cardKanji = new Map<number, string[]>();
  const kanjiDegree = new Map<string, number>();

  for (const item of items) {
    const chars = extractKanjiChars(item.term);
    cardKanji.set(item.flashcardId, chars);
    for (const ch of chars) {
      kanjiDegree.set(ch, (kanjiDegree.get(ch) ?? 0) + 1);
    }
  }

  // Sort hubs by descending frequency (strongest "root" Kanji first).
  const hubs = Array.from(kanjiDegree.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1]);

  if (hubs.length === 0) return items;

  const placed = new Set<number>();
  const ordered: T[] = [];

  for (const [hubKanji] of hubs) {
    for (const item of items) {
      if (placed.has(item.flashcardId)) continue;
      const chars = cardKanji.get(item.flashcardId);
      if (chars && chars.includes(hubKanji)) {
        placed.add(item.flashcardId);
        ordered.push(item);
      }
    }
  }

  for (const item of items) {
    if (!placed.has(item.flashcardId)) {
      ordered.push(item);
    }
  }

  return ordered;
}
