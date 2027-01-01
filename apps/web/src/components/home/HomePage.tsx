// HomePage — Penpot Board 02 (Workspace 3 Action-First Learning & Teaching Studio)
// 1. Greeting header + Teacher/Student mode switch
// 2. 2-column Hero: Deep Royal #243E92 Continue Card + Quick Access Card
// 3. 2x2 Explore / Immersion row grid (Video, Readings, Manga, Library)
// 4. Clean 3-column Recent Study Sets + Compact Folders strip

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../features/auth/AuthContext";
import { useCan, useIsAdmin } from "../../features/auth/permissions";
import { folderApi, reviewQueueApi, studySetApi } from "../../lib/api";
import { LoadingSkeleton } from "../ui";
import { StudySetCard } from "../ui/StudySetCard";
import { WorkspaceEmpty } from "../ui/WorkspaceUI";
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
  const isAdmin = useIsAdmin();
  const [teacherMode, setTeacherMode] = useState(false);

  const setsQuery = useQuery({
    queryKey: ["studySets", "home-recent"],
    queryFn: () => studySetApi.list(token, { sort: "updated", per_page: 6 }),
  });

  const foldersQuery = useQuery({
    queryKey: ["folders", "home-recent"],
    queryFn: () => folderApi.listFolders(token, { sort: "updated", per_page: 6 }),
  });

  const reviewQuery = useQuery({
    queryKey: ["personal-review-queue"],
    enabled: Boolean(token),
    staleTime: 30_000,
    queryFn: () => reviewQueueApi.get(token),
  });

  const sets = setsQuery.data?.items ?? [];
  const totalSets = setsQuery.data?.total ?? sets.length;
  const folders = foldersQuery.data?.items ?? [];
  const totalToReview = reviewQuery.data?.summary.totalToReview ?? 0;
  const latestSet = sets[0];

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

  const exploreItems = teacherMode
    ? [
        {
          id: "classes",
          title: "Lớp tôi dạy",
          meta: "Mở",
          color: "blue",
          icon: (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          ),
        },
        {
          id: "create-type",
          title: "Soạn học phần mới",
          meta: "Tạo",
          color: "mint",
          icon: (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
          ),
        },
        {
          id: "live",
          title: "Tổ chức Live Quiz",
          meta: "Mở",
          color: "violet",
          icon: (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
          ),
        },
        {
          id: "class-create",
          title: "Tạo lớp học mới",
          meta: "Mở",
          color: "blue",
          icon: (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" d="M12 5v14M5 12h14" />
            </svg>
          ),
        },
      ]
    : [
        {
          id: "videos",
          title: "Video song ngữ",
          meta: "Mở",
          color: "violet",
          icon: (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="16" rx="4" /><path d="m10 8 6 4-6 4z" />
            </svg>
          ),
        },
        {
          id: "readings",
          title: "Bài đọc tiếng Nhật · AI",
          meta: "Mở",
          color: "blue",
          icon: (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
            </svg>
          ),
        },
        {
          id: "manga",
          title: "Truyện song ngữ (Manga)",
          meta: "Mở",
          color: "mint",
          icon: (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 3h7a2 2 0 012 2v16a3 3 0 00-3-2H3zM21 3h-7a2 2 0 00-2 2v16a3 3 0 013-2h6z" />
            </svg>
          ),
        },
        {
          id: "dashboard",
          title: "Thư viện học phần",
          meta: `${totalSets} bộ`,
          color: "blue",
          icon: (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polygon points="12 2 2 7 12 12 22 7 12 2" /><polyline points="2 17 12 22 22 17" /><polyline points="2 12 12 17 22 12" />
            </svg>
          ),
        },
      ];

  return (
    <div className="hq-home">
      {/* 1. Workspace 3 Greeting Header */}
      <header className="hq-home-top">
        <div>
          <h1>{teacherMode ? "Góc giảng dạy" : `Chào bạn, ${user?.name || "bạn"}!`}</h1>
          <p className="hq-home-sub">
            {teacherMode
              ? "Quản lý lớp học, giao bài và theo dõi tiến độ học viên"
              : totalToReview > 0
                ? `Kế hoạch hôm nay · ${totalToReview} mục đến hạn cần ôn tập`
                : "Kế hoạch hôm nay · Tiếp tục phiên học hoặc khám phá bài mới"}
          </p>
        </div>
        <div className="hq-home-top-actions">
          {isTeacher && (
            <button
              type="button"
              className="ghost-button"
              onClick={() => setTeacherMode((v) => !v)}
            >
              {teacherMode ? "Về trang học" : "Góc giáo viên"}
            </button>
          )}
          <button type="button" className="primary-button" onClick={() => onNavigate("create-type")}>
            + Tạo mới
          </button>
        </div>
      </header>

      {/* 2. Hero Grid: Deep Royal Continue Card + Quick Access Panel */}
      <section className="hq-home-hero-grid" aria-label="Hành động chính">
        <div className="hq-royal-hero">
          <div className="hq-royal-hero-copy">
            <span className="hq-royal-eyebrow">
              {teacherMode ? "ĐIỀU HÀNH LỚP HỌC" : totalToReview > 0 ? "KẾ HOẠCH ÔN TẬP HÔM NAY" : "TIẾP TỤC HỌC"}
            </span>
            <h2>
              {teacherMode
                ? "Theo dõi tiến độ & giao bài nhanh"
                : latestSet
                  ? `${latestSet.title}${latestSet.flashcardCount ? ` · ${latestSet.flashcardCount} thẻ` : ""}`
                  : "Bắt đầu học phần đầu tiên của bạn"}
            </h2>
            <p className="hq-royal-meta">
              {teacherMode
                ? "Mở không gian lớp học để giao học phần, xem thống kê câu sai và tổ chức Live Quiz."
                : totalToReview > 0
                  ? `Hệ thống SRS đã chọn lọc ${totalToReview} thẻ và câu sai để bạn ôn lại ngay trong 10 phút.`
                  : "Mỗi ngày ôn đều đặn giúp ghi nhớ dài hạn mà không gây quá tải."}
            </p>
          </div>
          <div className="hq-royal-actions">
            {teacherMode ? (
              <>
                <button type="button" className="hq-royal-btn-white" onClick={() => onNavigate("classes")}>
                  Mở lớp học
                </button>
                <button type="button" className="hq-royal-btn-soft" onClick={() => onNavigate("live")}>
                  Tạo Live Quiz
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="hq-royal-btn-white"
                  onClick={() => (latestSet ? onOpenSet(latestSet.id) : onNavigate("create-type"))}
                >
                  {latestSet ? "Học tiếp ngay" : "Tạo học phần"}
                </button>
                <button type="button" className="hq-royal-btn-soft" onClick={() => onNavigate("review")}>
                  {totalToReview > 0 ? `Ôn ngay (${totalToReview})` : "Ôn tập thông minh"}
                </button>
              </>
            )}
          </div>
        </div>

        <aside className="hq-quick-access" aria-label="Truy cập nhanh">
          <h3>Truy cập nhanh</h3>
          <div className="hq-qa-list">
            <button type="button" className="hq-qa-row" onClick={() => onNavigate("overview")}>
              <span>Tiến độ &amp; Thống kê</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m9 18 6-6-6-6" /></svg>
            </button>
            <button type="button" className="hq-qa-row" onClick={() => onNavigate("wallet")}>
              <span>Hồ sơ và ví</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m9 18 6-6-6-6" /></svg>
            </button>
            <button type="button" className="hq-qa-row" onClick={() => onNavigate("classes")}>
              <span>Không gian lớp học</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m9 18 6-6-6-6" /></svg>
            </button>
            {isAdmin ? (
              <button type="button" className="hq-qa-row" onClick={() => onNavigate("admin")}>
                <span>Quản trị hệ thống</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m9 18 6-6-6-6" /></svg>
              </button>
            ) : (
              <button type="button" className="hq-qa-row" onClick={() => onNavigate("personal-settings")}>
                <span>Cài đặt cá nhân</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m9 18 6-6-6-6" /></svg>
              </button>
            )}
          </div>
        </aside>
      </section>

      {/* 3. Khám phá (2x2 Clean Workspace 3 Rows) */}
      <section className="hq-home-section">
        <div className="hq-home-section-head">
          <h2>{teacherMode ? "Công cụ giảng dạy" : "Khám phá"}</h2>
        </div>
        <div className="hq-explore-grid">
          {exploreItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className="hq-explore-row"
              onClick={() => onNavigate(item.id)}
            >
              <span className={`hq-explore-ico hq-explore-ico--${item.color}`} aria-hidden="true">
                {item.icon}
              </span>
              <strong className="hq-explore-title">{item.title}</strong>
              <span className="hq-explore-meta">{item.meta}</span>
              <svg className="hq-explore-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          ))}
        </div>
      </section>

      {/* 4. Recent Study Sets (Max 3 — Zero Library Duplication) */}
      <section className="hq-home-section">
        <div className="hq-home-section-head">
          <h2>Vừa học gần đây</h2>
          {sets.length > 0 && (
            <button type="button" className="hq-text-link" onClick={() => onNavigate("dashboard")}>
              Xem toàn bộ Thư viện ({totalSets}) →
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
          <div className="hq-card-grid hq-card-grid--three">
            {sets.slice(0, 3).map((set) => (
              <StudySetCard key={set.id} set={set} onOpen={onOpenSet} />
            ))}
          </div>
        )}
      </section>

      {/* 5. Compact Folders Strip */}
      {folders.length > 0 && (
        <section className="hq-home-section">
          <div className="hq-home-section-head">
            <h2>Thư mục của bạn</h2>
            <button type="button" className="hq-text-link" onClick={() => onNavigate("folders")}>
              Quản lý thư mục →
            </button>
          </div>
          <div className="hq-folder-strip">
            {folders.slice(0, 4).map((f) => (
              <button
                key={f.id}
                type="button"
                className="hq-folder-pill-card"
                onClick={() => (onOpenFolder ? onOpenFolder(f.id) : onNavigate("folders"))}
              >
                <span className="hq-folder-ico" aria-hidden="true">
                  <svg width="17" height="17" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                  </svg>
                </span>
                <span className="hq-folder-pill-copy">
                  <strong>{f.title}</strong>
                  <small>{f.studySetCount} học phần</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
