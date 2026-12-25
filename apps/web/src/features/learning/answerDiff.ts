export interface DiffPart {
  value: string;
  added?: boolean;
  removed?: boolean;
}

/**
 * Normalizes an answer string for comparison, optionally stripping
 * parenthetical notes like (...), （...）, [...], 「...」, and quotes.
 */
export function cleanAnswerString(text: string, ignoreParentheses: boolean): string {
  let cleaned = text.normalize("NFKC").toLowerCase().trim();
  if (ignoreParentheses) {
    cleaned = cleaned
      .replace(/\s*\([^()]*\)\s*/g, " ")
      .replace(/\s*（[^（）]*）\s*/g, " ")
      .replace(/\s*\[[^[\]]*\]\s*/g, " ")
      .replace(/\s*「[^「」]*」\s*/g, " ")
      .replace(/["'“”]/g, "");
  }
  return cleaned.replace(/\s+/g, " ").trim();
}

/**
 * Character-level Longest Common Subsequence (LCS) diff between the user's
 * submitted answer (`oldStr`) and the expected answer (`newStr`).
 * Operates on Unicode codepoints via `Array.from` so Japanese/Vietnamese/emoji
 * characters are never split mid-surrogate.
 */
export function computeAnswerDiff(oldStr: string, newStr: string): DiffPart[] {
  const a = Array.from(oldStr);
  const b = Array.from(newStr);
  const n = a.length;
  const m = b.length;

  // Guard against pathological inputs while still diffing all normal flashcard lengths.
  if (n * m > 120_000) {
    const out: DiffPart[] = [];
    if (oldStr) out.push({ value: oldStr, removed: true });
    if (newStr) out.push({ value: newStr, added: true });
    return out;
  }

  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));

  for (let i = 1; i <= n; i++) {
    const row = dp[i]!;
    const prev = dp[i - 1]!;
    const ai = a[i - 1]!.toLocaleLowerCase();
    for (let j = 1; j <= m; j++) {
      if (ai === b[j - 1]!.toLocaleLowerCase()) {
        row[j] = prev[j - 1]! + 1;
      } else {
        row[j] = prev[j]! >= row[j - 1]! ? prev[j]! : row[j - 1]!;
      }
    }
  }

  const raw: DiffPart[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1]!.toLocaleLowerCase() === b[j - 1]!.toLocaleLowerCase()) {
      raw.push({ value: a[i - 1]! });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i]![j - 1]! >= dp[i - 1]![j]!)) {
      raw.push({ value: b[j - 1]!, added: true });
      j--;
    } else {
      raw.push({ value: a[i - 1]!, removed: true });
      i--;
    }
  }
  raw.reverse();

  // Merge consecutive chunks with identical diff flags for crisp rendering.
  const merged: DiffPart[] = [];
  for (const part of raw) {
    const last = merged[merged.length - 1];
    if (last && Boolean(last.added) === Boolean(part.added) && Boolean(last.removed) === Boolean(part.removed)) {
      last.value += part.value;
    } else {
      merged.push(part);
    }
  }
  return merged;
}

/** Standard Levenshtein edit distance on Unicode codepoints. */
export function levenshteinDistance(aStr: string, bStr: string): number {
  const a = Array.from(aStr);
  const b = Array.from(bStr);
  const n = a.length;
  const m = b.length;
  if (n === 0) return m;
  if (m === 0) return n;

  let prev = new Uint16Array(m + 1);
  let curr = new Uint16Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;

  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const del = prev[j]! + 1;
      const ins = curr[j - 1]! + 1;
      const sub = prev[j - 1]! + cost;
      curr[j] = Math.min(del, ins, sub);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[m]!;
}

/**
 * Returns true when two normalized strings are within a small typo tolerance
 * (1 edit for short strings, or up to 15% of length for longer strings).
 */
export function isFuzzyMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const maxLen = Math.max(Array.from(a).length, Array.from(b).length);
  if (maxLen <= 2) return false;
  const dist = levenshteinDistance(a, b);
  return dist <= Math.max(1, Math.floor(maxLen * 0.15));
}

/** Evaluates a written answer locally with optional parentheses stripping and spelling tolerance. */
export function checkWrittenAnswer(
  submitted: string,
  expected: string,
  options: { ignoreParentheses?: boolean; spellingTolerance?: boolean } = {},
): boolean {
  const cleanUser = cleanAnswerString(submitted, false);
  const cleanExact = cleanAnswerString(expected, false);
  if (!cleanUser || !cleanExact) return false;
  if (cleanUser === cleanExact) return true;
  if (options.spellingTolerance && isFuzzyMatch(cleanUser, cleanExact)) return true;

  if (options.ignoreParentheses) {
    const cleanUserOutside = cleanAnswerString(submitted, true);
    const cleanExpectedOutside = cleanAnswerString(expected, true);
    if (cleanExpectedOutside && cleanUserOutside === cleanExpectedOutside) return true;
    if (cleanExpectedOutside && options.spellingTolerance && isFuzzyMatch(cleanUserOutside, cleanExpectedOutside)) {
      return true;
    }
  }
  return false;
}
