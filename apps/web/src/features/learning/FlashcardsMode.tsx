// FlashcardsMode — Quizlet-inspired flashcard viewer with inline card actions,
// smart TTS language detection, inline hint toggle, and Spaced Repetition self-rating.

import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Flashcard } from "./types";
import { useAuth } from "../auth/AuthContext";
import { flashcardApi } from "../../lib/api";
import { LearningEmptyState } from "../../components/learning/LearningEmptyState";
import { useProgressSave } from "./useProgressSave";
import { ProgressSaveStatus } from "./ProgressSaveStatus";
import { useQuizGeneration } from "./useQuizGeneration";
import { FlashcardsSettingsDialog } from "./FlashcardsSettingsDialog";
import type { FlashcardsSettings } from "./FlashcardsSettingsDialog";
import { ViewerWatermark } from "../../components/learning/ViewerWatermark";
import { repetitionApi, repetitionKey, type Rating } from "./spacedRepetitionApi";
import "./learning.css";
import { KanjiGraph } from "../kanji/KanjiGraph";
import { KanjiTools, isJapaneseLanguage, kanjiCharacters } from "../kanji/KanjiTools";
import { MangaContextPanel } from "../vocab/MangaContextPanel";
import { MassifExamples } from "../vocab/MassifExamples";

/** Detect spoken language so Japanese/Vietnamese/English cards pronounce cleanly. */
function detectSpeechLang(text: string): string {
  if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(text)) return "ja-JP";
  if (/[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i.test(text)) return "vi-VN";
  return "en-US";
}

/** Speak text using Web Speech API. */
function speakText(text: string) {
  if (!window.speechSynthesis || !text.trim()) return;
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  utt.lang = detectSpeechLang(text);
  utt.rate = 0.92;
  window.speechSynthesis.speak(utt);
}

const RATINGS: { value: Rating; key: string; label: string; sub: string }[] = [
  { value: "again", key: "1", label: "Quên", sub: "Ôn lại ngay" },
  { value: "hard", key: "2", label: "Khó", sub: "Cần nhắc sớm" },
  { value: "good", key: "3", label: "Tốt", sub: "Đã nhớ" },
  { value: "easy", key: "4", label: "Dễ", sub: "Thành thạo" },
];

type Props = {
  cards: Flashcard[];
  studySetId: number;
  totalCount?: number;
  termLanguage?: string;
};

