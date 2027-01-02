// apps/web/src/features/live/HostGame.tsx
// Host presenter console: projector-ready question display, read-only choice preview,
// countdown timer, Host flow controls, live leaderboard & connected players.

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { LiveQuestion, LiveSessionStatus, LeaderboardEntry, LiveParticipant } from "./liveApi";
import { LiveLeaderboard } from "./LiveLeaderboard";

interface HostGameProps {
  status: LiveSessionStatus;
  currentQuestion: LiveQuestion | null;
  participants: LiveParticipant[];
  leaderboard: LeaderboardEntry[];
  sessionId: number;
  joinCode?: string;
  questionCount: number;
  questionDurationMs: number;
  currentQuestionIndex: number;
  onStart: () => void;
  onClose: () => void;
  onNext: () => void;
  onEnd: () => void;
}

const HOST_STATUS_LABEL: Record<LiveSessionStatus, string> = {
  LOBBY: "Phòng chờ",
  QUESTION_OPEN: "Đang mở câu hỏi",
  QUESTION_CLOSED: "Đã đóng câu hỏi",
  LEADERBOARD: "Bảng xếp hạng",
  ENDED: "Đã kết thúc",
};

const CHOICE_TONES = ["a", "b", "c", "d"] as const;

export function HostGame({
  status,
  currentQuestion,
  participants,
  leaderboard,
  sessionId,
  joinCode,
  questionCount,
  questionDurationMs,
  currentQuestionIndex,
  onStart,
  onClose,
  onNext,
  onEnd,
}: HostGameProps) {
  const [countdown, setCountdown] = useState(0);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const timerRef = useRef<number | null>(null);

  // Countdown based on server close timestamp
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

  const handleEnd = useCallback(() => {
    if (confirmEnd) {
      onEnd();
      setConfirmEnd(false);
    } else {
      setConfirmEnd(true);
      setTimeout(() => setConfirmEnd(false), 3000);
    }
  }, [confirmEnd, onEnd]);

  const totalSec = Math.max(1, Math.round(questionDurationMs / 1000));
  const timerPct = status === "QUESTION_OPEN" ? Math.min(100, Math.max(0, (countdown / totalSec) * 100)) : 0;
  const isLastQuestion = currentQuestionIndex >= questionCount - 1;

  return (
    <div className="host-game live-host-console">
      {/* ── Host Stage Header ── */}
      <header className="live-stage-head">
        <div className="live-stage-head-left">
          <span className="live-stage-eyebrow">
            BẢNG ĐIỀU KHIỂN HOST · PHÒNG #{sessionId}
            {joinCode ? ` · MÃ ${joinCode}` : ""}
          </span>
          <h1 className="live-stage-title">
            Câu {(currentQuestionIndex ?? 0) + 1} / {questionCount}
          </h1>
        </div>

        <div className="live-stage-head-right">
          <span className={`live-status-badge live-status-badge--${status.toLowerCase()}`}>
            {HOST_STATUS_LABEL[status] ?? status}
          </span>
          {status === "QUESTION_OPEN" && (
            <div
              className={`live-timer-pill${countdown <= 5 ? " is-urgent" : ""}`}
              role="timer"
              aria-live="polite"
            >
              <span>{countdown}s</span>
            </div>
          )}
        </div>
      </header>

      {/* Progress Bar for active timer */}
      {status === "QUESTION_OPEN" && (
        <div className="live-timer-track" aria-hidden="true">
          <div
            className={`live-timer-fill${countdown <= 5 ? " is-urgent" : ""}`}
            style={{ width: `${timerPct}%` }}
          />
        </div>
      )}

      {/* ── Host Action Control Dock ── */}
      <section className="live-host-controls" aria-label="Điều khiển của Người tổ chức">
        <div className="live-host-controls-group">
          {status === "LOBBY" && (
            <button
              type="button"
              className="live-action-btn live-action-btn--primary"
              onClick={onStart}
              disabled={participants.length === 0}
            >
              Bắt đầu trò chơi
            </button>
          )}
          {status === "QUESTION_OPEN" && (
            <button
              type="button"
              className="live-action-btn live-action-btn--primary"
              onClick={onClose}
            >
              Đóng câu hỏi &amp; Hiện bảng điểm
            </button>
          )}
          {(status === "QUESTION_CLOSED" || status === "LEADERBOARD") && !isLastQuestion && (
            <button
              type="button"
              className="live-action-btn live-action-btn--primary"
              onClick={onNext}
            >
              Câu tiếp theo →
            </button>
          )}
          {(status === "QUESTION_CLOSED" || status === "LEADERBOARD") && isLastQuestion && (
            <button
              type="button"
              className="live-action-btn live-action-btn--primary"
              onClick={onEnd}
            >
              Kết thúc &amp; Công bố xếp hạng
            </button>
          )}
        </div>

        {status !== "ENDED" && (
          <button
            type="button"
            className={`live-action-btn live-action-btn--danger${confirmEnd ? " is-confirm" : ""}`}
            onClick={handleEnd}
          >
            {confirmEnd ? "Nhấn lần nữa để kết thúc phòng?" : "Kết thúc phòng"}
          </button>
        )}
      </section>

      {/* ── Main Split: Projector Question Stage + Live Roster/Leaderboard ── */}
      <div className="live-host-grid">
        <section className="live-host-projector" aria-label="Câu hỏi đang trình chiếu">
          {currentQuestion ? (
            <>
              <div className="live-projector-note">
                Chế độ trình chiếu của Người tổ chức — học viên chọn đáp án trên thiết bị cá nhân
              </div>
              <div className="live-question-box">
                <h2 className="live-question-text">{currentQuestion.text}</h2>
              </div>
              {currentQuestion.choices?.length > 0 && (
                <div className="live-choices-grid live-choices-grid--readonly">
                  {currentQuestion.choices.map((choice, i) => {
                    const tone = CHOICE_TONES[i % CHOICE_TONES.length];
                    return (
                      <div key={i} className={`live-choice-tile live-choice-tile--${tone} is-readonly`}>
                        <span className="live-choice-letter">{String.fromCharCode(65 + i)}</span>
                        <span className="live-choice-text">{choice}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="live-empty-stage">
              <p>
                {status === "ENDED"
                  ? "Phiên Live đã kết thúc. Xem bảng xếp hạng tổng kết bên cạnh."
                  : "Chưa có câu hỏi nào đang mở."}
              </p>
            </div>
          )}

          {/* Leaderboard shown directly on Host stage after closing question or ending */}
          {(status === "QUESTION_CLOSED" || status === "LEADERBOARD" || status === "ENDED") &&
            leaderboard.length > 0 && (
              <LiveLeaderboard
                entries={leaderboard}
                title={status === "ENDED" ? "Bảng xếp hạng chung cuộc" : "Bảng xếp hạng hiện tại"}
              />
            )}
        </section>

        {/* Connected Participants Panel */}
        <aside className="live-host-roster" aria-label="Người tham gia trong phòng">
          <div className="live-roster-head">
            <h3>Người tham gia ({participants.length})</h3>
            <span className="live-roster-sub">Trực tiếp</span>
          </div>
          {participants.length === 0 ? (
            <p className="live-roster-empty">Chưa có người chơi nào trong phòng.</p>
          ) : (
            <ul className="live-roster-list">
              {participants.map((p) => {
                const initials = p.displayName.trim().slice(0, 2).toUpperCase() || "?";
                return (
                  <li key={p.id} className="live-player-chip">
                    <span className="live-player-avatar" aria-hidden="true">{initials}</span>
                    <span className="live-player-name">{p.displayName}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
