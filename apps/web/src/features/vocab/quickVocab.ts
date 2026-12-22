// Shared helpers & custom event bus for Highlight-to-Save Vocabulary (Alt+S)

export type QuickVocabDraft = {
  term: string;
  definition?: string;
  exampleSentence?: string;
  hintExplanation?: string;
  suggestedSetTitle?: string;
};

export const QUICK_VOCAB_EVENT = "hquizlet:quick-save-vocab";
export const LAST_VOCAB_SET_KEY = "hquizlet-quick-vocab-set-id";

/** Trigger the quick-save vocabulary dialog from anywhere (e.g., MangaReader, Quiz, Video). */
export function openQuickVocabSave(draft: QuickVocabDraft) {
  window.dispatchEvent(new CustomEvent<QuickVocabDraft>(QUICK_VOCAB_EVENT, { detail: draft }));
}

/** Clean up selected text (collapse excessive whitespace, trim, cap length). */
export function normalizeSelectedTerm(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, 200);
}

/** Extract surrounding sentence context from a full block of text around a selected substring. */
export function extractSentenceContext(fullText: string, selected: string, maxLen = 280): string {
  const cleanFull = fullText.replace(/\s+/g, " ").trim();
  const cleanSel = selected.replace(/\s+/g, " ").trim();
  if (!cleanFull || !cleanSel || cleanFull === cleanSel) return "";

  const idx = cleanFull.indexOf(cleanSel);
  if (idx === -1) return cleanFull.slice(0, maxLen);

  // Find nearest sentence boundaries (. ! ? 。 ！ ？ \n)
  const before = cleanFull.slice(0, idx);
  const after = cleanFull.slice(idx + cleanSel.length);
  const startMatch = before.match(/.*[.!?。！？]\s*/);
  const start = startMatch ? startMatch[0].length : Math.max(0, idx - 80);
  const endRel = after.search(/[.!?。！？]/);
  const end = endRel >= 0 ? idx + cleanSel.length + endRel + 1 : Math.min(cleanFull.length, idx + cleanSel.length + 100);
  const sentence = cleanFull.slice(start, end).trim();
  if (!sentence || sentence === cleanSel) return "";
  return sentence.length > maxLen ? `${sentence.slice(0, maxLen - 1)}…` : sentence;
}

/** Read currently highlighted text from either a focused textarea/input or DOM Selection. */
export function readCurrentSelection(): {
  term: string;
  exampleSentence: string;
  rect: { left: number; top: number; bottom: number; width: number } | null;
  insideEditableInput: boolean;
} | null {
  const active = document.activeElement;
  if (active instanceof HTMLTextAreaElement || (active instanceof HTMLInputElement && /^(text|search)$/i.test(active.type))) {
    const start = active.selectionStart ?? 0;
    const end = active.selectionEnd ?? 0;
    if (end > start) {
      const term = normalizeSelectedTerm(active.value.slice(start, end));
      if (term) {
        const exampleSentence = extractSentenceContext(active.value, term);
        const box = active.getBoundingClientRect();
        return {
          term,
          exampleSentence,
          rect: { left: box.left + box.width / 2, top: box.top, bottom: box.bottom, width: box.width },
          insideEditableInput: !active.readOnly,
        };
      }
    }
    return null;
  }

  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const term = normalizeSelectedTerm(sel.toString());
  if (!term) return null;

  const range = sel.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  const anchorEl = range.commonAncestorContainer instanceof Element
    ? range.commonAncestorContainer
    : range.commonAncestorContainer.parentElement;

  // Avoid triggering inside the quick-vocab dialog itself
  if (anchorEl?.closest(".qv-dialog")) return null;

  const blockEl = anchorEl?.closest("p, li, div, article, blockquote, td, section, span") ?? anchorEl;
  const exampleSentence = blockEl?.textContent
    ? extractSentenceContext(blockEl.textContent, term)
    : "";

  return {
    term,
    exampleSentence,
    rect: rect.width > 0 || rect.height > 0
      ? { left: rect.left + rect.width / 2, top: rect.top, bottom: rect.bottom, width: rect.width }
      : null,
    insideEditableInput: false,
  };
}

/** Check whether a keyboard event is the Quick-Save hotkey (Alt+S). */
export function isQuickSaveHotkey(e: KeyboardEvent): boolean {
  if (!e.altKey || e.ctrlKey || e.metaKey) return false;
  return e.code === "KeyS" || e.key.toLowerCase() === "s";
}
