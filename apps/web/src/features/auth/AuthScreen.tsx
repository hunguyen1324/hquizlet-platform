// AuthScreen — Google OAuth + Email/Password Login + 2-Step Email OTP Registration

import React, { useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
import { authApi, ApiError } from "../../lib/api";
import type { AuthMode, HealthStatus } from "../../types";
import { WorkspaceIcon } from "../../components/ui/WorkspaceUI";
import "./auth.css";

type Props = {
  healthStatus: HealthStatus;
  liveCount: number;
  serviceCount: number;
};

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
      <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
      <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError("");
    clearError();

    if (mode === "login") {
      await login(email.trim(), password);
      return;
    }

    // Registration flow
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

  if (oauthPending) {
    return (
      <main className="auth-page" style={{ gridTemplateColumns: "1fr", maxWidth: 480 }}>
        <section className="auth-card-panel" style={{ textAlign: "center", padding: "40px 28px" }}>
          <div className="auth-brand" style={{ justifyContent: "center" }}>
            <span className="auth-brand-mark">
              <img src={`${import.meta.env.BASE_URL}logo.svg`} width="24" height="24" alt="" />
            </span>
            HQuizlet
          </div>
          <h2>Đang hoàn tất đăng nhập Google…</h2>
          <p className="auth-status-note">Vui lòng đợi trong giây lát.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <section className="auth-showcase">
        <div className="auth-brand">
          <span className="auth-brand-mark">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} width="24" height="24" alt="" />
          </span>
          HQuizlet Platform
        </div>

        <h1>
          Học thông minh hơn.
          <br />
          Ghi nhớ bền lâu hơn.
        </h1>

        <p className="auth-showcase-sub">
          Tổ chức bộ Flashcard, luyện đề Quiz chuẩn xác, học ngữ pháp và tham gia lớp học tương tác — tất cả trong một không gian gọn gàng.
        </p>

        <div className="auth-feature-grid">
          <div className="auth-feature-item">
            <span className="auth-feature-ico"><WorkspaceIcon name="book" size={18} /></span>
            <div>
              <strong>Thư viện & Thư mục</strong>
              <span>Phân loại Flashcard, Quiz, Ngữ pháp khoa học.</span>
            </div>
          </div>
          <div className="auth-feature-item">
            <span className="auth-feature-ico"><WorkspaceIcon name="sparkles" size={18} /></span>
            <div>
              <strong>Ôn tập thông minh</strong>
              <span>Tự động gom câu sai và thẻ đến hạn ôn lại.</span>
            </div>
          </div>
          <div className="auth-feature-item">
            <span className="auth-feature-ico"><WorkspaceIcon name="check" size={18} /></span>
            <div>
              <strong>Lớp học & Live Quiz</strong>
              <span>Giao bài, chấm điểm và tổ chức trò chơi trực tiếp.</span>
            </div>
          </div>
          <div className="auth-feature-item">
            <span className="auth-feature-ico"><WorkspaceIcon name="arrow" size={18} /></span>
            <div>
              <strong>Học qua Truyện & Video</strong>
              <span>Tra từ trực tiếp ngữ cảnh thực tế ngay khi xem.</span>
            </div>
          </div>
        </div>
      </section>

      <section className="auth-card-panel">
        <div className="auth-tabs" role="tablist" aria-label="Chế độ xác thực">
          <button
            role="tab"
            aria-selected={mode === "login"}
            className={mode === "login" ? "auth-tab active" : "auth-tab"}
            onClick={() => switchMode("login")}
            type="button"
          >
            Đăng nhập
          </button>
          <button
            role="tab"
            aria-selected={mode === "register"}
            className={mode === "register" ? "auth-tab active" : "auth-tab"}
            onClick={() => switchMode("register")}
            type="button"
          >
            Đăng ký
          </button>
        </div>

        {(mode === "login" || registerStep === "details") && (
          <>
            <button
              type="button"
              className="auth-google-btn"
              onClick={handleGoogleLogin}
              disabled={loading || sendingCode}
            >
              <GoogleLogo />
              <span>{mode === "login" ? "Đăng nhập bằng Google" : "Đăng ký nhanh bằng Google"}</span>
            </button>

            <div className="auth-divider">hoặc dùng email</div>
          </>
        )}

        <form className="stack" onSubmit={handleSubmit}>
          {mode === "register" && registerStep === "verify" ? (
            <>
              <div className="auth-otp-box">
                <strong>Xác thực email của bạn</strong>
                <p>
                  Nhập mã gồm 6 chữ số đã gửi tới <strong>{email}</strong> để hoàn tất tạo tài khoản.
                </p>
              </div>

              <label>
                Mã xác thực (6 chữ số)
                <input
                  className="auth-otp-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  autoFocus
                  required
                />
              </label>

              <div className="auth-otp-actions">
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => { setRegisterStep("details"); setLocalError(""); clearError(); }}
                >
                  ← Sửa thông tin
                </button>
                <button
                  type="button"
                  className="auth-link-btn"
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
                <p className="message" role="status">{localNotice}</p>
              )}
              {activeError && <p className="message message--error" role="alert">{activeError}</p>}

              <button className="primary-button" disabled={loading || verificationCode.length !== 6} type="submit">
                {loading ? "Đang xác thực..." : "Xác nhận & Tạo tài khoản"}
              </button>
            </>
          ) : (
            <>
              {mode === "register" && (
                <>
                  <label>
                    Họ và tên
                    <input
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Nguyễn Văn A"
                      required
                    />
                  </label>

                  <div>
                    <span style={{ display: "block", fontWeight: 800, fontSize: "0.9rem", marginBottom: 8 }}>
                      Bạn là
                    </span>
                    <div className="auth-role-grid" role="radiogroup" aria-label="Loại tài khoản">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={accountType === "student"}
                        className={`auth-role-card${accountType === "student" ? " active" : ""}`}
                        onClick={() => setAccountType("student")}
                      >
                        <strong>Học viên</strong>
                        <span>Học thẻ, làm Quiz & vào lớp</span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={accountType === "teacher"}
                        className={`auth-role-card${accountType === "teacher" ? " active" : ""}`}
                        onClick={() => setAccountType("teacher")}
                      >
                        <strong>Giáo viên</strong>
                        <span>Tạo lớp, giao bài & Live Quiz</span>
                      </button>
                    </div>
                  </div>
                </>
              )}

              <label>
                Email
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ban@example.com"
                  required
                />
              </label>

              <label>
                Mật khẩu
                <input
                  type="password"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "Tối thiểu 6 ký tự" : "••••••••"}
                  minLength={mode === "register" ? 6 : undefined}
                  required
                />
              </label>

              {activeError && <p className="message message--error" role="alert">{activeError}</p>}

              <button className="primary-button" disabled={loading || sendingCode} type="submit">
                {sendingCode
                  ? "Đang gửi mã xác thực..."
                  : loading
                    ? "Đang xử lý..."
                    : mode === "login"
                      ? "Đăng nhập"
                      : providers.emailVerificationRequired
                        ? "Tiếp tục & Gửi mã về email"
                        : "Tạo tài khoản"}
              </button>
            </>
          )}
        </form>

        {healthStatus === "offline" && (
          <p className="auth-status-note">Máy chủ xác thực đang khởi động hoặc ngoại tuyến.</p>
        )}
      </section>
    </main>
  );
}
