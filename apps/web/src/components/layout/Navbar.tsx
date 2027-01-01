// Navbar — Penpot Studio 2 / Workspace 3 Clean 5-Pillar Topbar
// Includes Brand, 5 primary tabs (Trang chủ, Thư viện, Ôn tập, Lớp học, Live Quiz),
// Cmd/Ctrl+K search with live dropdown, "+ Tạo mới" CTA, and Profile/Wallet/Admin menu.

import React, { useState, useRef, useEffect } from "react";
import { useAuth } from "../../features/auth/AuthContext";
import { useIsAdmin } from "../../features/auth/permissions";
import { SearchDropdown } from "../../features/search/SearchDropdown";
import type { StudySet } from "../../types";
import "./layout.css";

type NavbarProps = {
  user: { name: string; image?: string; id: string | number };
  currentView?: string;
  onSearch?: (q: string) => void;
  onCreateSet: () => void;
  onCreateFolder?: () => void;
  onLogout: () => void;
  onNavigate?: (view: string) => void;
  onSelectSet?: (set: StudySet) => void;
  navigationOpen?: boolean;
  onToggleNavigation?: () => void;
  navigationToggleRef?: React.RefObject<HTMLButtonElement>;
};

const TOP_NAV_ITEMS = [
  { id: "home", label: "Trang chủ" },
  { id: "dashboard", label: "Thư viện" },
  { id: "review", label: "Ôn tập" },
  { id: "classes", label: "Lớp học" },
  { id: "live", label: "Live Quiz" },
] as const;

function resolveActiveTab(currentView?: string): string {
  if (!currentView) return "home";
  if (
    currentView === "dashboard" ||
    currentView === "folders" ||
    currentView === "study" ||
    currentView === "editor" ||
    currentView === "quiz-editor" ||
    currentView === "grammar-editor" ||
    currentView === "create-type" ||
    currentView === "quiz-sessions"
  ) {
    return "dashboard";
  }
  if (currentView.startsWith("class-")) return "classes";
  return currentView;
}

