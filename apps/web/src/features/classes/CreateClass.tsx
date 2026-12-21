// CreateClass — Create a new classroom

import { useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { classApi } from "../../lib/api";
import type { ClassDetail } from "../../types";

type Props = {
  onCreated: (cls: ClassDetail) => void;
  onCancel: () => void;
};

export function CreateClass({ onCreated, onCancel }: Props) {
  const { token } = useAuth();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [maxMembers, setMaxMembers] = useState(100);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    if (!name.trim()) {
      setError("Tên lớp học không được để trống");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const cls = await classApi.create(token, {
        name: name.trim(),
        description: description.trim(),
        maxMembers,
      });
      onCreated(cls);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="form-page group-form-page">
      <button type="button" className="ghost-button group-back" onClick={onCancel}>
        ← Tất cả lớp học
      </button>
      <p className="group-eyebrow">Lớp học mới</p>
      <h1>Tạo lớp học</h1>
      <p className="group-form-intro">
        Quản lý học phần, bài tập, video bài giảng và các phiên Live Quiz trong cùng một lớp học.
      </p>
      <form onSubmit={handleSubmit} className="class-form group-form">
        <label>
          Tên lớp học *
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="VD: Tiếng Nhật N3 — Khóa tối T2-T4-T6"
            maxLength={120}
            required
          />
        </label>
        <label>
          Mô tả lớp học
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mục tiêu, lịch học và nội dung trọng tâm của lớp..."
            rows={3}
          />
        </label>
        <label>
          Sĩ số tối đa
          <input
            type="number"
            value={maxMembers}
            onChange={(e) => setMaxMembers(Number(e.target.value))}
            min={2}
            max={1000}
          />
        </label>
        {error && <div className="error-message">{error}</div>}
        <div className="form-actions">
          <button type="button" className="ghost-button" onClick={onCancel} disabled={submitting}>
            Hủy
          </button>
          <button type="submit" className="primary-button" disabled={submitting}>
            {submitting ? "Đang tạo..." : "Tạo lớp học"}
          </button>
        </div>
      </form>
    </div>
  );
}
