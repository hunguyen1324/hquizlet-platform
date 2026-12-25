import React from "react";
import { computeAnswerDiff } from "./answerDiff";
import { speakCardText } from "./speechAudio";

function DiffLine({
  userAnswer,
  correctAnswer,
  mode,
}: {
  userAnswer: string;
  correctAnswer: string;
  mode: "user" | "correct";
}) {
  const parts = React.useMemo(
    () => computeAnswerDiff(userAnswer, correctAnswer),
    [userAnswer, correctAnswer],
  );

  return (
    <span className="diff-line">
      {parts.map((part, idx) => {
        if (mode === "user") {
          if (part.removed) {
            return (
              <mark key={idx} className="diff-mark diff-mark--wrong">
                {part.value}
              </mark>
            );
          }
          if (part.added) return null;
          return <span key={idx}>{part.value}</span>;
        }
        if (part.added) {
          return (
            <mark key={idx} className="diff-mark diff-mark--expected">
              {part.value}
            </mark>
          );
        }
        if (part.removed) return null;
        return <span key={idx}>{part.value}</span>;
      })}
    </span>
  );
}

export function WrittenDiffFeedback({
  userAnswer,
  correctAnswer,
  requireRetype = false,
  token,
  compact = false,
}: {
  userAnswer: string;
  correctAnswer: string;
  requireRetype?: boolean;
  token?: string;
  compact?: boolean;
}) {
  return (
    <div className={`written-diff-card${compact ? " written-diff-card--compact" : ""}`} role="status">
      <div className="written-diff-row">
        <span className="written-diff-label written-diff-label--user">Câu trả lời của bạn:</span>
        <div className="written-diff-box">
          {userAnswer.trim() ? (
            <DiffLine userAnswer={userAnswer} correctAnswer={correctAnswer} mode="user" />
          ) : (
            <span className="written-diff-empty">(Bỏ trống)</span>
          )}
        </div>
      </div>

      <div className="written-diff-row">
        <span className="written-diff-label written-diff-label--correct">Đáp án đúng là:</span>
        <div className="written-diff-correct-wrap">
          <div className="written-diff-box written-diff-box--correct">
            <DiffLine userAnswer={userAnswer} correctAnswer={correctAnswer} mode="correct" />
          </div>
          <button
            type="button"
            className="written-diff-audio-btn"
            onClick={() => speakCardText(correctAnswer, { token })}
            title="Nghe phát âm đáp án đúng"
            aria-label="Nghe phát âm đáp án đúng"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          </button>
        </div>
      </div>

      {requireRetype && (
        <p className="written-diff-retype-hint">
          Vui lòng gõ lại chính xác đáp án vào ô ở trên để đi tiếp.
        </p>
      )}
    </div>
  );
}
