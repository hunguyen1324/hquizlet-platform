// apps/web/src/features/live/JoinLiveSession.tsx
// Quizizz-inspired dark-violet player join flow with QR quick-share & direct code entry.

import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { buildLiveJoinUrl, formatJoinDisplayHost } from "./HostLobby";

const DISPLAY_NAME_KEY = "hq.live.displayName";
const JOIN_CODE_LENGTH = 6;

interface JoinLiveSessionProps {
  initialCode?: string;
  onJoin: (code: string, displayName: string) => void;
  error?: string | null;
  loading: boolean;
}

export function sanitizeJoinCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, JOIN_CODE_LENGTH);
}

function rememberDisplayName(name: string) {
  try {
    window.localStorage.setItem(DISPLAY_NAME_KEY, name);
  } catch {
    // Private mode / storage disabled: remembering the name is a nicety only.
  }
}

function recalledDisplayName(): string {
  try {
    return window.localStorage.getItem(DISPLAY_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

/**
 * Turns a raw join failure into something a student can act on.
 * The gateway/quiz error message is technical, so the copy says what to try next.
 */
export function describeJoinError(input: unknown): string {
  const status = (input as { status?: number } | null)?.status;
  const code = String((input as { code?: string } | null)?.code ?? "").toUpperCase();
  const raw = input instanceof Error ? input.message : typeof input === "string" ? input : "";
  const haystack = `${code} ${raw}`.toUpperCase();

  if (status === 429 || haystack.includes("RATE_LIMITED")) {
    return "Bạn thử vào phòng quá nhanh. Chờ vài giây rồi bấm “Vào phòng” lại nhé.";
  }
  if (haystack.includes("LIVE_SESSION_NOT_FOUND") || status === 404) {
    return "Không tìm thấy phòng với mã này. Kiểm tra lại 6 ký tự trên bảng của giáo viên.";
  }
  if (haystack.includes("LIVE_SESSION_ENDED") || status === 410) {
    return "Phòng này đã kết thúc. Xin giáo viên mã của buổi mới.";
  }
  if (haystack.includes("LIVE_INVALID_STATE") || status === 409) {
    return "Buổi học đã bắt đầu nên không vào được nữa. Đề nghị giáo viên mở lại phòng chờ.";
  }
  if (haystack.includes("DISPLAY_NAME_TAKEN")) {
    return "Tên này đã có người dùng trong phòng. Chọn thêm một chữ để phân biệt nhé.";
  }
  if (haystack.includes("VALIDATION_ERROR") || status === 422) {
    return "Mã phòng hoặc tên chưa hợp lệ. Mã gồm 6 ký tự, tên từ 1 đến 40 ký tự.";
  }
  if (status !== undefined && status >= 500) {
    return "Máy chủ đang bận. Thử lại sau ít giây.";
  }
  if (raw) {
    return raw;
  }
  return "Không vào được phòng. Kiểm tra kết nối mạng rồi thử lại.";
}

export function JoinLiveSession({ initialCode, onJoin, error, loading }: JoinLiveSessionProps) {
  const [code, setCode] = useState(sanitizeJoinCode(initialCode ?? ""));
  const [displayName, setDisplayName] = useState(recalledDisplayName);
  const [copied, setCopied] = useState(false);

  const codeComplete = code.length === JOIN_CODE_LENGTH;
  const nameValid = displayName.trim().length > 0;
  const canSubmit = codeComplete && nameValid && !loading;

  const shareUrl = buildLiveJoinUrl(codeComplete ? code : undefined);
  const displayHost = formatJoinDisplayHost();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    const name = displayName.trim();
    rememberDisplayName(name);
    onJoin(code, name);
  }

  function handleCopyShare() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  }

  return (
    <section className="live-join" aria-labelledby="live-join-title">
      <div className="live-join-header-bar">
        <div>
          <p className="live-join-eyebrow">Người tham gia · Vào phòng thi</p>
          <h2 id="live-join-title" className="live-join-title">Nhập mã để tham gia phòng Live</h2>
        </div>
        <button
          type="button"
          className="live-share-btn"
          onClick={handleCopyShare}
          title="Sao chép liên kết vào phòng"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="18" cy="5" r="3" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="19" r="3" />
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
          </svg>
          <span>{copied ? "Đã sao chép!" : "Chia sẻ"}</span>
        </button>
      </div>

      {error && (
        <div className="live-join-error" role="alert">
          <span aria-hidden>⚠️</span>
          <p>{error}</p>
        </div>
      )}

      <div className="live-join-layout">
        <form className="live-join-form" onSubmit={handleSubmit} noValidate>
          <div className="live-join-grid">
            <div className="live-join-field">
              <label htmlFor="live-join-code" className="live-join-label">
                1. Nhập mã trò chơi (Mã phòng)
              </label>
              <input
                id="live-join-code"
                type="text"
                inputMode="text"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                maxLength={JOIN_CODE_LENGTH}
                value={code}
                onChange={(e) => setCode(sanitizeJoinCode(e.target.value))}
                placeholder="ABC123"
                className="live-join-code-input"
                aria-invalid={Boolean(error) || undefined}
                aria-describedby="live-join-code-hint"
                autoFocus
              />
              <p id="live-join-code-hint" className="live-join-hint">
                Mã gồm 6 chữ cái hoặc số, không phân biệt hoa thường.
              </p>
            </div>

            <div className="live-join-field">
              <label htmlFor="live-join-name" className="live-join-label">
                2. Tên của bạn
              </label>
              <input
                id="live-join-name"
                type="text"
                autoComplete="nickname"
                enterKeyHint="go"
                maxLength={40}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ví dụ: Minh Anh"
                className="live-join-name-input"
              />
              <p className="live-join-hint">
                Tên này hiện trên bảng điểm của lớp, tối đa 40 ký tự.
              </p>
            </div>
          </div>

          <div className="live-join-submit-wrap">
            <button type="submit" className="live-join-submit" disabled={!canSubmit}>
              {loading ? "Đang vào phòng…" : "BẮT ĐẦU · VÀO PHÒNG"}
            </button>
          </div>
        </form>

        <aside className="live-join-qr-card" aria-label="Mã QR tham gia phòng thi">
          <p className="live-join-qr-title">Quét mã QR để tham gia</p>
          <div className="live-qr-frame live-qr-frame--static">
            <QRCodeSVG
              value={shareUrl}
              size={140}
              marginSize={3}
              title={codeComplete ? `Mã QR vào phòng ${code}` : "Mã QR mở trang vào phòng Live Quiz"}
            />
          </div>
          <p className="live-join-qr-caption">
            {codeComplete
              ? `Quét để điền sẵn mã ${code}`
              : `Mở nhanh ${displayHost} trên điện thoại`}
          </p>
        </aside>
      </div>
    </section>
  );
}
