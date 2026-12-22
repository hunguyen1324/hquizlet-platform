// QuickVocabCapture — Global listener for highlighting text + Alt+S (or clicking the floating pill)
// Works across the whole app AND responds to custom events from modal surfaces like MangaReader.

import React, { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import {
  QUICK_VOCAB_EVENT,
  isQuickSaveHotkey,
  readCurrentSelection,
  type QuickVocabDraft,
} from "./quickVocab";
import "./quick-vocab.css";

const QuickVocabDialog = React.lazy(() =>
  import("./QuickVocabDialog").then((m) => ({ default: m.QuickVocabDialog })),
);

type FloatingPill = {
  term: string;
  exampleSentence: string;
  x: number;
  y: number;
};

export function QuickVocabCapture() {
  const { token } = useAuth();
  const [pill, setPill] = useState<FloatingPill | null>(null);
  const [draft, setDraft] = useState<QuickVocabDraft | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;

    function handleCustomOpen(e: Event) {
      const detail = (e as CustomEvent<QuickVocabDraft>).detail;
      if (!detail?.term?.trim()) return;
      setPill(null);
      setDraft(detail);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (!isQuickSaveHotkey(e)) return;
      // MangaReader handles Alt+S itself so it can attach story/volume/page context.
      if ((e.target as HTMLElement | null)?.closest(".manga-reader")) return;
      const sel = readCurrentSelection();
      if (!sel) return;
      e.preventDefault();
      e.stopPropagation();
      setPill(null);
      setDraft({
        term: sel.term,
        exampleSentence: sel.exampleSentence || undefined,
      });
    }

    function updatePillFromSelection() {
      const sel = readCurrentSelection();
      if (!sel || !sel.rect || sel.insideEditableInput) {
        setPill(null);
        return;
      }
      // Don't show floating pill outside top-layer modal dialogs (MangaReader has its own button + Alt+S works!)
      if (document.querySelector("dialog[open]")) {
        setPill(null);
        return;
      }
      const x = Math.min(Math.max(sel.rect.left, 90), window.innerWidth - 110);
      const y = sel.rect.top > 56 ? sel.rect.top - 42 : sel.rect.bottom + 8;
      setPill({
        term: sel.term,
        exampleSentence: sel.exampleSentence,
        x,
        y,
      });
    }

    function handleMouseUp() {
      window.setTimeout(updatePillFromSelection, 10);
    }

    function handleMouseDown(e: MouseEvent) {
      if ((e.target as HTMLElement | null)?.closest(".qv-floating-pill")) return;
      setPill(null);
    }

    function handleScroll() {
      setPill(null);
    }

    window.addEventListener(QUICK_VOCAB_EVENT, handleCustomOpen);
    window.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("mouseup", handleMouseUp);
    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("scroll", handleScroll, true);

    return () => {
      window.removeEventListener(QUICK_VOCAB_EVENT, handleCustomOpen);
      window.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [token]);

  if (!token) return null;

  return (
    <>
      {pill && !draft && (
        <button
          type="button"
          className="qv-floating-pill"
          style={{ left: `${pill.x}px`, top: `${pill.y}px` }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const nextDraft: QuickVocabDraft = {
              term: pill.term,
              exampleSentence: pill.exampleSentence || undefined,
            };
            setPill(null);
            setDraft(nextDraft);
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>Lưu từ</span>
          <kbd>Alt+S</kbd>
        </button>
      )}

      {draft && (
        <React.Suspense fallback={null}>
          <QuickVocabDialog
            draft={draft}
            onClose={() => setDraft(null)}
            onSaved={({ term, setTitle, setId }) => {
              setDraft(null);
              window.dispatchEvent(
                new CustomEvent("hquizlet:quick-vocab-saved", { detail: { term, setTitle, setId } }),
              );
              setToast(`Đã lưu "${term}" vào "${setTitle}"`);
              window.setTimeout(() => setToast(null), 3200);
            }}
          />
        </React.Suspense>
      )}

      {toast && (
        <div className="qv-toast" role="status" aria-live="polite">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span>{toast}</span>
        </div>
      )}
    </>
  );
}
