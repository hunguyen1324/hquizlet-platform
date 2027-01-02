// apps/web/src/features/live/HostLobby.tsx
// Quizizz-inspired dark-violet Host Lobby with Join URL, spaced Game Code, QR Code & Start CTA.

import React, { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import type { LiveParticipant } from "./liveApi";

interface HostLobbyProps {
  joinCode: string;
  sessionId: number;
  participants: LiveParticipant[];
  onStart: () => void;
  onRefreshParticipants: () => void;
  loading: boolean;
}

export function buildLiveJoinUrl(joinCode?: string): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://hquizlet.app";
  const url = new URL("/live-quiz", origin);
  const clean = (joinCode ?? "").trim().toUpperCase();
  if (clean) url.searchParams.set("code", clean);
  return url.href;
}

export function formatJoinDisplayHost(): string {
  if (typeof window !== "undefined" && window.location?.host) {
    return `${window.location.host}/live-quiz`;
  }
  return "hquizlet.app/live-quiz";
}

function CopyIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

export function HostLobby({
  joinCode,
  sessionId,
  participants,
  onStart,
  onRefreshParticipants,
  loading,
}: HostLobbyProps) {
  const [copiedField, setCopiedField] = useState<"url" | "code" | "share" | null>(null);
  const [qrExpanded, setQrExpanded] = useState(false);

  const joinUrl = buildLiveJoinUrl(joinCode);
  const displayHost = formatJoinDisplayHost();
  const spacedCode = joinCode.split("").join(" ");

  // Auto-refresh participants every 3s
  useEffect(() => {
    const id = setInterval(onRefreshParticipants, 3000);
    return () => clearInterval(id);
  }, [onRefreshParticipants]);

  // Escape closes expanded QR modal
  useEffect(() => {
    if (!qrExpanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setQrExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [qrExpanded]);

  function copyValue(text: string, field: "url" | "code" | "share") {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedField(field);
      window.setTimeout(() => setCopiedField((cur) => (cur === field ? null : cur)), 2000);
    }).catch(() => {});
  }

  async function handleShare() {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Tham gia phòng thi Live (${joinCode})`,
          text: `Nhập mã ${joinCode} hoặc mở liên kết để vào phòng thi trực tiếp:`,
          url: joinUrl,
        });
        return;
      } catch {
        // User cancelled or share failed; fall through to clipboard copy.
      }
    }
    copyValue(joinUrl, "share");
  }

  return (
    <div className="host-lobby live-lobby-stage">
      {/* ── Top Join Instruction Card (Quizizz style + QR) ── */}
      <section className="live-guide-card" aria-labelledby="live-guide-heading">
        <div className="live-guide-header">
          <div>
            <p className="live-host-studio-eyebrow">Phòng chờ chiếu bảng · Người tổ chức (Host)</p>
            <h1 id="live-guide-heading" className="live-guide-title">Hướng dẫn tham gia</h1>
          </div>
          <button
            type="button"
            className="live-share-btn"
            onClick={() => void handleShare()}
            aria-label="Chia sẻ liên kết phòng thi"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
            </svg>
            <span>{copiedField === "share" ? "Đã sao chép!" : "Chia sẻ"}</span>
          </button>
        </div>

        <div className="live-guide-body">
          <div className="live-guide-steps">
            <div className="live-guide-step">
              <p className="live-guide-step-label">1. Sử dụng bất kỳ thiết bị nào để mở</p>
              <div className="live-guide-box">
                <span className="live-guide-url" title={joinUrl}>{displayHost}</span>
                <button
                  type="button"
                  className="live-copy-btn"
                  onClick={() => copyValue(joinUrl, "url")}
                  title="Sao chép liên kết tham gia"
                  aria-label="Sao chép liên kết tham gia"
                >
                  {copiedField === "url" ? <CheckIcon /> : <CopyIcon />}
                </button>
              </div>
            </div>

            <div className="live-guide-step">
              <p className="live-guide-step-label">2. Nhập mã trò chơi</p>
              <div className="live-guide-box">
                <span className="live-guide-code" aria-label={`Mã trò chơi ${joinCode}`}>
                  {spacedCode}
                </span>
                <button
                  type="button"
                  className="live-copy-btn"
                  onClick={() => copyValue(joinCode, "code")}
                  title="Sao chép mã trò chơi"
                  aria-label="Sao chép mã trò chơi"
                >
                  {copiedField === "code" ? <CheckIcon /> : <CopyIcon />}
                </button>
              </div>
            </div>
          </div>

          <div className="live-guide-qr">
            <p className="live-guide-step-label">3. Hoặc quét mã QR</p>
            <button
              type="button"
              className="live-qr-frame"
              onClick={() => setQrExpanded(true)}
              title="Nhấn để phóng to mã QR"
              aria-label="Phóng to mã QR tham gia phòng thi"
            >
              <QRCodeSVG
                value={joinUrl}
                size={132}
                marginSize={3}
                title={`Mã QR tham gia phòng ${joinCode}`}
              />
              <span className="live-qr-zoom-hint">Phóng to QR</span>
            </button>
          </div>
        </div>
      </section>

      {/* ── Big 3D Start Button ── */}
      <div className="live-start-wrap">
        <button
          type="button"
          className="live-start-cta"
          disabled={loading || participants.length === 0}
          onClick={onStart}
        >
          {loading ? "ĐANG BẮT ĐẦU…" : "BẮT ĐẦU"}
        </button>
        <p className="live-start-sub">
          {participants.length === 0
            ? `Phòng #${sessionId} · Cần ít nhất 1 người chơi tham gia để bắt đầu`
            : `Phòng #${sessionId} · Đã sẵn sàng với ${participants.length} người chơi`}
        </p>
      </div>

      {/* ── Players Stage ── */}
      <section className="live-players-section" aria-label="Danh sách người chơi">
        <div className="live-players-header">
          <h2>Người chơi ({participants.length})</h2>
          <button
            type="button"
            className="live-refresh-btn"
            onClick={onRefreshParticipants}
          >
            Làm mới
          </button>
        </div>

        {participants.length === 0 ? (
          <div className="live-players-empty">
            <span className="live-waiting-dot" aria-hidden="true" />
            <span>Đang chờ học viên quét mã QR hoặc nhập mã trò chơi…</span>
          </div>
        ) : (
          <ul className="live-players-grid">
            {participants.map((p) => {
              const initials = p.displayName.trim().slice(0, 2).toUpperCase() || "?";
              return (
                <li key={p.id} className="live-player-chip">
                  <span className="live-player-avatar" aria-hidden="true">{initials}</span>
                  <span className="live-player-name">{p.displayName}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ── Expanded QR Modal for Classroom Projectors ── */}
      {qrExpanded && (
        <div
          className="live-qr-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Mã QR phóng to"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setQrExpanded(false); }}
        >
          <div className="live-qr-modal">
            <button
              type="button"
              className="live-qr-modal-close"
              onClick={() => setQrExpanded(false)}
              aria-label="Đóng mã QR"
            >
              ×
            </button>
            <p className="live-qr-modal-label">Quét mã để vào phòng ngay</p>
            <div className="live-qr-modal-box">
              <QRCodeSVG
                value={joinUrl}
                size={280}
                marginSize={4}
                title={`Mã QR phóng to cho phòng ${joinCode}`}
              />
            </div>
            <div className="live-qr-modal-code">{spacedCode}</div>
            <p className="live-qr-modal-url">{displayHost}</p>
          </div>
        </div>
      )}
    </div>
  );
}
