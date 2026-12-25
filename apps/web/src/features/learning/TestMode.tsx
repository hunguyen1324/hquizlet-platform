// TestMode — Quizlet-style test with direct number stepper, audio questions, and written diff feedback
import React from "react";
import { useAuth } from "../auth/AuthContext";
import { quizApi, type QuizAnswer } from "../../lib/api/client";
import type { Flashcard } from "./types";
import type { CardResult } from "./progressContract";
import { LearningEmptyState } from "../../components/learning/LearningEmptyState";
import { useProgressSave } from "./useProgressSave";
import { ProgressSaveStatus } from "./ProgressSaveStatus";
import { useQuizGeneration } from "./useQuizGeneration";
import type { TestSettings, QuestionTypeOption } from "./TestSettingsForm";
import { MultipleChoiceQuestion } from "./MultipleChoiceQuestion";
import { TrueFalseQuestion } from "./TrueFalseQuestion";
import { ViewerWatermark } from "../../components/learning/ViewerWatermark";
import { checkWrittenAnswer } from "./answerDiff";
import { speakCardText, stopSpeechAudio } from "./speechAudio";
import { WrittenDiffFeedback } from "./WrittenDiffFeedback";
import { loadTestSettings, saveTestSettings } from "./learningPrefs";
import "./learning.css";

type Props = { cards: Flashcard[]; studySetId: number; title?: string };

type TestItem = {
  flashcardId: number;
  questionText: string;
  correctAnswer: string;
  choices: string[];
  questionType: QuestionTypeOption;
  imageUrl?: string | null;
  _tfDisplayDef?: string;
  _tfIsTrue?: boolean;
};

type AnswerState = {
  answer: string;
  selectedIndex?: number;
  tfAnswer?: boolean;
  attempts: number;
  responseTimeMs: number;
  _tfCorrect?: boolean;
  _mcCorrect?: boolean;
};

const TYPE_LABELS: Record<QuestionTypeOption, string> = {
  multipleChoice: "Trắc nghiệm",
  written: "Tự luận",
  trueFalse: "Đúng / Sai",
  audio: "Âm thanh",
};

function assignQuestionType(
  index: number,
  allowedTypes: QuestionTypeOption[],
  hasChoices: boolean,
): QuestionTypeOption {
  if (allowedTypes.length === 1) return allowedTypes[0];
  const available = allowedTypes.filter((t) => t !== "multipleChoice" || hasChoices);
  if (available.length === 0) return "written";
  return available[index % available.length];
}

function buildTestChoices(
  cards: Flashcard[],
  flashcardId: number,
  correctAnswer: string,
  answerSide: "term" | "definition",
  backendChoices?: string[],
): string[] {
  if (
    answerSide === "definition" &&
    backendChoices &&
    backendChoices.length >= 2 &&
    backendChoices.includes(correctAnswer)
  ) {
    return backendChoices;
  }
  const pool = cards
    .filter((c) => c.id !== flashcardId)
    .map((c) => (answerSide === "term" ? c.term : c.definition).trim())
    .filter((v) => v && v !== correctAnswer);
  const uniquePool = Array.from(new Set(pool));
  // Deterministic pick based on flashcardId so order stays stable across re-renders
  const distractors: string[] = [];
  const start = uniquePool.length > 0 ? flashcardId % uniquePool.length : 0;
  for (let i = 0; i < uniquePool.length && distractors.length < 3; i++) {
    distractors.push(uniquePool[(start + i) % uniquePool.length]);
  }
  const combined = [correctAnswer, ...distractors];
  const shift = combined.length > 0 ? flashcardId % combined.length : 0;
  return combined.map((_, idx) => combined[(idx + shift) % combined.length]);
}

function getTestPresets(maxCards: number): number[] {
  const candidates = [5, 10, 20, 30, 50].filter((n) => n < maxCards);
  const res = [...candidates.slice(0, 3), maxCards];
  return Array.from(new Set(res)).filter((n) => n >= 2);
}

