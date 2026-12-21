import { useEffect, useMemo, useState } from "react";
import { classStream, type StreamPost, type StreamComment } from "../../lib/api/classStream";
import { useAuth } from "../auth/AuthContext";
import "./ClassStream.css";

const labels = {
  announcement: "Thông báo", assignment_created: "Bài tập mới",
  study_set_added: "Học phần mới", live_started: "Buổi học trực tiếp",
};

function relative(date: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(date)) / 60000));
  if (!minutes) return "Vừa xong";
  if (minutes < 60) return minutes + " phút trước";
  if (minutes < 1440) return Math.floor(minutes / 60) + " giờ trước";
  return Math.floor(minutes / 1440) + " ngày trước";
}

type Props = { classId: number; actions: string[] };

export function ClassStream(props: Props) {
  const { user, token } = useAuth();
  if (!props.actions.includes("class-stream:Read")) return <p>Bạn không có quyền xem bảng tin.</p>;
  return <Feed key={props.classId + "-" + user?.id} {...props} token={token} uid={user?.id} />;
}

function Feed({ classId, actions, token, uid }: Props & { token: string; uid?: number }) {
  const api = useMemo(() => classStream(token, classId), [token, classId]);
  const [posts, setPosts] = useState<StreamPost[]>([]);
  const [cursor, setCursor] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const mod = actions.includes("class-stream:Moderate");

  useEffect(() => {
    let active = true;
    setBusy(true);
    api.list().then(page => {
      if (!active) return;
      setPosts(page.posts);
      setCursor(page.nextCursor);
    }).catch(() => {
      if (active) setError("Không tải được bảng tin.");
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [api]);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await task(); }
    catch { setError("Không thể hoàn tất thao tác. Vui lòng thử lại."); }
    finally { setBusy(false); }
  }

  async function load(more = false) {
    const page = await api.list(more ? cursor : undefined);
    setPosts(old => more ? old.concat(page.posts.filter(p => !old.some(x => x.id === p.id))) : page.posts);
    setCursor(page.nextCursor);
  }

  return <section className="class-stream" aria-label="Bảng tin lớp" aria-busy={busy}>
    {actions.includes("class-stream:Post") && <form onSubmit={e => {
      e.preventDefault();
      const form = e.currentTarget;
      const data = new FormData(form);
      const body = String(data.get("body")).trim();
      if (body) void run(async () => {
        await api.create(String(data.get("title")), body, data.has("pin"));
        form.reset();
        await load();
      });
    }}>
      <input name="title" aria-label="Tiêu đề" placeholder="Tiêu đề (tuỳ chọn)" maxLength={200} />
      <textarea name="body" aria-label="Thông báo" required placeholder="Chia sẻ với lớp…" />
      <footer>
        {mod && <label><input type="checkbox" name="pin" /> Ghim lên đầu</label>}
        <button disabled={busy}>Đăng thông báo</button>
      </footer>
    </form>}
    {error && <div role="alert">{error} <button disabled={busy} onClick={() => run(() => load())}>Tải lại</button></div>}
    {!busy && !error && !posts.length && <p>Chưa có bài đăng nào.</p>}
    {posts.map(post => <StreamCard key={post.id} {...{post, api, uid, mod, busy, run}}
      canComment={actions.includes("class-stream:Comment")} reload={load} />)}
    {busy && <span role="status">Đang xử lý…</span>}
    {cursor && <button disabled={busy} onClick={() => run(() => load(true))}>Xem bài cũ hơn</button>}
  </section>;
}

export function StreamCard({ post, api, uid, mod, busy, run, canComment, reload }: {
  post: StreamPost; api: ReturnType<typeof classStream>; uid?: number;
  mod: boolean; busy: boolean; canComment: boolean;
  run: (task: () => Promise<void>) => Promise<void>; reload: () => Promise<void>;
}) {
  const [all, setAll] = useState<StreamComment[]>();
  const [draft, setDraft] = useState("");
  const [expanded, setExpanded] = useState(false);
  const comments = all ?? post.comments;
  const count = all?.length ?? post.commentCount;
  const refresh = async () => {
    setAll(await api.comments(post.id));
    setExpanded(true);
  };
  const send = () => {
    if (!draft.trim()) return;
    void run(async () => {
      await api.comment(post.id, draft.trim());
      setDraft("");
      await refresh();
    });
  };
  return <article data-pinned={post.pinned}>
    <header>
      {post.pinned && <strong>Ghim</strong>}
      <span>{labels[post.kind]}</span>
      <b>{post.authorName || "Thành viên #" + post.authorId}</b>
      <time dateTime={post.createdAt} title={new Date(post.createdAt).toLocaleString("vi-VN")}>{relative(post.createdAt)}</time>
      {mod && <button disabled={busy} onClick={() => run(async () => {
        await api.update(post.id, { pinned: !post.pinned });
        await reload();
      })}>{post.pinned ? "Bỏ ghim" : "Ghim bài"}</button>}
      {(mod || uid === post.authorId) && <button disabled={busy} onClick={() => {
        if (confirm("Xóa bài đăng và tất cả bình luận?")) void run(async () => {
          await api.remove(post.id);
          await reload();
        });
      }}>Xóa bài</button>}
    </header>
    {post.title && <h3>{post.title}</h3>}
    {post.body && <p>{post.body}</p>}
    {count > 3 ? <button aria-expanded={expanded} disabled={busy}
      onClick={() => expanded ? setExpanded(false) : run(refresh)}>
      {expanded ? "Thu gọn" : "Xem tất cả " + count + " bình luận"}
    </button> : <small>{count} bình luận</small>}
    {(expanded ? comments : comments.slice(-3)).map(c => <div className="stream-reply" key={c.id}>
      <b>{c.authorName || "Thành viên #" + c.authorId}</b> <time dateTime={c.createdAt}>{relative(c.createdAt)}</time>
      {(mod || uid === c.authorId) && <button disabled={busy} onClick={() => {
        if (confirm("Xóa bình luận này?")) void run(async () => {
          await api.removeComment(post.id, c.id);
          await refresh();
        });
      }}>Xóa bình luận</button>}
      <p>{c.body}</p>
    </div>)}
    {canComment && <footer>
      <textarea rows={1} disabled={busy} aria-label="Bình luận" placeholder="Viết bình luận… (Ctrl+Enter)"
        value={draft} onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); send(); }
        }} />
      <button disabled={busy || !draft.trim()} onClick={send}>Gửi</button>
    </footer>}
  </article>;
}
