// Unified StudySetCard — Penpot Workspace 3 crisp bordered card with semantic icon tile
import React from "react";
import type { ContentType, StudySet } from "../../types";
import "./library.css";

const TYPE_META: Record<ContentType, { label: string; className: string; tone: string }> = {
  flashcard: { label: "Flashcard", className: "hq-type-pill--flashcard", tone: "blue" },
  quiz: { label: "Quiz", className: "hq-type-pill--quiz", tone: "violet" },
  grammar: { label: "Ngữ pháp", className: "hq-type-pill--grammar", tone: "mint" },
};

function TypeIcon({ type }: { type: ContentType }) {
  if (type === "quiz") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z" />
        <path d="M15 3v6h6" />
        <path d="m10 16 2 2 4-4" />
      </svg>
    );
  }
  if (type === "grammar") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </svg>
  );
}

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
        <span className={`hq-set-card-ico hq-set-card-ico--${meta.tone}`}>
          <TypeIcon type={set.contentType} />
        </span>
        <div className="hq-set-card-badges">
          <span className={`hq-type-pill ${meta.className}`}>{meta.label}</span>
          {extraBadge && <span className="hq-type-pill hq-type-pill--muted">{extraBadge}</span>}
          {set.visibility === "private" && (
            <span className="hq-set-card-lock" title="Riêng tư" aria-label="Riêng tư">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <rect x="5" y="11" width="14" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
            </span>
          )}
        </div>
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
