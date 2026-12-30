// Sidebar — Reorganized, de-duplicated navigation (Learning Core + Resources + Admin).
// Folders now live cleanly inside the unified Library tab; Wallet lives in User Menu.

import React from "react";
import { useCan, useIsAdmin } from "../../features/auth/permissions";
import "./layout.css";

type SidebarProps = {
  currentView: string;
  onNavigate: (view: string) => void;
  onCreateFolder?: () => void;
};

type NavItem = {
  id: string;
  label: string;
  icon: React.ReactNode;
};

const iconHome = (
  <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
    <polyline points="9 22 9 12 15 12 15 22" />
  </svg>
);
const iconLibrary = (
  <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 19.5A2.5 2.5 0 016.5 17H20" />
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
  </svg>
);
const iconClasses = (
  <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
    <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
  </svg>
);
const iconLive = (
  <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
  </svg>
);
const iconReview = (
  <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" />
    <path strokeLinecap="round" d="M9 21h6" />
  </svg>
);
const iconOverview = (
  <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v18h18" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M7 15l4-5 3 3 5-7" />
  </svg>
);

const resourcesNav: NavItem[] = [
  {
    id: "manga",
    label: "Truyện (Manga)",
    icon: <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M3 3h7a2 2 0 012 2v16a3 3 0 00-3-2H3zM21 3h-7a2 2 0 00-2 2v16a3 3 0 013-2h6z" /></svg>,
  },
  {
    id: "videos",
    label: "Video học tập",
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="16" rx="4" /><path d="m10 8 6 4-6 4z" /></svg>,
  },
  {
    id: "posts",
    label: "Bài đăng",
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9H13a8.5 8.5 0 0 1 8 8v.5Z" /><path d="M8 10h8M8 14h5" /></svg>,
  },
];

const adminNav: NavItem = {
  id: "admin",
  label: "Quản trị",
  icon: <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 2l8 4v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V6z" /><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4" /></svg>,
};

export function Sidebar({ currentView, onNavigate, onCreateFolder }: SidebarProps) {
  const isAdmin = useIsAdmin();
  const isTeacher = useCan("live:Host");

  const primaryNav: NavItem[] = [
    { id: "home", label: "Trang chủ", icon: iconHome },
    { id: "dashboard", label: "Thư viện", icon: iconLibrary },
    { id: "readings", label: "Bài đọc", icon: <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/></svg> },
    { id: "review", label: "Ôn tập thông minh", icon: iconReview },
    { id: "classes", label: "Lớp học", icon: iconClasses },
    { id: "live", label: isTeacher ? "Tổ chức Live" : "Tham gia Live", icon: iconLive },
    { id: "overview", label: isTeacher ? "Báo cáo & Tiến độ" : "Tiến độ học tập", icon: iconOverview },
  ];

  const activeId =
    currentView === "study" ||
    currentView === "editor" ||
    currentView === "quiz-editor" ||
    currentView === "grammar-editor" ||
    currentView === "create-type" ||
    currentView === "folders" ||
    currentView === "quiz-sessions"
      ? "dashboard"
      : currentView.startsWith("class-")
        ? "classes"
        : currentView;

  return (
    <aside className="hq-sidebar" role="navigation" aria-label="Menu chính">
      <div className="hq-sidebar-section">
        <span className="hq-sidebar-label">{isTeacher ? "Giảng dạy" : "Học tập"}</span>
        {primaryNav.map((item) => (
          <button
            key={item.id}
            className={`hq-sidebar-link${activeId === item.id ? " active" : ""}`}
            aria-current={activeId === item.id ? "page" : undefined}
            onClick={() => onNavigate(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="hq-sidebar-divider" />

      <div className="hq-sidebar-section">
        <span className="hq-sidebar-label">Tài nguyên</span>
        {resourcesNav.map((item) => (
          <button
            key={item.id}
            className={`hq-sidebar-link${activeId === item.id ? " active" : ""}`}
            aria-current={activeId === item.id ? "page" : undefined}
            onClick={() => onNavigate(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {isAdmin && (
        <>
          <div className="hq-sidebar-divider" />
          <div className="hq-sidebar-section">
            <span className="hq-sidebar-label">Hệ thống</span>
            <button
              className={`hq-sidebar-link${activeId === adminNav.id ? " active" : ""}`}
              aria-current={activeId === adminNav.id ? "page" : undefined}
              onClick={() => onNavigate(adminNav.id)}
            >
              {adminNav.icon}
              <span>{adminNav.label}</span>
            </button>
          </div>
        </>
      )}

      {onCreateFolder && (
        <>
          <div className="hq-sidebar-divider" />
          <button className="hq-sidebar-new-folder" onClick={onCreateFolder}>
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5">
              <path strokeLinecap="round" d="M12 5v14M5 12h14" />
            </svg>
            Thư mục mới
          </button>
        </>
      )}
    </aside>
  );
}
