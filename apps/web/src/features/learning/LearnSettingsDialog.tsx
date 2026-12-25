// LearnSettingsDialog — Comprehensive Learn options panel (inspired by quizlet-clone)
import React from "react";
import "./learning.css";

export type LearnQuestionType = "multipleChoice" | "written" | "trueFalse" | "audio";
export type AnswerWithOption = "term" | "definition" | "both";

export type LearnSettings = {
  questionTypes: LearnQuestionType[];
  perSession: number;
  mcqAnswerWith: AnswerWithOption;
  tfAnswerWith: AnswerWithOption;
  writtenAnswerWith: "term" | "definition";
  audioAnswerWith: AnswerWithOption;
  spellingCheck: boolean;
  showHints: boolean;
  audioOnly: boolean;
  playAudioBeforeAnswer: boolean;
  starredOnly: boolean;
  prioritizeSrs: boolean;
  kanjiGraphMode: boolean;
  ignoreParentheses: boolean;
  requireRetype: boolean;
};

export function defaultLearnSettings(totalCards: number): LearnSettings {
  return {
    questionTypes: ["multipleChoice", "written", "trueFalse", "audio"],
    perSession: Math.max(2, Math.min(totalCards || 10, 10)),
    mcqAnswerWith: "definition",
    tfAnswerWith: "definition",
    writtenAnswerWith: "definition",
    audioAnswerWith: "definition",
    spellingCheck: false,
    showHints: false,
    audioOnly: false,
    playAudioBeforeAnswer: false,
    starredOnly: false,
    prioritizeSrs: true,
    kanjiGraphMode: false,
    ignoreParentheses: true,
    requireRetype: true,
  };
}

type Props = {
  settings: LearnSettings;
  totalCards: number;
  starredCount: number;
  onClose: () => void;
  onChange: (s: LearnSettings) => void;
};

const QUESTION_TYPE_ITEMS: { value: LearnQuestionType; label: string }[] = [
  { value: "multipleChoice", label: "Trắc nghiệm" },
  { value: "written", label: "Tự luận" },
  { value: "trueFalse", label: "Đúng / Sai" },
  { value: "audio", label: "Âm thanh" },
];

