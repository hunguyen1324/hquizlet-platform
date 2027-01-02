import React from "react";
import { useQuery } from "@tanstack/react-query";
import { kanjiNoteApi } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import "./kanji.css";

export type KanjiComponent = {
  char: string | null;
  position: string | null;
  radical: boolean;
  phonetic: boolean;
  children: KanjiComponent[];
};

type KanjiData = {
  strokes: string[];
  numbers: { x: number; y: number; n: string }[];
  tree: KanjiComponent;
};

const positions: Record<string, string> = {
  left: "trái",
  right: "phải",
  top: "trên",
  bottom: "dưới",
  nyo: "bao quanh",
  nyou: "bao quanh",
  tare: "bao phía trên",
  kamae: "bao quanh",
};

const NOTE_STORAGE_PREFIX = "hquizlet:kanji-note:";

/**
 * Returns true ONLY when the study set language is Japanese (ja-JP / ja / jp),
 * or when termLanguage is unset and the term contains Japanese Kana/Kanji.
 * Explicitly non-Japanese languages (en-US, vi-VN, zh-CN, ko-KR, etc.) return false.
 */
export function isJapaneseLanguage(termLanguage?: string, term = ""): boolean {
  const lang = termLanguage?.trim().toLowerCase();
  if (lang) {
    return (
      lang === "ja" ||
      lang.startsWith("ja-") ||
      lang.startsWith("ja_") ||
      lang === "jp" ||
      lang.includes("japan") ||
      lang.includes("日本語")
    );
  }
  return /[\u3040-\u30ff\u4e00-\u9faf]/.test(term);
}

export function kanjiCharacters(term: string) {
  return [
    ...new Set(
      Array.from(term).filter((char) => /\p{Unified_Ideograph}/u.test(char)),
    ),
  ];
}

/**
 * Extracts ONLY the direct top-level radicals / components of a Kanji
 * (skipping deep sub-stroke decomposition).
 */
