import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { apiFetch } from "../../lib/api/client";

type Profile = {
  enabled: boolean;
  tags: { name: string; count: number; missed: number }[];
  daily: boolean;
  dailyTag: string;
  canSchedule: boolean;
  ready: string[];
};
type Item = {
  stem: string;
  choices: string[];
  answer?: number;
  why?: string;
  evidence?: string;
};
type Quiz = { id: number; questions: Item[]; answers?: number[] };
const path = "/v1/me/reading-quiz";

export function useReadingProfile() {
  const { token, user } = useAuth();
  return useQuery({
    queryKey: ["reading-quiz", user?.id],
    enabled: !!token,
    staleTime: 60000,
    retry: 1,
    queryFn: ({ signal }) => apiFetch<Profile>(path, token, { signal }),
  });
}

// Local sentence ordering exercise when no model has been configured.
export function orderQuiz(text: string): Quiz {
  const sentences = text
    .split(/[。！？\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const options = Array.from(new Set(sentences)).slice(0, 4);
  if (options.length < 2) return { id: 0, questions: [] };
  return {
    id: 0,
    questions: options.slice(0, 3).map((s, i) => {
      const choices = [...options];
      for (let j = choices.length - 1; j > 0; j--) {
        const k = Math.floor(Math.random() * (j + 1));
        [choices[j], choices[k]] = [choices[k], choices[j]];
      }
      return {
        stem:
          i === 0
            ? "Bài đọc mở đầu bằng câu nào?"
            : "Câu nào xuất hiện ngay sau câu “" + options[i - 1] + "”?",
        choices,
        answer: choices.indexOf(s),
        evidence: s,
        why: "Câu thứ " + (i + 1) + " trong đoạn đọc.",
      };
    }),
  };
}

export default function ReadingQuiz({
  source,
  variant,
  text,
}: {
  source: string;
  variant: "rss" | "practice";
  text: string;
}) {
  const { token } = useAuth();
  const { data: p, isError, refetch } = useReadingProfile();
  const [chosen, setChosen] = useState<string>();
  const [consent, agree] = useState(false);
  const [quiz, setQuiz] = useState<Quiz>();
  const [picks, pick] = useState<number[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const tag = chosen ?? (p?.daily ? p.dailyTag : "");
  const post = <T,>(data: object) =>
    apiFetch<T>(path, token, { method: "POST", body: JSON.stringify(data) });
  const [notice, notify] = useState("");
  async function updateKey(key?:string) {
    if (busy) return;
    wait(true);fail("");notify("");
    try {
      await post(key===undefined?{action:"deleteKey"}:{action:"saveKey",key});
      agree(false);
      await refetch();
      notify(key===undefined?"Đã xóa khóa và tắt lịch.":"Đã lưu khóa. NVIDIA sẽ kiểm tra khi bạn tạo bài.");
    } catch (e) {
      fail(e instanceof Error?e.message:"Không lưu được khóa.");
    } finally {wait(false)}
  }
  async function run(action: "create" | "schedule" | "submit") {
    if (busy) return;
    wait(true);
    fail("");
    try {
      if (action === "schedule") {
        await post({ action, consent, daily: !p?.daily, tag });
        await refetch();
      } else if (action === "create") {
        const q = await post<Quiz>({ action, source, variant, tag, consent });
        setQuiz(q);
        pick(q.answers ?? []);
      } else if (quiz) {
        if (!quiz.id) setQuiz({ ...quiz, answers: picks });
        else {
          setQuiz(await post<Quiz>({ action, id: quiz.id, answers: picks }));
          void refetch();
        }
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : "Không tải được câu hỏi.");
    } finally {
      wait(false);
    }
  }
  const done = !!quiz?.answers;
  return (
    <section className="rq" aria-label="Luyện đọc hiểu">
      <div className="rq-heading">
        <strong>Luyện đọc hiểu</strong>
        <span>
          {quiz ? (quiz.id ? "Qwen4-35B-A3B" : "Ôn thứ tự câu") : "3 câu hỏi"}
        </span>
      </div>
      {!quiz && (
        <>
          {isError ? (
            <button onClick={() => void refetch()}>
              Thử tải lại hồ sơ ôn tập
            </button>
          ) : (
            p?.tags && (
              <>
                <details className="rq-key" open={!p.enabled}>
                  <summary>NVIDIA · {p.enabled?"Đã lưu khóa cá nhân":"Thêm khóa cá nhân"}</summary>
                  <p>Qwen4-35B-A3B dùng hạn mức NVIDIA của bạn. Khóa được mã hóa trên máy chủ. <a href="https://build.nvidia.com/qwen/qwen4-35b-a3b" target="_blank" rel="noreferrer">Lấy khóa ↗</a></p>
                  <form className="rd-tools" onSubmit={e=>{e.preventDefault();const form=e.currentTarget; const key=String(new FormData(form).get("key")??"");form.reset();void updateKey(key)}}>
                    <input aria-label="Khóa API NVIDIA" name="key" type="password" autoComplete="off" required maxLength={300} placeholder="nvapi-… hoặc Bearer nvapi-…" />
                    <button className="rq-main" disabled={busy}>{p.enabled?"Thay khóa":"Lưu khóa"}</button>
                    {p.enabled&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm("Xóa khóa NVIDIA và tắt lịch tạo bài?"))void updateKey()}}>Xóa khóa</button>}
                  </form>
                </details>
                {notice&&<small role="status">{notice}</small>}
                <label>
                  Tag từ quiz của bạn
                  <select
                    value={tag}
                    disabled={busy || p.daily}
                    onChange={(e) => setChosen(e.target.value)}
                  >
                    <option value="">Tự động · Ưu tiên câu hay sai</option>
                    {p.tags.map((t) => (
                      <option key={t.name} value={t.name}>
                        {t.name} · {t.count} câu · {t.missed} lần sai
                      </option>
                    ))}
                  </select>
                </label>
                <small>
                  {p.tags.length
                    ? "Dựa trên câu đọc hiểu trong quiz bạn tạo và lỗi 90 ngày gần đây."
                    : "Chưa có tag đọc hiểu. Thêm tag cho câu hỏi dạng đoạn văn trong quiz của bạn để chọn dạng cần ôn."}
                </small>
                {p.enabled ? (
                  <>
                    <label className="rq-check">
                      <input
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => agree(e.target.checked)}
                      />{" "}
                      <span>
                        Tôi có quyền sử dụng nội dung này và đồng ý gửi bài đọc,
                        tag, trích đoạn quiz và câu hay sai tới NVIDIA
                        (Qwen4-35B-A3B){p.daily ? "" : " khi tạo bài"}. Không
                        gửi thông tin nhạy cảm.
                      </span>
                    </label>
                    <div className="rd-tools">
                      <button
                        className="rq-main"
                        disabled={busy || !consent}
                        onClick={() => void run("create")}
                      >
                        {busy
                          ? "Đang xử lý…"
                          : variant === "rss" && p.ready.includes(source)
                            ? "Mở bộ câu hỏi"
                            : "Tạo hoặc mở câu hỏi AI"}
                      </button>
                      {p.canSchedule && (variant === "rss" || p.daily) && (
                        <button
                          disabled={busy || (!p.daily && !consent)}
                          onClick={() => void run("schedule")}
                        >
                          {p.daily
                            ? "Tắt lịch hằng ngày"
                            : "Bật tạo mỗi ngày lúc 7h"}
                        </button>
                      )}
                    </div>
                    {p.canSchedule && (
                      <small>
                        {p.daily ? "Đang bật. Tắt lịch để đổi tag. " : ""}Lịch
                        dùng bài RSS chưa luyện và mẫu quiz theo tag đã chọn,
                        gửi tự động mỗi ngày từ 07:00 (giờ Việt Nam).
                      </small>
                    )}
                  </>
                ) : (
                  <small>
                    NVIDIA AI chưa được cấu hình. Bạn vẫn có thể luyện thứ tự
                    câu ngay trên thiết bị.
                  </small>
                )}
              </>
            )
          )}
          <button
            disabled={busy}
            onClick={() => {
              const q = orderQuiz(text);
              if (q.questions.length) {
                setQuiz(q);
                pick([]);
                fail("");
              } else fail("Đoạn này quá ngắn để luyện thứ tự câu.");
            }}
          >
            Luyện thứ tự câu · Không dùng AI
          </button>
        </>
      )}
      {quiz && (
        <>
          {done && (
            <h3 role="status">
              Đúng{" "}
              {
                quiz.questions.filter((q, i) => q.answer === quiz.answers?.[i])
                  .length
              }
              /{quiz.questions.length} câu
            </h3>
          )}
          {quiz.questions.map((item, i) => (
            <fieldset key={i} disabled={done || busy}>
              <legend>
                {i + 1}. {item.stem}
              </legend>
              {item.choices.map((s, j) => (
                <label
                  key={j}
                  className={
                    done && j === item.answer
                      ? "rq-right"
                      : done && picks[i] === j
                        ? "rq-wrong"
                        : ""
                  }
                >
                  <input
                    type="radio"
                    name={"reading-" + i}
                    checked={picks[i] === j}
                    onChange={() => {
                      const next = picks.slice();
                      next[i] = j;
                      pick(next);
                    }}
                  />
                  <span lang="ja">{s}</span>
                  {done && j === item.answer
                    ? " ✓"
                    : done && picks[i] === j
                      ? " ✗"
                      : ""}
                </label>
              ))}
              {done && (
                <div className="rq-feedback">
                  {item.why}
                  <blockquote lang="ja">{item.evidence}</blockquote>
                </div>
              )}
            </fieldset>
          ))}
          {!done && (
            <button
              className="rq-main"
              disabled={
                busy ||
                !quiz.questions.every((_, i) => Number.isInteger(picks[i]))
              }
              onClick={() => void run("submit")}
            >
              Chấm bài
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => {
              setQuiz(undefined);
              pick([]);
              fail("");
            }}
          >
            Đóng bài luyện
          </button>
        </>
      )}
      {error && <div role="alert">{error}</div>}
    </section>
  );
}
