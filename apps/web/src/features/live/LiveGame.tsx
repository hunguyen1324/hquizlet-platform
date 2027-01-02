// apps/web/src/features/live/LiveGame.tsx
// Main Live Quiz orchestrator with clear separation between Host (Người tổ chức) and Participant (Người tham gia).

import React, { useCallback, useEffect, useState } from "react";
import { useCan } from "../auth/permissions";
import { useAuth } from "../auth/AuthContext";
import { liveApi } from "./liveApi";
import { LiveHome } from "./LiveHome";
import { JoinLiveSession, describeJoinError } from "./JoinLiveSession";
import { HostLobby } from "./HostLobby";
import { HostGame } from "./HostGame";
import { PlayerLobby } from "./PlayerLobby";
import { PlayerGame } from "./PlayerGame";
import { useLiveHostSession, useLivePlayerSession } from "./useLiveSession";
import { ViewerWatermark } from "../../components/learning/ViewerWatermark";
import "./live.css";

type Flow = "home" | "creating" | "host-lobby" | "host-game" | "player-lobby" | "player-game";
export type LiveRoleMode = "player" | "host";

export function resolveInitialRoleMode(opts: {
  initialJoinCode?: string;
  initialStudySetId?: number;
  classId?: number;
  modeParam?: string | null;
  canHost: boolean;
}): LiveRoleMode {
  if (opts.initialJoinCode) return "player";
  if (opts.modeParam === "player") return "player";
  if (opts.modeParam === "host" || opts.initialStudySetId || opts.classId) return "host";
  return opts.canHost ? "host" : "player";
}

interface LiveRoleHubProps {
  roleMode: LiveRoleMode;
  onSelectRole: (mode: LiveRoleMode) => void;
  canHost: boolean;
  classId?: number;
  initialStudySetId?: number;
  initialJoinCode?: string;
  joinError: string | null;
  joining: boolean;
  hostError?: string | null;
  onJoin: (code: string, displayName: string) => void;
  onHostCreate: (studySetId: number, questionCount: number, questionDurationMs: number) => void;
}

