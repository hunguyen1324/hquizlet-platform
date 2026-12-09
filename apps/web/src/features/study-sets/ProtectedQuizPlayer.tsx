import { QuizStartScreen, type QuizSummary } from "./quiz/QuizStartScreen";
import { QuizSessionDefault } from "./quiz/QuizSessionDefault";
import { QuizResult } from "./quiz/QuizResult";
import type { QuizSessionMeta } from "../../lib/api/protectedQuiz";
import "./quiz/quiz-player.css";
import React from "react";

import { useAuth } from "../auth/AuthContext";
import { mergeQuizView, protectedQuizApi, type ProtectedQuizPeek, type ProtectedQuizView, type QuizStart } from "../../lib/api/protectedQuiz";
import { ApiError } from "../../lib/api/client";
import { ExamQuestionLayout } from "./exam/ExamQuestionLayout";
import { contentProtection } from "./exam/contentProtection";
import { ExamTimer } from "./exam/ExamTimer";
import { PART_LABELS } from "./exam/toeic";
import {
  QuestionGrid,
  QuizBottomBar,
  QuizPageSkeleton,
  QuizShell,
  QuizTopBar,
  type SaveState,
} from "./quiz-ui";
import "./quiz-ui/quiz-ui.css";
import type { ExamItem } from "./exam/types";

type PendingAnswer = { index: number; value: string };

/** Cache key for one delivered page: a single question, or a TOEIC group. */
function pageKeyFor(view: ProtectedQuizView, index: number): string {
  if (view.layout !== "toeic") return `i${index}`;
  return `g${view.manifest?.[index]?.group ?? index}`;
}

export function ProtectedQuizPlayer({
  studySetId,
  onManageSessions,
  resumeSessionId,
}: {
  studySetId: number;
  resumeSessionId?: string;
  onManageSessions?: (studySetId: number) => void;
}) {
  const { token, user } = useAuth();
  const storageKey = `hquizlet:protected-quiz:${user?.id}:${studySetId}`;
  const [summary, setSummary] = React.useState<QuizSummary | null>(null);
  const [recent, setRecent] = React.useState<QuizSessionMeta[]>([]);
  const [reviewing, setReviewing] = React.useState(false);
  const [sessionLimitError, setSessionLimitError] = React.useState(false);
  const [view, setView] = React.useState<ProtectedQuizView | null>(null);
  const [savedId, setSavedId] = React.useState<string | null>(() => localStorage.getItem(storageKey));
  const [layout, setLayout] = React.useState<QuizStart["layout"]>("default");
  const [part, setPart] = React.useState(0);
  const [instant, setInstant] = React.useState(true);
  const [minutes, setMinutes] = React.useState(120);
  const [timedPractice, setTimedPractice] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const busyRef = React.useRef(false);
  const [error, setError] = React.useState("");
  const [timeLeft, setTimeLeft] = React.useState(0);
  const [navigator, setNavigator] = React.useState(false);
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
    expirySubmitted.current = null;
    peekCache.current.clear();
    peekInFlight.current.clear();
    setSaveState("idle");
    setPending(null);
    void run(() =>
      protectedQuizApi.start(token, studySetId, {
        mode,
        layout,
        part: layout === "toeic" ? part : 0,
        instant: mode === "practice" ? instant : false,
        durationSeconds: mode === "exam" || timedPractice ? minutes * 60 : 0,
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
    return <QuizStartScreen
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
    />;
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

  const exit = () => {
    setReviewing(false);
    setView(null);
  };
  const toggleFlag = () => setFlags((old) => {
    const next = [...old];
    next[view.currentIndex] = !next[view.currentIndex];
    return next;
  });

  const navigationDialogs = <>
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
  </>;

  if (view.layout === "default") {
    if (view.submitted && !reviewing) {
      return <div className="quiz-player" {...contentProtection}>
        <QuizResult view={view} onReview={() => setReviewing(true)} onRestart={exit} />
      </div>;
    }
    return <div className="quiz-player" {...contentProtection}>
      <QuizSessionDefault
        view={loadingPage ? { ...view, page: [] } : view}
        answers={view.answers}
        pending={pending ? { [pending.index]: pending.value } : {}}
        flags={flags}
        onToggleFlag={toggleFlag}
        timeLeft={timeLeft}
        busy={busy}
        audio={{ url: audioUrl, error: audioError, retry: () => setAudioRetry((n) => n + 1) }}
        status={error && <p role="alert" className="quiz-player-error">
          {error}{" "}
          {failedAnswer && <button type="button" onClick={() => void answer(failedAnswer.index, failedAnswer.value)}>Thử lưu lại</button>}
          {!pageConfirmed && <button type="button" onClick={() => navigate(view.currentIndex)}>Tải lại câu</button>}
          {timeLeft === 0 && view.deadline && !view.submitted && <button type="button" onClick={submit}>Thử nộp lại</button>}
        </p>}
        onNavigate={navigate}
        onAnswer={answer}
        onExit={exit}
        onRequestSubmit={() => setConfirmSubmit(true)}
        onOpenNavigator={() => setNavigator(true)}
        onBackToResult={() => setReviewing(false)}
      />
      {navigationDialogs}
    </div>;
  }

  return (
    <QuizShell wide>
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
        onExit={() => setView(null)}
        onSubmit={() => setConfirmSubmit(true)}
      />
      {timeWarning && (
        <p className="qz-hint" role="status" aria-live="polite">
          {timeWarning}
        </p>
      )}
      {error && (
        <p role="alert" className="qz-error">
          {failedAnswer ? `Chưa lưu được câu ${view.manifest?.[failedAnswer.index]?.number ?? failedAnswer.index + 1} — ` : ""}
          {error}{" "}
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
        {loadingPage ? <QuizPageSkeleton /> : (
          <div className="qz-toeic">
            <ExamQuestionLayout
              group={group}
              groupStart={view.page[0]?.index ?? 0}
              answers={answers}
              onAnswer={(flatIndex, value) => void answer(flatIndex, value)}
              muted={muted}
              lockAudio={view.mode === "exam" && !view.submitted}
              instantFeedback={view.instant || view.submitted}
              readOnly={busy || view.submitted}
              resultByIndex={view.results}
            />
            <button type="button" className="qz-btn qz-btn--ghost qz-btn--sm" onClick={() => setMuted((v) => !v)}>
              {muted ? "Bật âm thanh" : "Tắt âm thanh"}
            </button>
          </div>
        )}
      </div>

      <QuizBottomBar
        canPrev={!busy && view.currentIndex > 0}
        canNext={!busy && view.currentIndex < manifest.length - 1}
        onPrev={() => navigate(view.currentIndex - 1)}
        onNext={() => navigate(view.currentIndex + 1)}
        onOpenGrid={() => setNavigator(true)}
        nextLabel={view.submitted ? "Tiếp" : "Tiếp"}
        hint={saveState === "saving" ? "Đang lưu đáp án…" : undefined}
      />

      {navigationDialogs}
    </QuizShell>
  );
}
