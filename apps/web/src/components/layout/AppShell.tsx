// AppShell — Penpot Studio 2 / Workspace 3 Unified Top-Navbar Shell
// Desktop uses clean 5-tab topbar (no permanent left sidebar); mobile keeps accessible drawer.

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
  onCreateFolder?: () => void;
  onSelectSet?: (set: StudySet) => void;
  children: React.ReactNode;
};

const IMMERSION_VIEWS = new Set(["videos", "readings", "manga", "posts"]);
const FULL_BLEED_VIEWS = new Set(["admin", "live"]);

export function AppShell({ currentView, onNavigate, onCreateFolder, onSelectSet, children }: AppShellProps) {
  const { user, logout } = useAuth();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    setNavigationOpen(false);
  }, [currentView]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1025px)");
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

  const isImmersion = IMMERSION_VIEWS.has(currentView);
  const isFullBleed = FULL_BLEED_VIEWS.has(currentView);

  return (
    <div className={`hq-shell${navigationOpen ? " hq-navigation-open" : ""}${isFullBleed ? " hq-shell--fullbleed" : ""}`}>
      <a className="hq-skip-link" href="#main-content">Đến nội dung chính</a>
      <Navbar
        user={user}
        currentView={currentView}
        onSearch={() => onNavigate("dashboard")}
        onCreateSet={() => onNavigate("create-type")}
        onCreateFolder={onCreateFolder}
        onLogout={() => void logout()}
        onNavigate={navigate}
        navigationOpen={navigationOpen}
        onToggleNavigation={() => setNavigationOpen((open) => !open)}
        navigationToggleRef={toggleRef}
        onSelectSet={onSelectSet}
      />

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
            onNavigate={navigate}
            onCreateFolder={() => { setNavigationOpen(false); onCreateFolder?.(); }}
          />
        </div>
        <main className={`hq-main${isFullBleed ? " hq-main--fullbleed" : ""}`} id="main-content" ref={mainRef} tabIndex={-1}>
          <div className={`hq-content${isFullBleed ? " hq-content--fullbleed" : ""}`}>{children}</div>
        </main>
      </div>
      <QuickVocabCapture />
    </div>
  );
}
