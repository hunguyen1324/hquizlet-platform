// MangaContextPanel — links any Flashcard / vocabulary word back to BOTH
// Manga OCR dialogue sentences AND Video subtitle audio segments, with 1-click playback.

import React, { useEffect, useState } from "react";
import { mangaApi, type MangaSearchResponse, type MangaSentenceMatch, type MangaVolume } from "../../lib/api/manga";
import {
  classVideoApi,
  type ClassVideo,
  type VideoSubtitleMatch,
  type VideoSubtitleSearchResponse,
} from "../../lib/api/client";
import type { MangaHighlightTarget } from "../manga/MangaLibrary";
import { speakCardText } from "../learning/speechAudio";
import { useAuth } from "../auth/AuthContext";
import "./manga-context.css";

const LazyMangaReader = React.lazy(() =>
  import("../manga/MangaLibrary").then((m) => ({ default: m.MangaReader })),
);
const LazyPrivateVideoPlayer = React.lazy(() =>
  import("../classes/PrivateVideoPlayer").then((m) => ({ default: m.PrivateVideoPlayer })),
);
const LazyYouTubeLearningDialog = React.lazy(() =>
  import("../classes/YouTubeLearningDialog").then((m) => ({ default: m.YouTubeLearningDialog })),
);

type CombinedCacheEntry = {
  manga: MangaSearchResponse;
  video: VideoSubtitleSearchResponse;
};

const contextCache = new Map<string, CombinedCacheEntry>();

export type HighlightSegment = { text: string; hit: boolean };

