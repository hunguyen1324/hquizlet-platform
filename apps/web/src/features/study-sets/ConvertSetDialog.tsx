// ConvertSetDialog — Bidirectional Flashcard <-> Quiz conversion modal
import React, { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { convertApi, type ConvertToQuizPayload, type ConvertToFlashcardsPayload } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import type { StudySet } from "../../types";

type Props = {
  set: StudySet;
  mode: "to-quiz" | "to-flashcards";
  itemCount: number;
  onClose: () => void;
  onCreated: (newSetId: number) => void;
};

export function ConvertSetDialog({ set, mode, itemCount, onClose, onCreated }: Props) {
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const isToQuiz = mode === "to-quiz";
  const [title, setTitle] = useState(
    isToQuiz ? `Quiz · ${set.title}` : `Flashcard · ${set.title}`,
  );
  const [direction, setDirection] = useState<NonNullable<ConvertToQuizPayload["direction"]>>("term_to_def");
  const [questionCount, setQuestionCount] = useState(Math.min(Math.max(itemCount, 1), 30));
  const [timeInSeconds, setTimeInSeconds] = useState(20);
  const [strategy, setStrategy] = useState<NonNullable<ConvertToFlashcardsPayload["strategy"]>>("qa");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
    return () => { if (el?.open) el.close(); };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = isToQuiz
        ? await convertApi.toQuiz(token, set.id, {
            title: title.trim() || undefined,
            direction,
            questionCount,
            timeInSeconds,
            visibility,
          })
        : await convertApi.toFlashcards(token, set.id, {
            title: title.trim() || undefined,
            strategy,
            visibility,
          });
      void queryClient.invalidateQueries({ queryKey: ["studySets"] });
      onCreated(res.studySetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể chuyển đổi học phần.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="qv-dialog"
      aria-labelledby="convert-dialog-title"
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
    >
      <form className="qv-form" onSubmit={(e) => void handleSubmit(e)}>
        <header className="qv-header">
          <div className="qv-header-title">
            <span className="qv-header-icon" aria-hidden="true">⇄</span>
            <div>
              <h2 id="convert-dialog-title">
                {isToQuiz ? "Tạo bộ Quiz từ Flashcard" : "Tạo bộ Flashcard từ Quiz"}
              </h2>
              <p>
                {isToQuiz
                  ? "Sinh câu hỏi tự động có đáp án nhiễu thông minh và giữ liên kết 2 chiều với thẻ gốc."
                  : "Trích xuất thẻ ghi nhớ giữ liên kết với bộ Quiz để học sinh ôn tập & tự luyện."}
              </p>
            </div>
          </div>
          <button type="button" className="qv-close-btn" onClick={onClose} disabled={busy} aria-label="Đóng">×</button>
        </header>

        <div className="qv-body">
          <div className="qv-field">
            <label htmlFor="cv-title">Tên bộ học liệu mới</label>
            <input
              id="cv-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              disabled={busy}
            />
          </div>

          {isToQuiz ? (
            <>
              <div className="qv-field">
                <label htmlFor="cv-direction">Kiểu sinh câu hỏi</label>
                <select
                  id="cv-direction"
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as NonNullable<ConvertToQuizPayload["direction"]>)}
                  disabled={busy}
                >
                  <option value="term_to_def">Trắc nghiệm: Thuật ngữ → Định nghĩa</option>
                  <option value="def_to_term">Trắc nghiệm đảo chiều: Định nghĩa → Thuật ngữ</option>
                  <option value="mixed">Hỗn hợp (Trắc nghiệm + Đảo chiều + Điền khuyết)</option>
                  <option value="cloze">Điền vào chỗ trống từ câu ví dụ (Cloze)</option>
                </select>
              </div>
              <div className="qv-field-row" style={{ gap: 12 }}>
                <div className="qv-field" style={{ flex: 1 }}>
                  <label htmlFor="cv-count">Số câu hỏi (tối đa {Math.min(itemCount || 200, 200)})</label>
                  <input
                    id="cv-count"
                    type="number"
                    min={1}
                    max={Math.min(Math.max(itemCount, 1), 200)}
                    value={questionCount}
                    onChange={(e) => setQuestionCount(Number(e.target.value))}
                    disabled={busy}
                  />
                </div>
                <div className="qv-field" style={{ flex: 1 }}>
                  <label htmlFor="cv-time">Thời gian / câu (giây)</label>
                  <input
                    id="cv-time"
                    type="number"
                    min={5}
                    max={300}
                    value={timeInSeconds}
                    onChange={(e) => setTimeInSeconds(Number(e.target.value))}
                    disabled={busy}
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="qv-field">
              <label htmlFor="cv-strategy">Cách trích xuất thẻ ghi nhớ</label>
              <select
                id="cv-strategy"
                value={strategy}
                onChange={(e) => setStrategy(e.target.value as NonNullable<ConvertToFlashcardsPayload["strategy"]>)}
                disabled={busy}
              >
                <option value="qa">Hỏi – Đáp trực tiếp (Câu hỏi → Đáp án đúng + Giải thích)</option>
                <option value="vocab">Gom các từ vựng đã liên kết trong Quiz (tự fallback sang Hỏi–Đáp nếu chưa liên kết)</option>
              </select>
            </div>
          )}

          <div className="qv-field">
            <label htmlFor="cv-vis">Quyền truy cập</label>
            <select
              id="cv-vis"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as "private" | "public")}
              disabled={busy}
            >
              <option value="private">Riêng tư (mặc định)</option>
              <option value="public">Công khai</option>
            </select>
          </div>

          {error && <p className="qv-error" role="alert">{error}</p>}
        </div>

        <footer className="qv-footer">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Hủy</button>
          <button type="submit" className="primary-button" disabled={busy}>
            {busy ? "Đang tạo…" : isToQuiz ? "Tạo bộ Quiz liên kết" : "Tạo bộ Flashcard liên kết"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
