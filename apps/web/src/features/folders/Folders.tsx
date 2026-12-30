// features/folders/Folders.tsx — Clean folder list & dedicated full-focus folder detail view.
// Supports breadcrumb navigation, in-folder filter/search, linked external sets, and unified StudySetCard.

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, folderApi, studySetApi } from "../../lib/api";
import type { FolderDetail, FolderSummary } from "../../lib/api";
import type { ContentType, StudySet } from "../../types";
import { useAuth } from "../auth/AuthContext";
import { CreateFolderDialog } from "./CreateFolderDialog";
import { StudySetCard } from "../../components/ui/StudySetCard";
import "../../components/ui/library.css";

type Props = {
  onBack?: () => void;
  onOpenSet: (id: number) => void;
  /** Optional folder ID to open immediately (e.g. clicked from HomePage) */
  initialFolderId?: number | null;
  /** Notifies parent when entering/leaving detail view so outer Library tabs stay out of the way */
  onDetailModeChange?: (inDetail: boolean) => void;
};

type Mode = "list" | "detail";
type FolderFilter = "all" | ContentType;

const FILTER_LABELS: Record<FolderFilter, string> = {
  all: "Tất cả",
  flashcard: "Flashcard",
  quiz: "Quiz",
  grammar: "Ngữ pháp",
};