export function LearnSettingsDialog({
  settings,
  totalCards,
  starredCount,
  onClose,
  onChange,
}: Props) {
  const maxSession = Math.max(2, Math.min(totalCards || 100, 100));
  const [local, setLocal] = React.useState<LearnSettings>(() => ({
    ...settings,
    perSession: Math.max(2, Math.min(maxSession, settings.perSession)),
  }));

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function update(patch: Partial<LearnSettings>) {
    setLocal((prev) => ({ ...prev, ...patch }));
  }

  function toggleType(t: LearnQuestionType) {
    setLocal((prev) => {
      const has = prev.questionTypes.includes(t);
      if (has && prev.questionTypes.length === 1) return prev;
      return {
        ...prev,
        questionTypes: has
          ? prev.questionTypes.filter((x) => x !== t)
          : [...prev.questionTypes, t],
      };
    });
  }

  function setSessionCount(raw: number) {
    if (Number.isNaN(raw)) return;
    update({ perSession: Math.max(2, Math.min(maxSession, Math.round(raw))) });
  }

  function handleApply() {
    onChange(local);
    onClose();
  }

  return (
    <div
      className="ql-settings-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Tùy chọn học tập"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ql-settings-panel ql-settings-panel--rich">
        <div className="ql-settings-header">
          <h3>Tùy chọn học tập</h3>
          <button type="button" className="ql-settings-close" onClick={onClose} aria-label="Đóng">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="ql-settings-scroll">
          {/* Loại câu hỏi */}
          <div className="ql-settings-section">
            <p className="ql-settings-label">Loại câu hỏi</p>
            <div className="learn-opt-type-grid">
              {QUESTION_TYPE_ITEMS.map((item) => {
                const active = local.questionTypes.includes(item.value);
                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={active}
                    className={`learn-opt-pill${active ? " learn-opt-pill--on" : ""}`}
                    onClick={() => toggleType(item.value)}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Số thẻ mỗi phiên */}
          <div className="ql-settings-section">
            <div className="learn-opt-session-head">
              <label htmlFor="learn-per-session-input" className="ql-settings-label" style={{ margin: 0 }}>
                Số thẻ mỗi phiên
              </label>
              <span className="learn-opt-hint">Tối đa {maxSession} thẻ</span>
            </div>
            <div className="learn-opt-session-controls">
              <input
                type="range"
                aria-label="Thanh trượt số thẻ mỗi phiên"
                min={2}
                max={maxSession}
                value={local.perSession}
                onChange={(e) => setSessionCount(Number(e.target.value))}
                className="learn-opt-slider"
              />
              <input
                id="learn-per-session-input"
                type="number"
                aria-label="Nhập số thẻ mỗi phiên"
                min={2}
                max={maxSession}
                value={local.perSession}
                onChange={(e) => setSessionCount(parseInt(e.target.value, 10))}
                className="learn-opt-number"
              />
            </div>
          </div>

          {/* Trả lời bằng (Answer With) */}
          <div className="ql-settings-section">
            <p className="ql-settings-label">Trả lời bằng (Answer With)</p>
            <div className="learn-opt-answer-rows">
              {(
                [
                  { label: "Trắc nghiệm", key: "mcqAnswerWith", allowBoth: true },
                  { label: "Đúng / Sai", key: "tfAnswerWith", allowBoth: true },
                  { label: "Tự luận", key: "writtenAnswerWith", allowBoth: false },
                  { label: "Âm thanh", key: "audioAnswerWith", allowBoth: true },
                ] as const
              ).map((row) => {
                const currentVal = local[row.key];
                const choices: { value: AnswerWithOption; label: string }[] = row.allowBoth
                  ? [
                      { value: "term", label: "Thuật ngữ" },
                      { value: "definition", label: "Định nghĩa" },
                      { value: "both", label: "Cả hai" },
                    ]
                  : [
                      { value: "term", label: "Thuật ngữ" },
                      { value: "definition", label: "Định nghĩa" },
                    ];
                return (
                  <div key={row.key} className="learn-opt-answer-row">
                    <span>{row.label}</span>
                    <div className="learn-opt-seg">
                      {choices.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          aria-pressed={currentVal === c.value}
                          className={currentVal === c.value ? "active" : ""}
                          onClick={() => update({ [row.key]: c.value } as Partial<LearnSettings>)}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Toggles */}
          <div className="ql-settings-section learn-opt-switches">
            <label className="learn-opt-switch-row">
              <span>
                <strong>Kiểm tra lỗi chính tả (Spelling check)</strong>
                <small>Chấp nhận sai sót chính tả nhỏ khi chấm Tự luận</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="study-switch"
                checked={local.spellingCheck}
                onChange={(e) => update({ spellingCheck: e.target.checked })}
              />
            </label>

            <label className="learn-opt-switch-row">
              <span>
                <strong>Hiển thị gợi ý (nếu có)</strong>
                <small>Hiện nút xem gợi ý trên các thẻ có ghi chú</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="study-switch"
                checked={local.showHints}
                onChange={(e) => update({ showHints: e.target.checked })}
              />
            </label>

            <label className="learn-opt-switch-row">
              <span>
                <strong>Chế độ chỉ Âm thanh (Audio-only)</strong>
                <small>Ẩn chữ câu hỏi, nghe phát âm để trả lời</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="study-switch"
                checked={local.audioOnly}
                onChange={(e) => update({ audioOnly: e.target.checked })}
              />
            </label>

            <label className="learn-opt-switch-row">
              <span>
                <strong>Nghe trước khi trả lời</strong>
                <small>Tự động phát âm và yêu cầu nghe trước khi kiểm tra</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="study-switch"
                checked={local.playAudioBeforeAnswer}
                onChange={(e) => update({ playAudioBeforeAnswer: e.target.checked })}
              />
            </label>

            <label className="learn-opt-switch-row">
              <span>
                <strong>Chỉ học thẻ có sao ({starredCount} thẻ)</strong>
                <small>Tập trung ôn lại các từ bạn đã gắn sao ★</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="study-switch"
                checked={local.starredOnly}
                disabled={starredCount === 0}
                onChange={(e) => update({ starredOnly: e.target.checked })}
              />
            </label>

            <label className="learn-opt-switch-row">
              <span>
                <strong>Ưu tiên thẻ đến hạn &amp; thẻ yếu (SRS)</strong>
                <small>Đưa các thẻ đến lịch ôn SM-2 hoặc hay sai lên đầu phiên học</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="study-switch"
                checked={local.prioritizeSrs}
                onChange={(e) => update({ prioritizeSrs: e.target.checked })}
              />
            </label>

            <label className="learn-opt-switch-row">
              <span>
                <strong>Học theo Kanji Graph (Deep Learning)</strong>
                <small>Gom nhóm các từ có cùng Kanji &quot;gốc&quot; mạnh nhất trong học phần</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="study-switch"
                checked={local.kanjiGraphMode}
                onChange={(e) => update({ kanjiGraphMode: e.target.checked })}
              />
            </label>

            <label className="learn-opt-switch-row">
              <span>
                <strong>Bỏ qua trong ngoặc () [] &quot;&quot;</strong>
                <small>Thuật toán chấm Tự luận sẽ lờ đi nội dung trong dấu ngoặc</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="study-switch"
                checked={local.ignoreParentheses}
                onChange={(e) => update({ ignoreParentheses: e.target.checked })}
              />
            </label>

            <label className="learn-opt-switch-row">
              <span>
                <strong>Yêu cầu nhập lại đáp án đúng</strong>
                <small>Hiển thị chi tiết chỗ nhập sai và yêu cầu gõ lại để nhớ lâu hơn</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="study-switch"
                checked={local.requireRetype}
                onChange={(e) => update({ requireRetype: e.target.checked })}
              />
            </label>
          </div>
        </div>

        <div className="ql-settings-footer">
          <button type="button" className="secondary-button" onClick={onClose}>
            Hủy
          </button>
          <button type="button" className="primary-button" onClick={handleApply}>
            Lưu và khởi động lại phiên học
          </button>
        </div>
      </div>
    </div>
  );
}
