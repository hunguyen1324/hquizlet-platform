// AuthScreen — Penpot Page 01 (CodePen YzyaRPN Soft UI Sliding Card)
// Supports Google OAuth, Email/Password Login, and 2-Step 6-Digit Email OTP Registration.

import React, { useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { authApi, ApiError } from "../../lib/api";
import type { AuthMode, HealthStatus } from "../../types";
import "./auth.css";

type Props = {
  healthStatus: HealthStatus;
  liveCount: number;
  serviceCount: number;
};

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
      <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
      <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

function OtpSixBoxes({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  function handleChange(idx: number, raw: string) {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      const arr = [...digits];
      arr[idx] = "";
      onChange(arr.join(""));
      return;
    }
    if (clean.length > 1) {
      const pasted = (value.slice(0, idx) + clean).replace(/\D/g, "").slice(0, 6);
      onChange(pasted);
      const nextIdx = Math.min(5, pasted.length);
      inputsRef.current[nextIdx]?.focus();
      return;
    }
    const arr = [...digits];
    arr[idx] = clean;
    const joined = arr.join("");
    onChange(joined);
    if (idx < 5) inputsRef.current[idx + 1]?.focus();
  }

  function handleKeyDown(idx: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[idx] && idx > 0) {
      e.preventDefault();
      const arr = [...digits];
      arr[idx - 1] = "";
      onChange(arr.join(""));
      inputsRef.current[idx - 1]?.focus();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      inputsRef.current[idx - 1]?.focus();
    } else if (e.key === "ArrowRight" && idx < 5) {
      inputsRef.current[idx + 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!text) return;
    e.preventDefault();
    onChange(text);
    inputsRef.current[Math.min(5, text.length)]?.focus();
  }

  return (
    <div className="neu-otp-grid" role="group" aria-label="Mã xác thực 6 chữ số">
      {digits.map((d, idx) => (
        <input
          key={idx}
          ref={(el) => { inputsRef.current[idx] = el; }}
          className={`neu-otp-cell${d ? " is-filled" : ""}`}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? "one-time-code" : "off"}
          maxLength={6}
          aria-label={`Chữ số thứ ${idx + 1}`}
          value={d}
          disabled={disabled}
          autoFocus={idx === 0}
          onChange={(e) => handleChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
        />
      ))}
    </div>
  );
}

export function AuthScreen({ healthStatus }: Props) {
  const { login, register, loading, oauthPending, error, clearError } = useAuth();
  const [mode, setMode] = useState<AuthMode>("login");
  const [registerStep, setRegisterStep] = useState<"details" | "verify">("details");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accountType, setAccountType] = useState<"teacher" | "student">("student");
  const [verificationCode, setVerificationCode] = useState("");

  const [providers, setProviders] = useState<{ google: boolean; emailVerificationRequired: boolean }>({
    google: true,
    emailVerificationRequired: true,
  });
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [localError, setLocalError] = useState("");
  const [localNotice, setLocalNotice] = useState("");

  useEffect(() => {
    authApi
      .providers()
      .then((res) => setProviders(res))
      .catch(() => {
        // Keep safe defaults if gateway is still warming up
      });
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  function switchMode(next: AuthMode) {
    setMode(next);
    setRegisterStep("details");
    setLocalError("");
    setLocalNotice("");
    clearError();
  }

  function handleGoogleLogin() {
    setLocalError("");
    clearError();
    if (!providers.google) {
      setLocalError("Đăng nhập Google chưa được cấu hình trên máy chủ. Hãy thêm GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET vào file .env.");
      return;
    }
    window.location.assign(authApi.googleStartUrl(accountType));
  }

  async function requestVerificationCode(): Promise<boolean> {
    setSendingCode(true);
    setLocalError("");
    setLocalNotice("");
    clearError();
    try {
      const res = await authApi.sendRegisterCode(email.trim(), name.trim());
      setCooldown(res.cooldownSeconds || 60);
      setLocalNotice(`Đã gửi mã xác thực 6 chữ số tới ${email.trim()}. Kiểm tra hộp thư đến hoặc mục Spam.`);
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const match = err.message.match(/(\d+)/);
        if (match) setCooldown(Number(match[1]));
      }
      setLocalError(err instanceof Error ? err.message : "Không thể gửi mã xác thực.");
      return false;
    } finally {
      setSendingCode(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError("");
    clearError();
    await login(email.trim(), password);
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError("");
    clearError();

    if (name.trim().length === 0) {
      setLocalError("Vui lòng nhập họ và tên.");
      return;
    }
    if (password.length < 6) {
      setLocalError("Mật khẩu cần ít nhất 6 ký tự.");
      return;
    }

    if (providers.emailVerificationRequired && registerStep === "details") {
      const sent = await requestVerificationCode();
      if (sent) {
        setVerificationCode("");
        setRegisterStep("verify");
      }
      return;
    }

    if (providers.emailVerificationRequired && verificationCode.trim().length !== 6) {
      setLocalError("Vui lòng nhập đủ 6 chữ số từ email xác thực.");
      return;
    }

    await register(name.trim(), email.trim(), password, accountType, verificationCode.trim());
  }

  const activeError = localError || error;
  const isRegister = mode === "register";

  if (oauthPending) {
    return (
      <main className="neu-auth-viewport">
        <div className="neu-bg-orb neu-bg-orb--tl" aria-hidden="true" />
        <div className="neu-bg-orb neu-bg-orb--br" aria-hidden="true" />
        <section className="neu-auth-pending">
          <div className="neu-brand-mark" aria-hidden="true">H</div>
          <h2>Đang hoàn tất đăng nhập Google…</h2>
          <p>Vui lòng đợi trong giây lát.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="neu-auth-viewport">
      <div className="neu-bg-orb neu-bg-orb--tl" aria-hidden="true" />
      <div className="neu-bg-orb neu-bg-orb--br" aria-hidden="true" />

      {/* Top brand bar matching Penpot 01a/01b/01c */}
      <header className="neu-auth-topbar">
        <div className="neu-brand">
          <span className="neu-brand-mark" aria-hidden="true">H</span>
          <span className="neu-brand-name">HQuizlet</span>
        </div>
        {healthStatus === "offline" && (
          <span className="neu-status-pill neu-status-pill--warn" role="status">
            Máy chủ đang khởi động…
          </span>
        )}
      </header>

      {/* Mobile-only single-form segmented switcher (per docs/design/penpot/role-flows.md) */}
      <div className="neu-mobile-tabs" role="tablist" aria-label="Chế độ xác thực">
        <button
          type="button"
          role="tab"
          aria-selected={!isRegister}
          className={`neu-mobile-tab${!isRegister ? " is-active" : ""}`}
          onClick={() => switchMode("login")}
        >
          Đăng nhập
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isRegister}
          className={`neu-mobile-tab${isRegister ? " is-active" : ""}`}
          onClick={() => switchMode("register")}
        >
          Đăng ký
        </button>
      </div>

      {/* Decorative editorial learner illustrations on wide screens (>= 1280px, 0 bytes downloaded on narrow screens) */}
      <picture className="neu-auth-art neu-auth-art--left" aria-hidden="true">
        <source media="(min-width: 1280px)" srcSet={`${import.meta.env.BASE_URL}illustrations/auth-learners-left.svg`} />
        <img
          src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
          alt=""
          width="300"
          height="240"
          loading="lazy"
          decoding="async"
        />
      </picture>
      <picture className="neu-auth-art neu-auth-art--right" aria-hidden="true">
        <source media="(min-width: 1280px)" srcSet={`${import.meta.env.BASE_URL}illustrations/auth-learners-right.svg`} />
        <img
          src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
          alt=""
          width="300"
          height="240"
          loading="lazy"
          decoding="async"
        />
      </picture>

      {/* Main 1000x600 Floating Neumorphism Card (CodePen YzyaRPN) */}
      <section className={`neu-auth-card${isRegister ? " is-register" : ""}`} aria-label="Xác thực tài khoản HQuizlet">
        {/* LEFT PANEL (600px on desktop): Sign In Form */}
        <div className="neu-form-panel neu-form-panel--login" aria-hidden={isRegister}>
          <form className="neu-form" onSubmit={handleLoginSubmit}>
            <h1 className="neu-form-title">Đăng nhập HQuizlet</h1>

            <button
              type="button"
              className="neu-google-btn"
              onClick={handleGoogleLogin}
              disabled={loading || sendingCode}
            >
              <span className="neu-google-orb"><GoogleLogo /></span>
              <span>Tiếp tục với Google</span>
            </button>

            <div className="neu-divider"><span>hoặc dùng tài khoản email</span></div>

            <div className="neu-field-group">
              <label className="neu-sr-only" htmlFor="auth-login-email">Email</label>
              <div className="neu-input-wrap">
                <span className="neu-input-ico" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
                </span>
                <input
                  id="auth-login-email"
                  className="neu-input"
                  type="email"
                  autoComplete="email"
                  placeholder="Email của bạn"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required={!isRegister}
                />
              </div>

              <label className="neu-sr-only" htmlFor="auth-login-password">Mật khẩu</label>
              <div className="neu-input-wrap">
                <span className="neu-input-ico" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                </span>
                <input
                  id="auth-login-password"
                  className="neu-input"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Mật khẩu"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required={!isRegister}
                />
              </div>
            </div>

            {!isRegister && activeError && (
              <p className="neu-alert neu-alert--error" role="alert">{activeError}</p>
            )}

            <button className="neu-cta-btn" type="submit" disabled={loading || sendingCode}>
              {loading ? "ĐANG ĐĂNG NHẬP..." : "ĐĂNG NHẬP"}
            </button>

            <p className="neu-form-footnote">
              Bảo mật bằng Google OAuth2 &amp; Xác thực Email OTP
            </p>
          </form>
        </div>

        {/* RIGHT PANEL (600px on desktop): Sign Up Step 1 / Step 2 OTP */}
        <div className="neu-form-panel neu-form-panel--register" aria-hidden={!isRegister}>
          <form className="neu-form" onSubmit={handleRegisterSubmit}>
            {registerStep === "verify" ? (
              <>
                <span className="neu-step-badge">BƯỚC 2 / 2 · XÁC THỰC EMAIL</span>
                <h1 className="neu-form-title">Nhập mã OTP 6 số</h1>
                <p className="neu-otp-desc">
                  Mã xác thực đã được gửi tới <strong>{email}</strong>.
                </p>

                <OtpSixBoxes
                  value={verificationCode}
                  onChange={setVerificationCode}
                  disabled={loading}
                />

                <div className="neu-otp-actions">
                  <button
                    type="button"
                    className="neu-link-btn"
                    onClick={() => { setRegisterStep("details"); setLocalError(""); clearError(); }}
                  >
                    ← Sửa thông tin
                  </button>
                  <button
                    type="button"
                    className="neu-link-btn"
                    disabled={cooldown > 0 || sendingCode}
                    onClick={() => void requestVerificationCode()}
                  >
                    {sendingCode
                      ? "Đang gửi lại..."
                      : cooldown > 0
                        ? `Gửi lại mã (${cooldown}s)`
                        : "Gửi lại mã"}
                  </button>
                </div>

                {localNotice && !activeError && (
                  <p className="neu-alert neu-alert--info" role="status">{localNotice}</p>
                )}
                {activeError && (
                  <p className="neu-alert neu-alert--error" role="alert">{activeError}</p>
                )}

                <button
                  className="neu-cta-btn neu-cta-btn--wide"
                  type="submit"
                  disabled={loading || verificationCode.length !== 6}
                >
                  {loading ? "ĐANG XÁC THỰC..." : "XÁC NHẬN & TẠO TÀI KHOẢN"}
                </button>
              </>
            ) : (
              <>
                <h1 className="neu-form-title">Tạo tài khoản mới</h1>

                <button
                  type="button"
                  className="neu-google-btn neu-google-btn--compact"
                  onClick={handleGoogleLogin}
                  disabled={loading || sendingCode}
                >
                  <span className="neu-google-orb"><GoogleLogo /></span>
                  <span>Đăng ký nhanh bằng Google</span>
                </button>

                <div className="neu-divider"><span>hoặc điền thông tin để nhận mã xác thực</span></div>

                {/* Soft UI Segmented Role Selector */}
                <div className="neu-segmented" role="radiogroup" aria-label="Loại tài khoản">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={accountType === "student"}
                    className={`neu-seg-btn${accountType === "student" ? " is-active" : ""}`}
                    onClick={() => setAccountType("student")}
                  >
                    Học viên
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={accountType === "teacher"}
                    className={`neu-seg-btn${accountType === "teacher" ? " is-active" : ""}`}
                    onClick={() => setAccountType("teacher")}
                  >
                    Giáo viên
                  </button>
                </div>

                <div className="neu-field-group neu-field-group--compact">
                  <label className="neu-sr-only" htmlFor="auth-reg-name">Họ và tên</label>
                  <div className="neu-input-wrap">
                    <span className="neu-input-ico" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" /></svg>
                    </span>
                    <input
                      id="auth-reg-name"
                      className="neu-input"
                      type="text"
                      autoComplete="name"
                      placeholder="Họ và tên hiển thị"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required={isRegister}
                    />
                  </div>

                  <label className="neu-sr-only" htmlFor="auth-reg-email">Địa chỉ Email</label>
                  <div className="neu-input-wrap">
                    <span className="neu-input-ico" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
                    </span>
                    <input
                      id="auth-reg-email"
                      className="neu-input"
                      type="email"
                      autoComplete="email"
                      placeholder="Địa chỉ Email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required={isRegister}
                    />
                  </div>

                  <label className="neu-sr-only" htmlFor="auth-reg-password">Mật khẩu</label>
                  <div className="neu-input-wrap">
                    <span className="neu-input-ico" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                    </span>
                    <input
                      id="auth-reg-password"
                      className="neu-input"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Mật khẩu (tối thiểu 6 ký tự)"
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required={isRegister}
                    />
                  </div>
                </div>

                {isRegister && activeError && (
                  <p className="neu-alert neu-alert--error" role="alert">{activeError}</p>
                )}

                <button className="neu-cta-btn neu-cta-btn--wide" type="submit" disabled={loading || sendingCode}>
                  {sendingCode
                    ? "ĐANG GỬI MÃ..."
                    : loading
                      ? "ĐANG XỬ LÝ..."
                      : providers.emailVerificationRequired
                        ? "GỬI MÃ XÁC THỰC →"
                        : "TẠO TÀI KHOẢN"}
                </button>
              </>
            )}
          </form>
        </div>

        {/* SLIDING SWITCH PANEL (400px on desktop, YzyaRPN signature decorative orbs) */}
        <aside className="neu-switch-panel" aria-label="Chuyển đổi đăng nhập và đăng ký">
          <div className="neu-switch-orb neu-switch-orb--bottom" aria-hidden="true" />
          <div className="neu-switch-orb neu-switch-orb--top" aria-hidden="true" />

          <div className={`neu-switch-copy${isRegister ? " is-hidden" : ""}`}>
            <h2>Xin chào bạn mới!</h2>
            <p>
              Tạo tài khoản miễn phí để học Flashcard thông minh, luyện đề JLPT và tham gia lớp học cùng bạn bè.
            </p>
            <button
              type="button"
              className="neu-cta-btn"
              onClick={() => switchMode("register")}
            >
              ĐĂNG KÝ
            </button>
          </div>

          <div className={`neu-switch-copy${!isRegister ? " is-hidden" : ""}`}>
            <h2>Chào mừng trở lại!</h2>
            <p>
              Đã có tài khoản HQuizlet? Đăng nhập ngay để tiếp tục chuỗi ngày học và bộ thẻ của bạn.
            </p>
            <button
              type="button"
              className="neu-cta-btn"
              onClick={() => switchMode("login")}
            >
              ĐĂNG NHẬP
            </button>
          </div>
        </aside>
      </section>
    </main>
  );
}
