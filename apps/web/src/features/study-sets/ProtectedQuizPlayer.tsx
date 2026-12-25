import { QuestionExplanation } from "./QuestionExplanation";
import { QuizResult } from "./quiz/QuizResult";
import { contentProtection } from "./exam/contentProtection";
import { QuizStartScreen, type QuizSummary } from "./quiz/QuizStartScreen";
import type { QuizSessionMeta } from "../../lib/api/protectedQuiz";
import "./quiz/quiz-player.css";
import React from "react";

import { useAuth } from "../auth/AuthContext";
import { ViewerWatermark } from "../../components/learning/ViewerWatermark";
import { mergeQuizView, protectedQuizApi, type ProtectedQuizPeek, type ProtectedQuizView, type QuizStart } from "../../lib/api/protectedQuiz";
import { ApiError } from "../../lib/api/client";
import { ExamBottomBar } from "./exam/ExamBottomBar";
import { ExamQuestionLayout, CustomAudioPlayer } from "./exam/ExamQuestionLayout";
import { ExamTopBar } from "./exam/ExamTopBar";
import { QuestionNavigatorPanel } from "./exam/QuestionNavigatorPanel";
import { RichTextContent } from "./exam/RichTextContent";
import { ExamTimer } from "./exam/ExamTimer";
import { PART_LABELS, isListeningPart } from "./exam/toeic";
import {
  AnswerOption,
  QuestionGrid,
  QuizBottomBar,
  QuizPageSkeleton,
  QuizShell,
  QuizTopBar,
  StatusPill,
  type OptionState,
  type SaveState,
} from "./quiz-ui";
import "./quiz-ui/quiz-ui.css";
import "./quiz-ui/quiz-game.css";
import type { ExamItem } from "./exam/types";
import type { QuizQuestion } from "../../types";
import type { DeliveryConfig } from "../../lib/api/classStudySetModes";