/** The same setup dialog is used before starting and when changing settings. */
function TestSettingsDialog({ settings, totalCards, title, onClose, onChange }: {
  settings: TestSettings; totalCards: number; title: string;
  onClose: () => void; onChange: (settings: TestSettings) => void;
}) {
  const maxCards = Math.min(totalCards, 100);
  const [local, setLocal] = React.useState<TestSettings>({
    ...settings,
    limit: Math.max(2, Math.min(maxCards, settings.limit)),
    ignoreParentheses: settings.ignoreParentheses ?? true,
  });
  const [limitInput, setLimitInput] = React.useState(String(Math.max(2, Math.min(maxCards, settings.limit))));
  const panelRef = React.useRef<HTMLDivElement>(null);
  const presets = React.useMemo(() => getTestPresets(maxCards), [maxCards]);

  React.useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    panel?.querySelector<HTMLElement>("input, button")?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      if (event.key === "Tab" && panel) {
        const elements = Array.from(panel.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled)"));
        const first = elements[0], last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener("keydown", keydown);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", keydown); document.body.style.overflow = overflow; previous?.focus(); };
  }, [onClose]);

  function applyLimit(next: number) {
    const clamped = Math.max(2, Math.min(maxCards, Math.round(next)));
    setLocal((previous) => ({ ...previous, limit: clamped }));
    setLimitInput(String(clamped));
  }

  function handleLimitInput(raw: string) {
    setLimitInput(raw);
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 2 && parsed <= maxCards) {
      setLocal((previous) => ({ ...previous, limit: parsed }));
    }
  }

  function commitLimitInput(): number {
    const parsed = parseInt(limitInput, 10);
    if (Number.isNaN(parsed)) {
      setLimitInput(String(local.limit));
      return local.limit;
    }
    const clamped = Math.max(2, Math.min(maxCards, Math.round(parsed)));
    setLocal((previous) => ({ ...previous, limit: clamped }));
    setLimitInput(String(clamped));
    return clamped;
  }

  function toggleType(type: QuestionTypeOption) {
    setLocal((previous) => (
      previous.questionTypes.includes(type)
        ? previous.questionTypes.length > 1
          ? { ...previous, questionTypes: previous.questionTypes.filter((item) => item !== type) }
          : previous
        : { ...previous, questionTypes: [...previous.questionTypes, type] }
    ));
  }

  function handleSubmit() {
    const finalLimit = commitLimitInput();
    onChange({ ...local, limit: finalLimit });
  }

  return (
    <div className="ql-settings-overlay test-setup-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="test-setup-dialog" role="dialog" aria-modal="true" aria-labelledby="test-setup-title" ref={panelRef}>
        <button type="button" className="ql-settings-close test-setup-close" onClick={onClose} aria-label="Đóng thiết lập">×</button>
        <header className="test-setup-heading">
          <div>
            <p>{title}</p>
            <h2 id="test-setup-title">Thiết lập bài kiểm tra</h2>
          </div>
          <span className="study-mode-art" aria-hidden="true"><i /><i /></span>
        </header>

        <div className="test-setup-limit-block">
          <div className="test-setup-row">
            <label htmlFor="test-setup-limit-input">
              Số câu hỏi <small>(2 – {maxCards})</small>
            </label>
            <div className="match-pair-stepper match-pair-stepper--compact">
              <button
                type="button"
                className="match-stepper-btn"
                onClick={() => applyLimit(local.limit - 1)}
                disabled={local.limit <= 2}
                aria-label="Giảm số câu hỏi"
              >
                −
              </button>
              <div className="match-pair-input-wrap">
                <input
                  id="test-setup-limit-input"
                  type="number"
                  inputMode="numeric"
                  min={2}
                  max={maxCards}
                  value={limitInput}
                  aria-label="Số câu hỏi"
                  className="match-pair-number"
                  onChange={(event) => handleLimitInput(event.target.value)}
                  onBlur={() => commitLimitInput()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      handleSubmit();
                    }
                  }}
                />
                <span className="match-pair-unit">câu</span>
              </div>
              <button
                type="button"
                className="match-stepper-btn"
                onClick={() => applyLimit(local.limit + 1)}
                disabled={local.limit >= maxCards}
                aria-label="Tăng số câu hỏi"
              >
                +
              </button>
            </div>
          </div>
          <div className="match-quick-chips match-quick-chips--end" role="group" aria-label="Chọn nhanh số câu hỏi">
            {presets.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={local.limit === n}
                className={`match-quick-chip${local.limit === n ? " match-quick-chip--active" : ""}`}
                onClick={() => applyLimit(n)}
              >
                {n === maxCards ? `Tất cả (${n})` : `${n} câu`}
              </button>
            ))}
          </div>
        </div>

        <div className="test-setup-row">
          <span>Trả lời bằng</span>
          <div className="learn-opt-seg" role="radiogroup" aria-label="Trả lời bằng">
            <button
              type="button"
              role="radio"
              aria-checked={local.askTerm}
              className={local.askTerm ? "active" : ""}
              onClick={() => setLocal((p) => ({ ...p, askTerm: true }))}
            >
              Định nghĩa
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={!local.askTerm}
              className={!local.askTerm ? "active" : ""}
              onClick={() => setLocal((p) => ({ ...p, askTerm: false }))}
            >
              Thuật ngữ
            </button>
          </div>
        </div>

        <div className="test-setup-types">
          <p className="test-setup-section-label">Loại câu hỏi</p>
          {(["multipleChoice", "trueFalse", "written", "audio"] as QuestionTypeOption[]).map((type) => (
            <label key={type} className="test-setup-row">
              <span>{TYPE_LABELS[type]}</span>
              <input
                className="study-switch"
                type="checkbox"
                role="switch"
                checked={local.questionTypes.includes(type)}
                onChange={() => toggleType(type)}
              />
            </label>
          ))}
        </div>

        <div className="test-setup-extra">
          <label className="test-setup-row">
            <span>
              Bỏ qua trong ngoặc () [] ""
              <small className="test-setup-sub">Chấm Tự luận &amp; Âm thanh sẽ bỏ qua phần ghi chú trong ngoặc</small>
            </span>
            <input
              className="study-switch"
              type="checkbox"
              role="switch"
              checked={local.ignoreParentheses ?? true}
              onChange={(event) => setLocal((p) => ({ ...p, ignoreParentheses: event.target.checked }))}
            />
          </label>
        </div>

        <footer>
          <button type="button" className="primary-button study-pill-button" onClick={handleSubmit}>
            Bắt đầu làm kiểm tra
          </button>
        </footer>
      </div>
    </div>
  );
}

