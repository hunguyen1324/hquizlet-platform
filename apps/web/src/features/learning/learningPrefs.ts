// LocalStorage persistence for Learn, Test, and Match user preferences.
import { defaultLearnSettings, type LearnSettings } from "./LearnSettingsDialog";
import type { TestSettings } from "./TestSettingsForm";

const LEARN_KEY = "hq.learn.settings.v1";
const TEST_KEY = "hq.test.settings.v1";
const MATCH_KEY = "hq.match.pairCount.v1";

function safeReadJson<T>(key: string): Partial<T> | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Partial<T>) : null;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing or quota exceeded: ignore silently.
  }
}

export function loadLearnSettings(totalCards: number): LearnSettings {
  const defaults = defaultLearnSettings(totalCards);
  const saved = safeReadJson<LearnSettings>(LEARN_KEY);
  if (!saved) return defaults;

  const maxSession = Math.max(2, Math.min(totalCards || 100, 100));
  const merged: LearnSettings = {
    ...defaults,
    ...saved,
    questionTypes:
      Array.isArray(saved.questionTypes) && saved.questionTypes.length > 0
        ? saved.questionTypes
        : defaults.questionTypes,
    perSession: Math.max(
      2,
      Math.min(maxSession, typeof saved.perSession === "number" ? Math.round(saved.perSession) : defaults.perSession),
    ),
  };
  return merged;
}

export function saveLearnSettings(settings: LearnSettings): void {
  safeWriteJson(LEARN_KEY, settings);
}

export function loadTestSettings(totalCards: number): TestSettings {
  const maxCards = Math.max(2, Math.min(totalCards || 20, 100));
  const defaults: TestSettings = {
    limit: Math.min(maxCards, 20),
    questionTypes: ["multipleChoice"],
    askTerm: true,
    ignoreParentheses: true,
  };
  const saved = safeReadJson<TestSettings>(TEST_KEY);
  if (!saved) return defaults;

  return {
    ...defaults,
    ...saved,
    questionTypes:
      Array.isArray(saved.questionTypes) && saved.questionTypes.length > 0
        ? saved.questionTypes
        : defaults.questionTypes,
    limit: Math.max(
      2,
      Math.min(maxCards, typeof saved.limit === "number" ? Math.round(saved.limit) : defaults.limit),
    ),
    ignoreParentheses: saved.ignoreParentheses ?? true,
  };
}

export function saveTestSettings(settings: TestSettings): void {
  safeWriteJson(TEST_KEY, settings);
}

export function loadMatchPairCount(maxPairs: number): number {
  const fallback = Math.min(maxPairs, 6);
  try {
    if (typeof window === "undefined" || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(MATCH_KEY);
    if (!raw) return fallback;
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) return fallback;
    return Math.max(2, Math.min(maxPairs, parsed));
  } catch {
    return fallback;
  }
}

export function saveMatchPairCount(count: number): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(MATCH_KEY, String(count));
  } catch {
    // Ignore storage errors.
  }
}
