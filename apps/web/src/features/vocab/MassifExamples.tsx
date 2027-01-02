// MassifExamples — Compact Japanese example sentences powered by Massif.la
// Shows at most 3 clamped sentences by default so card rows stay compact;
// users can expand more examples on demand.

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { massifApi, type MassifExample } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import "./massif.css";

const INITIAL_VISIBLE = 3;

/** Strips parenthetical readings/annotations so Massif queries the clean Japanese headword. */
export function cleanMassifQuery(raw: string): string {
  return raw
    .replace(/[（(][^）)]*[）)]/g, " ")
    .replace(/[【\[][^】\]]*[】\]]/g, " ")
    .split(/[・/／,、;；]/)[0]
    .trim()
    .slice(0, 40);
}

function speakJa(text: string) {
  if (typeof window === "undefined" || !window.speechSynthesis || !text.trim()) return;
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  utt.lang = "ja-JP";
  utt.rate = 0.94;
  window.speechSynthesis.speak(utt);
}

type Props = {
  term: string;
  variant?: "inline" | "modal";
  onClose?: () => void;
};

export function MassifExamples({ term, variant = "inline", onClose }: Props) {
  const { token } = useAuth();
  const queryWord = cleanMassifQuery(term);
  const [showAll, setShowAll] = useState(false);
  const [expandedRows, setExpandedRows] = useState<Record<number, boolean>>({});

  const query = useQuery({
    queryKey: ["massif-examples", queryWord],
    enabled: Boolean(token && queryWord),
    staleTime: 30 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => massifApi.search(token, queryWord, signal),
  });

  const results: MassifExample[] = query.data?.results ?? [];
  const visible = showAll ? results : results.slice(0, INITIAL_VISIBLE);
  const remaining = Math.max(0, results.length - INITIAL_VISIBLE);
  const massifExternalUrl = `https://massif.la/ja/search?q=${encodeURIComponent(queryWord)}`;

  const inner = (
    <div className="msf-panel" onClick={(e) => e.stopPropagation()}>
      <div className="msf-head">
        <span className="msf-title">
          Câu ví dụ cho <strong lang="ja">{queryWord}</strong> ·{" "}
          <a href={massifExternalUrl} target="_blank" rel="noopener noreferrer">
            Massif
          </a>
        </span>
        {onClose && (
          <button type="button" className="msf-close" onClick={onClose} aria-label="Đóng câu ví dụ Massif">
            ×
          </button>
        )}
      </div>

      {query.isPending && (
        <p className="msf-status" role="status">Đang tải câu ví dụ từ Massif…</p>
      )}

      {query.isError && (
        <p className="msf-status msf-status--error" role="alert">
          Không tải được câu ví dụ từ Massif.{" "}
          <button type="button" className="msf-more-btn" onClick={() => void query.refetch()}>
            Thử lại
          </button>
        </p>
      )}

      {!query.isPending && !query.isError && results.length === 0 && (
        <p className="msf-status">Chưa tìm thấy câu ví dụ phù hợp trên Massif.</p>
      )}

      {visible.length > 0 && (
        <ul className="msf-list">
          {visible.map((item, idx) => {
            const isRowExpanded = Boolean(expandedRows[idx]);
            return (
              <li key={idx} className="msf-item">
                <div className="msf-item-body">
                  <p
                    lang="ja"
                    className={`msf-sentence${isRowExpanded ? " is-expanded" : ""}`}
                    title="Nhấn để xem đầy đủ hoặc thu gọn câu"
                    onClick={() => setExpandedRows((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                  >
                    {item.segments?.length
                      ? item.segments.map((seg, sIdx) =>
                          seg.hit ? <mark key={sIdx}>{seg.text}</mark> : <React.Fragment key={sIdx}>{seg.text}</React.Fragment>,
                        )
                      : item.sentence}
                  </p>
                  {item.source && (
                    <div className="msf-source">
                      {item.url ? (
                        <a href={item.url} target="_blank" rel="noopener noreferrer">
                          {item.source}
                        </a>
                      ) : (
                        item.source
                      )}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="msf-speak"
                  title="Nghe câu ví dụ"
                  aria-label="Nghe câu ví dụ tiếng Nhật"
                  onClick={() => speakJa(item.sentence)}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {!query.isPending && !query.isError && results.length > 0 && (
        <div className="msf-footer">
          {remaining > 0 ? (
            <button
              type="button"
              className="msf-more-btn"
              onClick={() => setShowAll((v) => !v)}
            >
              {showAll ? "Thu gọn (3 câu)" : `Xem thêm ví dụ (+${remaining})`}
            </button>
          ) : (
            <span className="msf-ext-link">{results.length} câu ví dụ</span>
          )}
          <a className="msf-ext-link" href={massifExternalUrl} target="_blank" rel="noopener noreferrer">
            Mở trên Massif.la ↗
          </a>
        </div>
      )}
    </div>
  );

  if (variant === "modal") {
    return (
      <div
        className="msf-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label={`Câu ví dụ Massif cho ${queryWord}`}
        onClick={onClose}
      >
        <div className="msf-modal" onClick={(e) => e.stopPropagation()}>
          {inner}
        </div>
      </div>
    );
  }

  return inner;
}
