// AdminShell — Phase 4 (ADM-01) redesigned to Penpot Board 15 (Workspace 3 Dark Navy Rail)
// The gateway already refuses non-admins on /v1/admin/*; this guard only avoids rendering
// a console that could not load any data.
import React from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useIsAdmin, usePlatformRoles } from "../auth/permissions";
import "./admin-shell.css";

const navItems = [
  { to: "/admin", label: "Tổng quan", end: true },
  { to: "/admin/users", label: "Người dùng" },
  { to: "/admin/content", label: "Nội dung" },
  { to: "/admin/classes", label: "Lớp học" },
  { to: "/admin/roles", label: "Vai trò & quyền" },
  { to: "/admin/payments", label: "Thanh toán" },
  { to: "/admin/audit", label: "Nhật ký (Audit)" },
  { to: "/admin/system", label: "Hệ thống" },
];

export function AdminShell() {
  const { permissionsLoading } = useAuth();
  const isAdmin = useIsAdmin();
  const roles = usePlatformRoles();
  const navigate = useNavigate();

  if (permissionsLoading) return <div className="p-8" aria-busy="true">Đang tải quyền quản trị…</div>;
  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <div className="message message--error" role="alert">
          Bạn không có quyền truy cập trang quản trị (dashboard:ViewAdmin).
        </div>
        {roles.length > 0 && (
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">Vai trò hiện tại: {roles.join(", ")}</p>
        )}
      </div>
    );
  }

  return (
    <div className="adm-layout">
      <nav className="adm-sidebar" aria-label="Quản trị">
        <div className="adm-sidebar-top">
          <p className="adm-sidebar-eyebrow">Quản trị hệ thống</p>
          <ul className="adm-nav-list">
            {navItems.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `adm-nav-link${isActive ? " is-active" : ""}`}
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
        <div className="adm-sidebar-footer">
          <button type="button" className="adm-home-btn" onClick={() => navigate("/")}>
            ← Trang chủ
          </button>
        </div>
      </nav>
      <div className="adm-main">
        <div className="adm-main-inner">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