export function extractMainComponents(root: KanjiComponent, targetChar?: string): KanjiComponent[] {
  const direct: KanjiComponent[] = [];

  function collectImmediate(node: KanjiComponent) {
    for (const child of node.children ?? []) {
      if (child.char && child.char !== targetChar) {
        direct.push(child);
      } else if (!child.char && child.children?.length) {
        collectImmediate(child);
      }
    }
  }

  // Unwrap wrapper root node if it represents the character itself or an empty group
  if (!root.char || root.char === targetChar) {
    collectImmediate(root);
  } else {
    direct.push(root);
  }

  // Deduplicate identical consecutive chars while preserving position/radical info
  const seen = new Set<string>();
  const unique: KanjiComponent[] = [];
  for (const item of direct) {
    const key = `${item.char ?? ""}:${item.position ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  if (unique.length === 0 && root.char) {
    return [{ ...root, children: [] }];
  }
  return unique;
}

function readLocalNote(char: string): string {
  try {
    return window.localStorage.getItem(NOTE_STORAGE_PREFIX + char) ?? "";
  } catch {
    return "";
  }
}

function writeLocalNote(char: string, note: string) {
  try {
    if (note.trim()) window.localStorage.setItem(NOTE_STORAGE_PREFIX + char, note);
    else window.localStorage.removeItem(NOTE_STORAGE_PREFIX + char);
  } catch {
    // ignore storage errors
  }
}

function buildMnemonicTemplate(char: string, parts: KanjiComponent[]): string {
  const partDesc = parts
    .filter((p) => p.char)
    .map((p) => {
      const pos = p.position ? ` ở bên ${positions[p.position] ?? p.position}` : "";
      return `bộ ${p.char} (...)${pos}`;
    })
    .join(" và ");
  return [
    `Chữ ${char} (...) mang nghĩa là ...`,
    `Cấu tạo thành phần. Chữ ${char} được ghép từ ${partDesc || `chính bộ ${char}`}.`,
    `Câu chuyện ghi nhớ. ...`,
    `Nguồn gốc chữ gốc. ...`,
  ].join("\n\n");
}

function KanjiMnemonicSection({
  char,
  parts,
}: {
  char: string;
  parts: KanjiComponent[];
}) {
  const { token } = useAuth();
  const [savedNote, setSavedNote] = React.useState(() => readLocalNote(char));
  const [draft, setDraft] = React.useState(() => readLocalNote(char));
  const [editing, setEditing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const local = readLocalNote(char);
    setSavedNote(local);
    setDraft(local);
    setEditing(false);
    setFeedback(null);
    setError(null);

    if (!token) return;
    const controller = new AbortController();
    kanjiNoteApi
      .get(token, char, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const remote = res.note ?? "";
        if (remote) {
          setSavedNote(remote);
          setDraft(remote);
          writeLocalNote(char, remote);
        }
      })
      .catch(() => {
        // Keep local fallback note if offline or endpoint unavailable
      });
    return () => controller.abort();
  }, [char, token]);

  async function handleSave(nextText: string) {
    const trimmed = nextText.trim();
    setSaving(true);
    setError(null);
    setFeedback(null);
    writeLocalNote(char, trimmed);
    setSavedNote(trimmed);
    setDraft(trimmed);

    if (token) {
      try {
        await kanjiNoteApi.save(token, char, trimmed);
      } catch (err) {
        setError(err instanceof Error ? `${err.message} (đã lưu tạm trên trình duyệt)` : "Đã lưu tạm trên trình duyệt.");
        setSaving(false);
        setEditing(false);
        return;
      }
    }

    setSaving(false);
    setEditing(false);
    setFeedback(trimmed ? "Đã lưu gợi ý ghi nhớ" : "Đã xóa gợi ý ghi nhớ");
  }

  const paragraphs = savedNote
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <section className="kanji-mnemonic" aria-label="Gợi ý ghi nhớ">
      <div className="kanji-mnemonic-head">
        <h3>Gợi ý ghi nhớ cho chữ {char}</h3>
        {!editing && (
          <button
            type="button"
            className="kanji-mnemonic-edit-btn"
            onClick={() => {
              setDraft(savedNote);
              setEditing(true);
              setFeedback(null);
              setError(null);
            }}
          >
            {savedNote ? "Chỉnh sửa" : "+ Thêm gợi ý ghi nhớ"}
          </button>
        )}
      </div>

      {editing ? (
        <div className="kanji-mnemonic-editor">
          <div className="kanji-mnemonic-toolbar">
            <span className="kanji-mnemonic-tip">
              Nhập cấu tạo bộ thủ, câu chuyện liên tưởng hoặc nguồn gốc chữ để dễ nhớ lâu hơn.
            </span>
            <button
              type="button"
              className="kanji-template-btn"
              onClick={() => setDraft((prev) => (prev.trim() ? prev : buildMnemonicTemplate(char, parts)))}
            >
              Chèn khung mẫu
            </button>
          </div>
          <textarea
            className="kanji-mnemonic-textarea"
            rows={7}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Ví dụ:\nChữ ${char} (...) mang nghĩa là...\nCấu tạo thành phần. Ghép từ bộ...\nCâu chuyện ghi nhớ. ...\nNguồn gốc chữ gốc. ...`}
            disabled={saving}
            autoFocus
          />
          <div className="kanji-mnemonic-actions">
            {savedNote && (
              <button
                type="button"
                className="kanji-mnemonic-del-btn"
                disabled={saving}
                onClick={() => void handleSave("")}
              >
                Xóa gợi ý
              </button>
            )}
            <div className="kanji-mnemonic-actions-right">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setEditing(false);
                  setDraft(savedNote);
                  setError(null);
                }}
              >
                Hủy
              </button>
              <button
                type="button"
                className="kanji-mnemonic-save-btn"
                disabled={saving}
                onClick={() => void handleSave(draft)}
              >
                {saving ? "Đang lưu…" : "Lưu gợi ý"}
              </button>
            </div>
          </div>
        </div>
      ) : paragraphs.length > 0 ? (
        <div className="kanji-mnemonic-body">
          {paragraphs.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      ) : (
        <div className="kanji-mnemonic-empty">
          <p>
            Chưa có gợi ý ghi nhớ cho chữ <strong>{char}</strong>. Thêm câu chuyện liên tưởng từ các bộ thủ phía trên để nhớ nhanh hơn.
          </p>
        </div>
      )}

      {feedback && <p className="kanji-mnemonic-status" role="status">{feedback}</p>}
      {error && <p className="kanji-mnemonic-error" role="alert">{error}</p>}
    </section>
  );
}

