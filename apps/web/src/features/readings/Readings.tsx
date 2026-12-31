import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../lib/api/client";
import { useAuth } from "../auth/AuthContext";
import ReadingQuiz, { useReadingProfile } from "./ReadingQuiz";
import "./readings.css";

type Article = {
  id: string;
  title: string;
  publishedAt: string;
  url: string;
  text: string;
};
function date(a: Article) {
  return new Date(a.publishedAt).toLocaleDateString("vi-VN");
}
export default function Readings() {
  const { user, token } = useAuth();
  const profile = useReadingProfile();
  const [query, search] = useState("");
  const [selected, select] = useState("");
  const [size, zoom] = useState(22);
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
    [a.title, a.text]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  const current = rows.find((a) => a.id === selected) ?? rows[0];
  const text = current?.text;
  const index = rows.indexOf(current);
  function open(a: Article) {
    select(a.id);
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
              placeholder="Tìm tiêu đề hoặc nội dung"
              aria-label="Tìm bài đọc"
              value={query}
              onChange={(e) => {
                search(e.target.value);
              }}
            />
            <div className="rd-count">{rows.length} bài · Mới nhất trước</div>
            <div className="rd-items">
              {rows.map((a) => {
                const title = a.title.replace(/^1分間スピーチ[：:]/, "");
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
                        {date(a)}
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
                  1MINUTE-NETA · RSS /                   {date(current)}
                </span>
                <h2 lang="ja">
                  {current.title}
                </h2>
              </div>
              <div className="rd-body">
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
                    </div>
                    {text.split("\n").map((line, i) => (
                      <div key={i}>
                        <p lang="ja" style={{ fontSize: size }}>
                          {line}
                        </p>
                      </div>
                    ))}
                  </>
                )}
                {!text && (
                  <p>
                    Mở trang nguồn bên dưới để đọc toàn văn.
                  </p>
                )}
                <a href={current.url} target="_blank" rel="noopener noreferrer">
                  Đọc bài gốc ·
                  1minute-neta.com ↗
                </a>
                {text && (
                  <ReadingQuiz
                    key={current.id}
                    source={current.id}
                    variant="rss"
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
