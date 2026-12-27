import { lazy, Suspense, useEffect, useRef, useState } from "react";
const PrivateVideoPlayer = lazy(() => import("./PrivateVideoPlayer").then(module => ({ default: module.PrivateVideoPlayer })));
const YouTubeLearningDialog=lazy(()=>import("./YouTubeLearningDialog").then(module=>({default:module.YouTubeLearningDialog})));
import { VideoWatchDialog } from "./VideoWatchDialog";
import "./ClassVideos.css";
import { classVideoApi, setVideoAudience, type ClassVideo, type ClassVideoInput } from "../../lib/api";
import type { ClassMember } from "../../types";
import { useAuth } from "../auth/AuthContext";
import { VideoProcessingProgress } from "./VideoProcessingProgress";
import {
    startClassVideoUpload,
    useClassVideoUploadVersion,
    useVideoUploadJobs,
} from "./videoUploadManager";
const emptyInput: ClassVideoInput = { title: "", url: "", audience: "all", viewerIds: [] };
export function ClassVideos({ classId, members, canManage, canUpload = false, canDelete = false, canManageAudience = false, canSetCategory = canManage, canEditSubtitles = canSetCategory, mode = "videos" }: {
    classId: number;
    members: ClassMember[];
    canManage: boolean;
    canUpload?: boolean;
    canDelete?: boolean;
    canManageAudience?: boolean;
    canSetCategory?: boolean;
    canEditSubtitles?:boolean;
    mode?: "videos" | "upload" | "permissions";
}) {
    const { token } = useAuth();
    const bgUploads = useVideoUploadJobs().filter(j => j.classId === classId && (j.status === "uploading" || j.status === "completing"));
    const bgUploadVersion = useClassVideoUploadVersion(classId);
    const [videos, setVideos] = useState<ClassVideo[]>([]);
    const [input, setInput] = useState<ClassVideoInput>(emptyInput);
    const [editing, setEditing] = useState<number>();
    const [showUploadForm, setShowUploadForm] = useState(false);
    const [playing, setPlaying] = useState<ClassVideo>();
    const [playbackURL, setPlaybackURL] = useState("");
    const [source, setSource] = useState<"sftp" | "youtube">("sftp");
    const [file, setFile] = useState<File>();
    const [fileInputKey, setFileInputKey] = useState(0);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const playbackRequest = useRef(0);
    const [openingId, setOpeningId] = useState<number>();
    const [playbackError, setPlaybackError] = useState("");
    const [filterCategory, setFilterCategory] = useState("");
    const [success, setSuccess] = useState("");
    useEffect(() => { playbackRequest.current++; setOpeningId(undefined); }, [mode]);
    const [category, setCategory] = useState("");
    const [search, setSearch] = useState("");
    useEffect(() => {
        if (!busy) {
            setEditing(undefined);
            setShowUploadForm(false);
            setInput(emptyInput);
            setCategory("");
            setPlaying(undefined);
            setSuccess("");
        }
    }, [mode]);
    const filtered = videos.filter(v => v.title.toLocaleLowerCase("vi").includes(search.trim().toLocaleLowerCase("vi")) && (!filterCategory || (v.category || "Video khác") === filterCategory));
    const allCategories = [...new Set(videos.map(video => video.category || "Video khác"))];
    const categories = [...new Set(filtered.map(v => v.category || "Video khác"))];
    useEffect(() => {
        let active = true;
        playbackRequest.current++;
        setOpeningId(undefined);
        setPlaying(undefined);
        setPlaybackURL("");
        setPlaybackError("");
        setFilterCategory("");
        setSearch("");
        setVideos([]);
        setLoading(true);
        setError("");
        if (!token)
            return;
        classVideoApi.list(token, classId).then(data => {
            if (active)
                setVideos(data);
        })
            .catch(err => {
            if (active)
                setError(err instanceof Error ? err.message : "Không tải được video");
        })
            .finally(() => {
            if (active)
                setLoading(false);
        });
        return () => { active = false; playbackRequest.current++; };
    }, [token, classId]);
    useEffect(() => {
        if (!token || bgUploadVersion === 0)
            return;
        let active = true;
        classVideoApi.list(token, classId).then(data => {
            if (active)
                setVideos(data);
        }).catch(() => {});
        return () => { active = false; };
    }, [token, classId, bgUploadVersion]);
    async function refresh() {
        if (!token)
            return;
        const data = await classVideoApi.list(token, classId);
        setVideos(data);
        setPlaying(undefined);
    }
    const hasProcessing = videos.some(video => video.processingState === "processing");
    useEffect(() => {
        if (!token || !hasProcessing)
            return;
        let active = true;
        const timer = window.setInterval(() => {
            classVideoApi.list(token, classId).then(data => {
                if (active)
                    setVideos(data);
            })
                .catch(err => {
                if (active)
                    setError(err instanceof Error ? err.message : "Không kiểm tra được trạng thái video");
            });
        }, 5000);
        return () => { active = false; window.clearInterval(timer); };
    }, [token, classId, hasProcessing]);
    async function openVideo(video: ClassVideo) {
        if (!token)
            return;
        const request = ++playbackRequest.current;
        setOpeningId(video.id);
        setError("");
        setPlaybackError("");
        try {
            const current = await classVideoApi.list(token, classId);
            if (request !== playbackRequest.current)
                return;
            setVideos(current);
            const allowed = current.find(item => item.id === video.id);
            if (!allowed)
                throw new Error("Bạn không còn quyền xem video này.");
            if (allowed.processingState === "processing")
                throw new Error("Video đang được xử lý. Hãy chờ xử lý hoàn tất.");
            if (allowed.processingState === "failed")
                throw new Error("Xử lý video thất bại. Hãy xóa và tải lại video.");
            const url = allowed.source === "sftp" ? await classVideoApi.playback(token, classId, allowed.id) : "";
            if (request !== playbackRequest.current)
                return;
            setPlaybackURL(url);
            setPlaying(allowed);
        }
        catch (reason) {
            if (request === playbackRequest.current)
                setError(reason instanceof Error ? reason.message : "Không mở được video");
        }
        finally {
            if (request === playbackRequest.current)
                setOpeningId(undefined);
        }
    }
    const showInlineUploadTrigger = canUpload && mode !== "upload";
    const isFormOpen =
        (canManage && mode === "upload") ||
        (showInlineUploadTrigger && showUploadForm) ||
        ((canManage || canManageAudience) && Boolean(editing));
    return <div className="tab-content class-videos">
    <div className="class-section-heading">
      <div>
        <h2>{mode === "upload" ? "Tải video lên lớp" : mode === "permissions" ? "Quản lý & phân quyền video" : "Thư viện video"}</h2>
        <p>Chia sẻ bài giảng, lưu lại kiến thức, học theo cách của bạn.</p>
      </div>
      {showInlineUploadTrigger ? (
        <button
          type="button"
          className="primary-button"
          onClick={() => {
            setEditing(undefined);
            setInput(emptyInput);
            setCategory("");
            setSource("sftp");
            setShowUploadForm((open) => !open);
          }}
        >
          {showUploadForm ? "Đóng biểu mẫu" : "+ Tải video"}
        </button>
      ) : (
        <span className="class-section-icon" aria-hidden="true">▷</span>
      )}
    </div>
    <div className="class-video-notice"><span aria-hidden="true">ⓘ</span><p>Video tải lên chỉ dành cho thành viên được cấp quyền. Quyền riêng tư của video YouTube do YouTube quản lý.</p></div>
    {success && <p role="status">{success}</p>}
    {error && <p role="alert" className="error-message">{error}</p>}
    {bgUploads.length > 0 && (
      <div className="class-video-notice" role="status">
        <span aria-hidden="true">↑</span>
        <p>
          {bgUploads.map(j => `${j.title}: ${j.status === "completing" ? "Đang hoàn tất..." : `${j.progress}%`}`).join(" · ")}
        </p>
      </div>
    )}
    {isFormOpen && <form className="class-compose class-video-form" onSubmit={async (event) => {
                event.preventDefault();
                if (!token || busy)
                    return;
                setBusy(true);
                setError("");
                setSuccess("");
                setUploadProgress(0);
                try {
                    let saved: ClassVideo;
                    if (editing && !canManage) {
                        await setVideoAudience(token, classId, editing, input.audience, input.viewerIds);
                        await refresh();
                        setEditing(undefined);
                        setSuccess("Đã cập nhật quyền xem video.");
                        return;
                    }
                    if (!editing && source === "sftp") {
                        if (!file)
                            throw new Error("Hãy chọn file video MP4 hoặc WebM.");
                        if (file.size <= 0 || file.size > 1024 * 1024 * 1024)
                            throw new Error("Video phải có dung lượng từ 1 byte đến 1 GiB.");
                        if (!/\.(mp4|webm)$/i.test(file.name))
                            throw new Error("Chỉ hỗ trợ file MP4 hoặc WebM.");
                        startClassVideoUpload({
                            token,
                            classId,
                            input: { ...input },
                            category,
                            canSetCategory,
                            file,
                        });
                        setInput(emptyInput);
                        setCategory("");
                        setShowUploadForm(false);
                        setFile(undefined);
                        setFileInputKey(k => k + 1);
                        setSuccess("Đang tải video chạy nền — bạn có thể chuyển sang tab khác thoải mái.");
                        return;
                    }
                    else {
                        saved = await classVideoApi.save(token, classId, editing && !canManageAudience ? { title: input.title, url: input.url } : input, editing);
                    }
                    // Preserve the created ID so retrying a metadata failure cannot upload a duplicate.
                    setEditing(saved.id);
                    setFile(undefined);
                    setFileInputKey(k => k + 1);
                    setVideos(current => [saved, ...current.filter(v => v.id !== saved.id)]);
                    try {
                        if (canSetCategory)
                            await classVideoApi.setCategory(token, classId, saved.id, category);
                    }
                    catch {
                        throw new Error("Video đã lưu nhưng chưa cập nhật được chủ đề. Bấm Lưu thay đổi để thử lại.");
                    }
                    setInput(emptyInput);
                    setCategory("");
                    setEditing(undefined);
                    setShowUploadForm(false);
                    setFile(undefined);
                    setFileInputKey(k => k + 1);
                    await refresh();
                    setSuccess("Đã lưu video thành công.");
                }
                catch (err) {
                    setError(err instanceof Error ? err.message : "Không lưu được video");
                }
                finally {
                    setBusy(false);
                }
            }}>
      <div className="class-compose-title"><h3>{editing ? "Chỉnh sửa video" : "Chia sẻ video mới"}</h3><p>{editing ? "Cập nhật thông tin và quyền xem của video." : "Một bài giảng hay có thể truyền cảm hứng cho cả lớp."}</p></div>
      <label className="class-field-wide">Tiêu đề video<input disabled={mode === "permissions" && !canManage} required placeholder="Ví dụ: Ôn tập chương 1 — Những kiến thức cần nhớ" maxLength={200} value={input.title} onChange={e => setInput({ ...input, title: e.target.value })}/></label>
      <label>Chủ đề<input disabled={!canSetCategory} maxLength={100} placeholder="Ví dụ: Giao tiếp hàng ngày" list="class-video-categories" value={category} onChange={e => setCategory(e.target.value)}/><datalist id="class-video-categories">{[...new Set(videos.map(v => v.category).filter(Boolean))].map(c => <option key={c} value={c}/>)}</datalist></label>
      {!editing && <label>Nguồn video<select value={source} onChange={e => setSource(e.target.value as "sftp" | "youtube")} disabled={busy}>
        <option value="sftp">Tải video riêng tư lên</option><option value="youtube">Liên kết YouTube</option>
      </select></label>}
      {source === "youtube" ? <label>Liên kết YouTube<input disabled={mode === "permissions" && !canManage} required type="url" placeholder="https://www.youtube.com/watch?v=..." value={input.url} onChange={e => setInput({ ...input, url: e.target.value })}/></label>
                : !editing && <label className="class-upload-field class-field-wide"><span className="class-upload-symbol" aria-hidden="true">↑</span><strong>{file ? file.name : "Chọn video để tải lên"}</strong><span>MP4 hoặc WebM · Tối đa 1 GiB</span><input aria-label="Chọn file video MP4 hoặc WebM" key={fileInputKey} required type="file" accept="video/mp4,video/webm,.mp4,.webm" disabled={busy} onChange={e => setFile(e.target.files?.[0])}/></label>}
      <label>Ai được xem?<select disabled={!canManageAudience} value={input.audience} onChange={e => setInput({ ...input, audience: e.target.value as ClassVideoInput["audience"] })}>
        <option value="all">Tất cả thành viên lớp</option><option value="selected">Chọn thành viên</option>
      </select></label>
      {input.audience === "selected" && <fieldset className="class-field-wide"><legend>Thành viên được xem (chủ lớp và người quản lý quyền xem luôn có quyền)</legend>
        {members.filter(m => m.role !== "owner").map(m => <label key={m.userId} style={{ display: "block" }}>
          <input disabled={!canManageAudience} type="checkbox" checked={input.viewerIds.includes(m.userId)} onChange={e => setInput({ ...input, viewerIds: e.target.checked ? [...input.viewerIds, m.userId] : input.viewerIds.filter(id => id !== m.userId) })}/> {m.name || `Thành viên #${m.userId}`}
        </label>)}
      </fieldset>}
      {source === "sftp" && !editing && <small className="class-field-wide">Video sẽ được xử lý sau khi tải lên để sẵn sàng phát cho lớp.</small>}
      {busy && source === "sftp" && !editing && <progress className="class-field-wide" value={uploadProgress} max={100} aria-label="Tiến độ tải video"/>}
      <div className="class-form-actions class-field-wide"><button className="primary-button" disabled={busy}>{busy ? source === "sftp" && !editing ? uploadProgress === 100 ? "Đang hoàn tất tải lên..." : `Đang tải video... ${uploadProgress}%` : "Đang lưu..." : editing ? "Lưu thay đổi" : "+ Thêm video"}</button>
        {(editing || showUploadForm) && <button type="button" className="ghost-button" disabled={busy} onClick={() => { setEditing(undefined); setShowUploadForm(false); setInput(emptyInput); setSource("sftp"); setCategory(""); }}>Hủy</button>}
      </div>
    </form>}
    {mode !== "upload" && <>
    <div className="video-library-toolbar">
      <div className="class-list-heading"><h3>{mode === "permissions" ? "Quản lý quyền xem" : "Tất cả video"}</h3><span>{filtered.length}{filtered.length !== videos.length ? ` / ${videos.length}` : ""} video</span></div>
      <label className="video-library-search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" aria-label="Tìm video" placeholder="Tìm kiếm video theo tiêu đề…" value={search} onChange={event => setSearch(event.target.value)}/></label>
    </div>
    {allCategories.length > 1 && <div className="video-category-filters" role="group" aria-label="Lọc theo chủ đề">
      {["", ...allCategories].map(name => <button type="button" key={name} aria-pressed={filterCategory === name} onClick={() => setFilterCategory(name)}>{name || "Tất cả"}</button>)}
    </div>}
    {loading ? <p role="status">Đang tải video...</p> : videos.length === 0 && !error ? <div className="empty-state"><span className="class-empty-icon" aria-hidden="true">▷</span><h3>Góc học tập đang chờ bạn</h3><p>Những video được chia sẻ với bạn sẽ xuất hiện tại đây.</p></div> : null}
    {!loading && videos.length > 0 && filtered.length === 0 && <div className="video-search-empty"><h3>Không tìm thấy video phù hợp</h3><p>Thử từ khóa khác hoặc chọn lại chủ đề.</p><button type="button" className="ghost-button" onClick={() => { setSearch(""); setFilterCategory(""); }}>Xóa bộ lọc</button></div>}
    {categories.map(name => <section key={name} className="video-category"><h3>{name}<span>{filtered.filter(video => (video.category || "Video khác") === name).length}</span></h3><ul className="video-library-grid">
      {filtered.filter(v => (v.category || "Video khác") === name).map(video => <li key={video.id} className="video-library-card">
        <button type="button" className="video-library-open" aria-label={`Xem video: ${video.title}`} aria-busy={openingId === video.id} disabled={openingId === video.id || video.processingState === "processing" || video.processingState === "failed"} onClick={() => void openVideo(video)}>
          <span className="video-thumbnail">{video.youtubeId ? <img src={`https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`} alt="" loading="lazy"/> : <span className="video-thumbnail-art" aria-hidden="true"><svg width="60" height="60" viewBox="0 0 64 64" fill="none"><rect x="9" y="14" width="46" height="36" rx="9" stroke="currentColor" strokeWidth="2"/><path d="m27 24 13 8-13 8V24Z" fill="currentColor"/></svg></span>}
            <span className="video-card-source">{video.source === "sftp" ? "Bài giảng" : "YouTube"}</span>
            <span className="video-thumbnail-play" aria-hidden="true">{openingId === video.id ? <span className="video-opening-spinner"/> : <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="m8 5 11 7-11 7V5Z"/></svg>}</span>
          </span>
          <span className="video-card-copy"><strong>{video.title}</strong><small>{openingId === video.id ? "Đang mở video…" : video.source === "sftp" ? "Video của lớp" : "Video từ YouTube"}</small><span className="video-card-watch">Xem video <span aria-hidden="true">→</span></span></span>
        </button>
        {video.processingState === "processing" && <VideoProcessingProgress video={video}/>}
        {video.processingState === "failed" && <span role="status">Xử lý thất bại. Hãy xóa và tải lại video.</span>}
        {(canManage || canDelete || canManageAudience) && (
          <div className="video-card-admin-bar">
            {mode === "permissions" && (
              <span className="class-audience-badge">
                {video.audience === "all" ? "Cả lớp" : `${video.viewerIds.length} người được chọn`}
              </span>
            )}
            <div className="video-card-admin-actions">
              {(canManage || canManageAudience) && (
                <button
                  type="button"
                  className="ghost-button small"
                  disabled={busy}
                  onClick={() => {
                    setShowUploadForm(false);
                    setEditing(video.id);
                    setCategory(video.category || "");
                    setSource(video.source === "sftp" ? "sftp" : "youtube");
                    setInput({
                      title: video.title,
                      url: video.youtubeId ? `https://www.youtube.com/watch?v=${video.youtubeId}` : "",
                      audience: video.audience,
                      viewerIds: video.viewerIds,
                    });
                  }}
                >
                  {mode === "permissions" ? "Sửa / Quyền xem" : "Sửa"}
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  className="danger-button small"
                  disabled={busy}
                  aria-label={`Xóa video: ${video.title}`}
                  onClick={async () => {
                    if (!token || !confirm(`Xóa video "${video.title}" khỏi lớp?`))
                      return;
                    setBusy(true);
                    setError("");
                    setSuccess("");
                    try {
                      await classVideoApi.remove(token, classId, video.id);
                      if (editing === video.id) {
                        setEditing(undefined);
                        setInput(emptyInput);
                      }
                      await refresh();
                      setSuccess("Đã xóa video khỏi lớp.");
                    }
                    catch (err) {
                      setError(err instanceof Error ? err.message : "Không xóa được video");
                    }
                    finally {
                      setBusy(false);
                    }
                  }}
                >
                  Xóa
                </button>
              )}
            </div>
          </div>
        )}
      </li>)}
    </ul></section>)}
    </>}
    {playing && playing.source === "sftp" && mode !== "upload" && <VideoWatchDialog video={playing} error={playbackError} onClose={() => { setPlaying(undefined); setPlaybackURL(""); setPlaybackError(""); }}>
      <Suspense fallback={<div className="video-player-loading" role="status">Đang tải trình phát video…</div>}>
      {playing.source === "sftp" ? <PrivateVideoPlayer key={playing.id} title={playing.title} url={playbackURL} token={token ?? ""} classId={classId} videoId={playing.id} onError={setPlaybackError}/>
                : <iframe key={playing.id} title={playing.title} src={`https://www.youtube-nocookie.com/embed/${playing.youtubeId}?rel=0`} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>}
      </Suspense>
    </VideoWatchDialog>}
    {playing && playing.source!=="sftp" && mode!=="upload" && <Suspense fallback={<div className="video-player-loading" role="status">Đang mở không gian học…</div>}><YouTubeLearningDialog key={playing.id} video={playing} classId={classId} token={token} canEditSubtitles={canEditSubtitles} onClose={()=>setPlaying(undefined)}/></Suspense>}

  </div>;
}
