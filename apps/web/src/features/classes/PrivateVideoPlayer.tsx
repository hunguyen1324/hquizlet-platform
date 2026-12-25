import { useEffect, useRef } from "react";
import Hls from "hls.js";
import { classVideoApi } from "../../lib/api";
import { videoPlaybackError } from "./videoPlaybackError";

export function PrivateVideoPlayer({
  url,
  token,
  classId,
  videoId,
  title,
  startTime,
  autoPlay = false,
  onError,
}: {
  url: string;
  token: string;
  classId: number;
  videoId: number;
  title: string;
  startTime?: number;
  autoPlay?: boolean;
  onError: (message: string) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const errorRef = useRef(onError);
  errorRef.current = onError;
  const isHls = url.includes("/class-video-hls?");

  useEffect(() => {
    const video = ref.current;
    if (!video || !url) return;

    let active = true;
    const seekOnReady = () => {
      if (!active) return;
      if (typeof startTime === "number" && startTime > 0 && Number.isFinite(startTime)) {
        try {
          video.currentTime = startTime;
        } catch {
          // Ignore seek errors before metadata is ready.
        }
      }
      if (autoPlay) {
        void video.play().catch(() => {});
      }
    };

    video.addEventListener("loadedmetadata", seekOnReady, { once: true });

    if (!isHls) {
      video.src = url;
      video.load();
      return () => {
        active = false;
        video.removeEventListener("loadedmetadata", seekOnReady);
        video.pause();
        video.removeAttribute("src");
        video.load();
      };
    }

    if (!Hls.isSupported()) {
      errorRef.current(
        "Trình duyệt này chưa hỗ trợ phát HLS có xác thực. Hãy dùng Chrome, Edge hoặc Firefox phiên bản mới.",
      );
      return () => {
        active = false;
        video.removeEventListener("loadedmetadata", seekOnReady);
      };
    }

    let currentURL = url;
    let refreshedAt = Date.now();
    let renewal: Promise<string> | undefined;
    let mediaRecoveryAttempts = 0;
    let networkRecoveryAttempts = 0;

    async function refreshTicket(): Promise<string> {
      renewal ??= classVideoApi.playback(token, classId, videoId).finally(() => {
        renewal = undefined;
      });
      currentURL = await renewal;
      refreshedAt = Date.now();
      return currentURL;
    }

    const hls = new Hls({
      // Disable blob Web Worker so strict CSP / proxy policies never break HLS demuxing.
      enableWorker: false,
      maxBufferLength: 30,
      xhrSetup: async (xhr, resource) => {
        if (Date.now() - refreshedAt > 120_000) {
          await refreshTicket();
        }
        if (!active) throw new Error("Player closed");
        const target = new URL(resource, window.location.href);
        const current = new URL(currentURL, window.location.href);
        if (target.origin !== current.origin || target.pathname !== current.pathname) {
          throw new Error("Unexpected video resource");
        }
        target.searchParams.set("ticket", current.searchParams.get("ticket") ?? "");
        xhr.open("GET", target.toString(), true);
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      },
    });

    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      if (!active) return;
      seekOnReady();
    });

    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal || !active) return;

      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveryAttempts < 2) {
        mediaRecoveryAttempts++;
        hls.recoverMediaError();
        return;
      }

      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRecoveryAttempts < 2) {
        networkRecoveryAttempts++;
        const status = data.response?.code;
        if (status === 401) {
          void refreshTicket()
            .then((freshUrl) => {
              if (!active) return;
              if (data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR) {
                hls.loadSource(freshUrl);
              } else {
                hls.startLoad();
              }
            })
            .catch(() => {
              if (active) errorRef.current(videoPlaybackError(status, data.type));
            });
          return;
        }
        if (!status || status >= 500) {
          hls.startLoad();
          return;
        }
      }

      errorRef.current(videoPlaybackError(data.response?.code, data.type));
    });

    hls.attachMedia(video);
    hls.loadSource(url);

    return () => {
      active = false;
      video.removeEventListener("loadedmetadata", seekOnReady);
      hls.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [url, isHls, token, classId, videoId, startTime, autoPlay]);

  return (
    <video
      ref={ref}
      aria-label={title}
      controls
      playsInline
      onError={(e) => {
        // For HLS streams, hls.js already surfaces accurate status/media errors.
        if (isHls) return;
        const el = e.currentTarget;
        if (!el.getAttribute("src") || !el.error) return;
        errorRef.current("Không tải được video. Hãy đóng và mở lại video để thử lại.");
      }}
      preload="metadata"
      controlsList="nodownload"
      style={{ width: "100%", aspectRatio: "16 / 9", background: "#000" }}
    />
  );
}
