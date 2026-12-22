import { describe, expect, it } from "vitest";
import {
  extractSentenceContext,
  isQuickSaveHotkey,
  normalizeSelectedTerm,
} from "./quickVocab";

describe("quickVocab helpers", () => {
  it("normalizes whitespace and trims selected terms", () => {
    expect(normalizeSelectedTerm("  勉強\n\tする  ")).toBe("勉強 する");
    expect(normalizeSelectedTerm("   ")).toBe("");
    expect(normalizeSelectedTerm("a".repeat(250)).length).toBe(200);
  });

  it("extracts surrounding sentence context for English and Japanese text", () => {
    const en = "Yesterday was rainy. Today I eat an apple at school. Tomorrow is sunny.";
    expect(extractSentenceContext(en, "apple")).toBe("Today I eat an apple at school.");

    const ja = "おはようございます。今日は図書館で勉強します。また明日！";
    expect(extractSentenceContext(ja, "図書館")).toBe("今日は図書館で勉強します。");

    expect(extractSentenceContext("apple", "apple")).toBe("");
  });

  it("matches Alt+S hotkey without colliding with Ctrl+S or plain S", () => {
    expect(isQuickSaveHotkey({ altKey: true, ctrlKey: false, metaKey: false, code: "KeyS", key: "s" } as KeyboardEvent)).toBe(true);
    expect(isQuickSaveHotkey({ altKey: true, ctrlKey: false, metaKey: false, code: "KeyS", key: "ß" } as KeyboardEvent)).toBe(true);
    expect(isQuickSaveHotkey({ altKey: false, ctrlKey: true, metaKey: false, code: "KeyS", key: "s" } as KeyboardEvent)).toBe(false);
    expect(isQuickSaveHotkey({ altKey: false, ctrlKey: false, metaKey: false, code: "KeyS", key: "s" } as KeyboardEvent)).toBe(false);
  });
});
