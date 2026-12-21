// ClassList — Redesigned Classroom Hub (inspired by Quizlet Classes & Wayground)

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { classApi } from "../../lib/api";
import type { ClassSummary } from "../../types";
import { WorkspaceEmpty } from "../../components/ui/WorkspaceUI";
import "./class-detail.css";

type Props = {
  onCreate: () => void;
  onJoin: () => void;
  onSelect: (id: number) => void;
};

type RoleFilter = "all" | "teaching" | "enrolled";

const roleLabels: Record<ClassSummary["myRole"], string> = {
  owner: "Chủ lớp",
  teacher: "Giáo viên",
  student: "Học viên",
};

function classThemeIndex(id: number): number {
  return Math.abs(id) % 6;
}

function classInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0] ?? "")
      .join("")
      .toUpperCase() || "LH"
  );
}

export function ClassList({ onCreate, onJoin, onSelect }: Props) {
  const { token } = useAuth();
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    classApi
      .list(token)
      .then((data) => setClasses(data))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [token]);

  const teachingCount = useMemo(
    () => classes.filter((c) => c.myRole === "owner" || c.myRole === "teacher").length,
    [classes],
  );
  const enrolledCount = useMemo(
    () => classes.filter((c) => c.myRole === "student").length,
    [classes],
  );
  const totalMembers = useMemo(
    () => classes.reduce((sum, c) => sum + (c.memberCount ?? 0), 0),
    [classes],
  );
  const totalSets = useMemo(
    () => classes.reduce((sum, c) => sum + (c.studySetCount ?? 0), 0),
    [classes],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("vi");
    return classes.filter((cls) => {
      if (roleFilter === "teaching" && cls.myRole === "student") return false;
      if (roleFilter === "enrolled" && cls.myRole !== "student") return false;
      if (!q) return true;
      return (
        cls.name.toLocaleLowerCase("vi").includes(q) ||
        (cls.description ?? "").toLocaleLowerCase("vi").includes(q) ||
        (cls.inviteCode ?? "").toLocaleLowerCase("vi").includes(q)
      );
    });
  }, [classes, roleFilter, search]);

  function copyCode(e: React.MouseEvent, cls: ClassSummary) {
    e.stopPropagation();
    if (!cls.inviteCode) return;
    void navigator.clipboard?.writeText(cls.inviteCode);
    setCopiedId(cls.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === cls.id ? null : prev)), 1800);
  }

  if (loading) {
    return (
      <div className="cls-hub">
        <div className="loading-overlay"><span>Đang tải danh sách lớp học...</span></div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="cls-hub">
        <div className="error-state"><p>Lỗi: {error}</p></div>
      </div>
    );
  }

  return (
    <div className="cls-hub">
      <header className="cls-hub-header">
        <div className="cls-hub-title-block">
          <p className="group-eyebrow">KHÔNG GIAN LỚP HỌC</p>
          <h1>Lớp học</h1>
          <p>Tổ chức lớp học, giao học phần & bài tập, chạy Live Quiz và theo dõi tiến độ học viên.</p>
        </div>
        <div className="cls-hub-actions">
          <button type="button" className="cls-btn cls-btn--ghost" onClick={onJoin}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
              <polyline points="10 17 15 12 10 7" />
              <line x1="15" y1="12" x2="3" y2="12" />
            </svg>
            Tham gia bằng mã
          </button>
          <button type="button" className="cls-btn cls-btn--primary" onClick={onCreate}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Tạo lớp học
          </button>
        </div>
      </header>

      {classes.length > 0 && (
        <section className="cls-kpi-strip" aria-label="Tổng quan lớp học">
          <div className="cls-kpi-card">
            <span className="cls-kpi-label">Tổng số lớp</span>
            <strong className="cls-kpi-val">{classes.length}</strong>
          </div>
          <div className="cls-kpi-card">
            <span className="cls-kpi-label">Đang giảng dạy</span>
            <strong className="cls-kpi-val">{teachingCount}</strong>
          </div>
          <div className="cls-kpi-card">
            <span className="cls-kpi-label">Tổng thành viên</span>
            <strong className="cls-kpi-val">{totalMembers}</strong>
          </div>
          <div className="cls-kpi-card">
            <span className="cls-kpi-label">Học phần đã chia sẻ</span>
            <strong className="cls-kpi-val">{totalSets}</strong>
          </div>
        </section>
      )}

      {classes.length > 0 && (
        <div className="cls-toolbar">
          <div className="cls-filter-tabs" role="tablist" aria-label="Bộ lọc lớp học">
            <button
              type="button"
              role="tab"
              aria-selected={roleFilter === "all"}
              className={roleFilter === "all" ? "is-active" : ""}
              onClick={() => setRoleFilter("all")}
            >
              Tất cả <span>{classes.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={roleFilter === "teaching"}
              className={roleFilter === "teaching" ? "is-active" : ""}
              onClick={() => setRoleFilter("teaching")}
            >
              Lớp tôi dạy <span>{teachingCount}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={roleFilter === "enrolled"}
              className={roleFilter === "enrolled" ? "is-active" : ""}
              onClick={() => setRoleFilter("enrolled")}
            >
              Lớp đang học <span>{enrolledCount}</span>
            </button>
          </div>

          <label className="cls-search">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm kiếm tên lớp hoặc mã mời..."
              aria-label="Tìm kiếm lớp học"
            />
          </label>
        </div>
      )}

      {classes.length === 0 ? (
        <div className="panel">
          <WorkspaceEmpty
            icon="sparkles"
            title="Học cùng nhau, tiến xa hơn"
            description="Tạo lớp học đầu tiên để chia sẻ học phần, giao bài tập, tổ chức Live Quiz và theo dõi kết quả học viên."
            action={
              <div className="cls-empty-actions">
                <button type="button" className="cls-btn cls-btn--primary" onClick={onCreate}>
                  + Tạo lớp học đầu tiên
                </button>
                <button type="button" className="cls-btn cls-btn--ghost" onClick={onJoin}>
                  Tham gia bằng mã lớp
                </button>
              </div>
            }
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="cls-empty-search">
          <h3>Không tìm thấy lớp học phù hợp</h3>
          <p>Thử đổi từ khóa tìm kiếm hoặc chuyển sang bộ lọc khác.</p>
          <button
            type="button"
            className="cls-btn cls-btn--ghost"
            onClick={() => {
              setSearch("");
              setRoleFilter("all");
            }}
          >
            Xóa bộ lọc
          </button>
        </div>
      ) : (
        <div className="cls-grid">
          {filtered.map((cls) => {
            const theme = classThemeIndex(cls.id);
            const canSeeCode = cls.myRole === "owner" || cls.myRole === "teacher";
            return (
              <article
                key={cls.id}
                className={`cls-card cls-theme-${theme}`}
                onClick={() => onSelect(cls.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(cls.id);
                  }
                }}
              >
                <div className="cls-card-banner" aria-hidden="true" />
                <div className="cls-card-body">
                  <div className="cls-card-top">
                    <span className="cls-avatar" aria-hidden="true">
                      {classInitials(cls.name)}
                    </span>
                    <span className="cls-role-badge" data-role={cls.myRole}>
                      {roleLabels[cls.myRole]}
                    </span>
                  </div>

                  <h2 className="cls-card-title">{cls.name}</h2>
                  <p className="cls-card-desc">
                    {cls.description || "Không gian lớp học chung để chia sẻ học phần và bài tập."}
                  </p>

                  <div className="cls-card-footer">
                    <div className="cls-card-stats">
                      <span>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                          <circle cx="9" cy="7" r="4" />
                        </svg>
                        {cls.memberCount} thành viên
                      </span>
                      <span>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                        </svg>
                        {cls.studySetCount} học phần
                      </span>
                    </div>

                    {canSeeCode && cls.inviteCode ? (
                      <button
                        type="button"
                        className="cls-code-chip"
                        title="Sao chép mã lớp"
                        onClick={(e) => copyCode(e, cls)}
                      >
                        {copiedId === cls.id ? "✓ Đã chép" : cls.inviteCode}
                      </button>
                    ) : (
                      <span className="cls-open-link" aria-hidden="true">Vào lớp →</span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
