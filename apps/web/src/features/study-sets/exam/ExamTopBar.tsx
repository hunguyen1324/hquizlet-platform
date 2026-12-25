import type { ReactNode } from "react";

import { ExamTimer } from "./ExamTimer";

export function ExamTopBar({
  currentPart,
  questionRange,
  totalQuestions,
  answeredCount,
  timeLeft,
  showTimer = true,
  muted = false,
  canSubmit = true,
  submitted = false,
  fullscreen = false,
  status,
  onExit,
  onToggleFullscreen,
  onShowResult,
  onSubmit,
  onVolumeChange,
}: {
  currentPart: string;
  questionRange: string;
  totalQuestions: number;
  answeredCount: number;
  timeLeft: number;
  showTimer?: boolean;
  muted?: boolean;
  canSubmit?: boolean;
  submitted?: boolean;
  fullscreen?: boolean;
  status?: ReactNode;
  onExit?: () => void;
  onToggleFullscreen?: () => void;
  onShowResult?: () => void;
  onSubmit: () => void;
  onVolumeChange?: () => void;
}) {
  return (
    <div className="flex h-14 shrink-0 items-center gap-3 bg-[#1a2744] px-4 shadow-md">
      {onExit && (
        <button
          type="button"
          onClick={onExit}
          title="Lưu và thoát"
          aria-label="Lưu và thoát"
          className="flex h-8 shrink-0 items-center gap-1 rounded bg-[#2d3f6b] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#3a508a]"
        >
          ← Thoát
        </button>
      )}
      <div className="flex shrink-0 items-center justify-center rounded bg-white px-3 py-1">
        <span className="text-lg font-black tracking-wide text-[#1a2744]">IIG</span>
      </div>
      <div className="min-w-0 truncate text-[15px] font-medium text-white">
        {currentPart}: Questions {questionRange} of {totalQuestions}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {status}
        {onVolumeChange && (
          <button
            type="button"
            onClick={onVolumeChange}
            title={muted ? "Bật âm thanh" : "Tắt âm thanh"}
            aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
            className="flex h-8 w-8 items-center justify-center rounded bg-[#4a90d9] text-sm text-white transition-colors hover:bg-[#3d7fc4]"
          >
            {muted ? "🔇" : "🔊"}
          </button>
        )}
        {onToggleFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={fullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
            aria-label={fullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
            className="flex h-8 w-8 items-center justify-center rounded bg-[#2d3f6b] text-white transition-colors hover:bg-[#3a508a]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d={fullscreen ? "M9 3v6H3m12-6v6h6M3 15h6v6m12-6h-6v6" : "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"} />
            </svg>
          </button>
        )}
        <span className="rounded bg-[#2d3f6b] px-3 py-1.5 text-xs font-bold tabular-nums text-white">
          {answeredCount}/{totalQuestions}
        </span>
        {showTimer && (
          <span className="rounded bg-[#2d3f6b] px-3 py-1.5">
            <ExamTimer secondsLeft={timeLeft} />
          </span>
        )}
        {submitted ? (
          onShowResult && (
            <button
              type="button"
              onClick={onShowResult}
              className="rounded bg-[#ff8c00] px-4 py-1.5 text-sm font-bold text-white transition-colors hover:bg-[#e67e00]"
            >
              Kết quả
            </button>
          )
        ) : (
          <button
            type="button"
            disabled={!canSubmit}
            onClick={onSubmit}
            className="rounded bg-[#ff8c00] px-5 py-1.5 text-sm font-bold text-white transition-colors hover:bg-[#e67e00] disabled:opacity-50"
          >
            Submit
          </button>
        )}
      </div>
    </div>
  );
}
