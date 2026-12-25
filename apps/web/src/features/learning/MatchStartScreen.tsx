// MatchStartScreen — hiện trước khi bắt đầu ghép cặp
import React from "react";
import "./learning.css";

type Props = {
  totalCards: number;
  onStart: (pairCount: number) => void;
};

export function MatchStartScreen({ totalCards, onStart }: Props) {
  const maxPairs = Math.min(totalCards, 20);
  const initialPairs = Math.min(maxPairs, 6);
  const [pairCount, setPairCount] = React.useState(initialPairs);
  const [pairInput, setPairInput] = React.useState(String(initialPairs));

  function applyPairCount(next: number) {
    const clamped = Math.max(2, Math.min(maxPairs, Math.round(next)));
    setPairCount(clamped);
    setPairInput(String(clamped));
  }

  function handleInputChange(raw: string) {
    setPairInput(raw);
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 2 && parsed <= maxPairs) {
      setPairCount(parsed);
    }
  }

  function commitInput() {
    const parsed = parseInt(pairInput, 10);
    if (Number.isNaN(parsed)) {
      setPairInput(String(pairCount));
      return;
    }
    applyPairCount(parsed);
  }

  return (
    <div className="ql-match-start-screen">
      <div className="ql-match-start-icon" aria-hidden="true">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="7" rx="1"/>
          <rect x="14" y="3" width="7" height="7" rx="1"/>
          <rect x="3" y="14" width="7" height="7" rx="1"/>
          <rect x="14" y="14" width="7" height="7" rx="1"/>
          <path d="M7 7l3 3M14 10l3-3M7 14l3-3M14 14l3 3" opacity=".4"/>
        </svg>
      </div>
      <h2 className="ql-match-start-title">Ghép cặp</h2>
      <p className="ql-match-start-desc">
        Ghép các thuật ngữ với định nghĩa tương ứng. Nhanh tay xem bạn mất bao lâu!
      </p>

      <div className="match-start-slider-wrap">
        <label htmlFor="pair-number-input" className="match-start-slider-label">
          Số cặp (2 – {maxPairs}): <strong>{pairCount * 2} thẻ</strong>
        </label>
        <div className="match-pair-stepper">
          <button
            type="button"
            className="match-stepper-btn"
            onClick={() => applyPairCount(pairCount - 1)}
            disabled={pairCount <= 2}
            aria-label="Giảm số cặp"
          >
            −
          </button>
          <div className="match-pair-input-wrap">
            <input
              id="pair-number-input"
              type="number"
              inputMode="numeric"
              min={2}
              max={maxPairs}
              value={pairInput}
              onChange={(e) => handleInputChange(e.target.value)}
              onBlur={commitInput}
              className="match-pair-number"
            />
            <span className="match-pair-unit">cặp</span>
          </div>
          <button
            type="button"
            className="match-stepper-btn"
            onClick={() => applyPairCount(pairCount + 1)}
            disabled={pairCount >= maxPairs}
            aria-label="Tăng số cặp"
          >
            +
          </button>
        </div>
      </div>

      <ul className="ql-match-start-rules">
        <li>Click một thẻ, rồi click thẻ khớp của nó</li>
        <li>Ghép sai → thẻ rung và không bị xóa</li>
        <li>Ghép hết tất cả cặp để hoàn thành</li>
      </ul>
      <button
        id="match-start-btn"
        type="button"
        className="primary-button ql-match-start-btn"
        onClick={() => {
          commitInput();
          onStart(pairCount);
        }}
        autoFocus
      >
        Bắt đầu
      </button>
    </div>
  );
}