export function LiveRoleHub({
  roleMode,
  onSelectRole,
  canHost,
  classId,
  initialStudySetId,
  initialJoinCode,
  joinError,
  joining,
  hostError,
  onJoin,
  onHostCreate,
}: LiveRoleHubProps) {
  return (
    <div className="live-home-page">
      {/* ── Clear Role Switcher Header ── */}
      <header className="live-hub-header">
        <div className="live-hub-heading">
          <p className="live-hub-eyebrow">LIVE QUIZ · PHÒNG THI TRỰC TIẾP</p>
          <h1 className="live-hub-title">Chọn vai trò của bạn</h1>
          <p className="live-hub-subtitle">
            Màn hình <strong>Người tham gia</strong> dùng để nhập mã và trả lời nhanh; màn hình{" "}
            <strong>Người tổ chức (Host)</strong> dùng để tạo phòng, chiếu mã QR và điều khiển câu hỏi.
          </p>
        </div>

        <div className="live-role-tabs" role="tablist" aria-label="Chọn vai trò Live Quiz">
          <button
            type="button"
            role="tab"
            id="live-tab-player"
            aria-selected={roleMode === "player"}
            aria-controls="live-panel-player"
            className={`live-role-tab live-role-tab--player${roleMode === "player" ? " is-active" : ""}`}
            onClick={() => onSelectRole("player")}
          >
            <span className="live-role-tab-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </span>
            <span className="live-role-tab-copy">
              <span className="live-role-tab-title">Người tham gia</span>
              <span className="live-role-tab-desc">Nhập mã phòng 6 ký tự &amp; trả lời câu hỏi</span>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            id="live-tab-host"
            aria-selected={roleMode === "host"}
            aria-controls="live-panel-host"
            className={`live-role-tab live-role-tab--host${roleMode === "host" ? " is-active" : ""}`}
            onClick={() => onSelectRole("host")}
          >
            <span className="live-role-tab-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2" />
                <path d="M8 21h8" />
                <path d="M12 17v4" />
              </svg>
            </span>
            <span className="live-role-tab-copy">
              <span className="live-role-tab-title">
                Người tổ chức (Host)
                {!canHost && <span className="live-role-lock-tag">Cần quyền Host</span>}
              </span>
              <span className="live-role-tab-desc">Tạo phòng từ học phần, chiếu QR &amp; điều khiển lớp</span>
            </span>
          </button>
        </div>
      </header>

      {/* ── Panel 1: Participant (Người tham gia) ── */}
      {roleMode === "player" && (
        <div
          id="live-panel-player"
          role="tabpanel"
          aria-labelledby="live-tab-player"
          className="live-role-panel"
        >
          <div className="live-role-flow-strip live-role-flow-strip--player">
            <span className="live-role-pill live-role-pill--player">Màn hình Người tham gia</span>
            <ol className="live-role-steps">
              <li><span>1</span> Nhập mã phòng 6 ký tự từ Host</li>
              <li><span>2</span> Chờ trong phòng chờ</li>
              <li><span>3</span> Chọn đáp án A/B/C/D &amp; xem thứ hạng</li>
            </ol>
          </div>

          <JoinLiveSession
            initialCode={initialJoinCode}
            error={joinError}
            loading={joining}
            onJoin={onJoin}
          />
        </div>
      )}

      {/* ── Panel 2: Host (Người tổ chức) ── */}
      {roleMode === "host" && (
        <div
          id="live-panel-host"
          role="tabpanel"
          aria-labelledby="live-tab-host"
          className="live-role-panel"
        >
          <div className="live-role-flow-strip live-role-flow-strip--host">
            <span className="live-role-pill live-role-pill--host">Màn hình Người tổ chức (Host)</span>
            <ol className="live-role-steps">
              <li><span>1</span> Chọn bộ Flashcard / Quiz</li>
              <li><span>2</span> Chiếu mã phòng &amp; QR phóng to</li>
              <li><span>3</span> Điều khiển mở/đóng câu &amp; Bảng xếp hạng</li>
            </ol>
          </div>

          {hostError && (
            <div className="live-join-error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <p>{hostError}</p>
            </div>
          )}

          {canHost ? (
            <section className="live-host-studio" aria-labelledby="live-host-studio-title">
              <div className="live-host-studio-main">
                <div className="live-host-studio-head">
                  <p className="live-host-studio-eyebrow">
                    {classId ? `Tổ chức cho Lớp #${classId}` : "Bảng thiết lập phòng thi"}
                  </p>
                  <h2 id="live-host-studio-title" className="live-host-studio-title">
                    Tạo phòng Live mới
                  </h2>
                </div>
                <LiveHome
                  initialStudySetId={initialStudySetId}
                  onHost={onHostCreate}
                />
              </div>

              <aside className="live-host-studio-aside" aria-label="Quyền điều khiển của Người tổ chức">
                <h3>Màn hình Host gồm gì?</h3>
                <ul className="live-host-feature-list">
                  <li>
                    <strong>Phòng chờ chiếu bảng</strong>
                    <span>Hiển thị liên kết, mã phòng 6 ký tự cỡ lớn và mã QR có thể phóng to toàn màn hình.</span>
                  </li>
                  <li>
                    <strong>Điều khiển từng câu hỏi</strong>
                    <span>Host không chọn đáp án mà chủ động bấm Bắt đầu, Đóng câu, Câu tiếp theo hoặc Kết thúc.</span>
                  </li>
                  <li>
                    <strong>Bảng xếp hạng trực tiếp</strong>
                    <span>Theo dõi danh sách học viên vào phòng và thứ hạng điểm theo thời gian thực.</span>
                  </li>
                </ul>
              </aside>
            </section>
          ) : (
            <section className="live-host-locked-card" aria-labelledby="live-host-locked-title">
              <div className="live-host-locked-head">
                <span className="live-host-locked-icon" aria-hidden="true">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </span>
                <div>
                  <p className="live-host-studio-eyebrow">Quyền Người tổ chức (live:Host)</p>
                  <h2 id="live-host-locked-title" className="live-host-studio-title">
                    Tài khoản hiện tại chưa có quyền tạo phòng Live tại đây
                  </h2>
                </div>
              </div>

              <p className="live-host-locked-copy">
                Chức năng <strong>Người tổ chức (Host)</strong> dành cho tài khoản có vai trò{" "}
                <strong>Giáo viên (Teacher)</strong>, <strong>Quản trị viên</strong>, hoặc{" "}
                <strong>Chủ lớp / Giáo viên lớp</strong> khi mở Live từ trong một Lớp học.
              </p>

              <div className="live-host-preview-grid">
                <div className="live-host-preview-item">
                  <span className="live-host-preview-step">Bước 1</span>
                  <strong>Chọn học phần &amp; cấu hình</strong>
                  <p>Chọn bộ Flashcard hoặc Quiz, số câu hỏi và thời gian đếm ngược mỗi câu.</p>
                </div>
                <div className="live-host-preview-item">
                  <span className="live-host-preview-step">Bước 2</span>
                  <strong>Phòng chờ chiếu mã &amp; QR</strong>
                  <p>Chiếu mã 6 ký tự cùng mã QR phóng to để học viên quét vào phòng nhanh.</p>
                </div>
                <div className="live-host-preview-item">
                  <span className="live-host-preview-step">Bước 3</span>
                  <strong>Bảng điều khiển Host</strong>
                  <p>Mở câu hỏi, đóng đáp án, chuyển câu và xem bảng xếp hạng toàn lớp.</p>
                </div>
              </div>

              <div className="live-host-locked-actions">
                <button
                  type="button"
                  className="live-join-submit"
                  onClick={() => onSelectRole("player")}
                >
                  Chuyển sang màn hình Người tham gia
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export function LiveGame({ classId, initialStudySetId }: { classId?: number; initialStudySetId?: number }) {
  const canHost = useCan("live:Host", classId ? { classId } : undefined);
  const { token } = useAuth();
  const [flow, setFlow] = useState<Flow>("home");

  // Deep link support: /live-quiz?code=ABC123 pre-fills the join card; ?mode=host opens Host tab.
  const searchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const initialJoinCode = searchParams?.get("code") ?? undefined;
  const modeParam = searchParams?.get("mode") ?? null;

  const [roleMode, setRoleMode] = useState<LiveRoleMode>(() =>
    resolveInitialRoleMode({ initialJoinCode, initialStudySetId, classId, modeParam, canHost }),
  );
  const [userPickedRole, setUserPickedRole] = useState(false);

  // Sync default role when permissions finish loading, unless the user manually clicked a tab.
  useEffect(() => {
    if (userPickedRole) return;
    setRoleMode(
      resolveInitialRoleMode({ initialJoinCode, initialStudySetId, classId, modeParam, canHost }),
    );
  }, [canHost, classId, initialJoinCode, initialStudySetId, modeParam, userPickedRole]);

  // Host state
  const [hostSessionId, setHostSessionId] = useState<number | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [hostCreateError, setHostCreateError] = useState<string | null>(null);

  // Player state
  const [playerSessionId, setPlayerSessionId] = useState<number | null>(null);
  const [playerParticipantId, setPlayerParticipantId] = useState<string | undefined>(undefined);
  const [participantToken, setParticipantToken] = useState<string | null>(null);
  const [playerDisplayName, setPlayerDisplayName] = useState("");
  const [playerJoinCode, setPlayerJoinCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  // Host hooks
  const host = useLiveHostSession(token, hostSessionId);

  // Player hooks
  const player = useLivePlayerSession(participantToken, playerSessionId);

  const handleSelectRole = useCallback((mode: LiveRoleMode) => {
    setUserPickedRole(true);
    setRoleMode(mode);
  }, []);

  // Handle host creating session
  const handleHostCreate = useCallback(async (studySetId: number, questionCount: number, questionDurationMs: number) => {
    if (!token) return;
    setHostCreateError(null);
    setFlow("creating");
    try {
      const session = await liveApi.createSession(token, {
        studySetId,
        classId,
        questionCount,
        questionDurationMs,
      });
      setHostSessionId(session.id);
      setJoinCode(session.code);
      setFlow("host-lobby");
    } catch (err) {
      setHostCreateError((err as Error).message || "Không thể tạo phòng Live.");
      setRoleMode("host");
      setFlow("home");
    }
  }, [token, classId]);

  // Handle player joining
  const handleJoin = useCallback(async (code: string, displayName: string) => {
    setJoining(true);
    setJoinError(null);
    try {
      const resp = await liveApi.joinSession(code, displayName);
      setPlayerSessionId(resp.sessionId);
      setPlayerParticipantId(resp.participantId);
      setParticipantToken(resp.participantToken);
      setPlayerDisplayName(displayName);
      setPlayerJoinCode(code);
      if (resp.status === "LOBBY") {
        setFlow("player-lobby");
      } else {
        setFlow("player-game");
      }
    } catch (err) {
      setJoinError(describeJoinError(err));
      setFlow("home");
    } finally {
      setJoining(false);
    }
  }, []);

  const handleExitToHub = useCallback(() => {
    setHostSessionId(null);
    setJoinCode("");
    setPlayerSessionId(null);
    setPlayerParticipantId(undefined);
    setParticipantToken(null);
    setPlayerJoinCode("");
    setJoinError(null);
    setHostCreateError(null);
    setFlow("home");
  }, []);

  // Host status transitions
  useEffect(() => {
    if ((host.state.status === "QUESTION_OPEN" || host.state.status === "QUESTION_CLOSED") && flow === "host-lobby") {
      setFlow("host-game");
    }
  }, [host.state.status, flow]);

  // Player status transitions
  useEffect(() => {
    if (player.state.status === "QUESTION_OPEN" && flow === "player-lobby") {
      setFlow("player-game");
    }
  }, [player.state.status, flow]);

  // Calculate current question index
  const currentQuestionIndex = host.state.currentQuestion?.index ?? player.state.currentQuestion?.index ?? 0;

  const isHostFlow = flow === "host-lobby" || flow === "host-game";
  const isPlayerFlow = flow === "player-lobby" || flow === "player-game";
  const isConnected = isHostFlow ? host.state.connected : player.state.connected;
  const activeStatus = isHostFlow ? host.state.status : player.state.status;

  return (
    <div className="live-game-container live-game-container--stage">
      {(flow === "host-game" || flow === "player-game") && <ViewerWatermark />}

      {/* ── Active Session Role Topbar (Unmistakable Host vs Participant Banner) ── */}
      {(isHostFlow || isPlayerFlow) && (
        <div className={`live-session-topbar ${isHostFlow ? "live-session-topbar--host" : "live-session-topbar--player"}`}>
          <div className="live-session-topbar-left">
            <span className={`live-role-pill ${isHostFlow ? "live-role-pill--host" : "live-role-pill--player"}`}>
              {isHostFlow ? "Màn hình Người tổ chức (Host)" : "Màn hình Người tham gia"}
            </span>
            {isHostFlow && joinCode && (
              <span className="live-session-meta">Mã phòng: <strong>{joinCode}</strong></span>
            )}
            {isPlayerFlow && (
              <span className="live-session-meta">
                <strong>{playerDisplayName}</strong>
                {playerJoinCode ? ` · Phòng ${playerJoinCode}` : ""}
              </span>
            )}
          </div>

          <div className="live-session-topbar-right">
            <span className={`live-sse-pill ${isConnected ? "sse-connected" : "sse-disconnected"}`}>
              {isConnected ? "Đã kết nối trực tiếp" : "Đang kết nối lại…"}
            </span>
            {(activeStatus === "ENDED" || flow === "player-lobby") && (
              <button type="button" className="live-exit-btn" onClick={handleExitToHub}>
                Thoát phòng
              </button>
            )}
          </div>
        </div>
      )}

      {/* Error display */}
      {(host.error || player.error) && (
        <div className="live-stage-alert" role="alert">
          {host.error || player.error}
        </div>
      )}

      {/* Home: Dual-Role Hub separating Người tham gia & Người tổ chức */}
      {flow === "home" && (
        <LiveRoleHub
          roleMode={roleMode}
          onSelectRole={handleSelectRole}
          canHost={canHost}
          classId={classId}
          initialStudySetId={initialStudySetId}
          initialJoinCode={initialJoinCode}
          joinError={joinError}
          joining={joining}
          hostError={hostCreateError}
          onJoin={(code, name) => void handleJoin(code, name)}
          onHostCreate={(scId, qc, qd) => void handleHostCreate(scId, qc, qd)}
        />
      )}

      {/* Creating room */}
      {flow === "creating" && (
        <div className="live-status-page" role="status">
          <span className="live-waiting-dot" aria-hidden="true" />
          <p>Đang khởi tạo phòng Live cho Người tổ chức…</p>
        </div>
      )}

      {/* Host Lobby */}
      {flow === "host-lobby" && host.state.status === "LOBBY" && (
        <HostLobby
          joinCode={joinCode}
          sessionId={hostSessionId!}
          participants={host.state.participants}
          onStart={() => void host.startSession()}
          onRefreshParticipants={() => void host.refreshParticipants()}
          loading={host.loading}
        />
      )}

      {/* Host Game */}
      {(flow === "host-game" || (flow === "host-lobby" && host.state.status !== "LOBBY")) && (
        <HostGame
          status={host.state.status}
          currentQuestion={host.state.currentQuestion}
          participants={host.state.participants}
          leaderboard={host.state.leaderboard}
          sessionId={hostSessionId!}
          joinCode={joinCode}
          questionCount={host.state.session?.questionCount ?? 10}
          questionDurationMs={host.state.session?.questionDurationMs ?? 20000}
          currentQuestionIndex={currentQuestionIndex}
          onStart={() => void host.startSession()}
          onClose={() => void host.closeQuestion()}
          onNext={() => void host.nextQuestion()}
          onEnd={() => void host.endSession()}
        />
      )}

      {/* Player Lobby */}
      {flow === "player-lobby" && (
        <PlayerLobby displayName={playerDisplayName} sessionId={playerSessionId!} joinCode={playerJoinCode} />
      )}

      {/* Player Game */}
      {flow === "player-game" && (
        <PlayerGame
          currentQuestion={player.state.currentQuestion}
          questionDurationMs={player.state.session?.questionDurationMs ?? 20000}
          questionIndex={currentQuestionIndex}
          hasSubmitted={player.state.hasSubmitted}
          status={player.state.status}
          displayName={playerDisplayName}
          leaderboard={player.state.leaderboard}
          participantId={playerParticipantId}
          onSubmit={(qi, si) => void player.submitAnswer(qi, si)}
        />
      )}
    </div>
  );
}
