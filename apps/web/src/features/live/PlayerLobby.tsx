// apps/web/src/features/live/PlayerLobby.tsx
// Waiting lobby for joined participants before the Host starts the Live session.

import React from "react";

interface PlayerLobbyProps {
  displayName: string;
  sessionId: number;
  joinCode?: string;
}

export function PlayerLobby({ displayName, sessionId, joinCode }: PlayerLobbyProps) {
  return (
    <div className="player-lobby live-player-lobby">
      <div className="live-player-lobby-card">
        <span className="live-role-pill live-role-pill--player">Màn hình Người tham gia · Phòng chờ</span>

        <div className="live-player-lobby-badge" aria-hidden="true">
          {displayName.trim().slice(0, 2).toUpperCase() || "?"}
        </div>

        <h1>Đã vào phòng chờ!</h1>
        <p className="live-player-lobby-greeting">
          Xin chào, <strong>{displayName}</strong>! Người tổ chức sẽ bắt đầu trò chơi ngay.
        </p>

        <div className="live-player-lobby-status">
          <span className="live-waiting-dot" aria-hidden="true" />
          <span>
            {joinCode ? `Mã phòng ${joinCode}` : `Phòng #${sessionId}`} — Đang chờ Host bấm Bắt đầu…
          </span>
        </div>

        <p className="live-player-lobby-tip">
          Giữ nguyên màn hình này — câu hỏi và 4 ô đáp án A/B/C/D sẽ tự động hiện lên khi phiên bắt đầu.
        </p>
      </div>
    </div>
  );
}
