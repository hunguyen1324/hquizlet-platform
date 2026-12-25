import { QRCodeSVG } from "qrcode.react";

export function ClassInviteQr({
  inviteCode,
  variant = "collapsible",
}: {
  inviteCode: string;
  variant?: "collapsible" | "card";
}) {
  if (!inviteCode) return null;

  const joinUrl = new URL("/classes/join", window.location.origin);
  joinUrl.searchParams.set("code", inviteCode);

  if (variant === "card") {
    return (
      <div className="class-invite-qr-card">
        <QRCodeSVG
          value={joinUrl.href}
          size={168}
          marginSize={4}
          title="Mã QR để tham gia lớp học"
        />
        <a href={joinUrl.href} target="_blank" rel="noreferrer">
          Mở liên kết tham gia →
        </a>
      </div>
    );
  }

  return (
    <details className="class-invite-qr">
      <summary>Hiện mã QR</summary>
      <div className="class-invite-qr-body">
        <QRCodeSVG
          value={joinUrl.href}
          size={168}
          marginSize={4}
          title="Mã QR để tham gia lớp học"
        />
        <a href={joinUrl.href} target="_blank" rel="noreferrer">
          Mở liên kết tham gia →
        </a>
      </div>
    </details>
  );
}
