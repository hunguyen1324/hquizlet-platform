// apps/web/src/features/live/LiveLeaderboard.tsx
// Realtime/final leaderboard component styled for the dark cosmic Live stage.

import React from "react";
import type { LeaderboardEntry } from "./liveApi";

interface LiveLeaderboardProps {
  entries: LeaderboardEntry[];
  highlightParticipantId?: string;
  title?: string;
}

export function LiveLeaderboard({ entries, highlightParticipantId, title }: LiveLeaderboardProps) {
  if (!entries || entries.length === 0) {
    return null;
  }

  return (
    <section className="live-leaderboard" aria-label={title ?? "Bảng xếp hạng"}>
      <h3 className="live-leaderboard-title">{title ?? "Bảng xếp hạng"}</h3>
      <div className="live-leaderboard-scroll">
        <table className="live-leaderboard-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Người chơi</th>
              <th className="is-num">Điểm</th>
              <th className="is-num">Đúng</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const isMe = Boolean(highlightParticipantId && entry.participantId === highlightParticipantId);
              return (
                <tr key={entry.participantId} className={isMe ? "is-me" : undefined}>
                  <td className="live-lb-rank">
                    {entry.rank <= 3 ? (
                      <span className="live-lb-medal" aria-label={`Hạng ${entry.rank}`}>
                        {entry.rank === 1 ? "🥇" : entry.rank === 2 ? "🥈" : "🥉"}
                      </span>
                    ) : (
                      entry.rank
                    )}
                  </td>
                  <td className="live-lb-name">
                    {entry.displayName}
                    {isMe && <span className="live-lb-me-badge">Bạn</span>}
                  </td>
                  <td className="is-num live-lb-score">{entry.totalScore.toLocaleString()}</td>
                  <td className="is-num">{entry.correctCount}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
