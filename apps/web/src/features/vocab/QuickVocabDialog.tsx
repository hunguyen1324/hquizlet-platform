// QuickVocabDialog — native top-layer <dialog> to save highlighted text to any Flashcard set.
// Uses showModal() so it stacks cleanly ON TOP OF other modal dialogs such as MangaReader.

import React, { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { flashcardApi, studySetApi } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import { LAST_VOCAB_SET_KEY, type QuickVocabDraft } from "./quickVocab";
import "./quick-vocab.css";

type Props = {
  draft: QuickVocabDraft;
  onClose: () => void;
  onSaved: (info: { term: string; setTitle: string; setId: number }) => void;
};

function detectLang(text: string): string {
  if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(text)) return "ja-JP";
  if (/[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i.test(text)) return "vi-VN";
  return "en-US";
}

export function QuickVocabDialog({ draft, onClose, onSaved }: Props) {
  const { token, user } = useAuth();
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const defInputRef = useRef<HTMLInputElement>(null);

  const [term, setTerm] = useState(draft.term);
  const [definition, setDefinition] = useState(draft.definition ?? "");
  const [exampleSentence, setExampleSentence] = useState(draft.exampleSentence ?? "");
  const [hintExplanation, setHintExplanation] = useState(draft.hintExplanation ?? "");
  const [showExtra, setShowExtra] = useState(Boolean(draft.exampleSentence || draft.hintExplanation));
  const [createNew, setCreateNew] = useState(false);
  const [newSetTitle, setNewSetTitle] = useState(draft.suggestedSetTitle ?? "");
  const [selectedSetId, setSelectedSetId] = useState<number>(() => {
    const saved = Number(window.localStorage.getItem(LAST_VOCAB_SET_KEY));
    return Number.isInteger(saved) && saved > 0 ? saved : 0;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const setsQuery = useQuery({
    queryKey: ["quick-vocab-flashcard-sets", user?.id],
    enabled: Boolean(token),
    staleTime: 30_000,
    queryFn: () => studySetApi.list(token, { content_type: "flashcard", sort: "updated", per_page: 100 }),
  });

  const ownSets = React.useMemo(() => setsQuery.data?.items ?? [], [setsQuery.data]);

  // Auto-select last used or first available set when list loads
  useEffect(() => {
    if (createNew) return;
    if (ownSets.length === 0) {
      if (!setsQuery.isLoading) setCreateNew(true);
      return;
    }
    if (!ownSets.some((s) => s.id === selectedSetId)) {
      setSelectedSetId(ownSets[0].id);
    }
  }, [ownSets, selectedSetId, createNew, setsQuery.isLoading]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    const prev = document.activeElement as HTMLElement | null;
    if (!el.open) el.showModal();
    requestAnimationFrame(() => defInputRef.current?.focus());
    return () => {
      if (el.open) el.close();
      prev?.focus?.();
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const cleanTerm = term.trim();
    const cleanDef = definition.trim();
    if (!cleanTerm) {
      setError("Vui lòng nhập thuật ngữ cần lưu.");
      return;
    }
    if (!cleanDef) {
      setError("Vui lòng nhập nghĩa / định nghĩa cho thẻ.");
      defInputRef.current?.focus();
      return;
    }

    setSaving(true);
    setError("");
    try {
      let targetId = selectedSetId;
      let targetTitle = ownSets.find((s) => s.id === selectedSetId)?.title ?? "";

      if (createNew || !targetId) {
        const title = newSetTitle.trim() || "Từ vựng đã lưu";
        const createdSet = await studySetApi.create(token, {
          title,
          description: "Bộ thẻ từ vựng tạo nhanh khi đọc học liệu",
          contentType: "flashcard",
          termLanguage: detectLang(cleanTerm),
          definitionLanguage: "vi-VN",
          visibility: "private",
        });
        targetId = createdSet.id;
        targetTitle = createdSet.title;
        void queryClient.invalidateQueries({ queryKey: ["quick-vocab-flashcard-sets"] });
        void queryClient.invalidateQueries({ queryKey: ["studySets"] });
      }

      await flashcardApi.create(token, targetId, {
        term: cleanTerm,
        definition: cleanDef,
        exampleSentence: exampleSentence.trim() || undefined,
        hintExplanation: hintExplanation.trim() || undefined,
      });

      window.localStorage.setItem(LAST_VOCAB_SET_KEY, String(targetId));
      void queryClient.invalidateQueries({ queryKey: ["studySets"] });
      onSaved({ term: cleanTerm, setTitle: targetTitle || `Bộ thẻ #${targetId}`, setId: targetId });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được từ vựng. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="qv-dialog"
      aria-labelledby="qv-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form className="qv-form" onSubmit={(e) => void handleSubmit(e)}>
        <header className="qv-header">
          <div className="qv-header-title">
            <span className="qv-header-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect width="14" height="14" x="8" y="8" rx="2" />
                <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
              </svg>
            </span>
            <div>
              <h2 id="qv-dialog-title">Lưu nhanh vào thẻ từ vựng</h2>
              <p>Phím tắt: <kbd>Alt</kbd> + <kbd>S</kbd> sau khi bôi đen chữ ở bất kỳ đâu</p>
            </div>
          </div>
          <button type="button" className="qv-close-btn" onClick={onClose} disabled={saving} aria-label="Đóng">
            ×
          </button>
        </header>

        <div className="qv-body">
          <div className="qv-field">
            <label htmlFor="qv-term">Thuật ngữ (mặt trước)</label>
            <input
              id="qv-term"
              type="text"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Từ vựng hoặc cụm từ…"
              maxLength={200}
              disabled={saving}
            />
          </div>

          <div className="qv-field">
            <label htmlFor="qv-def">Định nghĩa / Nghĩa tiếng Việt (mặt sau)</label>
            <input
              ref={defInputRef}
              id="qv-def"
              type="text"
              value={definition}
              onChange={(e) => setDefinition(e.target.value)}
              placeholder="Nhập nghĩa của từ…"
              maxLength={500}
              disabled={saving}
            />
          </div>

          <div className="qv-field">
            <div className="qv-field-row">
              <label htmlFor="qv-set-select">Lưu vào bộ Flashcard</label>
              <button
                type="button"
                className="qv-link-btn"
                onClick={() => setCreateNew((v) => !v)}
                disabled={saving}
              >
                {createNew ? "Chọn bộ có sẵn" : "＋ Tạo bộ thẻ mới"}
              </button>
            </div>

            {createNew ? (
              <input
                id="qv-new-set"
                type="text"
                value={newSetTitle}
                onChange={(e) => setNewSetTitle(e.target.value)}
                placeholder="Ví dụ: Từ vựng truyện Doraemon Tập 1"
                maxLength={120}
                disabled={saving}
              />
            ) : setsQuery.isLoading ? (
              <div className="qv-loading-sets">Đang tải danh sách bộ thẻ…</div>
            ) : (
              <select
                id="qv-set-select"
                value={selectedSetId}
                onChange={(e) => setSelectedSetId(Number(e.target.value))}
                disabled={saving || ownSets.length === 0}
              >
                {ownSets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.flashcardCount ?? s.flashcards?.length ?? 0} thẻ)
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="qv-extra-wrap">
            <button
              type="button"
              className="qv-extra-toggle"
              onClick={() => setShowExtra((v) => !v)}
              aria-expanded={showExtra}
            >
              <span>{showExtra ? "▾ Ẩn ví dụ & ghi chú nguồn" : "▸ Thêm câu ví dụ / ghi chú ngữ cảnh"}</span>
            </button>

            {showExtra && (
              <div className="qv-extra-fields">
                <div className="qv-field">
                  <label htmlFor="qv-example">Câu ví dụ (tự lấy theo ngữ cảnh)</label>
                  <textarea
                    id="qv-example"
                    rows={2}
                    value={exampleSentence}
                    onChange={(e) => setExampleSentence(e.target.value)}
                    placeholder="Câu chứa từ vựng này…"
                    maxLength={500}
                    disabled={saving}
                  />
                </div>
                <div className="qv-field">
                  <label htmlFor="qv-hint">Gợi ý / Nguồn lưu</label>
                  <input
                    id="qv-hint"
                    type="text"
                    value={hintExplanation}
                    onChange={(e) => setHintExplanation(e.target.value)}
                    placeholder="Ví dụ: Truyện · Tập 1 · Trang 12"
                    maxLength={300}
                    disabled={saving}
                  />
                </div>
              </div>
            )}
          </div>

          {error && <p className="qv-error" role="alert">{error}</p>}
        </div>

        <footer className="qv-footer">
          <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>
            Hủy
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? "Đang lưu…" : "Lưu vào bộ thẻ"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
