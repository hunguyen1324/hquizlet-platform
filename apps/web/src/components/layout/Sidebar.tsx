// Sidebar — Quizlet-style Collapsible Left Navigation Rail
// Supports Expanded mode (236px with labels & pinned folders) and Collapsed icon-only rail (72px).

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../features/auth/AuthContext";
import { useCan, useIsAdmin } from "../../features/auth/permissions";
import { folderApi } from "../../lib/api";
import "./layout.css";

type SidebarProps = {
  currentView: string;
  collapsed?: boolean;
  onNavigate: (view: string) => void;
  onOpenFolder?: (folderId: number) => void;
  onCreateFolder?: () => void;
};

type NavItem = {
  id: string;
  label: string;
  icon: React.ReactNode;
};

const iconHome = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 10.5 12 3l9 7.5V20a1.5 1.5 0 0 1-1.5 1.5H4.5A1.5 1.5 0 0 1 3 20z" />
    <path d="M9 21.5V13h6v8.5" />
  </svg>
);

const iconClasses = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="3.5" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a3.5 3.5 0 0 1 0 6.75" />
  </svg>
);

const iconLive = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <circle cx="17.5" cy="6.5" r="3.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
    <path d="m4 14 6 6m0-6-6 6" />
  </svg>
);

const iconBell = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
    <path d="M9.5 17a2.5 2.5 0 0 0 5 0" />
  </svg>
);

const iconCards = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <rect x="6" y="4" width="13" height="16" rx="2" />
    <path d="M3 8v10a2 2 0 0 0 2 2h10" />
  </svg>
);

const iconReview = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" />
    <path d="M9 21h6" />
  </svg>
);

const iconFolder = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </svg>
);

const iconOverview = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19h16" />
    <path d="m7 14 4-4 3 3 5-6" />
  </svg>
);

const iconReadings = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
  </svg>
);

const iconVideo = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="m10 9 5 3-5 3z" />
  </svg>
);

const iconManga = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H2z" />
    <path d="M22 4h-7a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h8z" />
  </svg>
);

const iconAdmin = (
  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2l8 4v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V6z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

export function Sidebar({ currentView, collapsed = false, onNavigate, onOpenFolder, onCreateFolder }: SidebarProps) {
  const { token } = useAuth();
  const isAdmin = useIsAdmin();
  const isTeacher = useCan("live:Host");

  const foldersQuery = useQuery({
    queryKey: ["folders", "home-recent"],
    enabled: Boolean(token),
    staleTime: 60_000,
    queryFn: () => folderApi.listFolders(token, { sort: "updated", per_page: 5 }),
  });

  const pinnedFolders = (foldersQuery.data?.items ?? []).slice(0, 3);

  // Group 1 — Core (mirrors Quizlet top block: Trang chủ, Lớp học, Live Quiz, Thông báo)
  const coreNav: NavItem[] = [
    { id: "home", label: "Trang chủ", icon: iconHome },
    { id: "classes", label: "Lớp học", icon: iconClasses },
    { id: "live", label: isTeacher ? "Tổ chức Live" : "Live Quiz", icon: iconLive },
    { id: "activity", label: "Thông báo", icon: iconBell },
  ];

  // Group 2 — Thư viện của bạn (mirrors Quizlet middle block)
  const libraryNav: NavItem[] = [
    { id: "dashboard", label: "Thẻ ghi nhớ", icon: iconCards },
    { id: "review", label: "Ôn tập thông minh", icon: iconReview },
    { id: "folders", label: "Thư mục", icon: iconFolder },
    { id: "overview", label: isTeacher ? "Báo cáo & Tiến độ" : "Tiến độ học tập", icon: iconOverview },
    { id: "readings", label: "Bài đọc", icon: iconReadings },
    { id: "videos", label: "Video song ngữ", icon: iconVideo },
    { id: "manga", label: "Truyện Manga", icon: iconManga },
  ];

  const activeId =
    currentView === "study" ||
    currentView === "editor" ||
    currentView === "quiz-editor" ||
    currentView === "grammar-editor" ||
    currentView === "create-type" ||
    currentView === "quiz-sessions"
      ? "dashboard"
      : currentView.startsWith("class-")
        ? "classes"
        : currentView;

  function renderNavButton(item: NavItem) {
    const isActive = activeId === item.id;
    return (
      <button
        key={item.id}
        type="button"
        className={`hq-sidebar-link${isActive ? " active" : ""}`}
        aria-current={isActive ? "page" : undefined}
        aria-label={item.label}
        title={collapsed ? item.label : undefined}
        onClick={() => onNavigate(item.id)}
      >
        <span className="hq-sidebar-ico" aria-hidden="true">{item.icon}</span>
        <span className="hq-sidebar-text">{item.label}</span>
      </button>
    );
  }

  return (
    <aside className={`hq-sidebar${collapsed ? " is-collapsed" : ""}`} role="navigation" aria-label="Menu chính">
      <div className="hq-sidebar-section">
        {coreNav.map(renderNavButton)}
      </div>

      <div className="hq-sidebar-divider" />

      <div className="hq-sidebar-section">
        <span className="hq-sidebar-label">Thư viện của bạn</span>
        {libraryNav.map(renderNavButton)}
      </div>

      {(pinnedFolders.length > 0 || onCreateFolder) && (
        <>
          <div className="hq-sidebar-divider" />
          <div className="hq-sidebar-section">
            <span className="hq-sidebar-label">Đã ghim</span>
            {pinnedFolders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                className="hq-sidebar-link"
                aria-label={`Thư mục ${folder.title}`}
                title={folder.title}
                onClick={() => (onOpenFolder ? onOpenFolder(folder.id) : onNavigate("folders"))}
              >
                <span className="hq-sidebar-ico" aria-hidden="true">{iconFolder}</span>
                <span className="hq-sidebar-text">{folder.title}</span>
              </button>
            ))}
            {onCreateFolder && (
              <button
                type="button"
                className="hq-sidebar-link hq-sidebar-create-folder"
                aria-label="Thư mục mới"
                title={collapsed ? "Thư mục mới" : undefined}
                onClick={onCreateFolder}
              >
                <span className="hq-sidebar-ico" aria-hidden="true">
                  <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.1" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
                <span className="hq-sidebar-text">Thư mục mới</span>
              </button>
            )}
          </div>
        </>
      )}

      {isAdmin && (
        <>
          <div className="hq-sidebar-divider" />
          <div className="hq-sidebar-section">
            {renderNavButton({ id: "admin", label: "Quản trị hệ thống", icon: iconAdmin })}
          </div>
        </>
      )}
    </aside>
  );
}
