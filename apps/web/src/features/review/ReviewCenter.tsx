// ReviewCenter — Personalized Smart Review hub (Due cards + Weak cards + Missed Quiz questions)
// Lets students turn their mistakes into a Flashcard deck or Re-test Quiz in 1 click.

import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { reviewQueueApi } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import "./review-center.css";

type Props = {
  onOpenSet: (setId: number) => void;
  onNavigate: (view: string) => void;
};

type Tab = "missed" | "due" | "weak";

export function ReviewCenter({ onOpenSet, onNavigate }: Props) {
  const { token } = useAuth();
  const [tab, setTab] = useState<Tab>("missed");
  const [selectedCards, setSelectedCards] = useState<Record<number, boolean>>({});
  const [selectedQuestions, setSelectedQuestions] = useState<Record<string, boolean>>({});

  const queueQuery = useQuery({
    queryKey: ["personal-review-queue"],
    enabled: Boolean(token),
    staleTime: 15_000,
    queryFn: () => reviewQueueApi.get(token),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Parameters<typeof reviewQueueApi.createSet>[1]) =>
      reviewQueueApi.createSet(token, payload),
    onSuccess: (res) => onOpenSet(res.studySetId),
  });

  const data = queueQuery.data;
  const dueCards = data?.dueCards ?? [];
  const weakCards = data?.weakCards ?? [];
  const missedQuestions = data?.missedQuestions ?? [];

  function toggleCard(id: number, current: boolean) {
    setSelectedCards((prev) => ({ ...prev, [id]: !current }));
  }

  function toggleQuestion(key: string, current: boolean) {
    setSelectedQuestions((prev) => ({ ...prev, [key]: !current }));
  }

  function buildFlashcardReview() {
    const cardIds = new Set<number>();
    for (const c of [...dueCards, ...weakCards]) {
      if (selectedCards[c.flashcardId] ?? true) cardIds.add(c.flashcardId);
    }
    const questions = missedQuestions
      .filter((q) => selectedQuestions[`${q.studySetId}:${q.questionKey}`] ?? true)
      .map((q) => ({ studySetId: q.studySetId, questionKey: q.questionKey }));
    if (cardIds.size === 0 && questions.length === 0) return;
    createMutation.mutate({
      mode: "flashcard",
      flashcardIds: Array.from(cardIds).slice(0, 50),
      questions: questions.slice(0, 50),
    });
  }

  function buildQuizRetest() {
    const questions = missedQuestions
      .filter((q) => selectedQuestions[`${q.studySetId}:${q.questionKey}`] ?? true)
      .map((q) => ({ studySetId: q.studySetId, questionKey: q.questionKey }));
    if (questions.length === 0) return;
    createMutation.mutate({
      mode: "quiz",
      questions: questions.slice(0, 50),
    });
  }

  const totalToReview = data?.summary.totalToReview ?? 0;

  return (
    <div className="rc-page workspace-page">
      <section className="rc-hero-banner" aria-label="Phiên ôn tập đề xuất">
        <div className="rc-hero-copy">
          <span className="rc-hero-eyebrow">ÔN TẬP THÔNG MINH · SPACED REPETITION</span>
          <h1>
            {queueQuery.isLoading
              ? "Đang chuẩn bị danh sách ôn tập…"
              : totalToReview > 0
                ? `${totalToReview} mục đến hạn ôn tập hôm nay`
                : "Trung tâm ôn tập cá nhân"}
          </h1>
          <p>
            Tự động tổng hợp thẻ đến hạn, từ hay nhầm và các câu Quiz bạn từng trả lời sai để ôn lại bằng Flashcard hoặc kiểm tra lại ngay.
          </p>
        </div>
        <div className="rc-hero-actions">
          <button
            type="button"
            className="rc-hero-btn-white"
            disabled={createMutation.isPending || totalToReview === 0}
            onClick={buildFlashcardReview}
          >
            {createMutation.isPending ? "Đang tạo bộ ôn…" : "Ôn ngay bằng Flashcard"}
          </button>
          {missedQuestions.length > 0 && (
            <button
              type="button"
              className="rc-hero-btn-soft"
              disabled={createMutation.isPending}
              onClick={buildQuizRetest}
            >
              Kiểm tra lại {missedQuestions.length} câu Quiz sai
            </button>
          )}
        </div>
      </section>

      <section className="rc-summary-grid" aria-label="Tổng quan ôn tập">
        <button type="button" className={`rc-stat-card${tab === "missed" ? " rc-stat-card--active" : ""}`} onClick={() => setTab("missed")}>
          <span>Câu Quiz từng sai</span>
          <strong>{queueQuery.isLoading ? "…" : data?.summary.missedQuestionsCount ?? 0}</strong>
          <small>Chuyển thành Flashcard hoặc làm lại Quiz</small>
        </button>
        <button type="button" className={`rc-stat-card${tab === "due" ? " rc-stat-card--active" : ""}`} onClick={() => setTab("due")}>
          <span>Thẻ đến hạn hôm nay</span>
          <strong>{queueQuery.isLoading ? "…" : data?.summary.dueCardsCount ?? 0}</strong>
          <small>Theo lịch Spaced Repetition</small>
        </button>
        <button type="button" className={`rc-stat-card${tab === "weak" ? " rc-stat-card--active" : ""}`} onClick={() => setTab("weak")}>
          <span>Từ vựng hay nhầm</span>
          <strong>{queueQuery.isLoading ? "…" : data?.summary.weakCardsCount ?? 0}</strong>
          <small>Từ các phiên Học, Kiểm tra, Ghép thẻ</small>
        </button>
      </section>

      {queueQuery.isError && (
        <div className="message message--error" role="alert">
          Không tải được danh sách ôn tập.{" "}
          <button type="button" className="ghost-button" onClick={() => void queueQuery.refetch()}>Thử lại</button>
        </div>
      )}

      {createMutation.isError && (
        <div className="message message--error" role="alert">
          {createMutation.error instanceof Error ? createMutation.error.message : "Không thể tạo bộ ôn tập."}
        </div>
      )}

      {queueQuery.isLoading ? (
        <div className="loading-overlay" role="status">Đang phân tích lịch sử học tập của bạn…</div>
      ) : totalToReview === 0 ? (
        <div className="empty-panel">
          <h2>Tuyệt vời! Bạn chưa có kiến thức tồn đọng</h2>
          <p>Hoàn thành các phiên Flashcard, Learn hoặc Quiz để hệ thống tự động theo dõi điểm yếu và lên lịch ôn tập cá nhân cho bạn.</p>
          <button type="button" className="primary-button" onClick={() => onNavigate("dashboard")}>
            Mở thư viện học liệu
          </button>
        </div>
      ) : (
        <section className="panel rc-list-panel">
          <div className="rc-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "missed"} className={`rc-tab${tab === "missed" ? " rc-tab--active" : ""}`} onClick={() => setTab("missed")}>
              Câu Quiz từng sai ({missedQuestions.length})
            </button>
            <button type="button" role="tab" aria-selected={tab === "due"} className={`rc-tab${tab === "due" ? " rc-tab--active" : ""}`} onClick={() => setTab("due")}>
              Thẻ đến hạn ({dueCards.length})
            </button>
            <button type="button" role="tab" aria-selected={tab === "weak"} className={`rc-tab${tab === "weak" ? " rc-tab--active" : ""}`} onClick={() => setTab("weak")}>
              Từ hay nhầm ({weakCards.length})
            </button>
          </div>

          {tab === "missed" && (
            missedQuestions.length === 0 ? (
              <p className="rc-empty-note">Chưa có câu hỏi Quiz nào bị làm sai.</p>
            ) : (
              <ul className="rc-list">
                {missedQuestions.map((q) => {
                  const idKey = `${q.studySetId}:${q.questionKey}`;
                  const checked = selectedQuestions[idKey] ?? true;
                  return (
                    <li key={idKey} className="rc-item">
                      <input type="checkbox" checked={checked} onChange={() => toggleQuestion(idKey, checked)} aria-label={`Chọn câu hỏi ${q.questionText}`} />
                      <div className="rc-item-body">
                        <small>{q.studySetTitle}</small>
                        <strong>{q.questionText}</strong>
                        {q.linkedVocabTerms.length > 0 && (
                          <div className="rc-chips">
                            {q.linkedVocabTerms.map((t) => <span key={t} className="rc-chip">{t}</span>)}
                          </div>
                        )}
                      </div>
                      <span className="rc-badge rc-badge--danger">Sai {q.wrongCount}/{q.totalAttempts}</span>
                      <button type="button" className="ghost-button rc-open-btn" onClick={() => onOpenSet(q.studySetId)}>
                        Mở bộ gốc
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          )}

          {(tab === "due" || tab === "weak") && (() => {
            const list = tab === "due" ? dueCards : weakCards;
            if (list.length === 0) {
              return <p className="rc-empty-note">{tab === "due" ? "Hôm nay không có thẻ nào đến hạn ôn." : "Chưa ghi nhận từ vựng hay nhầm."}</p>;
            }
            return (
              <ul className="rc-list">
                {list.map((c) => {
                  const checked = selectedCards[c.flashcardId] ?? true;
                  return (
                    <li key={c.flashcardId} className="rc-item">
                      <input type="checkbox" checked={checked} onChange={() => toggleCard(c.flashcardId, checked)} aria-label={`Chọn thẻ ${c.term}`} />
                      <div className="rc-item-body">
                        <small>{c.studySetTitle}</small>
                        <strong>{c.term}</strong>
                        <p>{c.definition}</p>
                      </div>
                      <span className="rc-badge">
                        {tab === "due" ? `Cấp ${c.masteryLevel}/5` : `Sai ${c.wrongCount} lần`}
                      </span>
                      <button type="button" className="ghost-button rc-open-btn" onClick={() => onOpenSet(c.studySetId)}>
                        Học ngay
                      </button>
                    </li>
                  );
                })}
              </ul>
            );
          })()}
        </section>
      )}
    </div>
  );
}