function KanjiViewer({
  char,
  mode,
}: {
  char: string;
  mode: "components" | "strokes";
}) {
  const [step, setStep] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const [speed, setSpeed] = React.useState(1);
  const [numbers, setNumbers] = React.useState(true);
  const autoPlayedRef = React.useRef(false);
  const shard = char.codePointAt(0)!.toString(16).padStart(5, "0").slice(0, -2);
  const query = useQuery({
    queryKey: ["kanji-data", shard],
    staleTime: Infinity,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(
        `${import.meta.env.BASE_URL}kanji/${shard}.json`,
        { signal },
      );
      if (response.status === 404) return {} as Record<string, KanjiData>;
      if (!response.ok) throw new Error("Không tải được dữ liệu Kanji.");
      return (await response.json()) as Record<string, KanjiData>;
    },
  });
  const data = query.data?.[char];
  const total = data?.strokes.length ?? 0;

  // Auto-play stroke order immediately when opening the "Cách viết" dialog
  React.useEffect(() => {
    autoPlayedRef.current = false;
  }, [char, mode]);

  React.useEffect(() => {
    if (mode !== "strokes" || !total || autoPlayedRef.current) return;
    autoPlayedRef.current = true;
    setStep(1);
    setPlaying(true);
  }, [mode, total]);

  React.useEffect(() => {
    if (!playing || !total) return;
    const timer = window.setTimeout(() => {
      if (step >= total) setPlaying(false);
      else setStep(step + 1);
    }, 800 / speed);
    return () => window.clearTimeout(timer);
  }, [playing, step, speed, total]);

  if (query.isPending) return <p role="status">Đang tải dữ liệu…</p>;
  if (query.isError)
    return (
      <p role="alert">
        Không tải được dữ liệu.{" "}
        <button type="button" onClick={() => void query.refetch()}>
          Thử lại
        </button>
      </p>
    );
  if (!data) return <p>Chưa có dữ liệu cho chữ {char}.</p>;

  if (mode === "components") {
    const mainParts = extractMainComponents(data.tree, char);
    return (
      <div className="kanji-radicals-view">
        <div className="kanji-equation" aria-label={`Cấu tạo bộ thủ chính của ${char}`}>
          <div className="kanji-equation-target">
            <span className="kanji-equation-char">{char}</span>
            <small>{total} nét</small>
          </div>
          <span className="kanji-equation-op" aria-hidden="true">=</span>
          <div className="kanji-radical-chips">
            {mainParts.map((part, idx) => (
              <React.Fragment key={`${part.char ?? "p"}-${idx}`}>
                {idx > 0 && <span className="kanji-equation-op" aria-hidden="true">+</span>}
                <div className={`kanji-radical-chip${part.radical ? " is-radical" : ""}`}>
                  <strong>{part.char}</strong>
                  <div className="kanji-radical-chip-meta">
                    {part.radical && <span className="kanji-tag-radical">Bộ thủ</span>}
                    {part.phonetic && <span className="kanji-tag-phonetic">Âm đọc</span>}
                    {part.position && (
                      <small>{positions[part.position] ?? part.position}</small>
                    )}
                  </div>
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>

        <KanjiMnemonicSection char={char} parts={mainParts} />
      </div>
    );
  }

  return (
    <>
      <svg
        className="kanji-canvas"
        viewBox="0 0 109 109"
        role="img"
        aria-label={`Cách viết ${char}, nét ${step} trên ${total}`}
      >
        <path
          d="M0 54.5H109M54.5 0V109M0 0L109 109M109 0L0 109"
          stroke="#dfe5ef"
          strokeWidth=".5"
          strokeDasharray="2 2"
        />
        <g
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {data.strokes.map((d, index) => (
            <path key={`guide-${index}`} d={d} stroke="#e2e8f0" />
          ))}
          {data.strokes.slice(0, step).map((d, index) => (
            <path
              key={index === step - 1 ? `active-${step}-${playing}` : index}
              d={d}
              stroke={index === step - 1 ? "#3654de" : "currentColor"}
              pathLength="1"
              className={
                playing && index === step - 1
                  ? "kanji-active-stroke"
                  : undefined
              }
              style={{ animationDuration: `${700 / speed}ms` }}
            />
          ))}
        </g>
        {numbers &&
          data.numbers.slice(0, step).map((number, index) => (
            <text
              key={index}
              x={number.x}
              y={number.y}
              fontSize="5"
              fill="currentColor"
            >
              {number.n}
            </text>
          ))}
      </svg>
      <p role="status">
        Nét {step} / {total}
      </p>
      <div className="kanji-controls">
        <button
          type="button"
          onClick={() => {
            setStep(1);
            setPlaying(true);
          }}
        >
          Viết lại
        </button>
        <button
          type="button"
          disabled={step <= 1}
          onClick={() => {
            setPlaying(false);
            setStep(Math.max(1, step - 1));
          }}
        >
          Nét trước
        </button>
        <button
          type="button"
          onClick={() => {
            if (!playing) {
              if (step >= total || !step) setStep(1);
            }
            setPlaying(!playing);
          }}
        >
          {playing ? "Tạm dừng" : "Phát"}
        </button>
        <button
          type="button"
          disabled={step >= total}
          onClick={() => {
            setPlaying(false);
            setStep(step + 1);
          }}
        >
          Nét sau
        </button>
        <label>
          Tốc độ{" "}
          <select
            value={speed}
            onChange={(event) => setSpeed(Number(event.target.value))}
          >
            {[0.5, 1, 1.5, 2].map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={numbers}
            onChange={(event) => setNumbers(event.target.checked)}
          />{" "}
          Số thứ tự nét
        </label>
      </div>
    </>
  );
}

export function KanjiTools({ term, termLanguage }: { term: string; termLanguage?: string }) {
  const isJa = isJapaneseLanguage(termLanguage, term);
  const chars = isJa ? kanjiCharacters(term) : [];
  const [selected, setSelected] = React.useState<{
    char: string;
    mode: "components" | "strokes";
  } | null>(null);
  const dialog = React.useRef<HTMLDialogElement>(null);

  React.useEffect(() => {
    if (!selected) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.showModal();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [selected]);

  React.useEffect(() => {
    dialog.current?.close();
    setSelected(null);
  }, [term]);

  if (!chars.length) return null;

  return (
    <div className="kanji-tools" onClick={(event) => event.stopPropagation()}>
      {chars.map((char) => (
        <div className="kanji-tool-pair" key={char}>
          <button
            type="button"
            onClick={() => setSelected({ char, mode: "components" })}
          >
            Bộ thủ {char}
          </button>
          <button
            type="button"
            onClick={() => setSelected({ char, mode: "strokes" })}
          >
            Cách viết {char}
          </button>
        </div>
      ))}
      <dialog
        ref={dialog}
        className="kanji-dialog"
        onClose={() => setSelected(null)}
        onKeyDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            const r = event.currentTarget.getBoundingClientRect();
            if (
              event.clientX < r.left ||
              event.clientX > r.right ||
              event.clientY < r.top ||
              event.clientY > r.bottom
            )
              dialog.current?.close();
          }
        }}
      >
        {selected && (
          <>
            <header>
              <h2>
                {selected.mode === "components"
                  ? "Bộ thủ & Gợi ý ghi nhớ"
                  : "Thứ tự nét viết"}
                : {selected.char}
              </h2>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => dialog.current?.close()}
              >
                ×
              </button>
            </header>
            <KanjiViewer
              key={`${selected.char}-${selected.mode}`}
              {...selected}
            />
            <footer>
              Dữ liệu:{" "}
              <a
                href="https://kanjivg.tagaini.net/"
                target="_blank"
                rel="noreferrer"
              >
                KanjiVG
              </a>{" "}
              · Ulrich Apel và cộng tác viên ·{" "}
              <a href={`${import.meta.env.BASE_URL}kanji/LICENSE.txt`}>
                CC BY-SA 3.0
              </a>
            </footer>
          </>
        )}
      </dialog>
    </div>
  );
}
