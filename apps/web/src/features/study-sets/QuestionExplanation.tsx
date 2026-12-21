import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import {
  flashcardApi,
  questionLinkApi,
  studySetApi,
  type AutoAnalyzeVocabResult,
  type FolderRelatedSet,
  type LinkedGrammarPoint,
} from "../../lib/api";
import type { Flashcard, GrammarPoint } from "../../types";
import "./QuestionExplanation.css";

type RelatedTab = "vocabulary" | "grammar";

const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase();

async function fetchAllFlashcardsInSet(token: string, setId: number): Promise<Flashcard[]> {
  const first = await flashcardApi.listPaged(token, setId, 1, 100);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, i) =>
      flashcardApi.listPaged(token, setId, i + 2, 100),
    ),
  );
  return [first, ...rest].flatMap((page) => page.items);
}

// ─── Inline lightweight SVG icons (keeps startup bundle minimal) ─────────────

function BookIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

function GradCapIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
      <path d="M6 12v5c3 3 9 3 12 0v-5" />
    </svg>
  );
}

function SparklesIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z" />
      <path d="M5 3v4M3 5h4M19 17v4M17 19h4" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {open ? <polyline points="18 15 12 9 6 15" /> : <polyline points="6 9 12 15 18 9" />}
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function ExternalLinkIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </svg>
  );
}

// ─── Empty folder guidance (mirrors quizlet-clone) ───────────────────────────

function EmptyFolderGuide({
  kind,
  isInFolder,
}: {
  kind: "vocabulary" | "grammar";
  isInFolder: boolean;
}) {
  const isGrammar = kind === "grammar";
  const label = isGrammar ? "ngữ pháp" : "từ vựng";
  const setLabel = isGrammar ? "bộ ngữ pháp (Grammar set)" : "bộ từ vựng (Flashcard set)";
  return (
    <div className="qref-empty-card">
      <div className="qref-empty-head">
        <span className="qref-empty-icon">{isGrammar ? <GradCapIcon /> : <BookIcon />}</span>
        <div>
          <p className="qref-empty-title">Chưa có bộ {label} nào</p>
          <p className="qref-empty-desc">
            {!isInFolder
              ? `Quiz này chưa được thêm vào thư mục nào. Thêm vào thư mục có chứa bộ ${label} để liên kết.`
              : `Thư mục này chưa có bộ ${label} nào. Hãy tạo, thêm hoặc liên kết bộ ${label} vào cùng thư mục.`}
          </p>
        </div>
      </div>

      <div className="qref-empty-steps">
        <p className="qref-empty-steps-label">Cách thực hiện</p>
        <ol>
          {!isInFolder ? (
            <>
              <li>
                <span className="qref-step-num">1</span>
                <span>Vào <strong>Thư mục</strong> và tạo hoặc chọn thư mục muốn dùng.</span>
              </li>
              <li>
                <span className="qref-step-num">2</span>
                <span>Thêm <strong>Quiz này</strong> và <strong>bộ {label}</strong> vào cùng một thư mục.</span>
              </li>
              <li>
                <span className="qref-step-num">3</span>
                <span>Quay lại đây — {label} sẽ tự động xuất hiện.</span>
              </li>
            </>
          ) : (
            <>
              <li>
                <span className="qref-step-num">1</span>
                <span>Tạo một <strong>{setLabel}</strong> mới hoặc dùng bộ có sẵn.</span>
              </li>
              <li>
                <span className="qref-step-num">2</span>
                <span>Thêm hoặc liên kết bộ đó vào <strong>cùng thư mục</strong> với quiz này.</span>
              </li>
              <li>
                <span className="qref-step-num">3</span>
                <span>Quay lại đây — {label} sẽ tự động xuất hiện.</span>
              </li>
            </>
          )}
        </ol>
      </div>

      <Link to="/folders" className="qref-empty-cta">
        <ExternalLinkIcon />
        Quản lý thư mục
      </Link>
    </div>
  );
}

// ─── Flashcard Detail Card (term, definition + expandable extra fields) ──────

