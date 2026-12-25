// apps/web/src/features/live/PlayerLobby.tsx
// Quizizz-inspired waiting lobby for joined players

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
        <div className="live-player-lobby-badge" aria-hidden="true">
          {displayName.trim().slice(0, 2).toUpperCase() || "?"}
        </div>
        <h1>Đã vào phòng chờ!</h1>
        <p className="live-player-lobby-greeting">
          Xin chào, <strong>{displayName}</strong>! Giáo viên sẽ bắt đầu trò chơi ngay.
        </p>

        <div className="live-player-lobby-status">
          <span className="live-waiting-dot" aria-hidden="true" />
          <span>
            {joinCode ? `Mã phòng ${joinCode}` : `Phòng #${sessionId}`} — Đang chờ bắt đầu…
          </span>
        </div>
      </div>
    </div>
  );
}
