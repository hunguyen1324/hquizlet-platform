import { useState } from "react";
import { dismissVideoUploadJob, useVideoUploadJobs } from "./videoUploadManager";
import "./BackgroundVideoUploadTray.css";

export function BackgroundVideoUploadTray() {
  const jobs = useVideoUploadJobs();
  const [collapsed, setCollapsed] = useState(false);

  if (jobs.length === 0) return null;

  const activeCount = jobs.filter((j) => j.status === "uploading" || j.status === "completing").length;

  return (
    <aside className="bg-video-upload-tray" aria-label="Tiến độ tải video chạy nền" aria-live="polite">
      <div className="bg-video-upload-tray__header">
        <strong>
          {activeCount > 0
            ? `Đang tải ${activeCount} video chạy nền`
            : `Tải video (${jobs.length})`}
        </strong>
        <button
          type="button"
          className="bg-video-upload-tray__toggle"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
        >
          {collapsed ? "Mở" : "Thu gọn"}
        </button>
      </div>
      {!collapsed && (
        <ul className="bg-video-upload-tray__list">
          {jobs.map((job) => (
            <li key={job.id} className={`bg-video-upload-tray__item is-${job.status}`}>
              <div className="bg-video-upload-tray__row">
                <span className="bg-video-upload-tray__title" title={job.title}>
                  {job.title}
                </span>
                {(job.status === "done" || job.status === "error") && (
                  <button
                    type="button"
                    className="bg-video-upload-tray__close"
                    aria-label={`Đóng thông báo ${job.title}`}
                    onClick={() => dismissVideoUploadJob(job.id)}
                  >
                    ×
                  </button>
                )}
              </div>
              {(job.status === "uploading" || job.status === "completing") && (
                <>
                  <progress value={job.progress} max={100} />
                  <small>
                    {job.status === "completing"
                      ? "Đang hoàn tất tải lên Google Drive..."
                      : `Đang tải lên... ${job.progress}% (có thể chuyển tab khác)`}
                  </small>
                </>
              )}
              {job.status === "done" && (
                <small className="bg-video-upload-tray__ok">
                  Đã tải lên xong — server đang xử lý HLS chạy nền.
                </small>
              )}
              {job.status === "error" && (
                <small className="bg-video-upload-tray__err">
                  {job.error || "Tải video thất bại."}
                </small>
              )}
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
