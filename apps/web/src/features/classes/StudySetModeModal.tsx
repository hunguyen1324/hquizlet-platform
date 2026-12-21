import { useEffect, useRef, useState, type FormEvent } from "react";
import { classStudySetModes, type DeliveryConfig } from "../../lib/api/classStudySetModes";
import { StudySetModeBadge } from "./StudySetModeBadge";
import "./StudySetMode.css";

type Props = {
  token: string;
  classId: number;
  studySetId: number;
  config: DeliveryConfig;
  onSaved: (config: DeliveryConfig) => void;
  onClose: () => void;
};

function localDeadline(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function StudySetModeModal({ token, classId, studySetId, config, onSaved, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(config);
  const [deadline, setDeadline] = useState(() => localDeadline(config.dueAt));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const dueAt = deadline === localDeadline(config.dueAt)
        ? config.dueAt : deadline ? new Date(deadline).toISOString() : null;
      const result = await classStudySetModes.update(token, classId, studySetId, { ...draft, dueAt });
      onSaved(result);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu chế độ giao bài.");
      setSaving(false);
    }
  }

  return (
    <dialog className="set-mode-dialog" ref={dialog} aria-label="Chế độ giao bài"
      onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
      <form onSubmit={save}>
        <h2>Chế độ giao bài</h2>
        <fieldset disabled={saving}>
          <legend>Chọn chế độ</legend>
          <div className="set-mode-options">
            {(["practice", "exam", "live"] as const).map(mode => (
              <label key={mode}>
                <input type="radio" name="mode" checked={draft.deliveryMode === mode}
                  onChange={() => setDraft({ ...draft, deliveryMode: mode })} />
                <StudySetModeBadge config={{ deliveryMode: mode }} />
              </label>
            ))}
          </div>
          <label>Thời gian làm bài (phút)
            <input type="number" min={1} max={300} placeholder="Không giới hạn"
              value={draft.timeLimitMinutes ?? ""}
              onChange={e => setDraft({ ...draft, timeLimitMinutes: e.target.value ? e.target.valueAsNumber : null })} />
          </label>
          <label>Số lượt tối đa
            <input type="number" min={1} max={50} placeholder="Không giới hạn"
              value={draft.maxAttempts ?? ""}
              onChange={e => setDraft({ ...draft, maxAttempts: e.target.value ? e.target.valueAsNumber : null })} />
          </label>
          <label>Hạn nộp
            <input type="datetime-local" value={deadline} onChange={e => setDeadline(e.target.value)} />
          </label>
          <label>Hiện giải thích
            <select value={draft.showExplanation ?? "instant"}
              onChange={e => setDraft({ ...draft, showExplanation: e.target.value as DeliveryConfig["showExplanation"] })}>
              <option value="instant">Ngay sau mỗi câu</option>
              <option value="after_submit">Sau khi nộp bài</option>
              <option value="never">Không hiện</option>
            </select>
          </label>
          <label><input type="checkbox" checked={draft.shuffleQuestions ?? false}
            onChange={e => setDraft({ ...draft, shuffleQuestions: e.target.checked })} /> Trộn câu hỏi</label>
          {error && <div role="alert">{error}</div>}
          <footer>
            <button type="button" onClick={onClose}>Hủy</button>
            <button type="submit">{saving ? "Đang lưu…" : "Lưu cấu hình"}</button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  );
}
