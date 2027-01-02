// apps/web/src/features/live/PlayerGame.tsx
// Interactive participant pad: countdown, question prompt, 4 color-coded answer buttons,
// submission feedback, and personal leaderboard highlight.

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { LeaderboardEntry, LiveQuestion } from "./liveApi";
import { LiveLeaderboard } from "./LiveLeaderboard";

interface PlayerGameProps {
  currentQuestion: LiveQuestion | null;
  questionDurationMs: number;
  questionIndex: number;
  hasSubmitted: boolean;
  status: string;
  displayName?: string;
  leaderboard?: LeaderboardEntry[];
  participantId?: string;
  onSubmit: (questionIndex: number, selectedIndex: number) => void;
}

const CHOICE_TONES = ["a", "b", "c", "d"] as const;

export function PlayerGame({
  currentQuestion,
  questionDurationMs,
  questionIndex,
  hasSubmitted,
  status,
  displayName,
  leaderboard = [],
  participantId,
  onSubmit,
}: PlayerGameProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const timerRef = useRef<number | null>(null);

  // Reset selection on new question
  useEffect(() => {
    setSelectedIndex(null);
    setSubmitting(false);
  }, [questionIndex]);

  // Countdown
  useEffect(() => {
    if (status === "QUESTION_OPEN" && currentQuestion?.closesAt) {
      const closesAt = new Date(currentQuestion.closesAt).getTime();
      function tick() {
        const remaining = Math.max(0, Math.ceil((closesAt - Date.now()) / 1000));
        setCountdown(remaining);
        if (remaining > 0) {
          timerRef.current = window.setTimeout(tick, 250);
        }
      }
      tick();
      return () => { if (timerRef.current) clearTimeout(timerRef.current); };
    }
    setCountdown(0);
  }, [status, currentQuestion?.closesAt]);

  const handleSubmit = useCallback(() => {
    if (selectedIndex === null || submitting || hasSubmitted) return;
    setSubmitting(true);
    onSubmit(questionIndex, selectedIndex);
  }, [selectedIndex, submitting, hasSubmitted, onSubmit, questionIndex]);

  const totalSec = Math.max(1, Math.round(questionDurationMs / 1000));
  const timerPct = status === "QUESTION_OPEN" ? Math.min(100, Math.max(0, (countdown / totalSec) * 100)) : 0;
  const showLeaderboard =
    (status === "QUESTION_CLOSED" || status === "LEADERBOARD" || status === "ENDED") &&
    leaderboard.length > 0;

  if (!currentQuestion && status !== "ENDED") {
    return (
      <div className="player-game live-player-pad">
        <div className="live-player-wait-card">
          <span className="live-waiting-dot" aria-hidden="true" />
          <p>Đang chờ Người tổ chức mở câu hỏi tiếp theo…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="player-game live-player-pad">
      {/* ── Player Header ── */}
      <header className="live-stage-head">
        <div className="live-stage-head-left">
          <span className="live-stage-eyebrow">
            PHIẾU TRẢ LỜI NGƯỜI THAM GIA{displayName ? ` · ${displayName}` : ""}
          </span>
          <h1 className="live-stage-title">
            {status === "ENDED" ? "Hoàn thành phiên Live" : `Câu ${questionIndex + 1}`}
          </h1>
        </div>

        {status === "QUESTION_OPEN" && (
          <div
            className={`live-timer-pill${countdown <= 5 ? " is-urgent" : ""}`}
            role="timer"
            aria-live="polite"
            aria-label={`Còn ${countdown} giây`}
          >
            <span>{countdown}s</span>
          </div>
        )}
      </header>

      {status === "QUESTION_OPEN" && (
        <div className="live-timer-track" aria-hidden="true">
          <div
            className={`live-timer-fill${countdown <= 5 ? " is-urgent" : ""}`}
            style={{ width: `${timerPct}%` }}
          />
        </div>
      )}

      {/* ── Question Prompt ── */}
      {currentQuestion && (
        <>
          <div className="live-question-box">
            <h2 className="live-question-text">{currentQuestion.text}</h2>
          </div>

          {/* ── Interactive Color-coded Choices ── */}
          <div className="live-choices-grid" role="group" aria-label="Chọn một đáp án">
            {currentQuestion.choices?.map((choice, i) => {
              const tone = CHOICE_TONES[i % CHOICE_TONES.length];
              const isSelected = selectedIndex === i;
              const disabled = hasSubmitted || status !== "QUESTION_OPEN";
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => !disabled && setSelectedIndex(i)}
                  disabled={disabled}
                  className={`live-choice-tile live-choice-tile--${tone}${isSelected ? " is-selected" : ""}`}
                  aria-pressed={isSelected}
                >
                  <span className="live-choice-letter">{String.fromCharCode(65 + i)}</span>
                  <span className="live-choice-text">{choice}</span>
                  {isSelected && (
                    <span className="live-choice-check" aria-hidden="true">✓</span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* ── Submit / Waiting / Ended Feedback ── */}
      {status === "QUESTION_OPEN" && !hasSubmitted && (
        <div className="live-player-submit-wrap">
          <button
            type="button"
            className="live-join-submit live-player-submit"
            disabled={selectedIndex === null || submitting}
            onClick={handleSubmit}
          >
            {submitting ? "Đang gửi đáp án…" : "Gửi đáp án"}
          </button>
        </div>
      )}

      {hasSubmitted && status === "QUESTION_OPEN" && (
        <div className="live-feedback-banner live-feedback-banner--success" role="status">
          ✓ Đã gửi đáp án! Đang chờ Người tổ chức đóng câu hỏi…
        </div>
      )}

      {status === "QUESTION_CLOSED" && (
        <div className="live-feedback-banner live-feedback-banner--warn" role="status">
          Đã hết giờ cho câu này. Chờ Người tổ chức chuyển sang câu tiếp theo…
        </div>
      )}

      {status === "ENDED" && (
        <div className="live-feedback-banner live-feedback-banner--info" role="status">
          Trò chơi đã kết thúc! Xem bảng xếp hạng tổng kết bên dưới.
        </div>
      )}

      {showLeaderboard && (
        <LiveLeaderboard
          entries={leaderboard}
          highlightParticipantId={participantId}
          title={status === "ENDED" ? "Bảng xếp hạng chung cuộc" : "Bảng xếp hạng sau câu hỏi"}
        />
      )}
    </div>
  );
}
