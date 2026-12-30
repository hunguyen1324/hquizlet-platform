// Unified card component for Study Sets across Library, Folders, and HomePage.
import React from "react";
import type { ContentType, StudySet } from "../../types";
import "./library.css";

const TYPE_META: Record<ContentType, { label: string; className: string }> = {
  flashcard: { label: "Flashcard", className: "hq-type-pill--flashcard" },
  quiz: { label: "Quiz", className: "hq-type-pill--quiz" },
  grammar: { label: "Ngữ pháp", className: "hq-type-pill--grammar" },
};

type Props = {
  set: StudySet;
  onOpen: (id: number) => void;
  /** Optional subtle badge (e.g. "Liên kết") */
  extraBadge?: string;
  /** Optional secondary action (e.g. Remove from folder) rendered without stealing primary click */
  actionLabel?: string;
  onAction?: () => void;
};

export function StudySetCard({ set, onOpen, extraBadge, actionLabel, onAction }: Props) {
  const meta = TYPE_META[set.contentType] ?? TYPE_META.flashcard;
  const cardCount = set.flashcardCount ?? set.flashcards?.length;
  const hasDescription = Boolean(set.description && set.description.trim());

  return (
    <article
      className="hq-set-card"
      role="button"
      tabIndex={0}
      onClick={() => onOpen(set.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(set.id);
        }
      }}
    >
      <div className="hq-set-card-top">
        <div className="hq-set-card-badges">
          <span className={`hq-type-pill ${meta.className}`}>{meta.label}</span>
          {extraBadge && <span className="hq-type-pill hq-type-pill--muted">{extraBadge}</span>}
        </div>
        {set.visibility === "private" && (
          <span className="hq-set-card-lock" title="Riêng tư" aria-label="Riêng tư">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <rect x="5" y="11" width="14" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
          </span>
        )}
      </div>

      <h3 className="hq-set-card-title">{set.title}</h3>

      {hasDescription && <p className="hq-set-card-desc">{set.description}</p>}

      <div className="hq-set-card-footer">
        <span className="hq-set-card-meta">
          {set.contentType === "flashcard"
            ? `${cardCount ?? 0} thẻ`
            : set.contentType === "quiz"
              ? "Bộ câu hỏi Quiz"
              : "Bộ ngữ pháp"}
        </span>

        {actionLabel && onAction ? (
          <button
            type="button"
            className="hq-set-card-action"
            onClick={(e) => {
              e.stopPropagation();
              onAction();
            }}
          >
            {actionLabel}
          </button>
        ) : (
          <span className="hq-set-card-open-hint" aria-hidden="true">Mở →</span>
        )}
      </div>
    </article>
  );
}
