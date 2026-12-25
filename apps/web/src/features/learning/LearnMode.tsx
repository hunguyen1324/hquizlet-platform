// LearnMode — written + multiple-choice + true/false + audio + diff highlight + full options
import React from "react";
import { useAuth } from "../auth/AuthContext";
import { apiFetch, quizApi, type QuizGeneratedItem } from "../../lib/api/client";
import type { Flashcard } from "./types";
import type { CardResult } from "./progressContract";
import { LearningEmptyState } from "../../components/learning/LearningEmptyState";
import { useProgressSave } from "./useProgressSave";
import { ProgressSaveStatus } from "./ProgressSaveStatus";
import { useQuizGeneration } from "./useQuizGeneration";
import {
  LearnSettingsDialog,
  type AnswerWithOption,
  type LearnQuestionType,
  type LearnSettings,
} from "./LearnSettingsDialog";
import { TrueFalseQuestion } from "./TrueFalseQuestion";
import { ViewerWatermark } from "../../components/learning/ViewerWatermark";
import { checkWrittenAnswer } from "./answerDiff";
import { WrittenDiffFeedback } from "./WrittenDiffFeedback";
import { speakCardText, stopSpeechAudio } from "./speechAudio";
import { loadLearnSettings, saveLearnSettings } from "./learningPrefs";
import { orderLearnItems, requeueWithMicroSpacing } from "./smartOrdering";
import "./learning.css";

type Props = { cards: Flashcard[]; studySetId: number };

type PreparedLearnItem = {
  flashcardId: number;
  term: string;
  definition: string;
  starred?: boolean;
  hintExplanation?: string | null;
  imageUrl?: string | null;
  questionType: LearnQuestionType;
  answerTerm: boolean;
  promptText: string;
  correctAnswer: string;
  choices: string[];
  tfDisplayDef: string;
  tfIsTrue: boolean;
};

type AnswerState = { submitted: string; correct: boolean; attempts: number; responseTimeMs: number };

function resolveAnswerTerm(pref: AnswerWithOption, idx: number): boolean {
  if (pref === "term") return true;
  if (pref === "definition") return false;
  return idx % 2 === 1;
}

function getQuestionType(
  index: number,
  total: number,
  hasChoices: boolean,
  allowedTypes: LearnQuestionType[],
): LearnQuestionType {
  const available = allowedTypes.filter((t) => t !== "multipleChoice" || hasChoices);
  if (available.length === 0) return "written";
  if (available.length === 1) return available[0]!;
  if (total < 3) return available[index % available.length]!;
  return available[index % available.length]!;
}

function buildChoicesForSide(
  item: { flashcardId: number; term: string; definition: string; choices?: string[] },
  answerTerm: boolean,
  pool: { flashcardId: number; term: string; definition: string }[],
  idx: number,
): string[] {
  const correct = answerTerm ? item.term : item.definition;
  if (!answerTerm && item.choices && item.choices.length >= 2 && item.choices.includes(correct)) {
    return item.choices;
  }
  const distractors: string[] = [];
  const seen = new Set<string>([correct.trim().toLocaleLowerCase()]);
  for (let offset = 1; offset < pool.length && distractors.length < 3; offset++) {
    const candidate = pool[(idx + offset * 3) % pool.length]!;
    if (candidate.flashcardId === item.flashcardId) continue;
    const text = (answerTerm ? candidate.term : candidate.definition).trim();
    const norm = text.toLocaleLowerCase();
    if (!text || seen.has(norm)) continue;
    seen.add(norm);
    distractors.push(text);
  }
  const all = [correct, ...distractors];
  // Deterministic rotation so the correct answer is not always option A.
  const shift = (item.flashcardId + idx) % all.length;
  return [...all.slice(shift), ...all.slice(0, shift)];
}

