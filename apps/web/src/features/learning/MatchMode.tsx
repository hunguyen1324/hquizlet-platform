// MatchMode — Quizlet-inspired single-step launch, tenths-of-a-second timer, tactile tile board
import React from "react";
import { useAuth } from "../auth/AuthContext";
import { quizApi, type QuizAnswer, type QuizGeneratedItem } from "../../lib/api/client";
import type { Flashcard } from "./types";
import type { CardResult } from "./progressContract";
import { LearningEmptyState } from "../../components/learning/LearningEmptyState";
import { useProgressSave } from "./useProgressSave";
import { useQuizGeneration } from "./useQuizGeneration";
import { MatchEndScreen } from "./MatchEndScreen";
import { ViewerWatermark } from "../../components/learning/ViewerWatermark";
import { loadMatchPairCount, saveMatchPairCount } from "./learningPrefs";
import "./learning.css";

type Props = { cards: Flashcard[]; studySetId: number; title?: string; totalCount?: number; onExit?: () => void };
type MatchTile = { id: string; cardId: number; text: string; type: "term" | "definition"; pairId: string };
type Phase = "start" | "playing" | "done";

function formatStopwatch(ms: number) {
  const tenths = Math.floor(ms / 100);
  const totalSecs = Math.floor(tenths / 10);
  const tenth = tenths % 10;
  if (totalSecs < 60) {
    return `${totalSecs}.${tenth} giây`;
  }
  const m = Math.floor(totalSecs / 60).toString().padStart(2, "0");
  const s = (totalSecs % 60).toString().padStart(2, "0");
  return `${m}:${s}.${tenth}`;
}

function getPairPresets(maxPairs: number): number[] {
  if (maxPairs <= 4) return Array.from(new Set([2, maxPairs])).filter((n) => n >= 2 && n <= maxPairs);
  const base = [4, 6, 8, 12, 16, 20].filter((n) => n <= maxPairs);
  if (!base.includes(maxPairs)) base.push(maxPairs);
  return base.slice(0, 5);
}

