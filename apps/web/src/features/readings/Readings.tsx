import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../lib/api/client";
import { useAuth } from "../auth/AuthContext";
import ReadingQuiz, { useReadingProfile } from "./ReadingQuiz";
import "./readings.css";

type Article = {
  lesson?: [string, string, string, string];
  id: string;
  title: string;
  publishedAt: string;
  url: string;
  text: string;
};
function lesson(a: Article) {
  return a.lesson;
}
function date(a: Article) {
  return new Date(a.publishedAt).toLocaleDateString("vi-VN");
}
export default function Readings() {
  const { user, token } = useAuth();
  const profile = useReadingProfile();
  const [query, search] = useState("");
  const [selected, select] = useState("");
  const [size, zoom] = useState(22);
  const [translate, toggle] = useState(false);
  const [original, source] = useState(true);
  const {
    data = [],
    isPending,
    isError,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["readings", user?.id, user?.role],
    enabled: !!token,
    staleTime: 60000,
    queryFn: ({ signal }) =>
      apiFetch<Article[]>("/v1/me/readings", token, { signal }),
  });
  const rows = data.filter((a) =>
    [a.title, ...(lesson(a) ?? [])]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  const current = rows.find((a) => a.id === selected) ?? rows[0];
  const entry = current && lesson(current);
  const showSource = !!current?.text && (original || !entry);
  const text = showSource ? current.text : entry?.[2];
  const index = rows.indexOf(current);
  function open(a: Article) {
    select(a.id);
    source(true);
    toggle(false);
  }
  return (
    <section className="reader">
      <header>
        <div>
          <span>日本語　 /　 LUYỆN ĐỌC</span>
          <h1>Bài đọc tiếng Nhật</h1>
        </div>
        <button disabled={isFetching} onClick={() => void refetch()}>
          {isFetching ? "Đang tải…" : "↻  Làm mới"}
        </button>
      </header>
      {isPending || isError || !data.length ? (
        <div role="status" className="rd-empty">
          {isPending
            ? "Đang tải thư viện…"
            : isError
              ? "Không tải được bài đọc. Hãy thử làm mới."
              : "Chưa có bài đọc. Hãy làm mới sau khi đồng bộ."}
        </div>
      ) : (
        <div className="rd-layout">
          <aside>
            <input
              type="search"
              placeholder="Tìm tiếng Nhật hoặc tiếng Việt"
              aria-label="Tìm bài đọc"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                source(true);
                toggle(false);
              }}
            />
            <div className="rd-count">{rows.length} bài · Mới nhất trước</div>
            <div className="rd-items">
              {rows.map((a) => {
                const pair = a.text ? undefined : lesson(a);
                const title =
                  pair?.[0] ?? a.title.replace(/^1分間スピーチ[：:]/, "");
                return (
                  <button
                    key={a.id}
                    aria-pressed={current.id === a.id}
                    onClick={() => open(a)}
                  >
                    <b lang="ja">{title.slice(0, 1)}</b>
                    <span>
                      <strong lang="ja">{title}</strong>
                      <small>
                        {profile.data?.ready?.includes(a.id) && a.text
                          ? "● Có bài ôn mới · "
                          : ""}
                        {pair?.[1] ?? date(a)}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
          {!current ? (
            <div className="rd-empty">
              Không tìm thấy bài phù hợp.{" "}
              <button onClick={() => search("")}>Xóa tìm kiếm</button>
            </div>
          ) : (
            <article key={current.id}>
              <div className="rd-cover">
                <svg viewBox="0 0 240 165" aria-hidden="true">
                  <circle cx="156" cy="70" r="42" fill="#ffc78a" />
                  <path d="M0 165L106 54L216 165" fill="#7ac0b0" />
                  <path
                    d="M72 90L106 54L141 89L114 80L103 89L92 81Z"
                    fill="#effffa"
                  />
                  <path d="M0 165Q58 111 120 131T240 85V165" fill="#39897e" />
                  <path
                    d="M65 165Q124 111 184 127T240 118V165"
                    fill="#21645e"
                  />
                </svg>
                <span>
                  {showSource ? "1MINUTE-NETA" : "HQUIZLET"}　 /　{" "}
                  {date(current)}
                </span>
                <h2 lang="ja">
                  {showSource ? current.title : (entry?.[0] ?? current.title)}
                </h2>
                {!showSource && entry && <div>{entry[1]} · Bài tự soạn</div>}
              </div>
              <div className="rd-body">
                {entry && !current.text && (
                  <div className="rd-vi">
                    Tài khoản #{user?.id} chưa có quyền xem toàn văn RSS tại
                    đây. Đây là bài luyện tập riêng.{" "}
                    <a
                      href={current.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Đọc bài gốc trên 1minute-neta.com ↗
                    </a>
                  </div>
                )}
                {text && (
                  <>
                    <div className="rd-tools">
                      <button
                        aria-label="Giảm cỡ chữ"
                        disabled={size <= 16}
                        onClick={() => zoom(size - 2)}
                      >
                        A−
                      </button>
                      <button
                        aria-label="Tăng cỡ chữ"
                        disabled={size >= 34}
                        onClick={() => zoom(size + 2)}
                      >
                        A+
                      </button>
                      {entry && !showSource && (
                        <button
                          aria-pressed={translate}
                          onClick={() => toggle(!translate)}
                        >
                          {translate ? "Ẩn bản dịch" : "Dịch nghĩa"}
                        </button>
                      )}
                      {entry && current.text && (
                        <button
                          onClick={() => {
                            source(!showSource);
                            toggle(false);
                          }}
                        >
                          {showSource ? "Bài luyện riêng" : "Bài gốc"}
                        </button>
                      )}
                    </div>
                    {text.split("\n").map((line, i) => (
                      <div key={i}>
                        <p lang="ja" style={{ fontSize: size }}>
                          {line}
                        </p>
                        {entry && !showSource && translate && (
                          <div className="rd-vi">{entry[3].split("\n")[i]}</div>
                        )}
                      </div>
                    ))}
                  </>
                )}
                {!text && (
                  <p>
                    Bài này chưa có bản luyện tập. Bạn có thể đọc trực tiếp tại
                    trang nguồn.
                  </p>
                )}
                <a href={current.url} target="_blank" rel="noopener noreferrer">
                  {entry && !showSource ? "Chủ đề tham khảo" : "Đọc bài gốc"} ·
                  1minute-neta.com ↗
                </a>
                {text && (
                  <ReadingQuiz
                    key={current.id + String(showSource)}
                    source={current.id}
                    variant={showSource ? "rss" : "practice"}
                    text={text}
                  />
                )}
                <footer>
                  <button
                    disabled={index <= 0}
                    onClick={() => open(rows[index - 1])}
                  >
                    ← Bài trước
                  </button>
                  <small>
                    {index + 1} / {rows.length}
                  </small>
                  <button
                    disabled={index === rows.length - 1}
                    onClick={() => open(rows[index + 1])}
                  >
                    Bài sau →
                  </button>
                </footer>
              </div>
            </article>
          )}
        </div>
      )}
    </section>
  );
}
