// HomePage — Focused, non-repetitive landing workspace:
// 1. Compact Welcome Hero with primary CTAs
// 2. 4 Quick-Launch Tiles (Library, Smart Review, Classes, Live Quiz)
// 3. Recently Updated Sets (max 4, unified StudySetCard — no 3x duplication)
// 4. Split Bottom Grid: Your Folders + Explore Resources (Manga, Video, Posts, Progress)

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../features/auth/AuthContext";
import { useCan } from "../../features/auth/permissions";
import { folderApi, studySetApi } from "../../lib/api";
import { LoadingSkeleton } from "../ui";
import { StudySetCard } from "../ui/StudySetCard";
import { WorkspaceEmpty, WorkspaceIcon } from "../ui/WorkspaceUI";
import "../ui/library.css";
import "./home.css";

type Props = {
  onOpenSet: (id: number) => void;
  onOpenFolder?: (folderId: number) => void;
  onNavigate: (view: string) => void;
};

export function HomePage({ onOpenSet, onOpenFolder, onNavigate }: Props) {
  const { token, user } = useAuth();
  const isTeacher = useCan("live:Host");

  const setsQuery = useQuery({
    queryKey: ["studySets", "home-recent"],
    queryFn: () => studySetApi.list(token, { sort: "updated", per_page: 8 }),
  });

  const foldersQuery = useQuery({
    queryKey: ["folders", "home-recent"],
    queryFn: () => folderApi.listFolders(token, { sort: "updated", per_page: 5 }),
  });

  const sets = setsQuery.data?.items ?? [];
  const totalSets = setsQuery.data?.total ?? sets.length;
  const folders = foldersQuery.data?.items ?? [];

  if (setsQuery.isLoading) {
    return (
      <div className="hq-home">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (setsQuery.error) {
    return (
      <div className="hq-home" style={{ textAlign: "center", paddingTop: 32 }}>
        <p style={{ color: "var(--muted-foreground)", marginBottom: 16 }}>
          {setsQuery.error instanceof Error ? setsQuery.error.message : "Không tải được dữ liệu."}
        </p>
        <button type="button" className="primary-button" onClick={() => void setsQuery.refetch()}>
          Thử lại
        </button>
      </div>
    );
  }

  return (
    <div className="hq-home">
      {/* 1. Compact Welcome Hero */}
      <section className="hq-home-hero">
        <div className="hq-home-hero-copy">
          <p className="eyebrow" style={{ color: "#4255ff" }}>MỖI NGÀY MỘT CHÚT TIẾN BỘ</p>
          <h1>Xin chào, {user?.name || "bạn"}</h1>
          <p>Tiếp tục phiên học gần nhất hoặc ôn lại các kiến thức sắp quên hôm nay.</p>
        </div>
        <div className="hq-home-hero-actions">
          <button type="button" className="primary-button" onClick={() => onNavigate("create-type")}>
            + Tạo học phần
          </button>
          <button type="button" className="secondary-button" onClick={() => onNavigate("review")}>
            Ôn tập hôm nay
          </button>
        </div>
      </section>

      {/* 2. Quick-Launch Strip */}
      <section className="hq-quick-grid" aria-label="Lối tắt nhanh">
        <button type="button" className="hq-quick-tile" onClick={() => onNavigate("dashboard")}>
          <span className="hq-quick-ico hq-quick-ico--blue" aria-hidden="true">
            <WorkspaceIcon name="book" size={20} />
          </span>
          <div>
            <strong>Thư viện</strong>
            <span>{totalSets} học phần của bạn</span>
          </div>
        </button>

        <button type="button" className="hq-quick-tile" onClick={() => onNavigate("review")}>
          <span className="hq-quick-ico hq-quick-ico--amber" aria-hidden="true">
            <WorkspaceIcon name="sparkles" size={20} />
          </span>
          <div>
            <strong>Ôn tập thông minh</strong>
            <span>Gom câu sai & thẻ đến hạn</span>
          </div>
        </button>

        <button type="button" className="hq-quick-tile" onClick={() => onNavigate("classes")}>
          <span className="hq-quick-ico hq-quick-ico--emerald" aria-hidden="true">
            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </span>
          <div>
            <strong>Lớp học</strong>
            <span>Bài tập & học liệu chung</span>
          </div>
        </button>

        <button type="button" className="hq-quick-tile" onClick={() => onNavigate("live")}>
          <span className="hq-quick-ico hq-quick-ico--violet" aria-hidden="true">
            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
          </span>
          <div>
            <strong>{isTeacher ? "Tổ chức Live Quiz" : "Tham gia Live"}</strong>
            <span>Thi đấu thời gian thực</span>
          </div>
        </button>
      </section>

      {/* 3. Recent Study Sets (single clean grid, no 3x duplication) */}
      <section className="hq-home-section">
        <div className="hq-home-section-head">
          <h2>Tiếp tục gần đây</h2>
          {sets.length > 0 && (
            <button type="button" className="hq-text-link" onClick={() => onNavigate("dashboard")}>
              Xem tất cả ({totalSets}) →
            </button>
          )}
        </div>

        {sets.length === 0 ? (
          <WorkspaceEmpty
            icon="book"
            title="Hành trình học tập bắt đầu từ đây"
            description="Tạo bộ Flashcard, Quiz hoặc Ngữ pháp đầu tiên của bạn để bắt đầu ghi nhớ chủ động."
            action={
              <button type="button" className="primary-button" onClick={() => onNavigate("create-type")}>
                + Tạo học phần đầu tiên
              </button>
            }
          />
        ) : (
          <div className="hq-card-grid">
            {sets.slice(0, 4).map((set) => (
              <StudySetCard key={set.id} set={set} onOpen={onOpenSet} />
            ))}
          </div>
        )}
      </section>

      {/* 4. Bottom Split Grid: Folders + Extra Resources */}
      <section className="hq-home-split">
        <div className="hq-home-panel">
          <div className="hq-home-section-head">
            <h2>Thư mục của bạn</h2>
            <button type="button" className="hq-text-link" onClick={() => onNavigate("folders")}>
              Quản lý →
            </button>
          </div>

          {folders.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--muted-foreground)" }}>
              Chưa có thư mục nào. Gom các bộ từ vựng, ngữ pháp và đề Quiz theo chủ đề để dễ quản lý.
            </p>
          ) : (
            <div className="hq-compact-list">
              {folders.slice(0, 4).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="hq-compact-row"
                  onClick={() => (onOpenFolder ? onOpenFolder(f.id) : onNavigate("folders"))}
                >
                  <div className="hq-compact-row-main">
                    <span className="hq-folder-ico" style={{ width: 34, height: 34 }} aria-hidden="true">
                      <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                      </svg>
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <strong>{f.title}</strong>
                      {f.description && <span>{f.description}</span>}
                    </div>
                  </div>
                  <span className="hq-compact-row-meta">{f.studySetCount} bộ →</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="hq-home-panel">
          <div className="hq-home-section-head">
            <h2>Tài nguyên & Thống kê</h2>
          </div>

          <div className="hq-compact-list">
            <button type="button" className="hq-compact-row" onClick={() => onNavigate("overview")}>
              <div className="hq-compact-row-main">
                <div>
                  <strong>{isTeacher ? "Báo cáo & Tiến độ" : "Tiến độ học tập"}</strong>
                  <span>Biểu đồ chuỗi ngày học và độ chính xác</span>
                </div>
              </div>
              <span className="hq-compact-row-meta">Mở →</span>
            </button>

            <button type="button" className="hq-compact-row" onClick={() => onNavigate("manga")}>
              <div className="hq-compact-row-main">
                <div>
                  <strong>Kho Truyện (Manga)</strong>
                  <span>Đọc truyện có nhận diện văn bản & tra từ</span>
                </div>
              </div>
              <span className="hq-compact-row-meta">Mở →</span>
            </button>

            <button type="button" className="hq-compact-row" onClick={() => onNavigate("videos")}>
              <div className="hq-compact-row-main">
                <div>
                  <strong>Video học tập</strong>
                  <span>Luyện nghe qua phụ đề & lưu từ vựng nhanh</span>
                </div>
              </div>
              <span className="hq-compact-row-meta">Mở →</span>
            </button>

            <button type="button" className="hq-compact-row" onClick={() => onNavigate("posts")}>
              <div className="hq-compact-row-main">
                <div>
                  <strong>Bài đăng cộng đồng</strong>
                  <span>Chia sẻ ghi chú và kinh nghiệm học tập</span>
                </div>
              </div>
              <span className="hq-compact-row-meta">Mở →</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