export function FlashcardsMode({ cards, studySetId, totalCount, termLanguage }: Props) {
  const { token, user } = useAuth();
  const queryClient = useQueryClient();
  const [showSearch, setShowSearch] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const searchInput = React.useRef<HTMLInputElement>(null);
  const cardView = React.useRef<HTMLDivElement>(null);

  const limit = totalCount ?? cards.length;
  const generation = useQuizGeneration(studySetId, "flashcards", limit);

  const [startedAt, setStartedAt] = React.useState(() => new Date());
  const [shuffled, setShuffled] = React.useState(false);
  const [starredOnly, setStarredOnly] = React.useState(false);
  const [showBothSides, setShowBothSides] = React.useState(false);
  const [showHint, setShowHint] = React.useState(false);
  const [deck, setDeck] = React.useState<Flashcard[]>(cards);
  const [index, setIndex] = React.useState(0);
  const [flipped, setFlipped] = React.useState(false);
  const [seenCardIds, setSeenCardIds] = React.useState<Set<number>>(new Set());
  const [ratingBusy, setRatingBusy] = React.useState(false);
  const [ratedFeedback, setRatedFeedback] = React.useState<string | null>(null);
  const completionTriggered = React.useRef(false);
  const touchStartX = React.useRef<number | null>(null);
  const [showSettings, setShowSettings] = React.useState(false);
  const [showMangaContext, setShowMangaContext] = React.useState(false);
  const [showMassifExamples, setShowMassifExamples] = React.useState(false);
  const [fcSettings, setFcSettings] = React.useState<FlashcardsSettings>({
    startFromDefinition: false,
    autoPlay: false,
  });

  const { status: saveStatus, onSessionComplete, reset: resetSave } = useProgressSave({
    studySetId,
    mode: "flashcards",
  });

  const cardByIdRef = React.useRef<Map<number, Flashcard>>(new Map());
  cardByIdRef.current = new Map(cards.map((c) => [c.id, c]));

  React.useEffect(() => {
    if (generation.state.state !== "ready") return;
    const generated = generation.state.data.items.map((item) => {
      const full = cardByIdRef.current.get(item.flashcardId);
      return {
        id: item.flashcardId,
        studySetId,
        term: item.term ?? full?.term ?? "",
        definition: item.definition ?? full?.definition ?? "",
        starred: item.starred ?? full?.starred ?? false,
        imageUrl: (item as { imageUrl?: string | null }).imageUrl ?? full?.imageUrl ?? null,
        exampleSentence: (item as { exampleSentence?: string | null }).exampleSentence ?? full?.exampleSentence ?? null,
        hintExplanation: (item as { hintExplanation?: string | null }).hintExplanation ?? full?.hintExplanation ?? null,
      };
    });
    const base = starredOnly ? generated.filter((c) => c.starred) : generated;
    setDeck(base);
    setIndex(0);
    setFlipped(false);
    setShowHint(false);
    setSeenCardIds(new Set());
    completionTriggered.current = false;
    resetSave();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation.state, starredOnly, studySetId, resetSave]);

  const current = deck[index];
  const total = deck.length;
  const searchResults = React.useMemo(() => {
    const query = search.trim().normalize("NFKC").toLocaleLowerCase();
    return query ? deck.flatMap((card, position) =>
      `${card.term}\n${card.definition}`.normalize("NFKC").toLocaleLowerCase().includes(query)
        ? [{ card, position }] : []) : [];
  }, [deck, search]);
  React.useEffect(() => { if (showSearch) searchInput.current?.focus(); }, [showSearch]);

  const displayTotal = generation.state.state === "ready"
    ? (starredOnly ? total : generation.state.data.total)
    : (totalCount ?? total);

  React.useEffect(() => {
    if (!current) return;
    setSeenCardIds((prev) => {
      if (prev.has(current.id)) return prev;
      const next = new Set(prev);
      next.add(current.id);
      return next;
    });
  }, [current]);

  React.useEffect(() => {
    if (completionTriggered.current || total === 0) return;
    if (seenCardIds.size >= total) {
      completionTriggered.current = true;
      onSessionComplete({
        score: total,
        total,
        cardResults: deck.map((c) => ({ flashcardId: c.id, correct: true, attempts: 1 })),
        startedAt,
      });
    }
  }, [seenCardIds, total]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!fcSettings.autoPlay || !current || flipped) return;
    const text = fcSettings.startFromDefinition ? current.definition : current.term;
    speakText(text);
  }, [index, flipped, fcSettings.autoPlay, fcSettings.startFromDefinition, current]);

  function handleAudio(e?: React.MouseEvent) {
    e?.stopPropagation();
    if (!current) return;
    const text = flipped
      ? (fcSettings.startFromDefinition ? current.term : current.definition)
      : (fcSettings.startFromDefinition ? current.definition : current.term);
    speakText(text);
  }

  async function handleToggleCardStar(e: React.MouseEvent) {
    e.stopPropagation();
    if (!current || !token) return;
    const targetId = current.id;
    const nextStarred = !current.starred;
    setDeck((prev) => prev.map((c) => (c.id === targetId ? { ...c, starred: nextStarred } : c)));
    try {
      await flashcardApi.toggleStar(token, targetId);
    } catch {
      setDeck((prev) => prev.map((c) => (c.id === targetId ? { ...c, starred: !nextStarred } : c)));
    }
  }

  function handlePrev() {
    setFlipped(false);
    setShowHint(false);
    setTimeout(() => setIndex((i) => Math.max(0, i - 1)), 60);
  }
  function handleNext() {
    setFlipped(false);
    setShowHint(false);
    setTimeout(() => setIndex((i) => {
      const nextIdx = i + 1;
      if (nextIdx >= total) return 0;
      return nextIdx;
    }), 60);
  }
  function handleRestart() {
    completionTriggered.current = false;
    resetSave();
    setStartedAt(new Date());
    setIndex(0);
    setFlipped(false);
    setShowHint(false);
    setSeenCardIds(new Set());
    generation.regenerate();
  }

  async function handleRate(rating: Rating) {
    if (!current || !token || ratingBusy) return;
    setRatingBusy(true);
    try {
      await repetitionApi.review(token, studySetId, current.id, rating);
      void queryClient.invalidateQueries({ queryKey: repetitionKey(String(user?.id ?? ""), studySetId) });
      const label = RATINGS.find((r) => r.value === rating)?.label ?? "";
      setRatedFeedback(`Đã lưu: ${label}`);
      window.setTimeout(() => setRatedFeedback(null), 1500);
      handleNext();
    } catch {
      setRatedFeedback("Không lưu được đánh giá");
      window.setTimeout(() => setRatedFeedback(null), 2000);
    } finally {
      setRatingBusy(false);
    }
  }

  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return;
      if (e.target instanceof HTMLElement && (e.target.closest("input, textarea, select, button, [contenteditable=true]") || e.target.isContentEditable)) return;
      if (e.key === "/") { e.preventDefault(); setShowSearch(true); searchInput.current?.focus(); }
      if (e.key === " ") { e.preventDefault(); setFlipped((f) => !f); }
      if (e.key === "ArrowLeft") { e.preventDefault(); handlePrev(); }
      if (e.key === "ArrowRight") { e.preventDefault(); handleNext(); }
      if (flipped && token && !ratingBusy && ["1", "2", "3", "4"].includes(e.key)) {
        const picked = RATINGS[Number(e.key) - 1];
        if (picked) { e.preventDefault(); void handleRate(picked.value); }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, index, flipped, token, ratingBusy]);

  const starredCount = deck.filter((c) => c.starred).length || cards.filter((c) => c.starred).length;
  const allSeen = total > 0 && seenCardIds.size >= total;
  const progressPct = displayTotal > 0 ? ((index + 1) / displayTotal) * 100 : 0;

  if (cards.length === 0) return <LearningEmptyState />;

  if (generation.state.state === "loading") {
    return (
      <div className="ql-loading" role="status">
        <div className="ql-spinner" />
        <span>Đang chuẩn bị bộ thẻ ghi nhớ…</span>
      </div>
    );
  }
  if (generation.state.state === "error") {
    return (
      <div className="ql-error" role="alert">
        <span>Không thể tải Flashcards: {generation.state.error.message}</span>
        <button type="button" className="ql-ghost-btn" onClick={generation.regenerate}>Thử lại</button>
      </div>
    );
  }
  if (total === 0 && starredOnly) {
    return (
      <div className="ql-empty-starred">
        <LearningEmptyState
          message="Chưa có thẻ nào được đánh dấu sao."
          hint="Nhấn biểu tượng sao trên thẻ để đánh dấu các từ cần ôn kỹ."
        />
        <button type="button" className="secondary-button" onClick={() => setStarredOnly(false)}>
          Hiển thị tất cả thẻ
        </button>
      </div>
    );
  }
  if (!current) return <LearningEmptyState />;

  const frontLabel = fcSettings.startFromDefinition ? "Định nghĩa" : "Thuật ngữ";
  const backLabel = fcSettings.startFromDefinition ? "Thuật ngữ" : "Định nghĩa";
  const frontText = fcSettings.startFromDefinition ? current.definition : current.term;
  const backText = fcSettings.startFromDefinition ? current.term : current.definition;
  const isJapanese = isJapaneseLanguage(termLanguage, current.term);
  const hasKanji = isJapanese && kanjiCharacters(current.term).length > 0;
  const isShortFront = frontText.length <= 16;

  return (
    <div className="ql-root">
      <ViewerWatermark />
      {showSettings && (
        <FlashcardsSettingsDialog
          settings={fcSettings}
          onClose={() => setShowSettings(false)}
          onChange={(s) => { setFcSettings(s); setShowSettings(false); }}
        />
      )}

      {/* ── Search drawer (toggled from dock or `/` key) ── */}
      {showSearch && (
        <section id="ql-card-search" className="ql-card-search" aria-label="Tìm trong bộ thẻ">
          <div className="ql-card-search-head">
            <label htmlFor="ql-card-search-input">Nhảy nhanh đến thẻ</label>
            <button type="button" className="ql-icon-btn" onClick={() => { setShowSearch(false); setSearch(""); }} aria-label="Đóng tìm kiếm">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <div className="ql-card-search-field">
            <input
              ref={searchInput}
              id="ql-card-search-input"
              type="search"
              value={search}
              placeholder="Nhập thuật ngữ hoặc định nghĩa…"
              autoComplete="off"
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Escape") { setShowSearch(false); setSearch(""); } }}
            />
          </div>
          <p role="status">
            {search.trim()
              ? `${searchResults.length} kết quả trong ${total.toLocaleString("vi-VN")} thẻ`
              : "Gõ từ khóa rồi chọn kết quả để chuyển ngay đến thẻ đó."}
          </p>
          {searchResults.length > 0 && (
            <ul className="ql-card-search-results">
              {searchResults.slice(0, 50).map(({ card, position }) => (
                <li key={card.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setFlipped(false);
                      setShowHint(false);
                      setIndex(position);
                      setShowSearch(false);
                      setSearch("");
                      requestAnimationFrame(() => {
                        cardView.current?.focus({ preventScroll: true });
                      });
                    }}
                  >
                    <span className="ql-search-position">#{position + 1}</span>
                    <span>
                      <strong>{card.term}</strong>
                      <span className="ql-search-definition">{card.definition}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {searchResults.length > 50 && <p>Hiển thị 50 kết quả đầu tiên. Nhập thêm để thu hẹp tìm kiếm.</p>}
        </section>
      )}

      {/* ── Flashcard stage ── */}
      <div className="ql-card-workspace">
        {showBothSides ? (
          <div className="ql-bothsides" ref={cardView} tabIndex={-1}>
            <div className="ql-bothside-card ql-bothside-card--front">
              <div className="ql-face-header">
                <span className="ql-face-pill">{frontLabel}</span>
                <div className="ql-face-header-actions">
                  <button type="button" className="ql-card-action-btn" onClick={(e) => { e.stopPropagation(); speakText(frontText); }} title="Phát âm" aria-label="Phát âm mặt trước">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
                    </svg>
                  </button>
                  {token && (
                    <button type="button" className={`ql-card-action-btn${current.starred ? " ql-card-action-btn--star-on" : ""}`} onClick={handleToggleCardStar} title={current.starred ? "Bỏ đánh dấu sao" : "Đánh dấu sao"} aria-pressed={current.starred}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill={current.starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                      </svg>
                    </button>
                  )}
                </div>
              </div>
              <div className="ql-face-main">
                <p className={`ql-card-text${isShortFront ? " ql-card-text--display" : ""}`}>{frontText}</p>
              </div>
            </div>
            <div className="ql-bothside-card ql-bothside-card--back">
              <div className="ql-face-header">
                <span className="ql-face-pill ql-face-pill--back">{backLabel}</span>
                <div className="ql-face-header-actions">
                  <button type="button" className="ql-card-action-btn" onClick={(e) => { e.stopPropagation(); speakText(backText); }} title="Phát âm" aria-label="Phát âm mặt sau">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
                    </svg>
                  </button>
                </div>
              </div>
              <div className="ql-face-main">
                <p className="ql-card-text ql-card-text--def">{backText}</p>
              </div>
            </div>
          </div>
        ) : (
          <div
            ref={cardView}
            className={`ql-card${flipped ? " ql-card--flipped" : ""}`}
            onClick={() => setFlipped((f) => !f)}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") { e.preventDefault(); setFlipped((f) => !f); }
            }}
            onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null) return;
              const dx = e.changedTouches[0].clientX - touchStartX.current;
              touchStartX.current = null;
              if (Math.abs(dx) < 40) { setFlipped((f) => !f); return; }
              if (dx < 0) handleNext(); else handlePrev();
            }}
            tabIndex={0}
            role="button"
            aria-label={flipped
              ? `${backLabel}: ${backText}. Nhấn Space để lật lại.`
              : `${frontLabel}: ${frontText}. Nhấn Space để xem ${backLabel.toLowerCase()}.`}
          >
            <div className="ql-card-inner">
              {/* Front Face */}
              <div className="ql-face ql-face--front">
                <div className="ql-face-header">
                  <div className="ql-face-header-left">
                    <span className="ql-face-pill">{frontLabel}</span>
                    {current.hintExplanation && (
                      <button
                        type="button"
                        className={`ql-hint-toggle${showHint ? " ql-hint-toggle--on" : ""}`}
                        onClick={(e) => { e.stopPropagation(); setShowHint((h) => !h); }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M9 18h6"/><path d="M10 22h4"/>
                          <path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>
                        </svg>
                        <span>{showHint ? "Ẩn gợi ý" : "Gợi ý"}</span>
                      </button>
                    )}
                  </div>
                  <div className="ql-face-header-actions">
                    <button
                      type="button"
                      className="ql-card-action-btn"
                      onClick={(e) => { e.stopPropagation(); speakText(frontText); }}
                      title="Phát âm"
                      aria-label="Phát âm mặt trước"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
                      </svg>
                    </button>
                    {token && (
                      <button
                        type="button"
                        className={`ql-card-action-btn${current.starred ? " ql-card-action-btn--star-on" : ""}`}
                        onClick={handleToggleCardStar}
                        title={current.starred ? "Bỏ đánh dấu sao" : "Đánh dấu sao"}
                        aria-label={current.starred ? "Bỏ đánh dấu sao" : "Đánh dấu sao"}
                        aria-pressed={current.starred}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill={current.starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                        </svg>
                      </button>
                    )}
                  </div>
                </div>

                <div className="ql-face-main">
                  <p className={`ql-card-text${isShortFront ? " ql-card-text--display" : ""}`}>{frontText}</p>
                  {current.imageUrl && (
                    <div className="ql-img-wrap">
                      <img src={current.imageUrl} alt={frontText} className="ql-img" />
                    </div>
                  )}
                  {showHint && current.hintExplanation && (
                    <div className="ql-inline-hint-box" onClick={(e) => e.stopPropagation()}>
                      {current.hintExplanation}
                    </div>
                  )}
                </div>

                {current.exampleSentence && !fcSettings.startFromDefinition && (
                  <div className="ql-face-extra">
                    <span className="ql-face-extra-label">Ví dụ</span>
                    <p className="ql-face-extra-text">{current.exampleSentence}</p>
                  </div>
                )}

                <div className="ql-face-footer">
                  <span className="ql-flip-hint">Nhấn vào thẻ hoặc phím Space để lật</span>
                </div>
              </div>

              {/* Back Face */}
              <div className="ql-face ql-face--back">
                <div className="ql-face-header">
                  <span className="ql-face-pill ql-face-pill--back">{backLabel}</span>
                  <div className="ql-face-header-actions">
                    <button
                      type="button"
                      className="ql-card-action-btn"
                      onClick={(e) => { e.stopPropagation(); speakText(backText); }}
                      title="Phát âm"
                      aria-label="Phát âm mặt sau"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
                      </svg>
                    </button>
                    {token && (
                      <button
                        type="button"
                        className={`ql-card-action-btn${current.starred ? " ql-card-action-btn--star-on" : ""}`}
                        onClick={handleToggleCardStar}
                        title={current.starred ? "Bỏ đánh dấu sao" : "Đánh dấu sao"}
                        aria-label={current.starred ? "Bỏ đánh dấu sao" : "Đánh dấu sao"}
                        aria-pressed={current.starred}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill={current.starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                        </svg>
                      </button>
                    )}
                  </div>
                </div>

                <div className="ql-face-main">
                  <p className="ql-card-text ql-card-text--def">{backText}</p>
                </div>

                {current.hintExplanation && !fcSettings.startFromDefinition && (
                  <div className="ql-face-extra">
                    <span className="ql-face-extra-label">Gợi ý / Giải thích</span>
                    <p className="ql-face-extra-text">{current.hintExplanation}</p>
                  </div>
                )}

                <div className="ql-face-footer">
                  <span className="ql-flip-hint">Tự đánh giá mức độ nhớ bên dưới hoặc nhấn Space để lật lại</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Self-assessment SR rating strip (appears cleanly once flipped) ── */}
      {token && (flipped || showBothSides) && (
        <div className="ql-sr-strip" role="group" aria-label="Tự đánh giá mức độ nhớ">
          <span className="ql-sr-strip-label">Bạn nhớ thẻ này thế nào?</span>
          <div className="ql-ratings">
            {RATINGS.map((r) => (
              <button
                key={r.value}
                type="button"
                className={`ql-rating ql-rating--${r.value}`}
                disabled={ratingBusy}
                onClick={() => void handleRate(r.value)}
              >
                <kbd>{r.key}</kbd>
                <span className="ql-rating-main">{r.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {ratedFeedback && (
        <p className="ql-rated-toast" role="status" aria-live="polite">{ratedFeedback}</p>
      )}

      {/* ── Quizlet-style bottom control dock ── */}
      <div className="ql-dock">
        <div className="ql-dock-group">
          <button
            type="button"
            className={`ql-icon-btn${shuffled ? " ql-icon-btn--on" : ""}`}
            onClick={() => { setShuffled(true); generation.regenerate(); }}
            title="Xáo trộn thẻ"
            aria-label="Xáo trộn thẻ"
            aria-pressed={shuffled}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/>
              <polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/>
              <line x1="4" y1="4" x2="9" y2="9"/>
            </svg>
          </button>

          <button
            type="button"
            className={`ql-icon-btn${showBothSides ? " ql-icon-btn--on" : ""}`}
            onClick={() => setShowBothSides((v) => !v)}
            title="Hiện cả hai mặt"
            aria-label="Hiện cả hai mặt"
            aria-pressed={showBothSides}
          >
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <rect x="2" y="4" width="9" height="16" rx="2"/>
              <rect x="13" y="4" width="9" height="16" rx="2"/>
            </svg>
          </button>

          <button
            type="button"
            className="ql-icon-btn"
            onClick={() => handleAudio()}
            title="Phát âm thẻ hiện tại"
            aria-label="Phát âm thẻ hiện tại"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
            </svg>
          </button>

          {starredCount > 0 && (
            <button
              type="button"
              className={`ql-icon-btn${starredOnly ? " ql-icon-btn--on" : ""}`}
              onClick={() => setStarredOnly((s) => !s)}
              title={starredOnly ? "Bỏ lọc thẻ gắn sao" : `Chỉ học thẻ gắn sao (${starredCount})`}
              aria-label="Lọc thẻ gắn sao"
              aria-pressed={starredOnly}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill={starredOnly ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
              </svg>
            </button>
          )}
        </div>

        {/* Center nav */}
        <div className="ql-dock-center">
          <button type="button" className="ql-nav-btn" onClick={handlePrev} disabled={total <= 1} aria-label="Thẻ trước">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 18l-6-6 6-6"/>
            </svg>
          </button>

          <span className="ql-counter-pill" aria-live="polite">
            <strong>{(index + 1).toLocaleString("vi-VN")}</strong>
            <span>/</span>
            <span>{displayTotal.toLocaleString("vi-VN")}</span>
          </span>

          <button type="button" className="ql-nav-btn" onClick={handleNext} disabled={total <= 1} aria-label="Thẻ tiếp theo">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 18l6-6-6-6"/>
            </svg>
          </button>
        </div>

        {/* Right utility controls */}
        <div className="ql-dock-group ql-dock-group--right">
          <button
            type="button"
            className={`ql-icon-btn${showSearch ? " ql-icon-btn--on" : ""}`}
            aria-label="Tìm thẻ"
            title="Tìm thẻ (/)"
            aria-expanded={showSearch}
            aria-controls="ql-card-search"
            onClick={() => setShowSearch((value) => !value)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>
            </svg>
          </button>

          <button type="button" className="ql-icon-btn" onClick={handleRestart} title="Bắt đầu lại" aria-label="Bắt đầu lại">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-4.15"/>
            </svg>
          </button>

          <button
            type="button"
            className="ql-icon-btn"
            onClick={() => setShowSettings(true)}
            title="Cài đặt Flashcards"
            aria-label="Cài đặt Flashcards"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
          </button>
        </div>
      </div>

      {/* ── Slim bottom progress bar ── */}
      <div className="ql-progress-wrap">
        <div
          className="ql-progress-bar"
          role="progressbar"
          aria-valuenow={index + 1}
          aria-valuemax={displayTotal}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* ── Contextual Kanji & Manga/Massif helper dock (Japanese-only Kanji & Massif) ── */}
      {(hasKanji || token) && (
        <div className="ql-kanji-dock">
          <span className="ql-kanji-dock-label">{hasKanji ? "Kanji & Ngữ cảnh" : "Ngữ cảnh"}</span>
          <div className="ql-kanji-dock-tools">
            {hasKanji && <KanjiTools term={current.term} termLanguage={termLanguage} />}
            {hasKanji && <KanjiGraph term={current.term} cards={cards} studySetId={studySetId} />}
            {token && isJapanese && current.term.trim() && (
              <button
                type="button"
                className="mc-dock-btn"
                onClick={() => setShowMassifExamples(true)}
              >
                💬 Ví dụ Massif
              </button>
            )}
            {token && current.term.trim() && (
              <button
                type="button"
                className="mc-dock-btn"
                onClick={() => setShowMangaContext(true)}
              >
                📖 Truyện &amp; Video
              </button>
            )}
          </div>
        </div>
      )}

      {showMassifExamples && isJapanese && (
        <MassifExamples
          term={current.term}
          variant="modal"
          onClose={() => setShowMassifExamples(false)}
        />
      )}

      {showMangaContext && (
        <MangaContextPanel
          term={current.term}
          variant="modal"
          onClose={() => setShowMangaContext(false)}
        />
      )}

      {allSeen && (
        <div className="ql-completion">
          <ProgressSaveStatus status={saveStatus} />
        </div>
      )}

      <p className="ql-kbd-hint" aria-hidden="true">
        <span><kbd>Space</kbd> Lật thẻ</span>
        <span><kbd>←</kbd> <kbd>→</kbd> Chuyển thẻ</span>
        {token && <span><kbd>1</kbd>–<kbd>4</kbd> Đánh giá</span>}
        <span><kbd>/</kbd> Tìm nhanh</span>
      </p>
    </div>
  );
}