export function Folders({ onBack, onOpenSet, initialFolderId, onDetailModeChange }: Props) {
  const { token, logout } = useAuth();
  const [mode, setMode] = useState<Mode>("list");
  const [folders, setFolders] = useState<FolderSummary[]>([]);
  const [folder, setFolder] = useState<FolderDetail | null>(null);
  const [linkedSets, setLinkedSets] = useState<StudySet[]>([]);
  const [linkSearch, setLinkSearch] = useState("");
  const [addSearch, setAddSearch] = useState("");
  const [folderSearch, setFolderSearch] = useState("");
  const [folderFilter, setFolderFilter] = useState<FolderFilter>("all");
  const [sets, setSets] = useState<StudySet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const handleError = useCallback(
    (value: unknown) => {
      if (value instanceof ApiError && value.status === 401) {
        void logout();
        return;
      }
      setError(value instanceof Error ? value.message : "Không thể hoàn tất thao tác.");
    },
    [logout],
  );

  const loadFolders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await folderApi.listFolders(token, { per_page: 100 });
      setFolders(result.items ?? []);
    } catch (value) {
      handleError(value);
    } finally {
      setLoading(false);
    }
  }, [handleError, token]);

  const openFolder = useCallback(
    async (id: number) => {
      setLoading(true);
      setError("");
      setFolderSearch("");
      setFolderFilter("all");
      try {
        const [detail, linked] = await Promise.all([
          folderApi.getFolder(token, id),
          folderApi.getLinkedSets(token, id).catch(() => [] as StudySet[]),
        ]);
        setFolder(detail);
        setLinkedSets(linked);
        setMode("detail");
        onDetailModeChange?.(true);
      } catch (value) {
        handleError(value);
      } finally {
        setLoading(false);
      }
    },
    [handleError, onDetailModeChange, token],
  );

  function exitDetail() {
    setFolder(null);
    setMode("list");
    onDetailModeChange?.(false);
  }

  useEffect(() => {
    if (initialFolderId && initialFolderId > 0) {
      void openFolder(initialFolderId);
      return;
    }
    if (mode === "list") void loadFolders();
  }, [initialFolderId, loadFolders, mode, openFolder]);

  useEffect(() => {
    return () => {
      onDetailModeChange?.(false);
    };
  }, [onDetailModeChange]);

  async function openLinkDialog() {
    setError("");
    setLinkSearch("");
    try {
      const result = await studySetApi.list(token, { per_page: 100 });
      setSets(result.items ?? []);
    } catch (value) {
      handleError(value);
      return;
    }
    const dialog = document.getElementById("link-external-set-dialog") as HTMLDialogElement | null;
    dialog?.showModal();
  }

  async function linkExternalSet(studySetId: number) {
    if (!folder) return;
    try {
      await folderApi.linkExternalSet(token, folder.id, studySetId);
      setLinkedSets(await folderApi.getLinkedSets(token, folder.id));
    } catch (value) {
      handleError(value);
    }
  }

  async function unlinkExternalSet(studySetId: number) {
    if (!folder) return;
    try {
      await folderApi.unlinkExternalSet(token, folder.id, studySetId);
      setLinkedSets((prev) => prev.filter((s) => s.id !== studySetId));
    } catch (value) {
      handleError(value);
    }
  }

  async function openAddDialog() {
    setError("");
    setAddSearch("");
    try {
      const result = await studySetApi.list(token, { per_page: 100 });
      setSets(result.items ?? []);
    } catch (value) {
      handleError(value);
      return;
    }
    const dialog = document.getElementById("add-study-set-dialog") as HTMLDialogElement | null;
    dialog?.showModal();
  }

  async function addSet(studySetId: number) {
    if (!folder) return;
    try {
      await folderApi.addStudySetToFolder(token, folder.id, studySetId);
      (document.getElementById("add-study-set-dialog") as HTMLDialogElement | null)?.close();
      await openFolder(folder.id);
    } catch (value) {
      handleError(value);
    }
  }

  async function removeSet(studySetId: number) {
    if (!folder || !window.confirm("Gỡ học phần khỏi thư mục? Học phần gốc sẽ không bị xóa.")) return;
    try {
      await folderApi.removeStudySetFromFolder(token, folder.id, studySetId);
      await openFolder(folder.id);
    } catch (value) {
      handleError(value);
    }
  }

  async function handleDeleteFolder() {
    if (!folder || !window.confirm(`Xóa thư mục "${folder.title}"? Các học phần gốc vẫn được giữ lại.`)) return;
    try {
      await folderApi.deleteFolder(token, folder.id);
      exitDetail();
    } catch (value) {
      handleError(value);
    }
  }

  const included = useMemo(() => new Set((folder?.studySets ?? []).map((set) => set.id)), [folder]);
  const linkedIds = useMemo(() => new Set(linkedSets.map((set) => set.id)), [linkedSets]);

  const linkableSets = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    return sets.filter(
      (s) =>
        (s.contentType === "flashcard" || s.contentType === "grammar") &&
        !included.has(s.id) &&
        (!q || s.title.toLowerCase().includes(q)),
    );
  }, [sets, included, linkSearch]);

  const addableSets = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    return sets.filter((s) => !q || s.title.toLowerCase().includes(q));
  }, [sets, addSearch]);

  const visibleFolderSets = useMemo(() => {
    const list = folder?.studySets ?? [];
    const q = folderSearch.trim().toLowerCase();
    return list.filter((s) => {
      if (folderFilter !== "all" && s.contentType !== folderFilter) return false;
      if (q && !s.title.toLowerCase().includes(q) && !(s.description ?? "").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [folder, folderFilter, folderSearch]);

  // --- Full-focus Folder Detail View ---
  if (mode === "detail" && folder) {
    const totalInFolder = (folder.studySets ?? []).length;

    return (
      <section className="hq-lib-page">
        <nav className="hq-breadcrumb" aria-label="Đường dẫn thư mục">
          {onBack && (
            <>
              <button type="button" onClick={onBack}>Thư viện</button>
              <span aria-hidden="true">/</span>
            </>
          )}
          <button type="button" onClick={exitDetail}>Tất cả thư mục</button>
          <span aria-hidden="true">/</span>
          <span className="hq-breadcrumb-current">{folder.title}</span>
        </nav>

        <header className="hq-folder-hero">
          <div className="hq-folder-hero-info">
            <span className="hq-folder-ico" aria-hidden="true">
              <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
            </span>
            <div>
              <h1>{folder.title}</h1>
              <p>
                {totalInFolder} học phần
                {folder.description ? ` · ${folder.description}` : ""}
              </p>
            </div>
          </div>

          <div className="hq-folder-hero-actions">
            <button type="button" className="primary-button" onClick={() => void openAddDialog()}>
              + Thêm học phần
            </button>
            <button type="button" className="secondary-button" onClick={() => void openLinkDialog()}>
              Liên kết bộ học{linkedSets.length > 0 ? ` (${linkedSets.length})` : ""}
            </button>
            <button type="button" className="ghost-button" onClick={() => setEditOpen(true)}>
              Sửa
            </button>
            <button type="button" className="danger" onClick={() => void handleDeleteFolder()}>
              Xóa
            </button>
          </div>
        </header>

        {error && (
          <p className="message message--error" role="alert">
            {error}
          </p>
        )}

        {totalInFolder > 0 && (
          <div className="hq-lib-toolbar">
            <div className="hq-filter-pills" role="group" aria-label="Lọc theo loại học phần trong thư mục">
              {(["all", "flashcard", "quiz", "grammar"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`hq-filter-pill${folderFilter === type ? " active" : ""}`}
                  aria-pressed={folderFilter === type}
                  onClick={() => setFolderFilter(type)}
                >
                  {FILTER_LABELS[type]}
                </button>
              ))}
            </div>
            <div className="hq-lib-controls" style={{ maxWidth: 320 }}>
              <input
                className="hq-lib-search"
                type="search"
                placeholder="Tìm trong thư mục này..."
                value={folderSearch}
                onChange={(e) => setFolderSearch(e.target.value)}
                aria-label="Tìm học phần trong thư mục"
              />
            </div>
          </div>
        )}

        <section className="hq-card-grid">
          {totalInFolder === 0 ? (
            <div className="empty-panel">
              <h2>Thư mục còn trống</h2>
              <p>Thêm các bộ Flashcard, Quiz hoặc Ngữ pháp liên quan vào thư mục này để học tập trung hơn.</p>
              <button type="button" className="primary-button" onClick={() => void openAddDialog()}>
                + Thêm học phần
              </button>
            </div>
          ) : visibleFolderSets.length === 0 ? (
            <div className="empty-panel">
              <h2>Không tìm thấy học phần phù hợp</h2>
              <p>Thử đổi bộ lọc hoặc từ khóa tìm kiếm trong thư mục.</p>
              <button
                type="button"
                className="ghost-button"
                onClick={() => {
                  setFolderFilter("all");
                  setFolderSearch("");
                }}
              >
                Hiển thị tất cả
              </button>
            </div>
          ) : (
            visibleFolderSets.map((set) => (
              <StudySetCard
                key={set.id}
                set={set}
                onOpen={onOpenSet}
                actionLabel="Gỡ"
                onAction={() => void removeSet(set.id)}
              />
            ))
          )}
        </section>

        {linkedSets.length > 0 && (
          <section className="stack" style={{ marginTop: 12 }}>
            <div className="hq-section-subhead">
              <div>
                <h2>Bộ học liên kết ngoài thư mục ({linkedSets.length})</h2>
                <p>Dùng tự động khi phân tích từ vựng & ngữ pháp cho các bài Quiz trong thư mục này.</p>
              </div>
            </div>
            <div className="hq-card-grid">
              {linkedSets.map((set) => (
                <StudySetCard
                  key={set.id}
                  set={set}
                  onOpen={onOpenSet}
                  extraBadge="Liên kết"
                  actionLabel="Hủy liên kết"
                  onAction={() => void unlinkExternalSet(set.id)}
                />
              ))}
            </div>
          </section>
        )}

        {/* Dialog liên kết bộ từ vựng / ngữ pháp ngoài thư mục */}
        <dialog id="link-external-set-dialog" className="folder-dialog">
          <form method="dialog">
            <div className="page-heading">
              <div>
                <h2>Liên kết bộ từ vựng / ngữ pháp</h2>
                <p>Các bộ được liên kết sẽ dùng khi phân tích từ vựng và ngữ pháp trong Quiz của thư mục này.</p>
              </div>
              <button className="ghost-button" aria-label="Đóng">×</button>
            </div>
          </form>
          <input
            type="search"
            placeholder="Tìm bộ từ vựng hoặc ngữ pháp..."
            value={linkSearch}
            onChange={(e) => setLinkSearch(e.target.value)}
            style={{ width: "100%", marginBottom: "0.75rem", padding: "0.5rem 0.75rem" }}
          />
          <div className="stack">
            {linkableSets.length === 0 ? (
              <p>Không có bộ từ vựng hoặc ngữ pháp nào khác để liên kết.</p>
            ) : (
              linkableSets.map((set) => {
                const isLinked = linkedIds.has(set.id);
                return (
                  <button
                    className="mini-card"
                    key={set.id}
                    onClick={() => void (isLinked ? unlinkExternalSet(set.id) : linkExternalSet(set.id))}
                  >
                    <span>
                      {set.title} ({set.contentType === "grammar" ? "Ngữ pháp" : "Từ vựng"})
                    </span>
                    <strong>{isLinked ? "✓ Đã liên kết" : "+ Liên kết"}</strong>
                  </button>
                );
              })
            )}
          </div>
        </dialog>

        {/* Dialog thêm học phần vào thư mục */}
        <dialog id="add-study-set-dialog" className="folder-dialog">
          <form method="dialog">
            <div className="page-heading">
              <div>
                <h2>Thêm học phần vào thư mục</h2>
                <p>Chọn học phần thuộc tài khoản của bạn.</p>
              </div>
              <button className="ghost-button" aria-label="Đóng">×</button>
            </div>
          </form>
          <input
            type="search"
            placeholder="Tìm học phần để thêm..."
            value={addSearch}
            onChange={(e) => setAddSearch(e.target.value)}
            style={{ width: "100%", marginBottom: "0.75rem", padding: "0.5rem 0.75rem" }}
          />
          <div className="stack" style={{ maxHeight: 360, overflowY: "auto" }}>
            {addableSets.length === 0 ? (
              <p>Không tìm thấy học phần nào.</p>
            ) : (
              addableSets.map((set) => (
                <button
                  className="mini-card"
                  key={set.id}
                  disabled={included.has(set.id)}
                  onClick={() => void addSet(set.id)}
                >
                  <span>{set.title}</span>
                  <strong>{included.has(set.id) ? "Đã có trong thư mục" : "+ Thêm"}</strong>
                </button>
              ))
            )}
          </div>
        </dialog>

        <CreateFolderDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          defaultValues={{
            id: folder.id,
            title: folder.title,
            description: folder.description,
          }}
          onSuccess={async (updated) => {
            await openFolder(updated.id);
          }}
        />
      </section>
    );
  }

  // --- Folder List View ---
  return (
    <section className="stack" style={{ gap: 16 }}>
      <div className="hq-lib-toolbar">
        <div>
          {onBack && (
            <button type="button" className="ghost-button" onClick={onBack} style={{ marginBottom: 8 }}>
              ← Quay lại Thư viện
            </button>
          )}
          <p className="hq-lib-subtitle" style={{ margin: 0 }}>
            Nhóm các bộ Flashcard, Quiz và Ngữ pháp theo môn học hoặc cấp độ (ví dụ: JLPT N3, TOEIC).
          </p>
        </div>
        <button type="button" className="primary-button" onClick={() => setCreateOpen(true)}>
          + Tạo thư mục
        </button>
      </div>

      {error && (
        <p className="message message--error" role="alert">
          {error}{" "}
          <button type="button" className="ghost-button" onClick={() => void loadFolders()}>
            Thử lại
          </button>
        </p>
      )}

      <section className="hq-card-grid">
        {loading ? (
          <div className="loading-skeleton" aria-busy="true">
            {[1, 2, 3].map((id) => (
              <div className="skeleton-row" key={id} />
            ))}
          </div>
        ) : folders.length === 0 && !error ? (
          <div className="empty-panel">
            <h2>Chưa có thư mục nào</h2>
            <p>Tạo thư mục đầu tiên để gom các học phần cùng chủ đề vào một chỗ.</p>
            <button type="button" className="primary-button" onClick={() => setCreateOpen(true)}>
              + Tạo thư mục
            </button>
          </div>
        ) : (
          folders.map((item) => (
            <button
              type="button"
              className="hq-folder-card"
              key={item.id}
              onClick={() => void openFolder(item.id)}
            >
              <div className="hq-folder-card-top">
                <span className="hq-folder-ico" aria-hidden="true">
                  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                  </svg>
                </span>
                <span className="hq-folder-count">{item.studySetCount} học phần</span>
              </div>
              <strong>{item.title}</strong>
              {item.description && <p>{item.description}</p>}
            </button>
          ))
        )}
      </section>

      <CreateFolderDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSuccess={async (created) => {
          await openFolder(created.id);
        }}
      />
    </section>
  );
}
