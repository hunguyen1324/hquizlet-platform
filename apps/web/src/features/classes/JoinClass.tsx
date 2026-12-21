// JoinClass — Join a classroom by invite code

import { useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { classApi } from "../../lib/api";
import type { JoinClassResponse } from "../../types";

type Props = {
  initialCode?: string;
  onJoined: (resp: JoinClassResponse) => void;
  onCancel: () => void;
};

export function JoinClass({ initialCode = "", onJoined, onCancel }: Props) {
  const { token } = useAuth();
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setError("Mã lớp học không được để trống");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const resp = await classApi.join(token, trimmed);
      onJoined(resp);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="group-join-page">
      <button type="button" className="ghost-button group-back" onClick={onCancel}>
        ← Tất cả lớp học
      </button>
      <form onSubmit={handleSubmit} className="group-join-card">
        <div className="group-join-icon" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
            <path d="M6 12v5c3 3 9 3 12 0v-5" />
          </svg>
        </div>
        <p className="group-eyebrow">Tham gia lớp học</p>
        <h1>Nhập mã lớp học</h1>
        <p>Nhập mã mời do giáo viên hoặc chủ lớp chia sẻ để vào đúng lớp học của bạn.</p>
        <label>
          Mã lớp học
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Q7KM2P3R"
            maxLength={8}
            required
            autoFocus
          />
        </label>
        {error && <div className="error-message">{error}</div>}
        <div className="form-actions group-join-actions">
          <button type="submit" className="primary-button" disabled={submitting || !code.trim()}>
            {submitting ? "Đang tham gia..." : "Tham gia lớp học"}
          </button>
        </div>
      </form>
    </div>
  );
}
