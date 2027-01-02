// apps/web/src/features/live/LiveHome.tsx
// Host panel: pick a Flashcard or Quiz study set from library to launch a Live Game room.

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { studySetApi } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import type { StudySet } from "../../types";

interface LiveHomeProps {
  initialStudySetId?: number;
  onHost: (studySetId: number, questionCount: number, questionDurationMs: number) => void;
}

export function LiveHome({ initialStudySetId, onHost }: LiveHomeProps) {
  const { token } = useAuth();
  const [studySetId, setStudySetId] = useState(initialStudySetId ?? 0);
  const [filterType, setFilterType] = useState<"all" | "flashcard" | "quiz">("all");
  const [search, setSearch] = useState("");
  const [questionCount, setQuestionCount] = useState(10);
  const [questionDuration, setQuestionDuration] = useState(20);

  const setsQuery = useQuery({
    queryKey: ["live-host-study-sets"],
    enabled: Boolean(token),
    staleTime: 30_000,
    queryFn: async () => {
      const [fc, qz] = await Promise.all([
        studySetApi.list(token, { content_type: "flashcard", sort: "updated", per_page: 50 }),
        studySetApi.list(token, { content_type: "quiz", sort: "updated", per_page: 50 }),
      ]);
      const seen = new Set<number>();
      const merged: StudySet[] = [];
      for (const item of [...(qz.items ?? []), ...(fc.items ?? [])]) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
        }
      }
      return merged;
    },
  });

  const allSets = setsQuery.data ?? [];
  const filteredSets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSets.filter((s) => {
      const type = s.contentType === "quiz" ? "quiz" : "flashcard";
      if (filterType !== "all" && type !== filterType) return false;
      if (q && !s.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allSets, filterType, search]);

  const selectedSet = allSets.find((s) => s.id === studySetId);

  function pickSet(set: StudySet) {
    setStudySetId(set.id);
    const count = set.flashcardCount ?? set.flashcards?.length ?? 10;
    if (count > 0 && questionCount > count) {
      setQuestionCount(Math.min(count, 20));
    }
  }

  return (
    <form
      className="live-host-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (studySetId < 1) return;
        onHost(studySetId, questionCount, questionDuration * 1000);
      }}
    >
      <div className="live-host-field">
        <div className="live-picker-head">
          <span className="live-host-label">Chọn bộ học liệu (Flashcard hoặc Quiz)</span>
          <div className="live-picker-tabs" role="group" aria-label="Lọc loại học liệu">
            {(["all", "quiz", "flashcard"] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`live-picker-tab${filterType === t ? " live-picker-tab--active" : ""}`}
                onClick={() => setFilterType(t)}
              >
                {t === "all" ? "Tất cả" : t === "quiz" ? "Quiz" : "Flashcard"}
              </button>
            ))}
          </div>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm theo tên bộ Flashcard hoặc Quiz…"
          className="live-host-input"
          aria-label="Tìm bộ học liệu để tổ chức Live"
        />

        {setsQuery.isLoading ? (
          <p className="live-host-hint">Đang tải danh sách học phần của bạn…</p>
        ) : filteredSets.length === 0 ? (
          <p className="live-host-hint">Không tìm thấy học phần phù hợp. Hãy tạo Flashcard hoặc Quiz trước.</p>
        ) : (
          <div className="live-picker-list" role="radiogroup" aria-label="Danh sách học phần">
            {filteredSets.slice(0, 20).map((s) => {
              const active = s.id === studySetId;
              const isQuiz = s.contentType === "quiz";
              const count = s.flashcardCount ?? s.flashcards?.length ?? 0;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`live-picker-item${active ? " live-picker-item--active" : ""}`}
                  onClick={() => pickSet(s)}
                >
                  <span className={`live-picker-badge${isQuiz ? " live-picker-badge--quiz" : ""}`}>
                    {isQuiz ? "Quiz" : "Flashcard"}
                  </span>
                  <span className="live-picker-title">{s.title}</span>
                  <span className="live-picker-meta">
                    {count} {isQuiz ? "câu" : "thẻ"}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {selectedSet && (
          <p className="live-host-hint">
            Đang chọn: <strong>{selectedSet.title}</strong> (#{selectedSet.id})
          </p>
        )}
      </div>

      <div className="live-host-row">
        <div className="live-host-field">
          <label htmlFor="live-host-count" className="live-host-label">Số câu hỏi</label>
          <input
            id="live-host-count"
            type="number"
            min={1}
            max={100}
            value={questionCount}
            onChange={(e) => setQuestionCount(Number(e.target.value))}
            className="live-host-input"
          />
        </div>
        <div className="live-host-field">
          <label htmlFor="live-host-time" className="live-host-label">Giây mỗi câu</label>
          <input
            id="live-host-time"
            type="number"
            min={5}
            max={120}
            value={questionDuration}
            onChange={(e) => setQuestionDuration(Number(e.target.value))}
            className="live-host-input"
          />
        </div>
      </div>

      <button type="submit" className="live-host-submit" disabled={studySetId < 1}>
        Tạo phòng &amp; lấy mã chiếu lớp
      </button>
    </form>
  );
}