export function TestMode({ cards, studySetId, title = "Học phần" }: Props) {
  const { token } = useAuth();
  const generation = useQuizGeneration(studySetId, "test", Math.min(cards.length, 100));
  const { status: saveStatus, onSessionComplete, reset: resetSave } = useProgressSave({ studySetId, mode: "test" });

  const defaultSettings: TestSettings = {
    limit: Math.min(cards.length, 20),
    questionTypes: ["multipleChoice"],
    askTerm: true,
    ignoreParentheses: true,
  };

  const [settings, setSettings] = React.useState<TestSettings>(() => loadTestSettings(cards.length));
  const [activeQuestionId, setActiveQuestionId] = React.useState<number | null>(null);
  const [showSettings, setShowSettings] = React.useState(true);

  function applyTestSettings(next: TestSettings) {
    setSettings(next);
    saveTestSettings(next);
  }
  const [questions, setQuestions] = React.useState<TestItem[]>([]);
  const [answers, setAnswers] = React.useState<Record<number, AnswerState>>({});
  const [writtenInputs, setWrittenInputs] = React.useState<Record<number, string>>({});
  const [writtenFeedback, setWrittenFeedback] = React.useState<Record<number, boolean | null>>({});
  const [submitted, setSubmitted] = React.useState(false);
  const [result, setResult] = React.useState<{ score: number; total: number; cardResults: CardResult[] } | null>(null);
  const [startedAt, setStartedAt] = React.useState(() => new Date());
  const [questionStartedAt] = React.useState(() => Date.now());
  const [error, setError] = React.useState<string | null>(null);
  const [started, setStarted] = React.useState(false);

  const data = generation.state.state === "ready" ? generation.state.data : null;
  const rawItems = React.useMemo(() => data?.items ?? [], [data]);
  const ignoreParens = settings.ignoreParentheses ?? true;

  React.useEffect(() => () => stopSpeechAudio(), []);

  // Keyboard shortcuts in Test: 1-4 picks MCQ on active question, R replays audio.
  React.useEffect(() => {
    if (!started || result || showSettings || questions.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;

      const activeQ =
        questions.find((q) => q.flashcardId === activeQuestionId) ??
        questions.find((q) => !answers[q.flashcardId]) ??
        questions[0];
      if (!activeQ) return;

      if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        void speakCardText(activeQ.questionText, { token });
        return;
      }
      if (
        activeQ.questionType === "multipleChoice" &&
        !answers[activeQ.flashcardId] &&
        !submitted &&
        ["1", "2", "3", "4"].includes(e.key)
      ) {
        const idx = Number(e.key) - 1;
        const choice = activeQ.choices[idx];
        if (choice !== undefined) {
          e.preventDefault();
          chooseMC(activeQ, choice, idx);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  /* ── Build questions khi settings thay đổi ── */
  React.useEffect(() => {
    if (!started || !rawItems.length) return;
    const mcItems = rawItems.filter((i) => i.kind === "question" || i.choices);
    const chosen = mcItems.slice(0, settings.limit);
    const answerSide: "term" | "definition" = settings.askTerm ? "definition" : "term";

    const built: TestItem[] = chosen.map((item, idx) => {
      const term = item.term ?? item.text ?? "";
      const definition = item.definition ?? "";
      const questionText = settings.askTerm ? term : definition;
      const correctAnswer = settings.askTerm ? definition : term;
      const choices = buildTestChoices(cards, item.flashcardId, correctAnswer, answerSide, item.choices);
      const hasChoices = choices.length >= 2;
      const qType = assignQuestionType(idx, settings.questionTypes, hasChoices);
      let tfDef = correctAnswer;
      if (qType === "trueFalse") {
        const isFake = idx % 2 === 1;
        if (isFake) {
          const otherItem = mcItems.find((x, i2) => i2 !== idx);
          const otherAnswer = settings.askTerm ? (otherItem?.definition ?? "") : (otherItem?.term ?? "");
          if (otherAnswer && otherAnswer !== correctAnswer) tfDef = otherAnswer;
        }
      }
      return {
        flashcardId: item.flashcardId,
        questionText,
        correctAnswer,
        choices: hasChoices ? choices : [],
        questionType: qType,
        imageUrl: null,
        _tfDisplayDef: tfDef,
        _tfIsTrue: tfDef === correctAnswer,
      };
    });
    setQuestions(built);
    setAnswers({});
    setWrittenInputs({});
    setWrittenFeedback({});
    setSubmitted(false);
    setResult(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, rawItems, started]);

  /* ── Guard states ── */
  if (cards.length < 2) {
    return <LearningEmptyState message="Cần ít nhất 2 thẻ để làm bài kiểm tra." hint="Thêm thẻ trong phần 'Sửa thẻ'." />;
  }
  if (generation.state.state === "loading") {
    return (
      <div className="learn-loading" role="status">
        <ViewerWatermark />
        Đang tạo bài kiểm tra…
      </div>
    );
  }
  if (generation.state.state === "error") {
    return (
      <div className="learn-error" role="alert">
        Không thể tạo Test: {generation.state.error.message}
        <button type="button" className="secondary-button" onClick={generation.regenerate}>Thử lại</button>
      </div>
    );
  }
  if (!rawItems.length) {
    return <LearningEmptyState message="Backend không trả về câu hỏi hợp lệ." hint="Thử lại để tạo một bài kiểm tra mới." />;
  }

  if (!started) {
    return (
      <div className="test-setup-landing">
        <span className="study-mode-art" aria-hidden="true"><i /><i /></span>
        <p>{title}</p>
        <h2>Kiểm tra kiến thức của bạn</h2>
        <p>Nhập số câu hỏi, chọn dạng bài (Trắc nghiệm, Tự luận, Đúng/Sai, Âm thanh) và bắt đầu.</p>
        <button type="button" className="primary-button study-pill-button" onClick={() => setShowSettings(true)}>
          Thiết lập bài kiểm tra
        </button>
        {showSettings && (
          <TestSettingsDialog
            settings={settings}
            totalCards={cards.length}
            title={title}
            onClose={() => setShowSettings(false)}
            onChange={(next) => {
              applyTestSettings(next);
              setStartedAt(new Date());
              setStarted(true);
              setShowSettings(false);
            }}
          />
        )}
      </div>
    );
  }

  /* ── Answer handlers ── */
  function chooseMC(q: TestItem, choice: string, selectedIndex: number) {
    if (answers[q.flashcardId] || submitted) return;
    setAnswers((prev) => ({
      ...prev,
      [q.flashcardId]: {
        answer: choice,
        selectedIndex,
        attempts: 1,
        responseTimeMs: Date.now() - questionStartedAt,
        _mcCorrect: choice === q.correctAnswer,
      },
    }));
  }

  function chooseTF(q: TestItem, isTrue: boolean) {
    if (answers[q.flashcardId] || submitted) return;
    const correct = q._tfIsTrue === isTrue;
    setAnswers((prev) => ({
      ...prev,
      [q.flashcardId]: {
        answer: isTrue ? "Đúng" : "Sai",
        tfAnswer: isTrue,
        attempts: 1,
        responseTimeMs: Date.now() - questionStartedAt,
        _tfCorrect: correct,
      },
    }));
  }

  function checkWrittenInline(q: TestItem) {
    const input = writtenInputs[q.flashcardId] ?? "";
    if (!input.trim() || writtenFeedback[q.flashcardId] !== undefined || submitted) return;
    const isCorrect = checkWrittenAnswer(input, q.correctAnswer, {
      ignoreParentheses: ignoreParens,
      spellingTolerance: false,
    });
    setWrittenFeedback((p) => ({ ...p, [q.flashcardId]: isCorrect }));
    setAnswers((prev) => ({
      ...prev,
      [q.flashcardId]: {
        answer: input,
        attempts: 1,
        responseTimeMs: Date.now() - questionStartedAt,
      },
    }));
    if (!isCorrect) {
      void speakCardText(q.correctAnswer, { token });
    }
  }

  const seed = data!.seed;
  const answeredCount = questions.filter((q) => {
    if (answers[q.flashcardId]) return true;
    if (q.questionType === "written" || q.questionType === "audio") {
      return Boolean((writtenInputs[q.flashcardId] ?? "").trim());
    }
    return false;
  }).length;
  const allAnswered = questions.length > 0 && answeredCount >= questions.length;

  async function submitTest() {
    if (submitted || !allAnswered) return;
    stopSpeechAudio();
    setSubmitted(true);
    setError(null);

    // Grade any typed-but-not-yet-checked written/audio answers locally
    const nextAnswers: Record<number, AnswerState> = { ...answers };
    const nextWrittenFeedback: Record<number, boolean | null> = { ...writtenFeedback };
    for (const q of questions) {
      if ((q.questionType === "written" || q.questionType === "audio") && nextWrittenFeedback[q.flashcardId] === undefined) {
        const raw = (writtenInputs[q.flashcardId] ?? "").trim();
        const isCorrect = checkWrittenAnswer(raw, q.correctAnswer, {
          ignoreParentheses: ignoreParens,
          spellingTolerance: false,
        });
        nextWrittenFeedback[q.flashcardId] = isCorrect;
        nextAnswers[q.flashcardId] = {
          answer: raw,
          attempts: 1,
          responseTimeMs: Date.now() - questionStartedAt,
        };
      }
    }
    setAnswers(nextAnswers);
    setWrittenFeedback(nextWrittenFeedback);

    const payload: QuizAnswer[] = questions.map((q) => {
      const ans = nextAnswers[q.flashcardId];
      return {
        flashcardId: q.flashcardId,
        submitted: ans?.answer,
        selectedIndex: ans?.selectedIndex ?? 0,
        attempts: ans?.attempts ?? 1,
        responseTimeMs: ans?.responseTimeMs ?? 0,
      };
    });

    try {
      const evaluated = await quizApi.evaluate(token, studySetId, {
        mode: "test", seed, limit: questions.length, answers: payload,
      });
      const cardResults = evaluated.cardResults as CardResult[];
      const merged = cardResults.map((cr) => {
        const q = questions.find((x) => x.flashcardId === cr.flashcardId);
        const ans = nextAnswers[cr.flashcardId];
        if (q?.questionType === "trueFalse" && ans?._tfCorrect !== undefined) {
          return { ...cr, correct: ans._tfCorrect };
        }
        if ((q?.questionType === "written" || q?.questionType === "audio") && nextWrittenFeedback[cr.flashcardId] !== undefined) {
          return { ...cr, correct: nextWrittenFeedback[cr.flashcardId] ?? false };
        }
        if (q?.questionType === "multipleChoice" && ans?._mcCorrect !== undefined) {
          return { ...cr, correct: ans._mcCorrect };
        }
        return cr;
      });
      const score = merged.filter((x) => x.correct).length;
      setResult({ score, total: merged.length, cardResults: merged });
      onSessionComplete({ score, total: merged.length, cardResults: merged, startedAt });
    } catch (e: unknown) {
      setSubmitted(false);
      setError(e instanceof Error ? e.message : "Không thể chấm bài");
    }
  }

  function restart() {
    stopSpeechAudio();
    resetSave();
    setSettings(defaultSettings);
    setQuestions([]);
    setAnswers({});
    setWrittenInputs({});
    setWrittenFeedback({});
    setSubmitted(false);
    setResult(null);
    setStartedAt(new Date());
    setError(null);
    setStarted(false);
    setShowSettings(true);
    generation.regenerate();
  }

  /* ── Result screen ── */
  if (result) {
    const pct = result.total ? Math.round((result.score / result.total) * 100) : 0;
    const ringClass = pct >= 80 ? "ring--green" : pct >= 50 ? "ring--yellow" : "ring--red";
    return (
      <div className="learn-done">
        <ViewerWatermark />
        <div className="test-result-hero">
          <div className={`test-result-score-ring ${ringClass}`}>
            <svg viewBox="0 0 100 100" className="score-ring-svg" style={{ "--pct": pct } as React.CSSProperties}>
              <circle className="score-ring-bg" cx="50" cy="50" r="45"></circle>
              <circle className="score-ring-progress" cx="50" cy="50" r="45"></circle>
            </svg>
            <span className="test-result-pct">{pct}%</span>
          </div>
          <div>
            <h2 className="test-result-heading">Kết quả bài kiểm tra</h2>
            <p className="test-result-sub">
              Đúng <strong>{result.score}</strong> / {result.total} câu
            </p>
          </div>
        </div>

        {/* Breakdown bars */}
        <div className="test-result-breakdown">
          <div className="test-breakdown-item test-breakdown-item--correct">
            <span className="test-breakdown-count">{result.score}</span>
            <span className="test-breakdown-label">Đúng</span>
          </div>
          <div className="test-breakdown-sep" />
          <div className="test-breakdown-item test-breakdown-item--wrong">
            <span className="test-breakdown-count">{result.total - result.score}</span>
            <span className="test-breakdown-label">Sai</span>
          </div>
        </div>

        {error && <p className="learn-error">{error}</p>}
        <ProgressSaveStatus status={saveStatus} onRetry={() => onSessionComplete({ score: result.score, total: result.total, cardResults: result.cardResults, startedAt })} />

        <div className="learn-review">
          <h3 className="test-review-title">Chi tiết từng câu</h3>
          {questions.map((q, i) => {
            const r = result.cardResults.find((x) => x.flashcardId === q.flashcardId);
            const ans = answers[q.flashcardId];
            const isCorrect = r?.correct ?? false;
            const isWrittenLike = q.questionType === "written" || q.questionType === "audio";
            return (
              <div key={q.flashcardId} className={`review-row ${isCorrect ? "correct" : "wrong"}`}>
                <span className="review-num">Câu {i + 1}</span>
                <div className="review-content">
                  <span className={`review-type-chip review-type-chip--${q.questionType}`}>{TYPE_LABELS[q.questionType]}</span>
                  <span className="review-term">{q.questionText}</span>
                  {!isCorrect && isWrittenLike ? (
                    <WrittenDiffFeedback
                      userAnswer={ans?.answer ?? ""}
                      correctAnswer={q.correctAnswer}
                      token={token ?? undefined}
                      compact
                    />
                  ) : (
                    <>
                      <span className="review-answer">
                        Bạn: <em>{ans?.answer || "—"}</em>
                      </span>
                      {!isCorrect && (
                        <span className="review-correct-answer">
                          Đúng: <strong>{q.correctAnswer}</strong>
                        </span>
                      )}
                    </>
                  )}
                </div>
                <span className={`review-badge ${isCorrect ? "badge--correct" : "badge--wrong"}`}>
                  {isCorrect ? "✓" : "✗"}
                </span>
              </div>
            );
          })}
        </div>
        <div className="test-result-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setStarted(false);
              setResult(null);
              setSubmitted(false);
              setShowSettings(true);
            }}
          >
            Cài đặt lại
          </button>
          <button type="button" className="primary-button" onClick={restart}>
            Làm bài mới
          </button>
        </div>
      </div>
    );
  }

  /* ── Question list (in-progress) ── */
  const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  return (
    <>
      <ViewerWatermark />
      {showSettings && (
        <TestSettingsDialog
          settings={settings}
          title={title}
          totalCards={cards.length}
          onClose={() => setShowSettings(false)}
          onChange={(s) => {
            setShowSettings(false);
            setStartedAt(new Date());
            applyTestSettings(s);
            setAnswers({});
            setWrittenInputs({});
            setWrittenFeedback({});
            setSubmitted(false);
            setResult(null);
          }}
        />
      )}

      <form
        className="test-mode test-mode--form"
        onSubmit={(e) => { e.preventDefault(); void submitTest(); }}
      >
        {/* Unified single-row Toolbar */}
        <div className="test-mode-toolbar">
          <div className="mode-progress-row test-toolbar-progress">
            <div className="progress-bar-track" role="progressbar" aria-valuenow={answeredCount} aria-valuemax={questions.length}>
              <div className="progress-bar-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <span className="mode-progress-label">{answeredCount} / {questions.length}</span>
          </div>
          <button
            type="button"
            className="ql-options-btn"
            onClick={() => setShowSettings(true)}
            title="Tùy chọn bài kiểm tra"
            aria-label="Tùy chọn bài kiểm tra"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="4" y1="6" x2="20" y2="6"/><circle cx="9" cy="6" r="2"/>
              <line x1="4" y1="12" x2="20" y2="12"/><circle cx="15" cy="12" r="2"/>
              <line x1="4" y1="18" x2="20" y2="18"/><circle cx="11" cy="18" r="2"/>
            </svg>
            <span>Tùy chọn</span>
          </button>
        </div>

        <p className="ql-kbd-hint" aria-hidden="true">
          <span><kbd>1–4</kbd> Chọn đáp án trắc nghiệm (câu đang chọn)</span>
          <span><kbd>R</kbd> Nghe lại phát âm</span>
        </p>

        <div className="test-question-list">
          {questions.map((q, qIndex) => {
            const ans = answers[q.flashcardId];
            const writtenFb = writtenFeedback[q.flashcardId];
            const isAudio = q.questionType === "audio";

            return (
              <section
                key={q.flashcardId}
                className="test-question-block"
                onClick={() => setActiveQuestionId(q.flashcardId)}
                onFocus={() => setActiveQuestionId(q.flashcardId)}
              >
                <div className="test-question-header">
                  <div className="test-question-header-left">
                    <span>{isAudio ? "Âm thanh" : settings.askTerm ? "Thuật ngữ" : "Định nghĩa"}</span>
                    <span className="test-question-type-pill">{TYPE_LABELS[q.questionType]}</span>
                  </div>
                  <div className="test-question-header-right">
                    <button
                      type="button"
                      className="ql-icon-btn"
                      onClick={() => void speakCardText(q.questionText, { token })}
                      aria-label="Nghe phát âm"
                      title="Nghe phát âm"
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                      </svg>
                    </button>
                    <span className="test-question-position">{qIndex + 1}/{questions.length}</span>
                  </div>
                </div>

                {isAudio ? (
                  <div className="learn-audio-stage learn-audio-stage--test">
                    <button
                      type="button"
                      className="learn-audio-play-btn"
                      onClick={() => void speakCardText(q.questionText, { token })}
                    >
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                      </svg>
                      <span>Nghe phát âm</span>
                    </button>
                    <p className="learn-audio-caption">
                      Nghe và nhập {settings.askTerm ? "định nghĩa" : "thuật ngữ"} tương ứng
                    </p>
                    {writtenFb !== undefined && (
                      <p className="learn-audio-reveal">Nội dung phát âm: <strong>{q.questionText}</strong></p>
                    )}
                  </div>
                ) : (
                  <p className="test-term">{q.questionText}</p>
                )}

                <p className="test-answer-instruction">
                  {q.questionType === "multipleChoice"
                    ? "Chọn đáp án đúng"
                    : q.questionType === "trueFalse"
                      ? "Chọn Đúng hoặc Sai"
                      : `Nhập ${settings.askTerm ? "định nghĩa" : "thuật ngữ"}`}
                </p>

                {q.questionType === "multipleChoice" && (
                  <MultipleChoiceQuestion
                    choices={q.choices}
                    selected={ans?.answer ?? null}
                    revealed={Boolean(ans)}
                    correctAnswer={q.correctAnswer}
                    onChoose={(choice, idx) => chooseMC(q, choice, idx)}
                  />
                )}

                {q.questionType === "trueFalse" && (
                  <TrueFalseQuestion
                    term={q.questionText}
                    displayDefinition={q._tfDisplayDef ?? q.correctAnswer}
                    correctDefinition={q.correctAnswer}
                    answer={ans?.tfAnswer !== undefined ? ans.tfAnswer : null}
                    revealed={Boolean(ans)}
                    onAnswer={(isTrue) => chooseTF(q, isTrue)}
                  />
                )}

                {(q.questionType === "written" || q.questionType === "audio") && (
                  <div className="ql-written-wrap">
                    <div className="learn-input-row">
                      <input
                        id={`written-${q.flashcardId}`}
                        type="text"
                        className={[
                          "ql-written-input",
                          writtenFb === true ? "ql-written-input--correct" : "",
                          writtenFb === false ? "ql-written-input--wrong" : "",
                        ].filter(Boolean).join(" ")}
                        value={writtenInputs[q.flashcardId] ?? ""}
                        onChange={(e) => setWrittenInputs((p) => ({ ...p, [q.flashcardId]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            checkWrittenInline(q);
                          }
                        }}
                        disabled={writtenFb !== undefined || submitted}
                        autoComplete="off"
                        placeholder="Gõ câu trả lời…"
                      />
                      {writtenFb === undefined && (
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => checkWrittenInline(q)}
                          disabled={!(writtenInputs[q.flashcardId]?.trim()) || submitted}
                        >
                          Kiểm tra
                        </button>
                      )}
                    </div>
                    {writtenFb === true && (
                      <div className="ql-written-feedback ql-written-feedback--correct">
                        ✓ Chính xác!
                      </div>
                    )}
                    {writtenFb === false && (
                      <WrittenDiffFeedback
                        userAnswer={writtenInputs[q.flashcardId] ?? ""}
                        correctAnswer={q.correctAnswer}
                        token={token ?? undefined}
                        compact
                      />
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {error && <div className="learn-error" role="alert">{error}</div>}

        <div className="test-submit-row">
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setStarted(false);
              setResult(null);
              setSubmitted(false);
              setShowSettings(true);
            }}
          >
            ← Cài đặt lại
          </button>
          <button type="submit" className="primary-button" disabled={!allAnswered || submitted}>
            {submitted ? "Đang chấm…" : `Nộp bài (${answeredCount}/${questions.length})`}
          </button>
        </div>
      </form>
    </>
  );
}