export function LearnMode({ cards, studySetId }: Props) {
  const { token } = useAuth();
  const generation = useQuizGeneration(studySetId, "learn", Math.min(cards.length, 100));
  const { status: saveStatus, onSessionComplete, reset: resetSave } = useProgressSave({ studySetId, mode: "learn" });

  const [settings, setSettings] = React.useState<LearnSettings>(() => loadLearnSettings(cards.length));
  const [srsPriority, setSrsPriority] = React.useState<{ dueCardIds: number[]; weakCardIds: number[] }>({
    dueCardIds: [],
    weakCardIds: [],
  });
  const [showSettings, setShowSettings] = React.useState(false);
  const [restartKey, setRestartKey] = React.useState(0);

  // Fetch SM-2 due & weak card IDs so LearnMode surfaces urgent cards first.
  React.useEffect(() => {
    if (!token || !studySetId) return;
    let active = true;
    apiFetch<{ dueCardIds?: number[]; weakCardIds?: number[] }>(
      `/v1/study-sets/${studySetId}/spaced-repetition`,
      token,
    )
      .then((res) => {
        if (!active) return;
        setSrsPriority({
          dueCardIds: Array.isArray(res.dueCardIds) ? res.dueCardIds : [],
          weakCardIds: Array.isArray(res.weakCardIds) ? res.weakCardIds : [],
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token, studySetId, restartKey]);

  function applySettings(nextSettings: LearnSettings) {
    setSettings(nextSettings);
    saveLearnSettings(nextSettings);
  }
  const [queue, setQueue] = React.useState<number[]>([]);
  const [prevStack, setPrevStack] = React.useState<{ queueSnapshot: number[]; answersSnapshot: Record<number, AnswerState> }[]>([]);
  const [answers, setAnswers] = React.useState<Record<number, AnswerState>>({});
  const [input, setInput] = React.useState("");
  const [wrongSubmitted, setWrongSubmitted] = React.useState("");
  const [feedback, setFeedback] = React.useState<boolean | null>(null);
  const [tfAnswer, setTfAnswer] = React.useState<boolean | null>(null);
  const [showHintBox, setShowHintBox] = React.useState(false);
  const [audioPlayed, setAudioPlayed] = React.useState(false);
  const [audioNotice, setAudioNotice] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [startedAt, setStartedAt] = React.useState(() => new Date());
  const [questionStartedAt, setQuestionStartedAt] = React.useState(() => Date.now());
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const cardLookup = React.useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const starredCount = React.useMemo(() => cards.filter((c) => c.starred).length, [cards]);

  const data = generation.state.state === "ready" ? generation.state.data : null;
  const rawItems = React.useMemo(
    () => (data?.items ?? []).filter((x): x is QuizGeneratedItem & { term: string } => x.term !== undefined),
    [data],
  );

  const items = React.useMemo((): PreparedLearnItem[] => {
    const filtered = settings.starredOnly ? rawItems.filter((x) => x.starred) : rawItems;
    const prioritized = orderLearnItems(filtered, {
      dueCardIds: srsPriority.dueCardIds,
      weakCardIds: srsPriority.weakCardIds,
      prioritizeSrs: settings.prioritizeSrs,
      kanjiGraphMode: settings.kanjiGraphMode,
    });
    const sliced = prioritized.slice(0, Math.max(1, settings.perSession));
    const pool = rawItems.map((x) => ({
      flashcardId: x.flashcardId,
      term: x.term ?? "",
      definition: x.definition ?? "",
    }));

    return sliced.map((item, idx) => {
      const full = cardLookup.get(item.flashcardId);
      const term = item.term ?? full?.term ?? "";
      const definition = item.definition ?? full?.definition ?? "";
      const hasChoices = pool.length >= 2;
      const questionType = getQuestionType(idx, sliced.length, hasChoices, settings.questionTypes);

      const pref: AnswerWithOption =
        questionType === "multipleChoice"
          ? settings.mcqAnswerWith
          : questionType === "trueFalse"
            ? settings.tfAnswerWith
            : questionType === "audio"
              ? settings.audioAnswerWith
              : settings.writtenAnswerWith;

      const answerTerm = resolveAnswerTerm(pref, idx);
      const promptText = answerTerm ? definition : term;
      const correctAnswer = answerTerm ? term : definition;
      const choices = questionType === "multipleChoice"
        ? buildChoicesForSide({ flashcardId: item.flashcardId, term, definition, choices: item.choices }, answerTerm, pool, idx)
        : [];

      let tfDisplayDef = correctAnswer;
      if (questionType === "trueFalse" && idx % 2 === 1) {
        const other = pool.find((x) => x.flashcardId !== item.flashcardId);
        const otherAns = answerTerm ? (other?.term ?? "") : (other?.definition ?? "");
        if (otherAns && otherAns !== correctAnswer) tfDisplayDef = otherAns;
      }

      return {
        flashcardId: item.flashcardId,
        term,
        definition,
        starred: item.starred ?? full?.starred,
        hintExplanation: full?.hintExplanation ?? null,
        imageUrl: full?.imageUrl ?? null,
        questionType,
        answerTerm,
        promptText,
        correctAnswer,
        choices,
        tfDisplayDef,
        tfIsTrue: tfDisplayDef === correctAnswer,
      };
    });
  }, [rawItems, settings, cardLookup, srsPriority]);

  React.useEffect(() => {
    if (items.length) {
      setQueue(items.map((_, i) => i));
      setDone(false);
    }
  }, [items, restartKey]);

  const currentIndex = queue[0];
  const current = currentIndex === undefined ? undefined : items[currentIndex];
  const progressPct = items.length > 0 ? ((items.length - queue.length) / items.length) * 100 : 0;

  const isAudioQuestion = current?.questionType === "audio";
  const hidePromptText = Boolean(isAudioQuestion || settings.audioOnly);
  const mustListenFirst = Boolean(isAudioQuestion || settings.playAudioBeforeAnswer);

  // Auto-play audio when card enters Audio mode or Listen-first mode.
  React.useEffect(() => {
    setShowHintBox(false);
    setAudioPlayed(false);
    setAudioNotice("");
    setWrongSubmitted("");
    if (!current || done) return;
    if (current.questionType === "audio" || settings.audioOnly || settings.playAudioBeforeAnswer) {
      const ok = speakCardText(current.promptText, { token });
      if (ok) setAudioPlayed(true);
    }
    return () => stopSpeechAudio();
  }, [current?.flashcardId, currentIndex, done, settings.audioOnly, settings.playAudioBeforeAnswer, token]);

  function playPromptAudio() {
    if (!current) return;
    speakCardText(current.promptText, { token });
    setAudioPlayed(true);
    setAudioNotice("");
  }

  function ensureListened(): boolean {
    if (!mustListenFirst || audioPlayed) return true;
    playPromptAudio();
    setAudioNotice("Đã phát âm câu hỏi — nghe xong rồi chọn hoặc gửi đáp án.");
    return false;
  }

  async function submitWritten() {
    if (!current || !input.trim() || submitting || !data) return;
    if (!ensureListened()) return;

    // Retype mode: user already got it wrong once and is retyping the correct answer to move on.
    if (feedback === false && settings.requireRetype) {
      const retypedOk = checkWrittenAnswer(input, current.correctAnswer, {
        ignoreParentheses: settings.ignoreParentheses,
        spellingTolerance: settings.spellingCheck,
      });
      if (retypedOk) {
        next();
      } else {
        setWrongSubmitted(input);
        speakCardText(current.correctAnswer, { token });
      }
      return;
    }

    if (feedback !== null) return;

    setSubmitting(true);
    setError(null);
    const previous = answers[current.flashcardId];
    const attempts = (previous?.attempts ?? 0) + 1;
    const elapsedMs = Date.now() - questionStartedAt;

    const localCorrect = checkWrittenAnswer(input, current.correctAnswer, {
      ignoreParentheses: settings.ignoreParentheses,
      spellingTolerance: settings.spellingCheck,
    });

    try {
      let serverCorrect = localCorrect;
      if (!settings.spellingCheck) {
        const result = await quizApi.evaluate(token, studySetId, {
          mode: "learn",
          seed: data.seed,
          limit: rawItems.length,
          answers: [{
            flashcardId: current.flashcardId,
            submitted: input,
            answerTerm: current.answerTerm || undefined,
            ignoreParentheses: settings.ignoreParentheses || undefined,
            attempts,
            responseTimeMs: elapsedMs,
          }],
        });
        serverCorrect = result.cardResults[0]?.correct ?? localCorrect;
      }
      const isCorrect = settings.spellingCheck ? localCorrect : serverCorrect || localCorrect;
      setAnswers((old) => ({
        ...old,
        [current.flashcardId]: { submitted: input, correct: isCorrect, attempts, responseTimeMs: elapsedMs },
      }));
      setFeedback(isCorrect);
      if (!isCorrect) {
        setWrongSubmitted(input);
        speakCardText(current.correctAnswer, { token });
        if (settings.requireRetype) {
          setInput("");
          window.setTimeout(() => inputRef.current?.focus(), 0);
        }
      }
    } catch {
      // Fallback to local grading if network hiccups
      setAnswers((old) => ({
        ...old,
        [current.flashcardId]: { submitted: input, correct: localCorrect, attempts, responseTimeMs: elapsedMs },
      }));
      setFeedback(localCorrect);
      if (!localCorrect) {
        setWrongSubmitted(input);
        speakCardText(current.correctAnswer, { token });
        if (settings.requireRetype) {
          setInput("");
          window.setTimeout(() => inputRef.current?.focus(), 0);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  function chooseMcq(choice: string) {
    if (!current || feedback !== null || submitting) return;
    if (!ensureListened()) return;
    setInput(choice);
    const isCorrect = choice.trim().toLocaleLowerCase() === current.correctAnswer.trim().toLocaleLowerCase();
    const attempts = (answers[current.flashcardId]?.attempts ?? 0) + 1;
    const elapsedMs = Date.now() - questionStartedAt;

    setAnswers((old) => ({
      ...old,
      [current.flashcardId]: { submitted: choice, correct: isCorrect, attempts, responseTimeMs: elapsedMs },
    }));
    setFeedback(isCorrect);
    if (!isCorrect) speakCardText(current.correctAnswer, { token });
  }

  function chooseTF(isTrue: boolean) {
    if (!current || feedback !== null || submitting) return;
    if (!ensureListened()) return;
    setTfAnswer(isTrue);
    const isCorrect = current.tfIsTrue === isTrue;
    setAnswers((old) => ({
      ...old,
      [current.flashcardId]: {
        submitted: isTrue ? "Đúng" : "Sai",
        correct: isCorrect,
        attempts: (old[current.flashcardId]?.attempts ?? 0) + 1,
        responseTimeMs: Date.now() - questionStartedAt,
      },
    }));
    setFeedback(isCorrect);
    if (!isCorrect) speakCardText(current.correctAnswer, { token });
  }

  function next() {
    if (!current || feedback === null) return;
    stopSpeechAudio();
    setPrevStack((s) => [...s.slice(-4), { queueSnapshot: [...queue], answersSnapshot: { ...answers } }]);
    // Short-term Leitner micro-spacing: reinsert missed cards 3 slots ahead instead of the very end.
    const nextQueue = feedback ? queue.slice(1) : requeueWithMicroSpacing(queue, 3);
    setQueue(nextQueue);
    setInput("");
    setWrongSubmitted("");
    setFeedback(null);
    setTfAnswer(null);
    setQuestionStartedAt(Date.now());
    if (nextQueue.length === 0) finish();
    else window.setTimeout(() => inputRef.current?.focus(), 0);
  }

  function undo() {
    if (!prevStack.length) return;
    stopSpeechAudio();
    const prev = prevStack[prevStack.length - 1]!;
    setPrevStack((s) => s.slice(0, -1));
    setQueue(prev.queueSnapshot);
    setAnswers(prev.answersSnapshot);
    setInput("");
    setWrongSubmitted("");
    setFeedback(null);
    setTfAnswer(null);
    setQuestionStartedAt(Date.now());
  }

  function finish() {
    const cardResults: CardResult[] = items.map((item) => {
      const answer = answers[item.flashcardId];
      return {
        flashcardId: item.flashcardId,
        correct: answer?.correct ?? true,
        attempts: answer?.attempts ?? 1,
        responseTimeMs: answer?.responseTimeMs,
      };
    });
    setDone(true);
    onSessionComplete({
      score: cardResults.filter((x) => x.correct).length,
      total: cardResults.length,
      cardResults,
      startedAt,
    });
  }

  function restart(keepGeneration = false) {
    stopSpeechAudio();
    resetSave();
    setDone(false);
    setAnswers({});
    setPrevStack([]);
    setInput("");
    setWrongSubmitted("");
    setFeedback(null);
    setTfAnswer(null);
    setError(null);
    setStartedAt(new Date());
    setQuestionStartedAt(Date.now());
    setRestartKey((k) => k + 1);
    if (!keepGeneration) generation.regenerate();
  }

  const useMcq = Boolean(current && current.questionType === "multipleChoice" && current.choices.length >= 2);
  const useTF = Boolean(current && current.questionType === "trueFalse");
  const useWritten = Boolean(current && (current.questionType === "written" || current.questionType === "audio"));
  const awaitingRetype = Boolean(useWritten && feedback === false && settings.requireRetype);

  // Keyboard shortcuts: 1-4 for MCQ (1/2 for T/F), R replay audio, H toggle hint, Enter next.
  React.useEffect(() => {
    if (!current || done || showSettings) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(target?.isContentEditable);
      if (isTyping) return;

      const key = e.key.toLowerCase();
      if (key === "r") {
        e.preventDefault();
        playPromptAudio();
        return;
      }
      if (key === "h" && settings.showHints && current.hintExplanation) {
        e.preventDefault();
        setShowHintBox((v) => !v);
        return;
      }
      if (e.key === "Enter" && feedback !== null && !awaitingRetype) {
        e.preventDefault();
        next();
        return;
      }
      if (feedback === null && !submitting) {
        if (useMcq && ["1", "2", "3", "4"].includes(e.key)) {
          const idx = Number(e.key) - 1;
          const choice = current.choices[idx];
          if (choice !== undefined) {
            e.preventDefault();
            chooseMcq(choice);
          }
          return;
        }
        if (useTF && (e.key === "1" || key === "t")) {
          e.preventDefault();
          chooseTF(true);
          return;
        }
        if (useTF && (e.key === "2" || key === "f")) {
          e.preventDefault();
          chooseTF(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  /* ── Guard states ── */
  if (cards.length < 2) {
    return <LearningEmptyState message="Cần ít nhất 2 thẻ để học." hint="Thêm thẻ trong phần 'Sửa thẻ'." />;
  }
  if (generation.state.state === "loading") {
    return (
      <div className="learn-loading" role="status">
        <ViewerWatermark />
        Đang tạo bài học…
      </div>
    );
  }
  if (generation.state.state === "error") {
    return (
      <div className="learn-error" role="alert">
        Không thể tạo Learn: {generation.state.error.message}
        <button type="button" className="secondary-button" onClick={generation.regenerate}>Thử lại</button>
      </div>
    );
  }
  if (!items.length) {
    return (
      <div className="ql-empty-starred">
        <LearningEmptyState
          message={settings.starredOnly ? "Không có thẻ gắn sao nào để học." : "Backend không trả về câu hỏi hợp lệ."}
          hint={settings.starredOnly ? "Tắt bộ lọc thẻ có sao trong Tùy chọn để học toàn bộ bộ thẻ." : undefined}
        />
        {settings.starredOnly && (
          <button
            type="button"
            className="secondary-button"
            onClick={() => { applySettings({ ...settings, starredOnly: false }); restart(true); }}
          >
            Học tất cả thẻ
          </button>
        )}
      </div>
    );
  }

  /* ── Done screen ── */
  if (done) {
    const cardResults: CardResult[] = items.map((item) => ({
      flashcardId: item.flashcardId,
      correct: answers[item.flashcardId]?.correct ?? true,
      attempts: answers[item.flashcardId]?.attempts ?? 1,
      responseTimeMs: answers[item.flashcardId]?.responseTimeMs,
    }));
    const score = cardResults.filter((x) => x.correct).length;
    const pct = items.length ? Math.round((score / items.length) * 100) : 0;
    return (
      <div className="learn-done">
        <ViewerWatermark />
        <div className="test-result-hero">
          <div className={`test-result-score-ring ${pct >= 80 ? "ring--green" : pct >= 50 ? "ring--yellow" : "ring--red"}`}>
            <svg viewBox="0 0 100 100" className="score-ring-svg" style={{ "--pct": pct } as React.CSSProperties}>
              <circle className="score-ring-bg" cx="50" cy="50" r="45"></circle>
              <circle className="score-ring-progress" cx="50" cy="50" r="45"></circle>
            </svg>
            <span className="test-result-pct">{pct}%</span>
          </div>
          <div>
            <h2 className="test-result-heading">Hoàn thành phiên học!</h2>
            <p className="test-result-sub">
              Đúng <strong>{score}</strong> / {items.length} câu
            </p>
          </div>
        </div>
        <div className="test-result-breakdown">
          <div className="test-breakdown-item test-breakdown-item--correct">
            <span className="test-breakdown-count">{score}</span>
            <span className="test-breakdown-label">Đúng</span>
          </div>
          <div className="test-breakdown-sep" />
          <div className="test-breakdown-item test-breakdown-item--wrong">
            <span className="test-breakdown-count">{items.length - score}</span>
            <span className="test-breakdown-label">Sai</span>
          </div>
        </div>
        <ProgressSaveStatus status={saveStatus} onRetry={() => onSessionComplete({ score, total: items.length, cardResults, startedAt })} />
        <div className="test-result-actions">
          <button type="button" className="secondary-button" onClick={() => setShowSettings(true)}>
            Tùy chọn học tập
          </button>
          <button type="button" className="primary-button" onClick={() => restart(false)}>Học phiên mới</button>
        </div>
        {showSettings && (
          <LearnSettingsDialog
            settings={settings}
            totalCards={cards.length}
            starredCount={starredCount}
            onClose={() => setShowSettings(false)}
            onChange={(s) => { applySettings(s); setShowSettings(false); restart(true); }}
          />
        )}
      </div>
    );
  }

  if (!current) {
    return (
      <div className="learn-loading" role="status">
        <ViewerWatermark />
        Đang chuẩn bị câu hỏi…
      </div>
    );
  }

  return (
    <div className="learn-mode learn-mode--quizlet">
      <ViewerWatermark />
      {showSettings && (
        <LearnSettingsDialog
          settings={settings}
          totalCards={cards.length}
          starredCount={starredCount}
          onClose={() => setShowSettings(false)}
          onChange={(s) => { setSettings(s); setShowSettings(false); restart(true); }}
        />
      )}

      {/* Progress & Options bar */}
      <div className="mode-progress-row">
        <div className="progress-bar-track" role="progressbar" aria-valuenow={Math.round(progressPct)} aria-valuemin={0} aria-valuemax={100}>
          <div className="progress-bar-fill" style={{ width: `${progressPct}%` }} />
        </div>
        <div className="learn-progress-actions">
          <span className="mode-progress-label">Thẻ {items.length - queue.length + 1} / {items.length}</span>
          {prevStack.length > 0 && (
            <button
              type="button"
              className="ql-icon-btn learn-undo-btn"
              onClick={undo}
              title="Quay lại thẻ trước (Undo)"
              aria-label="Quay lại thẻ trước"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 14 4 9 9 4" /><path d="M20 20v-7a4 4 0 00-4-4H4" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className="ql-options-btn"
            onClick={() => setShowSettings(true)}
            title="Tùy chọn học tập"
            aria-label="Tùy chọn học tập"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" />
              <line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" />
              <line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" />
              <line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" />
              <line x1="17" y1="16" x2="23" y2="16" />
            </svg>
            <span>Tùy chọn</span>
          </button>
        </div>
      </div>

      {/* Question card */}
      <div className="learn-session-card">
        <div className="learn-card-head">
          <p className="learn-prompt-label">
            {isAudioQuestion
              ? "Âm thanh · Nghe và nhập đáp án"
              : useMcq
                ? `Trắc nghiệm · ${current.answerTerm ? "Định nghĩa" : "Thuật ngữ"}`
                : useTF
                  ? "Đúng hay Sai?"
                  : current.answerTerm
                    ? "Định nghĩa"
                    : "Thuật ngữ"}
          </p>
          <button
            type="button"
            className="ql-icon-btn"
            onClick={playPromptAudio}
            title="Nghe phát âm câu hỏi"
            aria-label="Nghe phát âm câu hỏi"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          </button>
        </div>

        {hidePromptText ? (
          <div className="learn-audio-stage">
            <button
              type="button"
              className="learn-audio-play-btn"
              onClick={playPromptAudio}
              aria-label="Phát âm câu hỏi"
            >
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            </button>
            <p className="learn-audio-caption">
              Bấm nút loa để nghe phát âm ({current.answerTerm ? "nhập thuật ngữ" : "nhập định nghĩa"})
            </p>
            {feedback !== null && (
              <p className="learn-audio-reveal">
                Nội dung gốc: <strong>{current.promptText}</strong>
              </p>
            )}
          </div>
        ) : (
          <p className="learn-prompt">{current.promptText}</p>
        )}

        {settings.showHints && current.hintExplanation && (
          <div className="learn-hint-wrap">
            <button
              type="button"
              className="secondary-button small"
              onClick={() => setShowHintBox((v) => !v)}
            >
              {showHintBox ? "Ẩn gợi ý" : "💡 Hiện gợi ý"}
            </button>
            {showHintBox && <p className="learn-hint-box">{current.hintExplanation}</p>}
          </div>
        )}
      </div>

      {audioNotice && <p className="learn-audio-notice" role="status">{audioNotice}</p>}

      {/* MCQ */}
      {useMcq && (
        <div className="test-choices learn-mcq">
          {current.choices.map((choice, i) => {
            const selected = input === choice;
            const isCorrectOpt = choice.trim().toLocaleLowerCase() === current.correctAnswer.trim().toLocaleLowerCase();
            const showCorrect = feedback !== null && isCorrectOpt;
            const showWrong = feedback === false && selected && !isCorrectOpt;
            return (
              <button
                key={`${choice}-${i}`}
                type="button"
                className={`test-choice${selected ? " selected" : ""}${showCorrect ? " choice-correct" : ""}${showWrong ? " choice-wrong" : ""}`}
                onClick={() => chooseMcq(choice)}
                disabled={feedback !== null || submitting}
              >
                <span className="choice-letter">{String.fromCharCode(65 + i)}</span>
                {choice}
              </button>
            );
          })}
        </div>
      )}

      {/* True/False */}
      {useTF && (
        <TrueFalseQuestion
          term={hidePromptText ? "(Nghe âm thanh ở trên)" : current.promptText}
          displayDefinition={current.tfDisplayDef}
          correctDefinition={current.correctAnswer}
          answer={tfAnswer}
          revealed={feedback !== null}
          onAnswer={chooseTF}
        />
      )}

      {/* Written & Audio-Written */}
      {useWritten && (
        <div className="learn-input-area">
          <label className="learn-input-label" htmlFor="learn-answer">
            {awaitingRetype
              ? "Gõ lại chính xác đáp án đúng"
              : `Nhập ${current.answerTerm ? "thuật ngữ" : "định nghĩa"}`}
          </label>
          <div className="learn-input-row">
            <input
              id="learn-answer"
              ref={inputRef}
              className={`learn-input${feedback === null ? "" : feedback ? " input-correct" : " input-wrong"}`}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (feedback === null || awaitingRetype) void submitWritten();
                  else next();
                }
              }}
              disabled={submitting || (feedback !== null && !awaitingRetype)}
              autoFocus
              autoComplete="off"
              placeholder={awaitingRetype ? "Nhập lại đáp án đúng ở đây…" : "Gõ câu trả lời của bạn…"}
            />
            {(feedback === null || awaitingRetype) && (
              <button
                type="button"
                className="primary-button"
                onClick={() => void submitWritten()}
                disabled={!input.trim() || submitting}
              >
                {submitting ? "Đang chấm…" : awaitingRetype ? "Tiếp tục" : "Kiểm tra"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Feedback */}
      {useWritten && feedback === false && (
        <WrittenDiffFeedback
          userAnswer={wrongSubmitted}
          correctAnswer={current.correctAnswer}
          requireRetype={settings.requireRetype}
          token={token}
        />
      )}
      {((useWritten && feedback === true) || (useMcq && feedback !== null)) && (
        <div className={`learn-feedback ${feedback ? "feedback-correct" : "feedback-wrong"}`}>
          {feedback ? "✓ Chính xác!" : <>✗ Chưa đúng. Đáp án: <strong>{current.correctAnswer}</strong></>}
        </div>
      )}
      {error && <div className="learn-error" role="alert">{error}</div>}

      {/* Actions */}
      <div className="learn-actions">
        {feedback !== null && (
          <button
            type="button"
            className={awaitingRetype ? "secondary-button" : "primary-button"}
            onClick={next}
          >
            {awaitingRetype ? "Bỏ qua & tiếp theo →" : "Tiếp theo →"}
          </button>
        )}
      </div>

      <p className="ql-kbd-hint" aria-hidden="true">
        <span><kbd>1–4</kbd> Chọn đáp án</span>
        <span><kbd>R</kbd> Nghe lại</span>
        {settings.showHints && <span><kbd>H</kbd> Gợi ý</span>}
        <span><kbd>Enter</kbd> Tiếp theo</span>
      </p>
    </div>
  );
}
