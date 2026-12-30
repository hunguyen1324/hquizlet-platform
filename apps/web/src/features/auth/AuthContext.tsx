// AuthContext — Auth state: login, email-verified register, Google OAuth callback, logout, profile sync.

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { User, AuthResponse } from "../../types";
import { authApi, apiFetch } from "../../lib/api";

const TOKEN_KEY = "hquizlet.sessionToken";
const USER_KEY = "hquizlet.user";

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  google_cancelled: "Bạn đã hủy đăng nhập bằng Google.",
  google_not_configured: "Đăng nhập bằng Google chưa được cấu hình trên máy chủ (thiếu GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).",
  google_state_invalid: "Phiên đăng nhập Google đã hết hạn. Vui lòng thử lại.",
  google_email_unverified: "Tài khoản Google của bạn chưa xác minh email.",
  account_disabled: "Tài khoản này đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.",
  google_start_failed: "Không thể khởi tạo đăng nhập Google. Vui lòng thử lại.",
  google_failed: "Đăng nhập bằng Google thất bại. Vui lòng thử lại.",
};

export type Permissions = { platformRoles: string[]; legacyRole: string; actions: string[] };

type AuthContextValue = {
  user: User | null;
  token: string;
  loading: boolean;
  oauthPending: boolean;
  error: string;
  clearError: () => void;
  /** Effective platform-scope permissions from GET /v1/me/permissions. */
  permissions: Permissions | null;
  permissionsLoading: boolean;
  refreshPermissions: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string,
    accountType?: "teacher" | "student",
    verificationCode?: string,
  ) => Promise<boolean>;
  updateUser: (next: User) => void;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(() => {
    try { return JSON.parse(localStorage.getItem(USER_KEY) ?? "null"); }
    catch { return null; }
  });
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) ?? "");
  const [loading, setLoading] = useState(false);
  const [oauthPending, setOauthPending] = useState(
    () => typeof window !== "undefined" && window.location.pathname === "/auth/google/callback" && new URLSearchParams(window.location.search).has("code"),
  );
  const [error, setError] = useState("");
  const [permissions, setPermissions] = useState<Permissions | null>(null);
  const [permissionsLoading, setPermissionsLoading] = useState(!!token);
  const oauthHandledRef = useRef(false);

  const clearError = useCallback(() => setError(""), []);

  // UI-02: load effective permissions so the UI can hide controls. The server always
  // re-checks; hiding is cosmetic only.
  const refreshPermissions = useCallback(async () => {
    const current = localStorage.getItem(TOKEN_KEY) ?? "";
    if (!current) {
      setPermissions(null);
      return;
    }
    setPermissionsLoading(true);
    try {
      const res = await authApi.permissions(current);
      if (localStorage.getItem(TOKEN_KEY) !== current) return;
      setPermissions({ platformRoles: res.platformRoles ?? [], legacyRole: res.legacyRole ?? "user", actions: res.actions ?? [] });
    } catch {
      if (localStorage.getItem(TOKEN_KEY) === current) setPermissions(null);
    } finally {
      setPermissionsLoading(false);
    }
  }, []);

  const clearSession = useCallback(() => {
    queryClient.clear();
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken("");
    setUser(null);
    setPermissions(null);
  }, [queryClient]);

  const persistSession = useCallback((res: AuthResponse) => {
    queryClient.clear();
    setPermissions(null);
    localStorage.setItem(TOKEN_KEY, res.token);
    localStorage.setItem(USER_KEY, JSON.stringify({
      id: res.user.id,
      name: res.user.name,
      email: res.user.email,
      image: res.user.image,
      role: res.user.role,
    }));
    setToken(res.token);
    setUser(res.user);
  }, [queryClient]);

  const updateUser = useCallback((next: User) => {
    setUser(next);
    localStorage.setItem(USER_KEY, JSON.stringify({
      id: next.id,
      name: next.name,
      email: next.email,
      image: next.image,
      role: next.role,
    }));
  }, []);

  // Handle Google OAuth callback (?code=... or ?error=...)
  useEffect(() => {
    if (oauthHandledRef.current) return;
    if (window.location.pathname !== "/auth/google/callback") return;
    oauthHandledRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const oauthError = params.get("error");
    window.history.replaceState({}, "", "/");

    if (oauthError) {
      setOauthPending(false);
      setError(OAUTH_ERROR_MESSAGES[oauthError] ?? OAUTH_ERROR_MESSAGES.google_failed);
      return;
    }
    if (!code) {
      setOauthPending(false);
      return;
    }

    setOauthPending(true);
    setError("");
    authApi
      .exchangeGoogleCode(code)
      .then((res) => {
        persistSession(res);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Đăng nhập bằng Google thất bại.");
      })
      .finally(() => {
        setOauthPending(false);
      });
  }, [persistSession]);

  // Restore session on mount
  useEffect(() => {
    if (!token) return;
    authApi
      .me(token)
      .then((res) => {
        if (localStorage.getItem(TOKEN_KEY) !== token) return;
        if (res.authenticated) {
          updateUser(res.user);
        } else {
          clearSession();
        }
      })
      .catch(() => { if (localStorage.getItem(TOKEN_KEY) === token) clearSession(); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const login = useCallback(async (email: string, password: string) => {
    setLoading(true);
    setError("");
    try {
      persistSession(await authApi.login(email, password));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đăng nhập thất bại.");
    } finally {
      setLoading(false);
    }
  }, [persistSession]);

  const register = useCallback(async (
    name: string,
    email: string,
    password: string,
    accountType: "teacher" | "student" = "student",
    verificationCode = "",
  ): Promise<boolean> => {
    setLoading(true);
    setError("");
    try {
      persistSession(await authApi.register(name, email, password, accountType, verificationCode));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đăng ký thất bại.");
      return false;
    } finally {
      setLoading(false);
    }
  }, [persistSession]);

  // Refresh permissions whenever the session token changes.
  useEffect(() => {
    if (token) void refreshPermissions();
    else setPermissions(null);
  }, [token, refreshPermissions]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout(token);
    } catch {
      // best-effort
    } finally {
      clearSession();
    }
  }, [token, clearSession]);

  return (
    <AuthContext.Provider value={{
      user,
      token,
      loading,
      oauthPending,
      error,
      clearError,
      permissions,
      permissionsLoading,
      refreshPermissions,
      login,
      register,
      updateUser,
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

// Re-export apiFetch cho các file cũ còn dùng trực tiếp (sẽ migrate dần)
export { apiFetch };