function readClassDeliveryConfig(studySetId: number): DeliveryConfig | undefined {
  try {
    const raw = sessionStorage.getItem(`hquizlet:class-delivery:${studySetId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as DeliveryConfig & { savedAt?: number };
    if (parsed.savedAt && Date.now() - parsed.savedAt > 30 * 60 * 1000) {
      sessionStorage.removeItem(`hquizlet:class-delivery:${studySetId}`);
      return undefined;
    }
    return parsed;
  } catch {
    return undefined;
  }
}

type PendingAnswer = { index: number; value: string };

function letterFor(index: number): string {
  return String.fromCharCode(65 + index);
}

/** Cache key for one delivered page: a single question, or a TOEIC group. */
function pageKeyFor(view: ProtectedQuizView, index: number): string {
  if (view.layout !== "toeic") return `i${index}`;
  return `g${view.manifest?.[index]?.group ?? index}`;
}

function AnswerInput({
  question,
  selected,
  pending,
  correctText,
  revealed,
  disabled,
  onAnswer,
  eliminated,
  audience,
  game,
}: {
  question: QuizQuestion;
  selected?: string;
  pending?: PendingAnswer;
  correctText?: string;
  revealed: boolean;
  disabled: boolean;
  onAnswer: (answer: string) => void;
  eliminated?: number[];
  audience?: { total: number; counts: number[] };
  game: boolean;
}) {
  const [draft, setDraft] = React.useState(selected ?? "");
  const [order, setOrder] = React.useState(() => (question.options ?? []).map((o) => o.text));

  if (question.questionType === "sorting") {
    const move = (from: number, to: number) =>
      setOrder((old) => {
        const next = [...old];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item!);
        return next;
      });
    return (
      <div className="qz-answers">
        {order.map((text, i) => (
          <div key={i} className="qz-answer qz-answer--idle">
            <span className="qz-answer-letter" aria-hidden="true">
              {i + 1}
            </span>
            <span className="qz-answer-text">{text}</span>
            <span className="qz-answer-state">
              <button type="button" className="qz-chip" disabled={disabled || i === 0} aria-label={`Đưa "${text}" lên`} onClick={() => move(i, i - 1)}>
                ↑
              </button>
              <button
                type="button"
                className="qz-chip"
                disabled={disabled || i === order.length - 1}
                aria-label={`Đưa "${text}" xuống`}
                onClick={() => move(i, i + 1)}
              >
                ↓
              </button>
            </span>
          </div>
        ))}
        <button type="button" className="qz-btn qz-btn--primary" disabled={disabled || !!pending} onClick={() => onAnswer(order.join(" → "))}>
          Lưu thứ tự
        </button>
      </div>
    );
  }

  if (question.questionType === "written") {
    return (
      <form
        className="qz-written"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim()) onAnswer(draft);
        }}
      >
        <input
          aria-label="Câu trả lời"
          value={draft}
          placeholder="Nhập câu trả lời"
          disabled={disabled || !!pending}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="qz-btn qz-btn--primary" disabled={disabled || !!pending || !draft.trim()}>
          {pending ? "Đang chấm…" : "Lưu đáp án"}
        </button>
      </form>
    );
  }

  const options =
    question.questionType === "true_false"
      ? [
          { text: "true", label: "Đúng", isCorrect: false },
          { text: "false", label: "Sai", isCorrect: false },
        ]
      : (question.options ?? []).map((option) => ({ text: option.text, label: option.text, isCorrect: option.isCorrect === true }));
  const shown = pending?.value ?? selected;
  const showResultCards = game && revealed && selected !== undefined;

  return (
    <div className={`qz-answers qz-answers--columns${options.length === 4 && (game || options.every((option) => option.label.length <= 12)) ? " qz-answers--compact" : ""}`} role="group" aria-label="Các đáp án">
      {options.map((option, i) => {
        const percentage = game && audience?.total ? Math.round((audience.counts[i] ?? 0) * 100 / audience.total) : undefined;
        if (eliminated?.includes(i) && (!revealed || showResultCards)) {
          return (
            <div key={i} className={`qz-answer qz-answer--eliminated${showResultCards ? " qz-slot-hidden" : ""}`}>
              <span>Đã loại {letterFor(i)}</span>
              {percentage !== undefined && <span className="qz-answer-percent">{percentage}%</span>}
            </div>
          );
        }
        const isSelected = shown === option.text;
        const isCorrectOption = option.isCorrect || option.text === correctText;
        const hideOption = showResultCards && !isSelected && !isCorrectOption;

        let state: OptionState = "idle";
        if (pending?.value === option.text) {
          state = "pending";
        } else if (revealed) {
          if (isCorrectOption) state = isSelected ? "correct" : "passed";
          else if (isSelected) state = "wrong";
        } else if (isSelected) {
          state = "selected";
        }
        return (
          <AnswerOption
            key={i}
            letter={letterFor(i)}
            text={option.label}
            percentage={percentage}
            state={state}
            hideOption={hideOption}
            disabled={disabled || revealed || !!pending}
            onSelect={() => onAnswer(option.text)}
          />
        );
      })}
    </div>
  );
}

export function ProtectedQuizPlayer({
  studySetId,
  onManageSessions,
  resumeSessionId,
  deliveryConfig,
}: {
  studySetId: number;
  resumeSessionId?: string;
  onManageSessions?: (studySetId: number) => void;
  deliveryConfig?: DeliveryConfig;
}) {
  const { token, user } = useAuth();
  const storageKey = `hquizlet:protected-quiz:${user?.id}:${studySetId}`;
  const classDelivery = React.useMemo(
    () => deliveryConfig ?? readClassDeliveryConfig(studySetId),
    [deliveryConfig, studySetId],
  );
  const [summary, setSummary] = React.useState<QuizSummary | null>(null);
  const [reviewingSession, setReviewingSession] = React.useState<string>();
  const [recent, setRecent] = React.useState<QuizSessionMeta[]>([]);
  const [sessionLimitError, setSessionLimitError] = React.useState(false);
  const [audienceResults, setAudienceResults] = React.useState<Record<string, { total: number; counts: number[] }>>({});
  const [view, setView] = React.useState<ProtectedQuizView | null>(null);
  const [savedId, setSavedId] = React.useState<string | null>(() => localStorage.getItem(storageKey));
  const [layout, setLayout] = React.useState<QuizStart["layout"]>("default");
  const [part, setPart] = React.useState(0);
  const [instant, setInstant] = React.useState(
    () => (classDelivery?.showExplanation ? classDelivery.showExplanation === "instant" : true),
  );
  const [minutes, setMinutes] = React.useState(() => classDelivery?.timeLimitMinutes ?? 120);
  const [timedPractice, setTimedPractice] = React.useState(
    () => Boolean(classDelivery?.deliveryMode === "practice" && classDelivery?.timeLimitMinutes),
  );
  const [busy, setBusy] = React.useState(false);
  const busyRef = React.useRef(false);
  const [error, setError] = React.useState("");
  const [timeLeft, setTimeLeft] = React.useState(0);
  const [navigator, setNavigator] = React.useState(false);
  const shellRef = React.useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = React.useState(false);
  const [fullscreenError, setFullscreenError] = React.useState("");

  React.useEffect(() => {
    const onChange = () => {
      setFullscreen(shellRef.current !== null && document.fullscreenElement === shellRef.current);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  async function toggleFullscreen() {
    const shell = shellRef.current;
    if (!shell) return;
    setFullscreenError("");
    try {
      if (document.fullscreenElement === shell) await document.exitFullscreen();
      else if (shell.requestFullscreen) await shell.requestFullscreen();
      else setFullscreenError("Trình duyệt không hỗ trợ mở quiz toàn màn hình.");
    } catch {
      setFullscreenError("Không thể đổi chế độ toàn màn hình trên trình duyệt này.");
    }
  }
  const [flags, setFlags] = React.useState<boolean[]>([]);
  const [confirmSubmit, setConfirmSubmit] = React.useState(false);
  const [audio, setAudio] = React.useState<{ key: string; url: string } | null>(null);
  const mediaCache = React.useRef(new Map<string, { url: string; bytes: number }>());
  const [audioError, setAudioError] = React.useState("");
  const [audioRetry, setAudioRetry] = React.useState(0);
  const [muted, setMuted] = React.useState(false);
  const expirySubmitted = React.useRef<string | null>(null);
  const [clockOffset, setClockOffset] = React.useState(0);

  // Phase 1 UI: optimistic answer, save indicator and prefetched pages.
  const [pending, setPending] = React.useState<PendingAnswer | null>(null);
  const [saveState, setSaveState] = React.useState<SaveState>("idle");
  const [failedAnswer, setFailedAnswer] = React.useState<PendingAnswer | null>(null);
  const [loadingPage, setLoadingPage] = React.useState(false);
  // A cached page is painted before the server confirms it, and only the server
  // marks a page as delivered. Audio rights follow that confirmation.
  const [pageConfirmed, setPageConfirmed] = React.useState(true);
  const peekCache = React.useRef(new Map<string, ProtectedQuizPeek>());
  const peekInFlight = React.useRef(new Set<string>());
  const [, bumpPeek] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    // Legacy sessions could contain answers; they are no longer usable.
    localStorage.removeItem(`hquizlet:quiz-session:${studySetId}`);
    protectedQuizApi
      .summary(token, studySetId)
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [token, studySetId]);

  React.useEffect(() => {
    if (view) return;
    let active = true;
    setRecent([]);
    void protectedQuizApi.listSessions(token, { studySetId, perPage: 5 })
      .then(({ items }) => { if (active) setRecent(items); })
      .catch(() => { /* The summary and locally saved session remain available. */ });
    return () => { active = false; };
  }, [token, studySetId, view?.id]);

  const applyView = React.useCallback(
    (next: ProtectedQuizView) => {
      setClockOffset(Date.parse(next.serverTime) - Date.now());
      setView((prev) => mergeQuizView(prev, next));
      setPageConfirmed(true);
      setLayout(next.layout);
      setInstant(next.instant);
      localStorage.setItem(storageKey, next.id);
      setSavedId(next.id);
    },
    [storageKey],
  );

  async function run(request: () => Promise<ProtectedQuizView>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    setSessionLimitError(false);
    try {
      applyView(await request());
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setSessionLimitError(true);
        return;
      }
      setError(e instanceof Error ? e.message : "Không thực hiện được yêu cầu.");
      if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
        setView(null);
        setAudio(null);
        localStorage.removeItem(storageKey);
        setSavedId(null);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  React.useEffect(() => {
    if (resumeSessionId) void run(() => protectedQuizApi.page(token, studySetId, resumeSessionId, -1, { manifest: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, studySetId, resumeSessionId]);

  function start(mode: QuizStart["mode"]) {
    setFlags([]);
    setAudienceResults({});
    setReviewingSession(undefined);
    setMuted(false);
    expirySubmitted.current = null;
    peekCache.current.clear();
    peekInFlight.current.clear();
    setSaveState("idle");
    setPending(null);
    const effectiveMode = classDelivery?.deliveryMode === "exam" ? "exam" : mode;
    const effectiveInstant =
      effectiveMode === "practice"
        ? classDelivery?.showExplanation
          ? classDelivery.showExplanation === "instant"
          : instant
        : false;
    const durationMinutes = classDelivery?.timeLimitMinutes ?? minutes;
    void run(() =>
      protectedQuizApi.start(token, studySetId, {
        mode: effectiveMode,
        layout,
        part: layout === "toeic" ? part : 0,
        instant: effectiveInstant,
        durationSeconds: effectiveMode === "exam" || timedPractice || Boolean(classDelivery?.timeLimitMinutes) ? durationMinutes * 60 : 0,
      }),
    );
  }

  function navigate(index: number) {
    if (!view || busyRef.current) return;
    if (index < 0 || index >= (view.manifest?.length ?? view.total)) return;
    setNavigator(false);
    setPending(null);
    setError("");
    const cached = peekCache.current.get(pageKeyFor(view, index));
    if (cached?.page?.length) {
      // Prefetched: paint the page immediately, confirm with the server behind it.
      setView({ ...view, currentIndex: index, page: cached.page });
      setPageConfirmed(false);
      setLoadingPage(false);
    } else {
      setPageConfirmed(false);
      setLoadingPage(true);
    }
    void run(() => protectedQuizApi.page(token, studySetId, view.id, index)).finally(() => setLoadingPage(false));
  }

  async function checkAudience(index: number) {
    if (!view || busyRef.current || !pageConfirmed) return;
    const key = `${view.id}:${index}`;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await protectedQuizApi.audience(token, studySetId, view.id, index);
      setAudienceResults((current) => ({ ...current, [key]: result }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được tỷ lệ lựa chọn.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function submit() {
    if (view) {
      setConfirmSubmit(false);
      void run(() => protectedQuizApi.submit(token, studySetId, view.id));
    }
  }

  async function answer(index: number, value: string) {
    if (!view || busyRef.current || view.submitted) return;
    if (view.instant && view.answers[index] !== undefined) return;
    // Paint the choice now: the learner never stares at an unchanged screen.
    setPending({ index, value });
    setSaveState("saving");
    setFailedAnswer(null);
    setError("");
    busyRef.current = true;
    setBusy(true);
    try {
      applyView(await protectedQuizApi.answer(token, studySetId, view.id, index, value));
      setSaveState("saved");
    } catch (e) {
      setSaveState("error");
      setFailedAnswer({ index, value });
      setError(e instanceof Error ? e.message : "Chưa lưu được đáp án.");
    } finally {
      busyRef.current = false;
      setBusy(false);
      setPending(null);
    }
  }

  React.useEffect(() => {
    if (!view?.deadline || view.submitted) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((Date.parse(view.deadline!) - Date.now() - clockOffset) / 1000));
      setTimeLeft(left);
      if (left === 0 && !busyRef.current && expirySubmitted.current !== view.id) {
        expirySubmitted.current = view.id;
        void run(() => protectedQuizApi.submit(token, studySetId, view.id));
      }
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.id, view?.deadline, view?.submitted, clockOffset, token, studySetId]);

  // Prefetch 3 pages forward and 1 back, sequentially and off the critical path.
  React.useEffect(() => {
    if (!view || view.submitted) return;
    const { id, currentIndex } = view;
    const total = view.manifest?.length ?? view.total;
    const targets = [1, 2, 3, -1]
      .map((delta) => currentIndex + delta)
      .filter((target) => target >= 0 && target < total);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        for (const target of targets) {
          if (cancelled) return;
          const key = pageKeyFor(view, target);
          if (peekCache.current.has(key) || peekInFlight.current.has(key)) continue;
          peekInFlight.current.add(key);
          try {
            const peek = await protectedQuizApi.peek(token, studySetId, id, target);
            if (cancelled) return;
            peekCache.current.set(key, peek);
            while (peekCache.current.size > 12) {
              const oldest = peekCache.current.keys().next().value;
              if (oldest === undefined) break;
              peekCache.current.delete(oldest);
            }
            bumpPeek((n) => n + 1);
          } catch {
            // Prefetch is best effort; the real navigation still works.
          } finally {
            peekInFlight.current.delete(key);
          }
        }
      })();
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.id, view?.currentIndex, view?.submitted, view?.total, view?.manifest, token, studySetId]);

  const audioItem = view?.page.find((item) => item.hasAudio);
  const audioKey = view && audioItem ? `${view.id}:${view.manifest?.[audioItem.index]?.group}:${audioItem.index}` : "";
  React.useEffect(() => {
    setAudio(null);
    setAudioError("");
    // Never ask for audio for a page the server has not marked as delivered.
    if (!view || !audioItem || !pageConfirmed) return;
    const controller = new AbortController();
    protectedQuizApi
      .audio(token, studySetId, view.id, audioItem.index, controller.signal)
      .then(async (url) => {
        const cached = mediaCache.current.get(audioKey);
        if (cached) {
          if (!controller.signal.aborted) setAudio({ key: audioKey, url: cached.url });
          return;
        }
        // Download once, then reuse the bounded in-memory copy.
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Không tải được âm thanh.");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        if (blob.size > 30 * 1024 * 1024) {
          setAudio({ key: audioKey, url });
          return;
        }
        let bytes = [...mediaCache.current.values()].reduce((sum, entry) => sum + entry.bytes, 0);
        while (mediaCache.current.size && (bytes + blob.size > 40 * 1024 * 1024 || mediaCache.current.size >= 8)) {
          const key = mediaCache.current.keys().next().value!;
          const entry = mediaCache.current.get(key)!;
          bytes -= entry.bytes;
          URL.revokeObjectURL(entry.url);
          mediaCache.current.delete(key);
        }
        const cachedUrl = URL.createObjectURL(blob);
        mediaCache.current.set(audioKey, { url: cachedUrl, bytes: blob.size });
        setAudio({ key: audioKey, url: cachedUrl });
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setAudioError(e.message);
      });
    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioKey, audioRetry, token, studySetId, pageConfirmed]);
  React.useEffect(
    () => () => {
      for (const entry of mediaCache.current.values()) URL.revokeObjectURL(entry.url);
      mediaCache.current.clear();
    },
    [token, studySetId],
  );
  const audioUrl = audio?.key === audioKey ? audio.url : undefined;

  if (!view) {
    return <>
      {classDelivery && (
        <div className="qz-hint" role="status" style={{ marginBottom: 10 }}>
          Cấu hình lớp học: <strong>{classDelivery.deliveryMode === "exam" ? "Thi thật" : classDelivery.deliveryMode === "live" ? "Live Game" : "Luyện tập"}</strong>
          {classDelivery.timeLimitMinutes ? ` · ${classDelivery.timeLimitMinutes} phút` : ""}
          {classDelivery.maxAttempts ? ` · Tối đa ${classDelivery.maxAttempts} lượt` : ""}
          {classDelivery.showExplanation === "never" ? " · Ẩn giải thích" : classDelivery.showExplanation === "after_submit" ? " · Xem giải thích sau khi nộp" : ""}
        </div>
      )}
      <QuizStartScreen
        summary={summary}
        recent={recent}
        savedId={savedId}
        settings={{ layout, part, instant, minutes, timedPractice }}
        setSettings={(settings) => {
          setLayout(settings.layout);
          setPart(settings.part);
          setInstant(settings.instant);
          setMinutes(settings.minutes);
          setTimedPractice(settings.timedPractice);
        }}
        busy={busy}
        error={error}
        sessionLimitError={sessionLimitError}
        onStart={start}
        onOpen={(id) => void run(() => protectedQuizApi.page(token, studySetId, id, -1, { manifest: true }))}
        onManageSessions={onManageSessions}
        studySetId={studySetId}
      />
    </>;
  }

  const manifest: ExamItem[] =
    (view.manifest ?? []).map((item, i) => ({
      key: String(i),
      groupKey: String(item.group),
      questionNumber: item.number,
      part: item.part,
      question: { questionType: "multiple_choice", questionText: "" },
    })) ?? [];
  const answers = manifest.map((_, i) => view.answers[i] ?? null);
  const group: ExamItem[] = view.page.map((item) => ({
    ...manifest[item.index]!,
    referenceKey: item.referenceKey,
    question: { ...item.question, subQuestions: undefined, audioUrl: item.index === audioItem?.index ? audioUrl : undefined },
    parent: item.question.paragraphText
      ? { questionType: "paragraph", questionText: "", paragraphText: item.question.paragraphText, srtText: item.question.srtText, audioUrl }
      : undefined,
  }));
  const answeredCount = view.answered ?? Object.keys(view.answers).length;
  const position = view.manifest?.[view.currentIndex]?.number ?? 1;
  const audioNotice = audioError ? (
    <div role="alert" className="qz-error">
      {audioError}{" "}
      <button type="button" className="qz-link" onClick={() => setAudioRetry((n) => n + 1)}>
        Thử lại
      </button>
    </div>
  ) : audioItem && !audioUrl ? (
    <p className="qz-hint" role="status">
      Đang tải âm thanh…
    </p>
  ) : null;

  const timeWarning = !view.deadline || view.submitted ? "" : timeLeft <= 60 ? "Còn dưới 1 phút" : timeLeft <= 300 ? "Còn dưới 5 phút" : "";

  if (view.submitted && reviewingSession !== view.id) {
    return (
      <div className="quiz-player" {...contentProtection}>
        <QuizResult
          view={view}
          onReview={() => setReviewingSession(view.id)}
          onRestart={() => { setFullscreenError(""); setView(null); }}
        />
      </div>
    );
  }

  if (view.layout === "toeic") {
    const lockAudio = view.mode === "exam" && !view.submitted;
    const currentPart = view.manifest?.[view.currentIndex]?.part ?? 1;
    const currentPartLabel = isListeningPart(currentPart) ? "Listening" : "Reading";
    const partNums = manifest.filter((it) => it.part === currentPart).map((it) => it.questionNumber);
    const questionRange =
      partNums.length > 0
        ? Math.min(...partNums) === Math.max(...partNums)
          ? String(partNums[0])
          : `${Math.min(...partNums)} - ${Math.max(...partNums)}`
        : String(position);
    const toeicResults = view.submitted ? manifest.map((_, i) => ({ isCorrect: view.results[i] ?? false })) : undefined;
    const hasBanner = Boolean(fullscreenError || timeWarning || error || audioNotice);
    const unansweredCount = Math.max(0, manifest.length - answeredCount);

    return (
      <section {...contentProtection} ref={shellRef} className="fixed inset-0 z-[130] flex flex-col bg-white text-zinc-900">
        <ViewerWatermark />
        <ExamTopBar
          currentPart={currentPartLabel}
          questionRange={questionRange}
          totalQuestions={manifest.length}
          answeredCount={answeredCount}
          timeLeft={timeLeft}
          showTimer={Boolean(view.deadline && !view.submitted)}
          muted={lockAudio ? false : muted}
          onVolumeChange={lockAudio ? undefined : () => setMuted((v) => !v)}
          canSubmit={!view.submitted && !busy}
          submitted={view.submitted}
          fullscreen={fullscreen}
          status={
            <StatusPill
              state={saveState}
              onRetry={failedAnswer ? () => void answer(failedAnswer.index, failedAnswer.value) : undefined}
            />
          }
          onExit={() => {
            setFullscreenError("");
            setView(null);
          }}
          onToggleFullscreen={() => void toggleFullscreen()}
          onShowResult={() => setReviewingSession(undefined)}
          onSubmit={() => setConfirmSubmit(true)}
        />
        {hasBanner && (
          <div className="shrink-0 space-y-1 border-b border-zinc-200 bg-zinc-50 px-4 py-2">
            {fullscreenError && <p role="status" className="qz-hint !m-0">{fullscreenError}</p>}
            {timeWarning && (
              <p className="qz-hint !m-0" role="status" aria-live="polite">
                {timeWarning}
              </p>
            )}
            {error && (
              <p role="alert" className="qz-error !m-0">
                {failedAnswer ? `Chưa lưu được câu ${view.manifest?.[failedAnswer.index]?.number ?? failedAnswer.index + 1} — ` : ""}
                {error}
                {failedAnswer && (
                  <>
                    {" "}
                    <button type="button" className="qz-link" onClick={() => void answer(failedAnswer.index, failedAnswer.value)}>
                      Thử lại
                    </button>
                  </>
                )}
                {!pageConfirmed && (
                  <>
                    {" "}
                    <button type="button" className="qz-link" onClick={() => navigate(view.currentIndex)}>
                      Tải lại câu
                    </button>
                  </>
                )}
                {timeLeft === 0 && view.deadline && !view.submitted && (
                  <>
                    {" "}
                    <button type="button" className="qz-link" onClick={submit}>
                      Thử nộp lại
                    </button>
                  </>
                )}
              </p>
            )}
            {audioNotice}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-hidden">
          {loadingPage ? (
            <div className="flex h-full items-center justify-center p-6">
              <div className="w-full max-w-2xl">
                <QuizPageSkeleton />
              </div>
            </div>
          ) : (
            <ExamQuestionLayout
              studySetId={studySetId}
              group={group}
              groupStart={view.page[0]?.index ?? 0}
              answers={answers}
              onAnswer={(flatIndex, value) => void answer(flatIndex, value)}
              muted={lockAudio ? false : muted}
              lockAudio={lockAudio}
              instantFeedback={view.instant || view.submitted}
              showExplanation={classDelivery?.showExplanation !== "never"}
              readOnly={busy || view.submitted}
              resultByIndex={view.results}
            />
          )}
        </div>
        <ExamBottomBar
          isMarked={flags[view.currentIndex] ?? false}
          showMark={!view.submitted}
          onToggleMark={() =>
            setFlags((old) => {
              const next = [...old];
              next[view.currentIndex] = !next[view.currentIndex];
              return next;
            })
          }
          onOpenNavigator={() => setNavigator(true)}
          onPrev={() => navigate(view.currentIndex - 1)}
          onNext={() => navigate(view.currentIndex + 1)}
          canPrev={!busy && view.currentIndex > 0}
          canNext={!busy && view.currentIndex < manifest.length - 1}
        />
        <QuestionNavigatorPanel
          items={manifest}
          currentIndex={view.currentIndex}
          answers={answers}
          flagged={flags}
          results={toeicResults}
          onNavigate={navigate}
          isOpen={navigator}
          onClose={() => setNavigator(false)}
        />
        {confirmSubmit && (
          <div
            className="fixed inset-0 z-[170] flex items-center justify-center bg-black/50 p-4"
            onClick={() => setConfirmSubmit(false)}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label="Nộp bài"
              className="w-full max-w-md rounded-2xl bg-white p-6 text-zinc-900 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold text-zinc-900">Nộp bài?</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                Bạn đã trả lời{" "}
                <strong className="text-[#1a2744]">
                  {answeredCount}/{manifest.length}
                </strong>{" "}
                câu
                {unansweredCount > 0 && (
                  <>
                    , còn <strong className="text-amber-600">{unansweredCount} câu</strong> chưa trả lời
                  </>
                )}
                . Sau khi nộp bài, bạn không thể thay đổi đáp án.
              </p>
              <div className="mt-6 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmSubmit(false)}
                  className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50"
                >
                  Tiếp tục
                </button>
                {unansweredCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmSubmit(false);
                      const next = manifest.findIndex((_, i) => view.answers[i] === undefined);
                      if (next >= 0) navigate(next);
                    }}
                    className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50"
                  >
                    Đến câu chưa làm
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={submit}
                  className="rounded-lg bg-[#ff8c00] px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-[#e67e00] disabled:opacity-50"
                >
                  Xác nhận nộp bài
                </button>
              </div>
            </section>
          </div>
        )}
      </section>
    );
  }

  const game = view.mode === "practice" && view.layout === "default" && !view.submitted;
  return (
    <QuizShell shellRef={shellRef} wide game={game} pageFlow={view.mode === "practice" && view.layout === "default"}>
      <QuizTopBar
        title={view.submitted ? "Kết quả" : view.mode === "exam" ? "Thi thử" : "Luyện tập"}
        position={position}
        total={manifest.length}
        answered={answeredCount}
        timer={view.deadline && !view.submitted ? <ExamTimer secondsLeft={timeLeft} /> : undefined}
        marked={flags[view.currentIndex] ?? false}
        onToggleMark={() =>
          setFlags((old) => {
            const next = [...old];
            next[view.currentIndex] = !next[view.currentIndex];
            return next;
          })
        }
        canMark={!view.submitted}
        canSubmit={!view.submitted && !busy}
        saveState={saveState}
        onRetrySave={failedAnswer ? () => void answer(failedAnswer.index, failedAnswer.value) : undefined}
        onOpenGrid={() => setNavigator(true)}
        fullscreen={fullscreen}
        onToggleFullscreen={() => void toggleFullscreen()}
        onExit={() => { setFullscreenError(""); setView(null); }}
        onSubmit={() => setConfirmSubmit(true)}
      />
      {fullscreenError && <p role="status" className="qz-hint">{fullscreenError}</p>}
      {timeWarning && (
        <p className="qz-hint" role="status" aria-live="polite">
          {timeWarning}
        </p>
      )}
      {error && (
        <p role="alert" className="qz-error">
          {failedAnswer ? `Chưa lưu được câu ${view.manifest?.[failedAnswer.index]?.number ?? failedAnswer.index + 1} — ` : ""}
          {error}
          {failedAnswer && (
            <button type="button" className="qz-link" onClick={() => void answer(failedAnswer.index, failedAnswer.value)}>
              Thử lại
            </button>
          )}
          {!pageConfirmed && (
            <button type="button" className="qz-link" onClick={() => navigate(view.currentIndex)}>
              Tải lại câu
            </button>
          )}
          {timeLeft === 0 && view.deadline && !view.submitted && (
            <button type="button" className="qz-link" onClick={submit}>
              Thử nộp lại
            </button>
          )}
        </p>
      )}

      {view.submitted && (
        <section className="qz-result" aria-live="polite">
          <p className="qz-result-score">
            <strong>{view.score ?? 0}</strong>/{manifest.length}
            <span>{Math.round(((view.score ?? 0) / Math.max(1, manifest.length)) * 100)}%</span>
          </p>
          <p className="qz-muted">
            Thời gian: {Math.floor(view.timeUsed / 60)} phút {view.timeUsed % 60} giây
          </p>
          <div className="qz-parts">
            {Object.keys(summary?.parts ?? {})
              .map(Number)
              .map((p) => {
                const indices = manifest.flatMap((item, i) => (item.part === p ? [i] : []));
                if (!indices.length) return null;
                const right = indices.filter((i) => view.results[i]).length;
                return (
                  <div key={p} className="qz-part">
                    <span>{PART_LABELS[p] ?? `Part ${p}`}</span>
                    <progress value={right} max={indices.length} />
                    <b>
                      {right}/{indices.length}
                    </b>
                  </div>
                );
              })}
          </div>
          <div className="qz-result-actions">
            <button type="button" className="qz-btn qz-btn--ghost" onClick={() => setNavigator(true)}>
              Xem lại câu sai
            </button>
            <button type="button" className="qz-btn qz-btn--primary" onClick={() => setView(null)}>
              Làm lại
            </button>
          </div>
        </section>
      )}

      <div className="qz-body">
        {audioNotice}
        {audioUrl && <CustomAudioPlayer key={audioUrl} src={audioUrl} srtText={audioItem?.question.srtText} muted={false} />}

        {loadingPage ? (
          <QuizPageSkeleton />
        ) : (
          view.page.map((item) => {
            const key = `${view.id}:${item.index}`;
            const audience = audienceResults[key];
            const options = item.question.options ?? [];
            const optionsCount = options.length;
            const answerKey = item.question.correctAnswer?.trim().toUpperCase() ?? "";
            const correctText = options.find(option => option.isCorrect)?.text ??
              (/^[A-Z]$/.test(answerKey) ? options[answerKey.charCodeAt(0) - 65]?.text : undefined) ??
              item.question.correctAnswer ?? undefined;
            const choice = item.question.questionType === "multiple_choice";
            const fiftyAvailable = choice && optionsCount === 4;
            const audienceAvailable = (choice && optionsCount >= 2) || item.question.questionType === "true_false";
            const hasHelp = game && view.instant && (fiftyAvailable || audienceAvailable);
            return (
              <article key={item.index} className={`qz-question-layout${item.revealed ? " qz-question-layout--revealed" : ""}`}>
                <div className="qz-question-main">
                  <p className="qz-eyebrow">
                    Câu {view.manifest?.[item.index]?.number} / {manifest.length}
                    {view.manifest?.[item.index]?.part ? ` · ${PART_LABELS[view.manifest[item.index]!.part] ?? `Part ${view.manifest[item.index]!.part}`}` : ""}
                  </p>
                  {item.question.paragraphText && <RichTextContent value={item.question.paragraphText} className="qz-passage" />}
                  <RichTextContent value={item.question.questionText} className="qz-question" />
                  {item.question.imageUrl && (
                    <img className="qz-image" src={item.question.imageUrl} alt="Hình minh hoạ câu hỏi" decoding="async" draggable={false} />
                  )}
                  <AnswerInput
                    key={key}
                    game={game}
                    eliminated={item.eliminated}
                    audience={audience}
                    question={item.question}
                    selected={view.answers[item.index]}
                    pending={pending?.index === item.index ? pending : undefined}
                    correctText={correctText}
                    revealed={item.revealed}
                    disabled={busy || !pageConfirmed || view.submitted || (view.instant && view.answers[item.index] !== undefined)}
                    onAnswer={(value) => void answer(item.index, value)}
                  />
                  {hasHelp && (
                    <div className={`qz-powerups${item.revealed ? " qz-slot-hidden" : ""}`}>
                      {fiftyAvailable && (
                        <button type="button" disabled={busy || !pageConfirmed || !!item.eliminated?.length}
                          onClick={() => void run(() => protectedQuizApi.fiftyFifty(token, studySetId, view.id, item.index))}>
                          <strong>50/50</strong> {item.eliminated?.length ? "Đã loại 2 đáp án" : "Loại 2 đáp án"}
                        </button>
                      )}
                      {audienceAvailable && (
                        <button type="button" disabled={busy || !pageConfirmed || !!audience?.total}
                          onClick={() => void checkAudience(item.index)}>
                          <strong>%</strong> Tỷ lệ người chọn
                        </button>
                      )}
                      {audience && <p role="status">{audience.total ? `Dựa trên ${audience.total} người đã nộp bài.` : "Chưa đủ lượt trả lời để hiển thị tỷ lệ."}</p>}
                    </div>
                  )}
                  {view.submitted && !item.revealed && <p className="qz-muted">Câu bỏ trống. Hãy luyện lại để xem giải thích sau khi trả lời.</p>}
                </div>
                {item.revealed && <aside className="qz-question-feedback" tabIndex={0} aria-label="Đáp án và giải thích">
                  <div className={`qz-feedback ${view.results[item.index] ? "qz-feedback--ok" : "qz-feedback--bad"}`} aria-live="polite">
                    <strong>{view.results[item.index] ? "✓ Chính xác" : "✗ Chưa đúng"}</strong>
                    <p>Đáp án: {correctText}</p>
                    {classDelivery?.showExplanation !== "never" && (
                      <QuestionExplanation key={item.index} studySetId={studySetId}
                        questionKey={item.referenceKey ?? (item.question.id ? `q-${item.question.id}` : `index-${item.index}`)}
                        questionText={item.question.questionText} correctAnswer={correctText}
                        answerExplanation={item.question.answerExplanation}>
                        <RichTextContent value={item.question.answerExplanation} />
                        {!item.question.answerExplanation && <p className="qz-muted">Câu hỏi này chưa có giải thích.</p>}
                      </QuestionExplanation>
                    )}
                  </div>
                </aside>}
              </article>
            );
          })
        )}
      </div>

      <QuizBottomBar
        canPrev={!busy && view.currentIndex > 0}
        canNext={!busy && view.currentIndex < manifest.length - 1}
        onPrev={() => navigate(view.currentIndex - 1)}
        onNext={() => navigate(view.currentIndex + 1)}
        hint={saveState === "saving" ? "Đang lưu đáp án…" : undefined}
      />

      <QuestionGrid
        open={navigator}
        items={view.manifest ?? []}
        answers={view.answers}
        flags={flags}
        results={view.submitted ? view.results : undefined}
        currentIndex={view.currentIndex}
        onNavigate={navigate}
        onClose={() => setNavigator(false)}
      />

      {confirmSubmit && (
        <div className="qz-sheet-backdrop">
          <section role="dialog" aria-modal="true" aria-label="Nộp bài" className="qz-sheet qz-sheet--confirm">
            <h3>Nộp bài?</h3>
            <p>Còn {manifest.length - answeredCount} câu chưa trả lời.</p>
            <div className="qz-sheet-actions">
              <button type="button" className="qz-btn qz-btn--ghost" onClick={() => setConfirmSubmit(false)}>
                Tiếp tục
              </button>
              {manifest.length > answeredCount && (
                <button
                  type="button"
                  className="qz-btn qz-btn--ghost"
                  onClick={() => {
                    setConfirmSubmit(false);
                    const next = manifest.findIndex((_, i) => view.answers[i] === undefined);
                    if (next >= 0) navigate(next);
                  }}
                >
                  Đến câu chưa làm
                </button>
              )}
              <button type="button" className="qz-btn qz-btn--primary" disabled={busy} onClick={submit}>
                Xác nhận nộp bài
              </button>
            </div>
          </section>
        </div>
      )}
    </QuizShell>
  );
}
