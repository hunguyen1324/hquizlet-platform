import React from "react";
import type { ProtectedQuizView } from "../../../lib/api/protectedQuiz";
import { ViewerWatermark } from "../../../components/learning/ViewerWatermark";
import { CustomAudioPlayer } from "../exam/ExamQuestionLayout";
import { QuizQuestionView } from "./QuizQuestionView";
import { formatClock, isTypingTarget } from "./quizHelpers";

export function QuizSessionDefault({ view, answers, pending, flags, onToggleFlag, timeLeft, busy, audio, status, onNavigate, onAnswer, onExit, onRequestSubmit, onOpenNavigator, onBackToResult }: {
  view: ProtectedQuizView;
  status?: React.ReactNode;
  answers: Record<number, string>;
  pending: Record<number, string>;
  flags: boolean[];
  onToggleFlag: () => void;
  timeLeft: number;
  busy: boolean;
  audio: { url?: string; error: string; retry: () => void };
  onNavigate: (index: number) => void;
  onAnswer: (index: number, value: string) => void;
  onExit: () => void;
  onRequestSubmit: () => void;
  onOpenNavigator: () => void;
  onBackToResult: () => void;
}) {
  const total = view.manifest?.length ?? view.total;
  const index = view.currentIndex;
  const item = view.page.find((p) => p.index === index) ?? view.page[0];
  const answeredCount = view.answered;
  const last = index >= total - 1;
  const showTimer = !!view.deadline && !view.submitted;
  const canAdvance = !view.instant || view.submitted || answers[index] !== undefined;

  const goNext = React.useCallback(() => {
    if (index < total - 1) onNavigate(index + 1);
    else if (!view.submitted) onRequestSubmit();
  }, [index, total, onNavigate, onRequestSubmit, view.submitted]);
  const goPrev = React.useCallback(() => { if (index > 0) onNavigate(index - 1); }, [index, onNavigate]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (busy || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      if (document.querySelector("[role='dialog']")) return;
      if (e.key === "ArrowRight" || (e.key === "Enter" && canAdvance && !(e.target instanceof HTMLButtonElement))) { e.preventDefault(); goNext(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); goPrev(); }
      else if (e.key.toLowerCase() === "f" && !view.submitted) { e.preventDefault(); onToggleFlag(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, canAdvance, goNext, goPrev, onToggleFlag, view.submitted]);

  // Keep the next question at the top, like turning a page.
  const scroller = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [index]);

  const audioNode = item?.hasAudio ? (audio.url
    ? <CustomAudioPlayer key={audio.url} src={audio.url} srtText={item.question.srtText} muted={false} />
    : audio.error
      ? <div className="quiz-player-error" role="alert">{audio.error} <button onClick={audio.retry}>Thử lại</button></div>
      : <p className="quiz-player-hint" role="status">Đang chuẩn bị âm thanh…</p>) : null;

  return <div className="quiz-player-shell">
    <ViewerWatermark />
    {busy && <div className="quiz-player-loadbar" role="progressbar" aria-label="Đang lưu" />}
    <header className="quiz-player-top">
      <button className="quiz-player-btn" onClick={view.submitted ? onBackToResult : onExit}>{view.submitted ? "← Kết quả" : "← Lưu và thoát"}</button>
      <div className="quiz-player-top-progress">
        <div><span>Câu {view.manifest?.[index]?.number ?? index + 1}/{total}</span><span className="quiz-player-muted">Đã trả lời {answeredCount}</span></div>
        <div className="quiz-player-bar" aria-hidden="true"><span style={{ width: `${((index + 1) / total) * 100}%` }} /></div>
      </div>
      {showTimer && <span className={`quiz-player-timer${timeLeft <= 300 ? " low" : ""}`} role="timer" aria-label="Thời gian còn lại">{formatClock(timeLeft)}</span>}
      {!view.submitted && <button className="quiz-player-btn primary keep-label" onClick={onRequestSubmit}><span className="quiz-player-btn-label">Nộp bài</span></button>}
    </header>

    <div className="quiz-player-scroll" ref={scroller}>
      {status}
      {item
        ? <QuizQuestionView key={`${view.id}:${item.index}`} item={item} number={view.manifest?.[item.index]?.number ?? item.index + 1} total={total}
            answer={answers[item.index]} pendingValue={pending[item.index]} result={view.results[item.index]} instant={view.instant} submitted={view.submitted} busy={busy}
            audio={audioNode} onAnswer={(v) => onAnswer(item.index, v)} />
        : <div className="quiz-player-column" aria-busy="true"><p className="quiz-player-hint">Đang tải câu hỏi…</p></div>}
    </div>

    <footer className="quiz-player-bottom">
      <div className="quiz-player-bottom-side">
        <button className="quiz-player-btn flag" aria-pressed={flags[index] ?? false} onClick={onToggleFlag} disabled={view.submitted} title="Đánh dấu để xem lại (phím F)">
          <span aria-hidden="true">{flags[index] ? "★" : "☆"}</span><span className="quiz-player-btn-label">Đánh dấu</span>
        </button>
        <button className="quiz-player-btn keep-label" onClick={onOpenNavigator}><span aria-hidden="true">▦</span><span className="quiz-player-btn-label">Danh sách câu</span></button>
      </div>
      <div className="quiz-player-bottom-side">
        <button className="quiz-player-btn" onClick={goPrev} disabled={busy || index === 0} title="Câu trước (←)"><span aria-hidden="true">←</span><span className="quiz-player-btn-label">Câu trước</span></button>
        <button className={`quiz-player-btn${canAdvance ? " primary" : ""}`} onClick={goNext} disabled={busy || (view.submitted && last)} title="Câu sau (→)">
          <span className="quiz-player-btn-label">{last && !view.submitted ? "Nộp bài" : "Câu sau"}</span><span aria-hidden="true">→</span>
        </button>
      </div>
    </footer>
  </div>;
}
