// Dashboard — Dev 3 [P2-WEB-03]
// Study set list: server-side search/sort + paginated API response.
// Debounced search + AbortController: an in-flight request from a stale
// query/sort never overwrites the result of a newer one.

import { useEffect, useState } from "react";
import type { StudySet, ContentType } from "../../types";
import { useAuth } from "../auth/AuthContext";
import { studySetApi } from "../../lib/api";
import { Folders } from "../folders/Folders";

type SortKey = "updated" | "title";

type LibraryContentType = Extract<ContentType, "flashcard" | "quiz">;
const contentLabels = { flashcard: "Flashcard", quiz: "Quiz" } satisfies Record<LibraryContentType, string>;

type Props = {
  onOpen: (id: number) => void;
  onCreate: () => void;
};

export function Dashboard({ onOpen, onCreate }: Props) {
  const { token } = useAuth();
  const [sets, setSets] = useState<StudySet[]>([]);
  const [contentType, setContentType] = useState<LibraryContentType>("flashcard");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("updated");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [refresh, setRefresh] = useState(0);
  const reload = () => setRefresh((value) => value + 1);
  const contentLabel = contentLabels[contentType];

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");

    const timer = window.setTimeout(async () => {
      try {
        const result = await studySetApi.list(token, {
          search: query.trim() || undefined,
          content_type: contentType,
          sort,
          page,
          per_page: 24,
        }, controller.signal);
        if (!controller.signal.aborted) {
          setSets(result.items ?? []);
          setTotalPages(result.totalPages ?? 1);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Không tải được học phần.");
          setSets([]);
          setTotalPages(1);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [token, query, sort, page, contentType, refresh]);

  return (
    <>
      <section className="page-heading">
        <div>
          <h1>Thư viện học phần</h1>
        </div>
        <button className="primary-button" onClick={onCreate}>
          Tạo học phần
        </button>
      </section>

      <Folders onOpenSet={onOpen} />

      <section className="library-study-sets" aria-labelledby="library-study-sets-title">
        <h2 id="library-study-sets-title">Học phần</h2>
        <div className="library-content-switch" role="group" aria-label="Loại học phần">
          {(["flashcard", "quiz"] as const).map((type) => (
            <button
              key={type}
              type="button"
              className={type === contentType ? "primary-button" : "ghost-button"}
              aria-pressed={type === contentType}
              onClick={() => {
                setContentType(type);
                setPage(1);
              }}
            >
              {contentLabels[type]}
            </button>
          ))}
        </div>

        <div className="list-controls">
          <input
            className="search-input"
            type="search"
            placeholder={`Tìm ${contentLabel}...`}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
            aria-label="Tìm kiếm học phần"
          />
          <select
            className="sort-select"
            value={sort}
            onChange={(e) => { setSort(e.target.value as SortKey); setPage(1); }}
            aria-label="Sắp xếp"
          >
            <option value="updated">Mới nhất</option>
            <option value="title">Tên A→Z</option>
          </select>
          <button
            className="ghost-button"
            onClick={reload}
            disabled={loading}
            aria-label="Tải lại"
          >
            ↻
          </button>
        </div>

        {error && (
          <p className="message message--error">
            {error}{" "}
            <button className="ghost-button" onClick={reload}>
              Thử lại
            </button>
          </p>
        )}

        <section className="set-grid">
          {loading && (
            <div className="loading-skeleton" aria-busy="true">
              {[1, 2, 3].map((i) => (
                <div key={i} className="skeleton-row" />
              ))}
            </div>
          )}

          {!loading && sets.length === 0 && !error && (
            <div className="empty-panel">
              <h2>{query ? "Không tìm thấy" : `Chưa có ${contentLabel}`}</h2>
              <p>
                {query
                  ? `Không có học phần nào khớp với "${query}".`
                  : `Tạo học phần ${contentLabel} đầu tiên của bạn.`}
              </p>
              {query ? (
                <button className="ghost-button" onClick={() => setQuery("")}>
                  Xóa tìm kiếm
                </button>
              ) : (
                <button className="primary-button" onClick={onCreate}>
                  Tạo học phần
                </button>
              )}
            </div>
          )}

          {!loading && !error && sets.map((set) => (
            <button className="set-card" key={set.id} onClick={() => onOpen(set.id)}>
              {set.description && <span>{set.description}</span>}
              <strong>
                {set.visibility === "private" && <span title="Riêng tư">🔒 </span>}
                {set.title}
              </strong>
              <small>
                {contentLabel}
                {contentType === "flashcard" && ` · ${set.flashcardCount ?? set.flashcards?.length ?? 0} thẻ`}
              </small>
            </button>
          ))}
        </section>
        {totalPages > 1 && <nav className="library-pagination" aria-label="Phân trang học phần"><button className="ghost-button" disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}>← Trang trước</button><span aria-live="polite">Trang {page} / {totalPages}</span><button className="ghost-button" disabled={page >= totalPages || loading} onClick={() => setPage(p => p + 1)}>Trang sau →</button></nav>}
      </section>
    </>
  );
}