export function MatchMode({ cards, studySetId, title = "Học phần", totalCount }: Props) {
  const { token } = useAuth();
  const maxPairs = Math.min(cards.length, 20);
  const initialPairs = loadMatchPairCount(maxPairs);

  const [pairCount, setPairCount] = React.useState(initialPairs);
  const [pairInput, setPairInput] = React.useState(String(initialPairs));
  const generation = useQuizGeneration(studySetId, "match", pairCount);
  const { status: saveStatus, onSessionComplete, reset: resetSave } = useProgressSave({ studySetId, mode: "match" });

  const [phase, setPhase] = React.useState<Phase>("start");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [matched, setMatched] = React.useState<Set<number>>(new Set());
  const [justMatchedIds, setJustMatchedIds] = React.useState<Set<string>>(new Set());
  const [wrongTileIds, setWrongTileIds] = React.useState<Set<string>>(new Set());
  const [wrongCount, setWrongCount] = React.useState(0);
  const [answers, setAnswers] = React.useState<QuizAnswer[]>([]);
  const [attemptsByCard, setAttemptsByCard] = React.useState<Record<number, number>>({});
  const [result, setResult] = React.useState<{ score: number; total: number; cardResults: CardResult[] } | null>(null);
  const [startedAt, setStartedAt] = React.useState(() => new Date());
  const [elapsed, setElapsed] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);

  const data = generation.state.state === "ready" ? generation.state.data : null;
  const tiles = React.useMemo(() => toTiles(data?.items ?? []), [data]);
  const totalPairs = React.useMemo(() => new Set(tiles.map((x) => x.pairId)).size, [tiles]);
  const finished = phase === "playing" && totalPairs > 0 && matched.size === totalPairs;
  const presets = React.useMemo(() => getPairPresets(maxPairs), [maxPairs]);

  // Live 100ms timer
  React.useEffect(() => {
    if (phase !== "playing" || finished) return;
    const timer = window.setInterval(() => setElapsed(Date.now() - startedAt.getTime()), 100);
    return () => window.clearInterval(timer);
  }, [phase, finished, startedAt]);

  // Auto-evaluate when all matched
  React.useEffect(() => {
    if (!finished || !data || result) return;
    const payload = answers.map((a) => ({ ...a, attempts: Math.max(1, a.attempts) }));
    if (payload.length !== totalPairs) return;
    let cancelled = false;
    quizApi
      .evaluate(token, studySetId, { mode: "match", seed: data.seed, limit: totalPairs, answers: payload })
      .then((res) => {
        if (cancelled) return;
        const cardResults = res.cardResults as CardResult[];
        setResult({ score: res.score, total: res.total, cardResults });
        onSessionComplete({ score: res.score, total: res.total, cardResults, startedAt });
        setPhase("done");
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Không thể chấm kết quả");
          setPhase("done");
        }
      });
    return () => { cancelled = true; };
  }, [finished, data, answers, result, token, studySetId, totalPairs, startedAt, onSessionComplete]);

  /* ── Guard states ── */
  if (cards.length < 2) {
    return <LearningEmptyState message="Cần ít nhất 2 thẻ để chơi ghép thẻ." hint="Thêm thẻ trong phần 'Sửa học phần' để bắt đầu." />;
  }
  if (generation.state.state === "error") {
    return (
      <div className="learn-error" role="alert">
        Không thể tạo trò chơi Ghép thẻ: {generation.state.error.message}
        <button type="button" className="secondary-button" onClick={generation.regenerate}>Thử lại</button>
      </div>
    );
  }
  if (tiles.length === 0 && phase === "playing" && generation.state.state === "ready") {
    return <LearningEmptyState message="Chưa tạo được cặp ghép hợp lệ." hint="Thử lại để tạo một bộ thẻ mới." />;
  }

  function applyPairCount(next: number) {
    const clamped = Math.max(2, Math.min(maxPairs, Math.round(next)));
    setPairCount(clamped);
    setPairInput(String(clamped));
    saveMatchPairCount(clamped);
  }

  function handlePairInputChange(raw: string) {
    setPairInput(raw);
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 2 && parsed <= maxPairs) {
      setPairCount(parsed);
    }
  }

  function commitPairInput() {
    const parsed = parseInt(pairInput, 10);
    if (Number.isNaN(parsed)) {
      setPairInput(String(pairCount));
      return;
    }
    applyPairCount(parsed);
  }

  function startGame() {
    commitPairInput();
    resetSave();
    setSelectedId(null);
    setMatched(new Set());
    setJustMatchedIds(new Set());
    setWrongTileIds(new Set());
    setWrongCount(0);
    setAnswers([]);
    setAttemptsByCard({});
    setResult(null);
    setError(null);
    setStartedAt(new Date());
    setElapsed(0);
    setPhase("playing");
  }

  /* ── Single-step Launch Screen ── */
  if (phase === "start") {
    const setTermCount = totalCount ?? cards.length;
    return (
      <div className="match-launch-wrap">
        <div className="match-launch-card">
          <div className="match-launch-art" aria-hidden="true">
            <svg width="88" height="72" viewBox="0 0 88 72" fill="none">
              <rect x="6" y="10" width="46" height="36" rx="10" fill="#EEF0FF" stroke="#4255FF" strokeWidth="2.5" transform="rotate(-6 6 10)" />
              <rect x="16" y="23" width="22" height="5" rx="2.5" fill="#4255FF" transform="rotate(-6 16 23)" />
              <rect x="16" y="32" width="14" height="4" rx="2" fill="#8C9DFF" transform="rotate(-6 16 32)" />
              <rect x="36" y="24" width="46" height="36" rx="10" fill="#ECFDF5" stroke="#10B981" strokeWidth="2.5" transform="rotate(6 36 24)" />
              <path d="M51 42l5 5 11-11" stroke="#059669" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>

          <div className="match-launch-copy">
            <h2>Bạn đã sẵn sàng ghép thẻ?</h2>
            <p>Ghép tất cả thuật ngữ với định nghĩa tương ứng nhanh nhất có thể.</p>
          </div>

          <div className="match-set-pill">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect width="14" height="14" x="8" y="8" rx="2" />
              <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
            </svg>
            <strong>{title}</strong>
            <span>·</span>
            <span>{setTermCount.toLocaleString("vi-VN")} thuật ngữ</span>
          </div>

          <div className="match-pair-picker">
            <div className="match-pair-picker-head">
              <label htmlFor="match-pair-input">Số cặp trong lượt chơi</label>
              <small>2 – {maxPairs} cặp · {pairCount * 2} thẻ trên bảng</small>
            </div>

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
                  id="match-pair-input"
                  type="number"
                  inputMode="numeric"
                  min={2}
                  max={maxPairs}
                  value={pairInput}
                  onChange={(e) => handlePairInputChange(e.target.value)}
                  onBlur={commitPairInput}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      startGame();
                    }
                  }}
                  aria-label="Nhập số cặp muốn ghép"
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

            <div className="match-quick-chips" role="group" aria-label="Chọn nhanh số cặp">
              {presets.map((count) => {
                const active = pairCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={active}
                    className={`match-quick-chip${active ? " match-quick-chip--active" : ""}`}
                    onClick={() => applyPairCount(count)}
                  >
                    {count === maxPairs && count > 12 ? `Tối đa (${count})` : `${count} cặp`}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="match-launch-tips" aria-hidden="true">
            <span>Nhấn 2 thẻ để ghép</span>
            <span>·</span>
            <span>Sai sẽ rung đỏ</span>
            <span>·</span>
            <span>Đo tốc độ 0.1 giây</span>
          </div>

          <button
            id="match-start-btn"
            type="button"
            className="primary-button match-start-cta"
            onClick={startGame}
          >
            Bắt đầu chơi
          </button>
        </div>
      </div>
    );
  }

  /* ── Done screen ── */
  if (phase === "done") {
    return (
      <>
        <ViewerWatermark />
        <MatchEndScreen
          elapsedMs={elapsed}
          wrongCount={wrongCount}
          score={result?.score ?? matched.size}
          total={result?.total ?? totalPairs}
          saveStatus={saveStatus}
          onRetry={() => {
            if (result) onSessionComplete({ score: result.score, total: result.total, cardResults: result.cardResults, startedAt });
          }}
          onRestart={restart}
          onNewRound={newRound}
        />
      </>
    );
  }

  /* ── Select handler ── */
  function select(tile: MatchTile) {
    if (matched.has(tile.cardId) || wrongTileIds.has(tile.id) || justMatchedIds.has(tile.id)) return;
    if (!selectedId) { setSelectedId(tile.id); return; }
    if (selectedId === tile.id) { setSelectedId(null); return; }
    const first = tiles.find((x) => x.id === selectedId);
    if (!first) { setSelectedId(tile.id); return; }

    const isCorrect = first.cardId === tile.cardId && first.type !== tile.type;
    const correctAttempts = (attemptsByCard[tile.cardId] ?? 0) + 1;
    setAttemptsByCard((cur) => {
      const next = { ...cur };
      for (const id of [first.cardId, tile.cardId]) next[id] = (next[id] ?? 0) + 1;
      return next;
    });

    if (isCorrect) {
      const pairTileIds = new Set([first.id, tile.id]);
      setJustMatchedIds(pairTileIds);
      setSelectedId(null);
      setAnswers((cur) => [...cur.filter((x) => x.flashcardId !== tile.cardId), {
        flashcardId: tile.cardId,
        pairId: tile.pairId,
        matchedFlashcardId: tile.cardId,
        attempts: correctAttempts,
      }]);
      window.setTimeout(() => {
        setMatched((cur) => new Set(cur).add(tile.cardId));
        setJustMatchedIds((cur) => {
          const next = new Set(cur);
          pairTileIds.forEach((id) => next.delete(id));
          return next;
        });
      }, 220);
    } else {
      const wrongIds = new Set([first.id, tile.id]);
      setWrongTileIds(wrongIds);
      setWrongCount((n) => n + 1);
      setSelectedId(null);
      window.setTimeout(() => {
        setWrongTileIds((cur) => {
          const next = new Set(cur);
          wrongIds.forEach((id) => next.delete(id));
          return next;
        });
      }, 420);
    }
  }

  function restart() {
    startGame();
  }

  function newRound() {
    resetSave();
    setStartedAt(new Date());
    setElapsed(0);
    setSelectedId(null);
    setMatched(new Set());
    setJustMatchedIds(new Set());
    setWrongTileIds(new Set());
    setWrongCount(0);
    setAnswers([]);
    setAttemptsByCard({});
    setResult(null);
    setError(null);
    setPhase("start");
    generation.regenerate();
  }

  /* ── Loading board ── */
  if (generation.state.state === "loading") {
    return (
      <div className="ql-loading" role="status">
        <ViewerWatermark />
        <div className="ql-spinner" />
        <span>Đang xáo trộn {pairCount} cặp thẻ…</span>
      </div>
    );
  }

  const progressPct = totalPairs > 0 ? Math.round((matched.size / totalPairs) * 100) : 0;

  return (
    <div className="match-mode">
      <ViewerWatermark />
      <header className="match-hud">
        <button type="button" className="match-hud-back" onClick={newRound}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>
          </svg>
          <span>Đổi số cặp</span>
        </button>

        <div className="match-hud-stats">
          <span className="match-hud-timer" aria-live="off">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6"/>
            </svg>
            {formatStopwatch(elapsed)}
          </span>
          <span className="match-hud-progress-pill">{matched.size} / {totalPairs} cặp</span>
          {wrongCount > 0 && <span className="match-hud-wrong">{wrongCount} lỗi</span>}
        </div>

        <button type="button" className="ql-icon-btn" onClick={restart} title="Chơi lại lượt này" aria-label="Chơi lại lượt này">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-4.15"/>
          </svg>
        </button>
      </header>

      <div className="match-hud-bar" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
        <div className="match-hud-bar-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div
        className={`match-grid${totalPairs <= 6 ? " match-grid--compact" : ""}`}
        role="group"
        aria-label="Ghép cặp thuật ngữ và định nghĩa"
      >
        {tiles.map((tile) => {
          const isMatched = matched.has(tile.cardId);
          const isJustMatched = justMatchedIds.has(tile.id);
          const isSelected = selectedId === tile.id;
          const isWrong = wrongTileIds.has(tile.id);
          return (
            <button
              key={tile.id}
              type="button"
              className={[
                "match-item",
                isMatched ? "matched" : "",
                isJustMatched ? "match-item--flash-ok" : "",
                isSelected ? "selected" : "",
                isWrong ? "ql-match-tile--wrong" : "",
              ].filter(Boolean).join(" ")}
              onClick={() => select(tile)}
              disabled={isMatched}
              aria-pressed={isSelected}
            >
              <span className="match-item-text">{tile.text}</span>
            </button>
          );
        })}
      </div>

      {error && <p className="learn-error" role="alert">{error}</p>}
    </div>
  );
}

function toTiles(items: QuizGeneratedItem[]): MatchTile[] {
  const result: MatchTile[] = [];
  for (const item of items) {
    if (item.kind === "term" || item.kind === "definition") {
      result.push({ id: item.id, cardId: item.flashcardId, text: item.text ?? "", type: item.kind, pairId: item.pairId ?? String(item.flashcardId) });
    } else if (item.kind === "pair" && item.term !== undefined && item.definition !== undefined) {
      result.push({ id: `${item.id}-term`, cardId: item.flashcardId, text: item.term, type: "term", pairId: item.pairId ?? String(item.flashcardId) });
      result.push({ id: `${item.id}-definition`, cardId: item.flashcardId, text: item.definition, type: "definition", pairId: item.pairId ?? String(item.flashcardId) });
    }
  }
  return result;
}
