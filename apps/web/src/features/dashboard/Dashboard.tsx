// Dashboard (Library) — Clean tabbed Library: "Học phần" | "Thư mục".
// When drilling into a Folder, switches cleanly to full-focus Folder detail without
// duplicating the rest of the library below it.

import { useEffect, useState } from "react";
import type { StudySet, ContentType } from "../../types";
import { useAuth } from "../auth/AuthContext";
import { studySetApi } from "../../lib/api";
import { Folders } from "../folders/Folders";
import { StudySetCard } from "../../components/ui/StudySetCard";
import "../../components/ui/library.css";

type SortKey = "updated" | "title";
type LibraryTab = "sets" | "folders";
type ContentFilter = "all" | ContentType;

const FILTER_LABELS: Record<ContentFilter, string> = {
  all: "Tất cả",
  flashcard: "Flashcard",
  quiz: "Quiz",
  grammar: "Ngữ pháp",
};

type Props = {
  onOpen: (id: number) => void;
  onCreate: () => void;
  initialTab?: LibraryTab;
  initialFolderId?: number | null;
};

export function Dashboard({ onOpen, onCreate, initialTab = "sets", initialFolderId = null }: Props) {
  const { token } = useAuth();
  const [tab, setTab] = useState<LibraryTab>(initialFolderId ? "folders" : initialTab);
  const [inFolderDetail, setInFolderDetail] = useState(Boolean(initialFolderId));

  const [sets, setSets] = useState<StudySet[]>([]);
  const [contentFilter, setContentFilter] = useState<ContentFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("updated");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [refresh, setRefresh] = useState(0);
  const reload = () => setRefresh((value) => value + 1);

  useEffect(() => {
    if (initialFolderId) {
      setTab("folders");
    } else if (initialTab) {
      setTab(initialTab);
    }
  }, [initialTab, initialFolderId]);

  useEffect(() => {
    if (tab !== "sets") return;
    const controller = new AbortController();
    setLoading(true);
    setError("");

    const timer = window.setTimeout(async () => {
      try {
        const result = await studySetApi.list(
          token,
          {
            search: query.trim() || undefined,
            content_type: contentFilter === "all" ? undefined : contentFilter,
            sort,
            page,
            per_page: 24,
          },
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setSets(result.items ?? []);
          setTotalPages(result.totalPages ?? 1);
          setTotal(result.total ?? result.items?.length ?? 0);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Không tải được học phần.");
          setSets([]);
          setTotalPages(1);
          setTotal(0);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [token, query, sort, page, contentFilter, refresh, tab]);

  const filterLabel = FILTER_LABELS[contentFilter];
  const hideOuterChrome = tab === "folders" && inFolderDetail;

  return (
    <div className="hq-lib-page">
      {!hideOuterChrome && (
        <>
          <header className="hq-lib-header">
            <div>
              <h1>Thư viện học liệu</h1>
              <p className="hq-lib-subtitle">
                Quản lý toàn bộ Flashcard, Quiz, Ngữ pháp và các thư mục học tập của bạn.
              </p>
            </div>
            <div className="hq-lib-header-actions">
              <button type="button" className="primary-button" onClick={onCreate}>
                + Tạo học phần
              </button>
            </div>
          </header>

          <div className="hq-lib-tabs" role="tablist" aria-label="Chế độ xem thư viện">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "sets"}
              className={`hq-lib-tab${tab === "sets" ? " active" : ""}`}
              onClick={() => setTab("sets")}
            >
              Học phần{tab === "sets" && !loading ? ` (${total})` : ""}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "folders"}
              className={`hq-lib-tab${tab === "folders" ? " active" : ""}`}
              onClick={() => setTab("folders")}
            >
              Thư mục
            </button>
          </div>
        </>
      )}

      {tab === "folders" ? (
        <Folders
          onOpenSet={onOpen}
          initialFolderId={initialFolderId}
          onDetailModeChange={setInFolderDetail}
          onBack={() => {
            setInFolderDetail(false);
            setTab("sets");
          }}
        />
      ) : (
        <section className="stack" style={{ gap: 16 }} aria-label="Danh sách học phần">
          <div className="hq-lib-toolbar">
            <div className="hq-filter-pills" role="group" aria-label="Lọc theo loại học phần">
              {(["all", "flashcard", "quiz", "grammar"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`hq-filter-pill${type === contentFilter ? " active" : ""}`}
                  aria-pressed={type === contentFilter}
                  onClick={() => {
                    setContentFilter(type);
                    setPage(1);
                  }}
                >
                  {FILTER_LABELS[type]}
                </button>
              ))}
            </div>

            <div className="hq-lib-controls">
              <input
                className="hq-lib-search"
                type="search"
                placeholder={`Tìm ${contentFilter === "all" ? "học phần" : filterLabel}...`}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                aria-label="Tìm kiếm học phần"
              />
              <select
                className="hq-lib-select"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as SortKey);
                  setPage(1);
                }}
                aria-label="Sắp xếp"
              >
                <option value="updated">Mới nhất</option>
                <option value="title">Tên A→Z</option>
              </select>
              <button
                type="button"
                className="hq-lib-icon-btn"
                onClick={reload}
                disabled={loading}
                aria-label="Tải lại"
                title="Tải lại"
              >
                ↻
              </button>
            </div>
          </div>

          {error && (
            <p className="message message--error" role="alert">
              {error}{" "}
              <button type="button" className="ghost-button" onClick={reload}>
                Thử lại
              </button>
            </p>
          )}

          <section className="hq-card-grid">
            {loading && (
              <div className="loading-skeleton" aria-busy="true">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="skeleton-row" />
                ))}
              </div>
            )}

            {!loading && sets.length === 0 && !error && (
              <div className="empty-panel">
                <h2>{query ? "Không tìm thấy học phần" : `Chưa có ${contentFilter === "all" ? "học phần nào" : filterLabel}`}</h2>
                <p>
                  {query
                    ? `Không có học phần nào khớp với "${query}".`
                    : "Bắt đầu tạo bộ Flashcard, Quiz hoặc Ngữ pháp đầu tiên của bạn."}
                </p>
                {query ? (
                  <button type="button" className="ghost-button" onClick={() => setQuery("")}>
                    Xóa tìm kiếm
                  </button>
                ) : (
                  <button type="button" className="primary-button" onClick={onCreate}>
                    + Tạo học phần
                  </button>
                )}
              </div>
            )}

            {!loading && !error && sets.map((set) => (
              <StudySetCard key={set.id} set={set} onOpen={onOpen} />
            ))}
          </section>

          {totalPages > 1 && (
            <nav className="hq-lib-pagination" aria-label="Phân trang học phần">
              <button
                type="button"
                className="ghost-button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => p - 1)}
              >
                ← Trang trước
              </button>
              <span aria-live="polite">
                Trang {page} / {totalPages}
              </span>
              <button
                type="button"
                className="ghost-button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Trang sau →
              </button>
            </nav>
          )}
        </section>
      )}
    </div>
  );
}
