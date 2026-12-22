// SpacedRepetitionPanel.tsx
// PM: Hiển thị tiến độ Spaced Repetition kiểu Quizlet
// 4 ô: Thẻ mới | Đang học | Sắp thuộc | Thành thạo
// + nút "Học lại từ đầu"

import React from "react";

export type SRStats = {
  newCards: number;
  learning: number;
  almostMastered: number;
  mastered: number;
};

type Props = {
  stats: SRStats;
  onReset?: () => void;
  loading?: boolean;
};

export function SpacedRepetitionPanel({ stats, onReset, loading }: Props) {
  const total = stats.newCards + stats.learning + stats.almostMastered + stats.mastered;
  const masteredPct = total > 0 ? Math.round((stats.mastered / total) * 100) : 0;
  const almostPct = total > 0 ? Math.round((stats.almostMastered / total) * 100) : 0;
  const learningPct = total > 0 ? Math.round((stats.learning / total) * 100) : 0;

  return (
    <div className="sr-panel">
      <div className="sr-panel__header">
        <div className="sr-panel__title-group">
          <span className="sr-panel__icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 20V10" /><path d="M18 20V4" /><path d="M6 20v-4" />
            </svg>
          </span>
          <h3 className="sr-panel__title">Tiến độ ghi nhớ</h3>
          {!loading && total > 0 && (
            <span className="sr-panel__pct-pill">{masteredPct}% thành thạo</span>
          )}
        </div>
        {onReset && (
          <button type="button" className="sr-panel__reset" onClick={onReset} title="Học lại từ đầu">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="1 4 1 10 7 10"/>
              <path d="M3.51 15a9 9 0 1 0 .49-4.15"/>
            </svg>
            Học lại từ đầu
          </button>
        )}
      </div>

      {loading ? (
        <div className="sr-panel__loading">
          <div className="skeleton-row" style={{ height: 64, borderRadius: 12 }} />
        </div>
      ) : (
        <div className="sr-panel__grid">
          <div className="sr-stat sr-stat--new">
            <div className="sr-stat__top">
              <span className="sr-stat__dot" aria-hidden="true" />
              <span className="sr-stat__label">Thẻ mới</span>
            </div>
            <span className="sr-stat__value">{stats.newCards.toLocaleString("vi-VN")}</span>
          </div>

          <div className="sr-stat sr-stat--learning">
            <div className="sr-stat__top">
              <span className="sr-stat__dot" aria-hidden="true" />
              <span className="sr-stat__label">Đang học</span>
            </div>
            <span className="sr-stat__value">{stats.learning.toLocaleString("vi-VN")}</span>
          </div>

          <div className="sr-stat sr-stat--almost">
            <div className="sr-stat__top">
              <span className="sr-stat__dot" aria-hidden="true" />
              <span className="sr-stat__label">Sắp thuộc</span>
            </div>
            <span className="sr-stat__value">{stats.almostMastered.toLocaleString("vi-VN")}</span>
          </div>

          <div className="sr-stat sr-stat--mastered">
            <div className="sr-stat__top">
              <span className="sr-stat__dot" aria-hidden="true" />
              <span className="sr-stat__label">Thành thạo</span>
            </div>
            <span className="sr-stat__value">{stats.mastered.toLocaleString("vi-VN")}</span>
          </div>
        </div>
      )}

      {!loading && total > 0 && (
        <div className="sr-panel__progress-bar" title={`${masteredPct}% thành thạo`}>
          {masteredPct > 0 && <div className="sr-panel__seg sr-panel__seg--mastered" style={{ width: `${masteredPct}%` }} />}
          {almostPct > 0 && <div className="sr-panel__seg sr-panel__seg--almost" style={{ width: `${almostPct}%` }} />}
          {learningPct > 0 && <div className="sr-panel__seg sr-panel__seg--learning" style={{ width: `${learningPct}%` }} />}
        </div>
      )}
    </div>
  );
}