/** Formats a video cue timestamp in seconds as mm:ss (or hh:mm:ss). */
export function formatVideoTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** Builds a YouTube embed URL clipped to the exact spoken subtitle segment. */
export function buildYouTubeClipUrl(youtubeId: string, start: number, end?: number): string {
  const params = new URLSearchParams({
    start: String(Math.max(0, Math.floor(start))),
    autoplay: "1",
    rel: "0",
    playsinline: "1",
  });
  if (typeof end === "number" && Number.isFinite(end) && end > start) {
    params.set("end", String(Math.ceil(end + 1)));
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeId)}?${params.toString()}`;
}

/** Splits a manga or video sentence into normal & matched segments for bold highlighting. */
export function highlightTermInSentence(sentence: string, term: string): HighlightSegment[] {
  const needle = term.trim();
  if (!needle || !sentence) return [{ text: sentence, hit: false }];

  const lowerSentence = sentence.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const out: HighlightSegment[] = [];
  let cursor = 0;

  while (cursor < sentence.length) {
    const idx = lowerSentence.indexOf(lowerNeedle, cursor);
    if (idx === -1) {
      out.push({ text: sentence.slice(cursor), hit: false });
      break;
    }
    if (idx > cursor) {
      out.push({ text: sentence.slice(cursor, idx), hit: false });
    }
    out.push({ text: sentence.slice(idx, idx + needle.length), hit: true });
    cursor = idx + needle.length;
  }
  return out;
}

export function buildMangaDeepLink(match: MangaSentenceMatch, term: string): string {
  const params = new URLSearchParams({
    volume: String(match.volumeId),
    page: String(match.pageIndex),
    block: String(match.blockIndex),
  });
  if (term.trim()) params.set("q", term.trim());
  return `/manga?${params.toString()}`;
}

type ContextTab = "manga" | "video";

export function MangaContextPanel({
  term,
  onClose,
  variant = "inline",
  defaultTab,
}: {
  term: string;
  onClose?: () => void;
  variant?: "inline" | "modal";
  defaultTab?: ContextTab;
}) {
  const { token } = useAuth();
  const cacheKey = `${token ? "auth" : "anon"}:${term.trim()}`;
  const cachedInit = contextCache.get(cacheKey) ?? null;

  const [mangaData, setMangaData] = useState<MangaSearchResponse | null>(cachedInit?.manga ?? null);
  const [videoData, setVideoData] = useState<VideoSubtitleSearchResponse | null>(cachedInit?.video ?? null);
  const [tab, setTab] = useState<ContextTab>(() => {
    if (defaultTab) return defaultTab;
    if (cachedInit && cachedInit.manga.matches.length === 0 && cachedInit.video.matches.length > 0) {
      return "video";
    }
    return "manga";
  });
  const [loading, setLoading] = useState(!cachedInit);
  const [error, setError] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);

  // Manga overlay reader
  const [readerState, setReaderState] = useState<{
    volume: MangaVolume;
    target: MangaHighlightTarget;
  } | null>(null);

  // Inline video clip player (YouTube embed or Private HLS video at exact cue timestamp)
  const [activeClipKey, setActiveClipKey] = useState<string | null>(null);
  const [activePrivateClip, setActivePrivateClip] = useState<{
    key: string;
    url: string;
    match: VideoSubtitleMatch;
  } | null>(null);
  const [clipError, setClipError] = useState("");

  // Full YouTube learning dialog jump
  const [youtubeDialogState, setYoutubeDialogState] = useState<{
    video: ClassVideo;
    classId: number;
    initialTime: number;
  } | null>(null);

  useEffect(() => {
    if (!token || !term.trim()) {
      setLoading(false);
      return;
    }
    const cached = contextCache.get(cacheKey);
    if (cached) {
      setMangaData(cached.manga);
      setVideoData(cached.video);
      setLoading(false);
      setError("");
      if (!defaultTab && cached.manga.matches.length === 0 && cached.video.matches.length > 0) {
        setTab("video");
      }
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError("");
    Promise.allSettled([
      mangaApi.search(token, term, 12, controller.signal),
      classVideoApi.searchSubtitles(token, term, 12, controller.signal),
    ])
      .then(([mangaRes, videoRes]) => {
        if (controller.signal.aborted) return;
        const m: MangaSearchResponse =
          mangaRes.status === "fulfilled" ? mangaRes.value : { query: term.trim(), matches: [] };
        const v: VideoSubtitleSearchResponse =
          videoRes.status === "fulfilled" ? videoRes.value : { query: term.trim(), matches: [] };
        if (mangaRes.status === "rejected" && videoRes.status === "rejected") {
          setError("Không tìm được ngữ cảnh trong truyện và video.");
        } else {
          contextCache.set(cacheKey, { manga: m, video: v });
        }
        setMangaData(m);
        setVideoData(v);
        if (!defaultTab && m.matches.length === 0 && v.matches.length > 0) {
          setTab("video");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [token, term, cacheKey, defaultTab]);

  useEffect(() => {
    if (variant !== "modal" || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !readerState && !youtubeDialogState) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [variant, onClose, readerState, youtubeDialogState]);

  async function openInReader(match: MangaSentenceMatch) {
    if (!token) return;
    const key = `${match.volumeId}:${match.pageIndex}:${match.blockIndex}`;
    setOpeningId(key);
    setError("");
    try {
      const detail = await mangaApi.detail(token, match.volumeId);
      setReaderState({
        volume: detail.volume,
        target: {
          pageIndex: match.pageIndex,
          blockIndex: match.blockIndex,
          term: mangaData?.query || term,
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không mở được trang truyện.");
    } finally {
      setOpeningId(null);
    }
  }

  async function togglePlayVideoClip(match: VideoSubtitleMatch, itemKey: string) {
    if (activeClipKey === itemKey) {
      setActiveClipKey(null);
      setActivePrivateClip(null);
      setClipError("");
      return;
    }
    setClipError("");
    if (match.source === "youtube" && match.youtubeId) {
      setActivePrivateClip(null);
      setActiveClipKey(itemKey);
      return;
    }
    if (!token) return;
    setOpeningId(itemKey);
    try {
      const url = await classVideoApi.playback(token, match.classId, match.videoId);
      setActivePrivateClip({ key: itemKey, url, match });
      setActiveClipKey(itemKey);
    } catch (err) {
      setClipError(err instanceof Error ? err.message : "Không mở được đoạn video này.");
    } finally {
      setOpeningId(null);
    }
  }

  function openYouTubeLearning(match: VideoSubtitleMatch) {
    if (!match.youtubeId) return;
    setActiveClipKey(null);
    setYoutubeDialogState({
      classId: match.classId,
      initialTime: match.start,
      video: {
        id: match.videoId,
        title: match.title,
        youtubeId: match.youtubeId,
        source: "youtube",
        audience: "all",
        viewerIds: [],
      },
    });
  }

  const displayQuery = mangaData?.query || videoData?.query || term.trim();
  const mangaMatches = mangaData?.matches ?? [];
  const videoMatches = videoData?.matches ?? [];
  const totalCount = mangaMatches.length + videoMatches.length;

  const body = (
    <div
      className={`mc-panel mc-panel--${variant}`}
      role={variant === "modal" ? "dialog" : "region"}
      aria-label={`Ngữ cảnh truyện và video cho ${displayQuery}`}
    >
      <div className="mc-header">
        <div className="mc-title-wrap">
          <span className="mc-badge" aria-hidden="true">漫</span>
          <div>
            <strong className="mc-title">Ngữ cảnh Truyện &amp; Video · “{displayQuery}”</strong>
            <span className="mc-sub">
              {loading
                ? "Đang quét lời thoại truyện và phụ đề video…"
                : totalCount > 0
                  ? `${mangaMatches.length} câu trong truyện · ${videoMatches.length} đoạn thoại trong video`
                  : "Chưa tìm thấy câu khớp trong truyện và video bạn có quyền xem"}
            </span>
          </div>
        </div>
        {onClose && (
          <button type="button" className="mc-close" onClick={onClose} aria-label="Đóng ngữ cảnh">
            ×
          </button>
        )}
      </div>

      {/* Switcher between Manga & Video Audio */}
      <div className="mc-tabs" role="tablist" aria-label="Nguồn ngữ cảnh">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "manga"}
          className={`mc-tab${tab === "manga" ? " mc-tab--active" : ""}`}
          onClick={() => setTab("manga")}
        >
          📖 Truyện <span className="mc-tab-count">{mangaMatches.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "video"}
          className={`mc-tab${tab === "video" ? " mc-tab--active" : ""}`}
          onClick={() => setTab("video")}
        >
          🎬 Video &amp; Âm thanh <span className="mc-tab-count">{videoMatches.length}</span>
        </button>
      </div>

      {error && <p className="mc-error" role="alert">{error}</p>}
      {clipError && <p className="mc-error" role="alert">{clipError}</p>}

      {loading && (
        <div className="mc-loading" role="status">
          Đang tìm ngữ cảnh…
        </div>
      )}

      {/* ── Manga Tab ── */}
      {!loading && tab === "manga" && (
        mangaMatches.length === 0 ? (
          <p className="mc-empty">
            Chưa tìm thấy câu nào chứa <strong>{displayQuery}</strong> trong thư viện truyện.
          </p>
        ) : (
          <ul className="mc-list">
            {mangaMatches.map((match) => {
              const itemKey = `${match.volumeId}:${match.pageIndex}:${match.blockIndex}`;
              const segments = highlightTermInSentence(match.sentence, displayQuery);
              const busy = openingId === itemKey;
              return (
                <li key={itemKey} className="mc-item">
                  <div className="mc-item-meta">
                    <span className="mc-vol-title">
                      {match.title}
                      {match.volume ? ` · ${match.volume}` : ""}
                    </span>
                    <span className="mc-page-pill">Trang {match.pageNumber}</span>
                  </div>
                  <p className="mc-sentence" lang="ja">
                    {segments.map((seg, i) =>
                      seg.hit ? (
                        <mark key={i} className="mc-hit">{seg.text}</mark>
                      ) : (
                        <React.Fragment key={i}>{seg.text}</React.Fragment>
                      ),
                    )}
                  </p>
                  <div className="mc-item-actions">
                    <button
                      type="button"
                      className="mc-tts-btn"
                      onClick={() => speakCardText(match.sentence, { token })}
                      title="Nghe phát âm câu này"
                    >
                      🔊 Nghe câu
                    </button>
                    <button
                      type="button"
                      className="mc-open-btn"
                      disabled={busy}
                      onClick={() => void openInReader(match)}
                    >
                      {busy ? "Đang mở trang…" : `Xem trang ${match.pageNumber} trong truyện →`}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      )}

      {/* ── Video & Audio Tab ── */}
      {!loading && tab === "video" && (
        videoMatches.length === 0 ? (
          <p className="mc-empty">
            Chưa tìm thấy câu phụ đề chứa <strong>{displayQuery}</strong> trong các video lớp học.
            Hãy nhập file SRT/VTT cho video trong lớp để liên kết tự động!
          </p>
        ) : (
          <ul className="mc-list">
            {videoMatches.map((match, idx) => {
              const itemKey = `v:${match.videoId}:${match.start}:${idx}`;
              const segments = highlightTermInSentence(match.text, displayQuery);
              const ts = formatVideoTimestamp(match.start);
              const isPlayingHere = activeClipKey === itemKey;
              const busy = openingId === itemKey;
              return (
                <li key={itemKey} className="mc-item">
                  <div className="mc-item-meta">
                    <span className="mc-vol-title">
                      {match.title} · <small>{match.className}</small>
                    </span>
                    <span className="mc-page-pill mc-page-pill--video">
                      {match.source === "youtube" ? "YouTube" : "Bài giảng"} · {ts}
                    </span>
                  </div>
                  <p className="mc-sentence" lang={match.language || "ja"}>
                    {segments.map((seg, i) =>
                      seg.hit ? (
                        <mark key={i} className="mc-hit">{seg.text}</mark>
                      ) : (
                        <React.Fragment key={i}>{seg.text}</React.Fragment>
                      ),
                    )}
                  </p>
                  <div className="mc-item-actions">
                    <button
                      type="button"
                      className="mc-tts-btn"
                      onClick={() => speakCardText(match.text, { token })}
                      title="Đọc mẫu bằng giọng TTS"
                    >
                      🔊 Đọc mẫu
                    </button>
                    <button
                      type="button"
                      className="mc-open-btn"
                      disabled={busy}
                      onClick={() => void togglePlayVideoClip(match, itemKey)}
                    >
                      {busy
                        ? "Đang tải…"
                        : isPlayingHere
                          ? "■ Ẩn đoạn phát"
                          : `▶ Nghe đoạn video (${ts})`}
                    </button>
                    {match.source === "youtube" && match.youtubeId && (
                      <button
                        type="button"
                        className="mc-tts-btn"
                        onClick={() => openYouTubeLearning(match)}
                      >
                        Mở học video →
                      </button>
                    )}
                  </div>

                  {isPlayingHere && match.source === "youtube" && match.youtubeId && (
                    <div className="mc-clip-embed">
                      <iframe
                        title={`${match.title} (${ts})`}
                        src={buildYouTubeClipUrl(match.youtubeId, match.start, match.end)}
                        allow="autoplay; encrypted-media; picture-in-picture"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                      />
                    </div>
                  )}

                  {isPlayingHere && activePrivateClip && activePrivateClip.key === itemKey && token && (
                    <div className="mc-clip-embed">
                      <React.Suspense fallback={<div className="mc-loading">Đang tải trình phát…</div>}>
                        <LazyPrivateVideoPlayer
                          url={activePrivateClip.url}
                          token={token}
                          classId={match.classId}
                          videoId={match.videoId}
                          title={match.title}
                          startTime={match.start}
                          autoPlay
                          onError={setClipError}
                        />
                      </React.Suspense>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )
      )}

      {readerState && token && (
        <React.Suspense fallback={<div className="mc-loading">Đang mở trình đọc truyện…</div>}>
          <LazyMangaReader
            key={`${readerState.volume.id}-${readerState.target.pageIndex}-${readerState.target.blockIndex}`}
            token={token}
            volume={readerState.volume}
            initialPage={readerState.target.pageIndex}
            highlightTarget={readerState.target}
            onClose={() => setReaderState(null)}
          />
        </React.Suspense>
      )}

      {youtubeDialogState && token && (
        <React.Suspense fallback={<div className="mc-loading">Đang mở không gian học video…</div>}>
          <LazyYouTubeLearningDialog
            key={`${youtubeDialogState.video.id}-${youtubeDialogState.initialTime}`}
            video={youtubeDialogState.video}
            classId={youtubeDialogState.classId}
            token={token}
            canEditSubtitles={false}
            initialTime={youtubeDialogState.initialTime}
            onClose={() => setYoutubeDialogState(null)}
          />
        </React.Suspense>
      )}
    </div>
  );

  if (variant === "modal") {
    return (
      <div
        className="mc-modal-overlay"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !readerState && !youtubeDialogState) onClose?.();
        }}
      >
        {body}
      </div>
    );
  }
  return body;
}