export function Navbar({
  user,
  currentView,
  onCreateFolder,
  onLogout,
  onNavigate,
  onSelectSet,
  navigationOpen,
  onToggleNavigation,
  navigationToggleRef,
}: NavbarProps) {
  const { token } = useAuth();
  const isAdmin = useIsAdmin();
  const [searchQuery, setSearchQuery] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showUser, setShowUser] = useState(false);
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains("dark"));
  const createRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (createRef.current && !createRef.current.contains(e.target as Node)) setShowCreate(false);
      if (userRef.current && !userRef.current.contains(e.target as Node)) setShowUser(false);
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setShowDropdown(false);
    }
    function handleKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  const initials = user.name
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "HQ";

  const activeTab = resolveActiveTab(currentView);

  function toggleTheme() {
    const nextDark = !isDark;
    document.documentElement.classList.toggle("dark", nextDark);
    document.documentElement.classList.toggle("light", !nextDark);
    window.localStorage.setItem("hquizlet-theme", nextDark ? "dark" : "light");
    setIsDark(nextDark);
    setShowUser(false);
  }

  function handleSearchChange(value: string) {
    setSearchQuery(value);
    setShowDropdown(!!value.trim());
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (searchQuery.trim()) setShowDropdown(true);
  }

  function handleSelectSet(set: StudySet) {
    setSearchQuery("");
    setShowDropdown(false);
    if (onSelectSet) onSelectSet(set);
    else onNavigate?.(`study-set-${set.id}`);
  }

  return (
    <header className="hq-nav">
      <div className="hq-nav-inner">
        {/* Left: Brand Logo (Penpot layers icon + HQuizlet) */}
        <button type="button" className="hq-nav-logo" onClick={() => onNavigate?.("home")}>
          <span className="hq-nav-logo-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="12 2 2 7 12 12 22 7 12 2" />
              <polyline points="2 17 12 22 22 17" />
              <polyline points="2 12 12 17 22 12" />
            </svg>
          </span>
          <span className="hq-nav-logo-text">HQuizlet</span>
        </button>

        {/* Center-Left: 5 Primary Top-Level Tabs */}
        <nav className="hq-nav-links" aria-label="Điều hướng chính">
          {TOP_NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`hq-nav-tab${isActive ? " is-active" : ""}`}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onNavigate?.(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Compact Search */}
        <div className="hq-nav-search-wrap-outer" ref={searchRef}>
          <form className="hq-nav-search" onSubmit={handleSearchSubmit}>
            <div className="hq-nav-search-wrap">
              <svg className="hq-nav-search-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                ref={searchInputRef}
                id="navbar-search-input"
                className="hq-nav-search-input"
                type="search"
                placeholder="Tìm học phần…"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                onFocus={() => { if (searchQuery.trim()) setShowDropdown(true); }}
                autoComplete="off"
              />
              {searchQuery ? (
                <button
                  type="button"
                  className="hq-nav-search-clear"
                  onClick={() => { setSearchQuery(""); setShowDropdown(false); }}
                  aria-label="Xóa tìm kiếm"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              ) : (
                <kbd className="hq-nav-kbd" aria-hidden="true">⌘K</kbd>
              )}
            </div>
          </form>
          {showDropdown && (
            <SearchDropdown
              query={searchQuery}
              token={token}
              onSelect={handleSelectSet}
              onClose={() => setShowDropdown(false)}
            />
          )}
        </div>

        {/* Right Actions: + Tạo mới, Bell, Avatar */}
        <div className="hq-nav-actions">
          <div className="hq-dropdown-wrap" ref={createRef}>
            <button
              type="button"
              className="hq-nav-create"
              onClick={() => { setShowCreate((v) => !v); setShowUser(false); }}
            >
              <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.6" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" d="M12 5v14M5 12h14" />
              </svg>
              <span>Tạo mới</span>
            </button>
            {showCreate && (
              <div className="hq-dropdown">
                <button type="button" className="hq-dropdown-item" onClick={() => { setShowCreate(false); onNavigate?.("create-type"); }}>
                  <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></svg>
                  Học phần mới
                </button>
                {onCreateFolder && (
                  <button type="button" className="hq-dropdown-item" onClick={() => { setShowCreate(false); onCreateFolder(); }}>
                    <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" /></svg>
                    Thư mục mới
                  </button>
                )}
                <button type="button" className="hq-dropdown-item" onClick={() => { setShowCreate(false); onNavigate?.("class-create"); }}>
                  <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" /></svg>
                  Lớp học mới
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className="hq-nav-icon-btn"
            onClick={() => onNavigate?.("activity")}
            aria-label="Thông báo"
            title="Hoạt động & Thông báo"
          >
            <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </button>

          <div className="hq-dropdown-wrap" ref={userRef}>
            <button
              type="button"
              className="hq-nav-avatar-btn"
              onClick={() => { setShowUser((v) => !v); setShowCreate(false); }}
              aria-label="Tài khoản"
            >
              {user.image ? <img src={user.image} alt={user.name} /> : initials}
            </button>
            {showUser && (
              <div className="hq-dropdown hq-dropdown--wide">
                <div className="hq-dropdown-header">
                  <p>{user.name}</p>
                  <span>HQuizlet Studio</span>
                </div>
                <button type="button" className="hq-dropdown-item" onClick={() => { setShowUser(false); onNavigate?.("overview"); }}>
                  <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M3 3v18h18M7 15l4-5 3 3 5-7" /></svg>
                  Tiến độ &amp; Thống kê
                </button>
                <button type="button" className="hq-dropdown-item" onClick={() => { setShowUser(false); onNavigate?.("wallet"); }}>
                  <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M21 12V7H5a2 2 0 010-4h14v4" /><path d="M3 5v14a2 2 0 002 2h16v-5" /><path d="M18 12a2 2 0 000 4h3v-4h-3z" /></svg>
                  Hồ sơ &amp; Ví SePay
                </button>
                <div className="hq-dropdown-divider" />
                <span className="hq-dropdown-label">Ngữ cảnh &amp; Khám phá</span>
                <button type="button" className="hq-dropdown-item" onClick={() => { setShowUser(false); onNavigate?.("readings"); }}>
                  <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" /></svg>
                  Bài đọc tiếng Nhật
                </button>
                <button type="button" className="hq-dropdown-item" onClick={() => { setShowUser(false); onNavigate?.("videos"); }}>
                  <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><rect x="3" y="4" width="18" height="16" rx="4" /><path d="m10 8 6 4-6 4z" /></svg>
                  Video song ngữ
                </button>
                <button type="button" className="hq-dropdown-item" onClick={() => { setShowUser(false); onNavigate?.("manga"); }}>
                  <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M3 3h7a2 2 0 012 2v16a3 3 0 00-3-2H3zM21 3h-7a2 2 0 00-2 2v16a3 3 0 013-2h6z" /></svg>
                  Truyện Manga OCR
                </button>
                <button type="button" className="hq-dropdown-item" onClick={() => { setShowUser(false); onNavigate?.("posts"); }}>
                  <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9H13a8.5 8.5 0 0 1 8 8v.5Z" /></svg>
                  Bài đăng cộng đồng
                </button>
                <div className="hq-dropdown-divider" />
                {isAdmin && (
                  <button type="button" className="hq-dropdown-item" onClick={() => { setShowUser(false); onNavigate?.("admin"); }}>
                    <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 2l8 4v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V6z" /><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4" /></svg>
                    Quản trị hệ thống
                  </button>
                )}
                <button type="button" className="hq-dropdown-item" onClick={() => { setShowUser(false); onNavigate?.("personal-settings"); }}>
                  <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                  Cài đặt cá nhân
                </button>
                <button type="button" className="hq-dropdown-item" onClick={toggleTheme} aria-pressed={isDark}>
                  <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" /></svg>
                  {isDark ? "Chế độ sáng" : "Chế độ tối"}
                </button>
                <div className="hq-dropdown-divider" />
                <button type="button" className="hq-dropdown-item hq-dropdown-item--danger" onClick={() => { setShowUser(false); onLogout(); }}>
                  <svg className="hq-di-ico" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" /></svg>
                  Đăng xuất
                </button>
              </div>
            )}
          </div>

          <button
            ref={navigationToggleRef}
            type="button"
            className="hq-nav-hamburger"
            aria-label="Mở menu điều hướng"
            aria-expanded={navigationOpen}
            aria-controls="primary-navigation"
            onClick={onToggleNavigation}
          >
            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path strokeLinecap="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
