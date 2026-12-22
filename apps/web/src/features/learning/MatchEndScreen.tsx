// MatchEndScreen — Quizlet-inspired completion card after finishing Match mode
import React from "react";
import { ProgressSaveStatus } from "./ProgressSaveStatus";
import type { SaveStatus } from "./useProgressSave";
import "./learning.css";

type Props = {
  elapsedMs: number;
  wrongCount: number;
  score: number;
  total: number;
  saveStatus: SaveStatus;
  onRetry: () => void;
  onRestart: () => void;
  onNewRound: () => void;
  onBack?: () => void;
};

function formatTime(ms: number) {
  const tenths = Math.floor(ms / 100);
  const totalSecs = Math.floor(tenths / 10);
  const tenth = tenths % 10;
  if (totalSecs < 60) return `${totalSecs}.${tenth}s`;
  const m = Math.floor(totalSecs / 60).toString().padStart(2, "0");
  const s = (totalSecs % 60).toString().padStart(2, "0");
  return `${m}:${s}.${tenth}`;
}

export function MatchEndScreen({
  elapsedMs,
  wrongCount,
  score,
  total,
  saveStatus,
  onRetry,
  onRestart,
  onNewRound,
}: Props) {
  const pct = total > 0 ? Math.round((score / total) * 100) : 100;
  const accuracy =
    wrongCount === 0
      ? "Tuyệt vời! Bạn ghép chuẩn xác 100%."
      : wrongCount <= 2
        ? "Rất tốt! Thử chơi lại để phá kỷ lục thời gian nhé."
        : "Đã hoàn thành! Luyện thêm vài lượt để nhớ nhanh hơn.";

  return (
    <div className="match-launch-wrap">
      <div className="ql-match-end-screen">
        <div className="ql-match-end-badge" aria-hidden="true">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
            <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
            <path d="M4 22h16" />
            <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
            <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
            <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
          </svg>
        </div>

        <div className="match-launch-copy">
          <h2 className="ql-match-end-title">Hoàn thành ghép thẻ!</h2>
          <p className="ql-match-end-sub">{accuracy}</p>
        </div>

        <div className="ql-match-end-stats">
          <div className="ql-match-stat">
            <span className="ql-match-stat-val">{formatTime(elapsedMs)}</span>
            <span className="ql-match-stat-label">Thời gian</span>
          </div>
          <div className="ql-match-stat">
            <span className="ql-match-stat-val">{pct}%</span>
            <span className="ql-match-stat-label">Chính xác</span>
          </div>
          <div className="ql-match-stat">
            <span className="ql-match-stat-val">{wrongCount}</span>
            <span className="ql-match-stat-label">Lần sai</span>
          </div>
        </div>

        <ProgressSaveStatus status={saveStatus} onRetry={onRetry} />

        <div className="ql-match-end-actions">
          <button type="button" className="secondary-button" onClick={onNewRound}>
            Đổi số cặp
          </button>
          <button type="button" className="primary-button" onClick={onRestart}>
            Chơi lại ngay
          </button>
        </div>
      </div>
    </div>
  );
}