function FlashcardDetailCard({
  card,
  action,
}: {
  card: Flashcard;
  action: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasMore = Boolean(
    card.exampleSentence?.trim() || card.hintExplanation?.trim() || card.synonyms?.trim(),
  );

  return (
    <article className="qref-card qref-card--vocab">
      <div className="qref-card-row">
        <div className="qref-card-main">
          <p className="qref-card-term">{card.term}</p>
          {card.definition && <p className="qref-card-def">{card.definition}</p>}
        </div>
        <div className="qref-card-actions">{action}</div>
      </div>

      {hasMore && (
        <button
          type="button"
          className="qref-more-btn"
          onClick={() => setExpanded((prev) => !prev)}
        >
          <ChevronIcon open={expanded} />
          {expanded ? "Ẩn bớt" : "Xem thêm"}
        </button>
      )}

      {expanded && (
        <div className="qref-card-extra">
          {card.exampleSentence?.trim() && (
            <div className="qref-extra-item">
              <span className="qref-extra-label qref-extra-label--blue">Ví dụ</span>
              <p className="qref-extra-text qref-extra-text--italic">{card.exampleSentence}</p>
            </div>
          )}
          {card.hintExplanation?.trim() && (
            <div className="qref-extra-item">
              <span className="qref-extra-label qref-extra-label--amber">Gợi ý / Giải thích</span>
              <p className="qref-extra-text">{card.hintExplanation}</p>
            </div>
          )}
          {card.synonyms?.trim() && (
            <div className="qref-extra-item">
              <span className="qref-extra-label qref-extra-label--green">Từ đồng nghĩa</span>
              <p className="qref-extra-text">{card.synonyms}</p>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

// ─── Grammar Point Card ──────────────────────────────────────────────────────

function GrammarPointCard({
  point,
  setTitle,
  action,
}: {
  point: GrammarPoint;
  setTitle?: string;
  action: ReactNode;
}) {
  const [showAllExamples, setShowAllExamples] = useState(false);
  const examples = point.examples ?? [];
  const visibleExamples = showAllExamples ? examples : examples.slice(0, 2);

  return (
    <article className="qref-card qref-card--grammar">
      <div className="qref-card-row">
        <div className="qref-card-main">
          <div className="qref-grammar-title-row">
            <p className="qref-grammar-title">{point.title}</p>
            {setTitle && <span className="qref-set-tag">{setTitle}</span>}
          </div>
        </div>
        <div className="qref-card-actions">{action}</div>
      </div>

      {point.meaning && (
        <p className="qref-grammar-field">
          <span className="qref-grammar-label">Ý nghĩa: </span>
          {point.meaning}
        </p>
      )}
      {point.usage && (
        <p className="qref-grammar-field qref-grammar-field--muted">
          <span className="qref-grammar-label--plain">Cách dùng: </span>
          {point.usage}
        </p>
      )}
      {examples.length > 0 && (
        <div className="qref-grammar-examples">
          {visibleExamples.map((ex, idx) => (
            <div key={idx} className="qref-grammar-example">
              <span className="qref-grammar-ex-sentence">{ex.sentence}</span>
              {ex.reading && <span className="qref-grammar-ex-reading">{ex.reading}</span>}
              {ex.translation && <span className="qref-grammar-ex-trans">→ {ex.translation}</span>}
            </div>
          ))}
          {examples.length > 2 && (
            <button
              type="button"
              className="qref-more-btn qref-more-btn--purple"
              onClick={() => setShowAllExamples((prev) => !prev)}
            >
              <ChevronIcon open={showAllExamples} />
              {showAllExamples ? "Ẩn bớt ví dụ" : `Xem thêm ${examples.length - 2} ví dụ`}
            </button>
          )}
        </div>
      )}
    </article>
  );
}

// ─── Vocabulary Section ──────────────────────────────────────────────────────

function VocabularySection({
  studySetId,
  questionKey,
  questionText,
  correctAnswer,
  folderSets,
  quizIsInFolder,
}: {
  studySetId: number;
  questionKey: string;
  questionText: string;
  correctAnswer?: string | null;
  folderSets: FolderRelatedSet[];
  quizIsInFolder: boolean;
}) {
  const { token, user } = useAuth();
  const queryClient = useQueryClient();
  const scope = user?.id;

  const [isExpanded, setIsExpanded] = useState(true);
  const [activeSetId, setActiveSetId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [notice, setNotice] = useState<{ kind: "info" | "error"; text: string } | null>(null);
  const [autoResults, setAutoResults] = useState<AutoAnalyzeVocabResult | null>(null);

  const flashcardSets = folderSets.filter((s) => s.contentType === "flashcard");

  const linkedQuery = useQuery({
    queryKey: ["question-vocab-links", scope, studySetId, questionKey],
    queryFn: () => questionLinkApi.getLinkedVocab(token, studySetId, questionKey),
    enabled: !!token,
    staleTime: 60_000,
  });

  const activeSetCardsQuery = useQuery({
    queryKey: ["question-vocab-set-cards", scope, activeSetId],
    queryFn: () => fetchAllFlashcardsInSet(token, activeSetId!),
    enabled: !!token && activeSetId != null,
    staleTime: 60_000,
  });

  const linkedCards = linkedQuery.data ?? [];
  const linkedIds = new Set(linkedCards.map((c) => c.id));
  const activeCards = activeSetCardsQuery.data ?? [];

  const updateLinkMutation = useMutation({
    mutationFn: ({ cardIds, remove }: { cardIds: number[]; remove: boolean }) =>
      questionLinkApi.updateVocabLinks(token, studySetId, questionKey, cardIds, remove),
    onSuccess: (_data, vars) => {
      void linkedQuery.refetch();
      setNotice({
        kind: "info",
        text: vars.remove ? "Đã hủy liên kết." : "Đã liên kết từ vựng.",
      });
    },
    onError: () =>
      setNotice({ kind: "error", text: "Không thể cập nhật liên kết. Vui lòng thử lại." }),
  });

  const autoAnalyzeMutation = useMutation({
    mutationFn: () =>
      questionLinkApi.autoAnalyzeVocab(token, studySetId, {
        questionKey,
        questionText,
        correctAnswer,
        createTemp: true,
      }),
    onSuccess: (data) => {
      setAutoResults(data);
      void linkedQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["question-folder-sets", scope, studySetId] });
      if (data.tempSetId) {
        void queryClient.invalidateQueries({ queryKey: ["question-vocab-set-cards", scope, data.tempSetId] });
      }
      const total = data.found.length + data.created.length;
      if (total === 0) {
        setNotice({ kind: "info", text: "Không tìm thấy từ vựng phù hợp trong bộ thẻ." });
      } else {
        setNotice({
          kind: "info",
          text: `Tìm thấy ${data.found.length} thẻ, tạo mới ${data.created.length} thẻ tạm.`,
        });
      }
    },
    onError: () => setNotice({ kind: "error", text: "Phân tích thất bại. Thử lại sau." }),
  });

  const deleteTempCardMutation = useMutation({
    mutationFn: (cardId: number) => flashcardApi.delete(token, cardId),
    onSuccess: (_data, cardId) => {
      void linkedQuery.refetch();
      setAutoResults((prev) =>
        prev
          ? { ...prev, created: prev.created.filter((c) => c.flashcardId !== cardId) }
          : prev,
      );
      if (activeSetId != null) {
        void queryClient.invalidateQueries({ queryKey: ["question-vocab-set-cards", scope, activeSetId] });
      }
      setNotice({ kind: "info", text: "Đã xóa thẻ tạm." });
    },
    onError: () => setNotice({ kind: "error", text: "Không xóa được thẻ tạm." }),
  });

  const qNorm = normalize(searchQuery);
  const filteredCards = qNorm
    ? activeCards.filter((c) =>
        [c.term, c.definition, c.exampleSentence, c.hintExplanation, c.synonyms]
          .some((field) => normalize(field ?? "").includes(qNorm)),
      )
    : activeCards;

  if (flashcardSets.length === 0) {
    return <EmptyFolderGuide kind="vocabulary" isInFolder={quizIsInFolder} />;
  }

  return (
    <div className="qref-section">
      <div className="qref-section-head">
        <button
          type="button"
          className="qref-section-toggle"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((prev) => !prev)}
        >
          <span className="qref-section-icon qref-section-icon--blue"><BookIcon /></span>
          <span className="qref-section-title">Từ vựng liên quan</span>
          {linkedCards.length > 0 && (
            <span className="qref-count-badge">{linkedCards.length} thẻ</span>
          )}
          <span className="qref-section-chevron"><ChevronIcon open={isExpanded} /></span>
        </button>

        <button
          type="button"
          className="qref-auto-btn qref-auto-btn--blue"
          disabled={autoAnalyzeMutation.isPending}
          onClick={() => {
            setNotice(null);
            autoAnalyzeMutation.mutate();
          }}
        >
          <SparklesIcon />
          {autoAnalyzeMutation.isPending ? "Đang phân tích..." : "Tự động"}
        </button>
      </div>

      {notice && (
        <p
          className={`qref-notice ${notice.kind === "error" ? "qref-notice--error" : "qref-notice--info"}`}
          role={notice.kind === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      )}

      {isExpanded && (
        <div className="qref-section-body">
          {linkedQuery.isError && (
            <p className="qref-notice qref-notice--error" role="alert">
              Không thể tải các thẻ đã liên kết.
            </p>
          )}

          {/* ── Đã liên kết ── */}
          {linkedCards.length > 0 && (
            <div className="qref-linked-box qref-linked-box--blue">
              <div className="qref-linked-head">
                Đã liên kết · {linkedCards.length} thẻ
              </div>
              <div className="qref-scroll-list qref-scroll-list--linked">
                {linkedCards.map((card) => (
                  <FlashcardDetailCard
                    key={card.id}
                    card={card}
                    action={
                      <button
                        type="button"
                        className="qref-btn-unlink"
                        title="Hủy liên kết"
                        disabled={updateLinkMutation.isPending}
                        onClick={() =>
                          updateLinkMutation.mutate({ cardIds: [card.id], remove: true })
                        }
                      >
                        Bỏ
                      </button>
                    }
                  />
                ))}
              </div>
            </div>
          )}

          {/* ── Kết quả phân tích tự động ── */}
          {autoResults && (
            <div className="qref-auto-box">
              <p className="qref-auto-box-head">
                Kết quả phân tích · {autoResults.found.length} tìm thấy · {autoResults.created.length} tạo mới
              </p>
              {autoResults.created.length > 0 && (
                <div className="qref-temp-list">
                  {autoResults.created.map((c) => (
                    <div key={c.flashcardId} className="qref-temp-item">
                      <div className="qref-temp-info">
                        <span className="qref-temp-plus">+</span>
                        <span className="qref-temp-term">{c.term}</span>
                        <span className="qref-temp-tag">thẻ tạm</span>
                      </div>
                      <button
                        type="button"
                        className="qref-temp-del"
                        title="Xóa thẻ tạm này"
                        aria-label={`Xóa thẻ tạm ${c.term}`}
                        disabled={deleteTempCardMutation.isPending}
                        onClick={() => deleteTempCardMutation.mutate(c.flashcardId)}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {autoResults.found.length === 0 && autoResults.created.length === 0 && (
                <p className="qref-muted-italic">Không tìm thấy từ vựng phù hợp trong bộ thẻ.</p>
              )}
            </div>
          )}

          {/* ── Chọn bộ để thêm liên kết ── */}
          <div className="qref-picker">
            <p className="qref-picker-label">Chọn bộ để thêm liên kết</p>
            <div className="qref-pills">
              {flashcardSets.map((set) => (
                <button
                  key={set.id}
                  type="button"
                  aria-pressed={activeSetId === set.id}
                  className={`qref-pill qref-pill--blue${activeSetId === set.id ? " is-active" : ""}`}
                  onClick={() => {
                    setActiveSetId((prev) => (prev === set.id ? null : set.id));
                    setSearchQuery("");
                  }}
                >
                  {set.title}
                </button>
              ))}
            </div>
          </div>

          {/* ── Danh sách thẻ trong bộ đang chọn ── */}
          {activeSetId != null && (
            <div className="qref-browser">
              <div className="qref-search-wrap">
                <span className="qref-search-icon"><SearchIcon /></span>
                <input
                  type="search"
                  className="qref-search-input qref-search-input--blue"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm trong bộ từ vựng..."
                  aria-label="Tìm trong bộ từ vựng"
                />
              </div>

              {activeSetCardsQuery.isPending ? (
                <p className="qref-muted-italic" role="status">Đang tải thẻ...</p>
              ) : activeSetCardsQuery.isError ? (
                <p className="qref-notice qref-notice--error" role="alert">Không thể tải thẻ từ vựng.</p>
              ) : filteredCards.length === 0 ? (
                <p className="qref-muted-italic">Không tìm thấy thẻ nào.</p>
              ) : (
                <div className="qref-scroll-list qref-scroll-list--browse">
                  {filteredCards.map((card) => {
                    const isLinked = linkedIds.has(card.id);
                    return (
                      <FlashcardDetailCard
                        key={card.id}
                        card={card}
                        action={
                          <button
                            type="button"
                            className={`qref-btn-link${isLinked ? " is-linked" : ""}`}
                            disabled={updateLinkMutation.isPending}
                            onClick={() =>
                              updateLinkMutation.mutate({
                                cardIds: [card.id],
                                remove: isLinked,
                              })
                            }
                          >
                            {isLinked ? "✓ Đã liên kết" : "+ Thêm"}
                          </button>
                        }
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Grammar Section ─────────────────────────────────────────────────────────

function GrammarSection({
  studySetId,
  questionKey,
  questionText,
  correctAnswer,
  answerExplanation,
  folderSets,
  quizIsInFolder,
}: {
  studySetId: number;
  questionKey: string;
  questionText: string;
  correctAnswer?: string | null;
  answerExplanation?: string | null;
  folderSets: FolderRelatedSet[];
  quizIsInFolder: boolean;
}) {
  const { token, user } = useAuth();
  const scope = user?.id;

  const [isExpanded, setIsExpanded] = useState(true);
  const [activeSetId, setActiveSetId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [notice, setNotice] = useState<{ kind: "info" | "error"; text: string } | null>(null);

  const grammarSets = folderSets.filter((s) => s.contentType === "grammar");

  const linkedQuery = useQuery({
    queryKey: ["question-grammar-links", scope, studySetId, questionKey],
    queryFn: () => questionLinkApi.getLinkedGrammar(token, studySetId, questionKey),
    enabled: !!token,
    staleTime: 60_000,
  });

  const activeGrammarSetQuery = useQuery({
    queryKey: ["question-grammar-set", scope, activeSetId],
    queryFn: () => studySetApi.get(token, activeSetId!),
    enabled: !!token && activeSetId != null,
    staleTime: 60_000,
  });

  const linkedPoints: LinkedGrammarPoint[] = linkedQuery.data ?? [];
  const linkedKeySet = new Set(
    linkedPoints.map((p) => `${p.grammarSetId}:${p.pointIndex}`),
  );

  const updateGrammarMutation = useMutation({
    mutationFn: ({
      links,
      remove,
    }: {
      links: Array<{ grammarSetId: number; pointIndex: number }>;
      remove: boolean;
    }) => questionLinkApi.updateGrammarLinks(token, studySetId, questionKey, links, remove),
    onSuccess: (_data, vars) => {
      void linkedQuery.refetch();
      setNotice({
        kind: "info",
        text: vars.remove ? "Đã hủy liên kết ngữ pháp." : "Đã liên kết ngữ pháp.",
      });
    },
    onError: () =>
      setNotice({ kind: "error", text: "Không thể cập nhật liên kết ngữ pháp." }),
  });

  const autoAnalyzeMutation = useMutation({
    mutationFn: () =>
      questionLinkApi.autoAnalyzeGrammar(token, studySetId, {
        questionKey,
        questionText,
        correctAnswer,
        answerExplanation,
      }),
    onSuccess: (data) => {
      void linkedQuery.refetch();
      if (data.found.length === 0) {
        setNotice({ kind: "info", text: "Không tìm thấy điểm ngữ pháp phù hợp trong bộ ngữ pháp." });
      } else {
        const newlyAdded = data.found.filter((f) => !f.alreadyLinked).length;
        setNotice({
          kind: "info",
          text:
            newlyAdded > 0
              ? `Tìm thấy ${data.found.length} điểm ngữ pháp (liên kết mới ${newlyAdded}).`
              : `Tìm thấy ${data.found.length} điểm ngữ pháp (đã liên kết trước đó).`,
        });
      }
    },
    onError: () => setNotice({ kind: "error", text: "Phân tích ngữ pháp thất bại. Thử lại sau." }),
  });

  const rawPoints = activeGrammarSetQuery.data?.grammarPoints ?? [];
  const qNorm = normalize(searchQuery);
  const indexedPoints = rawPoints
    .map((point, pointIndex) => ({ point, pointIndex }))
    .filter(({ point }) => {
      if (!qNorm) return true;
      return [point.title, point.meaning, point.usage].some((field) =>
        normalize(field ?? "").includes(qNorm),
      );
    });

  if (grammarSets.length === 0) {
    return <EmptyFolderGuide kind="grammar" isInFolder={quizIsInFolder} />;
  }

  return (
    <div className="qref-section">
      <div className="qref-section-head">
        <button
          type="button"
          className="qref-section-toggle"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((prev) => !prev)}
        >
          <span className="qref-section-icon qref-section-icon--purple"><GradCapIcon /></span>
          <span className="qref-section-title">Ngữ pháp liên quan</span>
          {linkedPoints.length > 0 && (
            <span className="qref-count-badge">{linkedPoints.length} điểm</span>
          )}
          <span className="qref-section-chevron"><ChevronIcon open={isExpanded} /></span>
        </button>

        <button
          type="button"
          className="qref-auto-btn qref-auto-btn--purple"
          disabled={autoAnalyzeMutation.isPending}
          onClick={() => {
            setNotice(null);
            autoAnalyzeMutation.mutate();
          }}
        >
          <SparklesIcon />
          {autoAnalyzeMutation.isPending ? "Đang phân tích..." : "Tự động"}
        </button>
      </div>

      {notice && (
        <p
          className={`qref-notice ${notice.kind === "error" ? "qref-notice--error" : "qref-notice--info"}`}
          role={notice.kind === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      )}

      {isExpanded && (
        <div className="qref-section-body">
          {linkedQuery.isError && (
            <p className="qref-notice qref-notice--error" role="alert">
              Không thể tải ngữ pháp đã liên kết.
            </p>
          )}

          {/* ── Đã liên kết ── */}
          {linkedPoints.length > 0 && (
            <div className="qref-linked-box qref-linked-box--purple">
              <div className="qref-linked-head qref-linked-head--purple">
                Đã liên kết · {linkedPoints.length} điểm
              </div>
              <div className="qref-scroll-list qref-scroll-list--linked">
                {linkedPoints.map((pt) => (
                  <GrammarPointCard
                    key={`${pt.grammarSetId}:${pt.pointIndex}`}
                    point={pt}
                    setTitle={pt.grammarSetTitle}
                    action={
                      <button
                        type="button"
                        className="qref-btn-unlink"
                        title="Hủy liên kết"
                        disabled={updateGrammarMutation.isPending}
                        onClick={() =>
                          updateGrammarMutation.mutate({
                            links: [{ grammarSetId: pt.grammarSetId, pointIndex: pt.pointIndex }],
                            remove: true,
                          })
                        }
                      >
                        Bỏ
                      </button>
                    }
                  />
                ))}
              </div>
            </div>
          )}

          {/* ── Chọn bộ ngữ pháp ── */}
          <div className="qref-picker">
            <p className="qref-picker-label">Chọn bộ để thêm liên kết</p>
            <div className="qref-pills">
              {grammarSets.map((set) => (
                <button
                  key={set.id}
                  type="button"
                  aria-pressed={activeSetId === set.id}
                  className={`qref-pill qref-pill--purple${activeSetId === set.id ? " is-active" : ""}`}
                  onClick={() => {
                    setActiveSetId((prev) => (prev === set.id ? null : set.id));
                    setSearchQuery("");
                  }}
                >
                  {set.title}
                </button>
              ))}
            </div>
          </div>

          {/* ── Duyệt & tìm kiếm điểm ngữ pháp trong bộ đang chọn ── */}
          {activeSetId != null && (
            <div className="qref-browser">
              <div className="qref-search-wrap">
                <span className="qref-search-icon"><SearchIcon /></span>
                <input
                  type="search"
                  className="qref-search-input qref-search-input--purple"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm ngữ pháp..."
                  aria-label="Tìm ngữ pháp"
                />
              </div>

              {activeGrammarSetQuery.isPending ? (
                <p className="qref-muted-italic" role="status">Đang tải...</p>
              ) : activeGrammarSetQuery.isError ? (
                <p className="qref-notice qref-notice--error" role="alert">Không thể tải bộ ngữ pháp.</p>
              ) : indexedPoints.length === 0 ? (
                <p className="qref-muted-italic">Không tìm thấy điểm ngữ pháp nào.</p>
              ) : (
                <div className="qref-scroll-list qref-scroll-list--browse">
                  {indexedPoints.map(({ point, pointIndex }) => {
                    const isLinked = linkedKeySet.has(`${activeSetId}:${pointIndex}`);
                    return (
                      <GrammarPointCard
                        key={pointIndex}
                        point={point}
                        action={
                          <button
                            type="button"
                            className={`qref-btn-link qref-btn-link--purple${isLinked ? " is-linked" : ""}`}
                            disabled={updateGrammarMutation.isPending}
                            onClick={() =>
                              updateGrammarMutation.mutate({
                                links: [{ grammarSetId: activeSetId, pointIndex }],
                                remove: isLinked,
                              })
                            }
                          >
                            {isLinked ? "✓ Đã liên kết" : "+ Thêm"}
                          </button>
                        }
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Panel Wrapper (Giải thích / Từ vựng / Ngữ pháp) ────────────────────

function RelatedTabContent({
  studySetId,
  questionKey,
  tab,
  questionText,
  correctAnswer,
  answerExplanation,
}: {
  studySetId: number;
  questionKey: string;
  tab: RelatedTab;
  questionText: string;
  correctAnswer?: string | null;
  answerExplanation?: string | null;
}) {
  const { token, user } = useAuth();
  const scope = user?.id;

  const folderSetsQuery = useQuery({
    queryKey: ["question-folder-sets", scope, studySetId],
    queryFn: () => questionLinkApi.folderSets(token, studySetId),
    enabled: !!token,
    staleTime: 60_000,
  });

  if (!token) {
    return <p className="qref-muted-italic">Đăng nhập để xem và liên kết từ vựng, ngữ pháp.</p>;
  }
  if (folderSetsQuery.isPending) {
    return <p className="qref-muted-italic" role="status">Đang tải các bộ học cùng thư mục…</p>;
  }
  if (folderSetsQuery.isError) {
    return <p className="qref-notice qref-notice--error" role="alert">Không thể tải các bộ học cùng thư mục.</p>;
  }

  const folderSets = folderSetsQuery.data?.sets ?? [];
  const quizIsInFolder = (folderSetsQuery.data?.folderIds ?? []).length > 0;

  if (tab === "vocabulary") {
    return (
      <VocabularySection
        studySetId={studySetId}
        questionKey={questionKey}
        questionText={questionText}
        correctAnswer={correctAnswer}
        folderSets={folderSets}
        quizIsInFolder={quizIsInFolder}
      />
    );
  }

  return (
    <GrammarSection
      studySetId={studySetId}
      questionKey={questionKey}
      questionText={questionText}
      correctAnswer={correctAnswer}
      answerExplanation={answerExplanation}
      folderSets={folderSets}
      quizIsInFolder={quizIsInFolder}
    />
  );
}

export function QuestionExplanation({
  studySetId,
  questionKey,
  questionText,
  correctAnswer,
  answerExplanation,
  children,
}: {
  studySetId?: number;
  questionKey: string;
  questionText: string;
  correctAnswer?: string | null;
  answerExplanation?: string | null;
  children: ReactNode;
}) {
  const [tab, setTab] = useState<"explanation" | RelatedTab>("explanation");
  if (studySetId == null) return <>{children}</>;

  return (
    <div className="qref">
      <div className="qref-tabs" role="tablist" aria-label="Chi tiết câu hỏi">
        {(
          [
            { key: "explanation", label: "Giải thích" },
            { key: "vocabulary", label: "Từ vựng" },
            { key: "grammar", label: "Ngữ pháp" },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`qref-tab${tab === item.key ? " is-active" : ""}`}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="qref-panel">
        {tab === "explanation" ? (
          children
        ) : (
          <RelatedTabContent
            key={`${questionKey}:${tab}`}
            studySetId={studySetId}
            questionKey={questionKey}
            tab={tab}
            questionText={questionText}
            correctAnswer={correctAnswer}
            answerExplanation={answerExplanation}
          />
        )}
      </div>
    </div>
  );
}
