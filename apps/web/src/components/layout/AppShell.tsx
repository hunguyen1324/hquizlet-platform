// AppShell — Quizlet-style Collapsible Left Sidebar (Expanded 236px ↔ Icon Rail 72px)
// Topbar holds Hamburger Toggle + Brand Logo + Centered Search + Create/User actions.

import React, { useEffect, useRef, useState } from "react";
import { useAuth } from "../../features/auth/AuthContext";
import { QuickVocabCapture } from "../../features/vocab/QuickVocabCapture";
import type { StudySet } from "../../types";
import { Navbar } from "./Navbar";
import { Sidebar } from "./Sidebar";
import "./layout.css";

type AppShellProps = {
  currentView: string;
  onNavigate: (view: string) => void;
  onOpenFolder?: (folderId: number) => void;
  onCreateFolder?: () => void;
  onSelectSet?: (set: StudySet) => void;
  children: React.ReactNode;
};

const IMMERSION_VIEWS = new Set(["videos", "readings", "manga", "posts"]);
const FULL_BLEED_VIEWS = new Set(["admin", "live"]);
const COLLAPSE_KEY = "hquizlet-sidebar-collapsed";

export function AppShell({
  currentView,
  onNavigate,
  onOpenFolder,
  onCreateFolder,
  onSelectSet,
  children,
}: AppShellProps) {
  const { user, logout } = useAuth();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const mainRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    setNavigationOpen(false);
  }, [currentView]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 901px)");
    const closeOnDesktop = () => { if (desktop.matches) setNavigationOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    if (!navigationOpen) return;
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setNavigationOpen(false); toggleRef.current?.focus(); }
      if (event.key === "Tab") {
        const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>("button");
        if (!buttons?.length) return;
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [navigationOpen]);

  if (!user) return null;

  const navigate = (view: string) => {
    setNavigationOpen(false);
    onNavigate(view);
    mainRef.current?.focus({ preventScroll: true });
  };

  const openFolder = (folderId: number) => {
    setNavigationOpen(false);
    if (onOpenFolder) onOpenFolder(folderId);
    else onNavigate("folders");
    mainRef.current?.focus({ preventScroll: true });
  };

  function handleToggleSidebar() {
    if (window.matchMedia("(max-width: 900px)").matches) {
      setNavigationOpen((open) => !open);
      return;
    }
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }

  const isImmersion = IMMERSION_VIEWS.has(currentView);
  const isFullBleed = FULL_BLEED_VIEWS.has(currentView);

  return (
    <div
      className={`hq-shell${navigationOpen ? " hq-navigation-open" : ""}${sidebarCollapsed ? " hq-sidebar-collapsed" : ""}${isFullBleed ? " hq-shell--fullbleed" : ""}`}
    >
      <a className="hq-skip-link" href="#main-content">Đến nội dung chính</a>
      <Navbar
        user={user}
        onSearch={() => onNavigate("dashboard")}
        onCreateSet={() => onNavigate("create-type")}
        onCreateFolder={onCreateFolder}
        onLogout={() => void logout()}
        onNavigate={navigate}
        sidebarCollapsed={sidebarCollapsed}
        navigationOpen={navigationOpen}
        onToggleNavigation={handleToggleSidebar}
        navigationToggleRef={toggleRef}
        onSelectSet={onSelectSet}
      />

      <div className="hq-body">
        {navigationOpen && (
          <button
            className="hq-navigation-backdrop"
            aria-label="Đóng menu điều hướng"
            onClick={() => { setNavigationOpen(false); toggleRef.current?.focus(); }}
          />
        )}
        <div
          className="hq-sidebar-container"
          id="primary-navigation"
          ref={menuRef}
          role={navigationOpen ? "dialog" : undefined}
          aria-modal={navigationOpen || undefined}
          aria-label="Điều hướng chính"
        >
          <button
            className="hq-navigation-close"
            onClick={() => { setNavigationOpen(false); toggleRef.current?.focus(); }}
            aria-label="Đóng menu"
          >
            Điều hướng <span aria-hidden="true">×</span>
          </button>
          <Sidebar
            currentView={currentView}
            collapsed={sidebarCollapsed && !navigationOpen}
            onNavigate={navigate}
            onOpenFolder={openFolder}
            onCreateFolder={() => { setNavigationOpen(false); onCreateFolder?.(); }}
          />
        </div>

        <div className="hq-stage">
          {isImmersion && (
            <div className="hq-immersion-subnav" role="navigation" aria-label="Học qua ngữ cảnh">
              <div className="hq-immersion-subnav-inner">
                <div className="hq-immersion-tabs">
                  {[
                    { id: "videos", label: "Video song ngữ" },
                    { id: "readings", label: "Bài đọc tiếng Nhật" },
                    { id: "manga", label: "Truyện Manga" },
                    { id: "posts", label: "Cộng đồng" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`hq-immersion-tab${currentView === item.id ? " is-active" : ""}`}
                      aria-current={currentView === item.id ? "page" : undefined}
                      onClick={() => navigate(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="hq-immersion-back"
                  onClick={() => navigate("dashboard")}
                >
                  Thư viện từ vựng →
                </button>
              </div>
            </div>
          )}

          <main className={`hq-main${isFullBleed ? " hq-main--fullbleed" : ""}`} id="main-content" ref={mainRef} tabIndex={-1}>
            <div className={`hq-content${isFullBleed ? " hq-content--fullbleed" : ""}`}>{children}</div>
          </main>
        </div>
      </div>
      <QuickVocabCapture />
    </div>
  );
}
