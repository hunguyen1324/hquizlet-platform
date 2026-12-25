// ClassDetail — Redesigned Classroom Workspace (Quizlet Classes + Wayground inspired)

import { useEffect, useMemo, useState } from "react";
import { MangaLibrary } from "../manga/MangaLibrary";
import { ClassAssignments } from "./ClassAssignments";
import "./class-settings.css";
import { ClassDocuments } from "./ClassDocuments";
import { ClassVideos } from "./ClassVideos";
import { ClassStream } from "./ClassStream";
import { ClassModules } from "./ClassModules";
import { ClassGoalsWidget } from "./ClassGoalsWidget";
import { StudySetModeBadge } from "./StudySetModeBadge";
import { StudySetModeModal } from "./StudySetModeModal";
import { classStudySetModes, type DeliveryConfig } from "../../lib/api/classStudySetModes";
import { useAuth } from "../auth/AuthContext";
import {
  classApi,
  memberApi,
  classStudySetApi,
  classAccessApi,
  studySetApi,
} from "../../lib/api";
import type {
  ClassDetail as ClassDetailType,
  ClassMember,
  ClassStudySet,
  StudySet,
} from "../../types";
import "./class-detail.css";
import { ClassInviteQr } from "./ClassInviteQr";

const roleLabels: Record<string, string> = {
  owner: "Chủ lớp",
  teacher: "Giáo viên",
  student: "Học viên",
};

const contentTypeLabels: Record<string, string> = {
  flashcard: "Flashcard",
  quiz: "Quiz",
  grammar: "Ngữ pháp",
};

function classThemeIndex(id: number): number {
  return Math.abs(id) % 6;
}

function getInitials(label?: string, fallback = "LH"): string {
  const clean = (label ?? "").trim();
  if (!clean) return fallback;
  return (
    clean
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0] ?? "")
      .join("")
      .toUpperCase() || fallback
  );
}

function dueBadgeInfo(dueAt?: string): { label: string; state: "overdue" | "soon" | "normal" } | null {
  if (!dueAt) return null;
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return null;
  const diffMs = due.getTime() - Date.now();
  const formatted = due.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  if (diffMs < 0) return { label: `Quá hạn · ${formatted}`, state: "overdue" };
  if (diffMs < 72 * 3600 * 1000) return { label: `Sắp hết hạn · ${formatted}`, state: "soon" };
  return { label: `Hạn: ${formatted}`, state: "normal" };
}

type Tab =
  | "stream"
  | "modules"
  | "materials"
  | "assignments"
  | "members";

type MaterialKind = "study-sets" | "videos" | "documents" | "manga";

type IconKind = Tab | MaterialKind;

function TabIcon({ kind }: { kind: IconKind }) {
  switch (kind) {
    case "stream":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );
    case "modules":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polygon points="12 2 2 7 12 12 22 7 12 2" />
          <polyline points="2 17 12 22 22 17" />
          <polyline points="2 12 12 17 22 12" />
        </svg>
      );
    case "materials":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 3H20v19H6.5A2.5 2.5 0 0 1 4 19.5v-14A2.5 2.5 0 0 1 6.5 3Z" />
          <path d="M8 7h8M8 11h5" />
        </svg>
      );
    case "videos":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="4" />
          <path d="m10 8 6 4-6 4z" />
        </svg>
      );
    case "assignments":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 11l3 3L22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      );
    case "documents":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      );
    case "manga":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 3h7a2 2 0 0 1 2 2v16a3 3 0 0 0-3-2H3z" />
          <path d="M21 3h-7a2 2 0 0 0-2 2v16a3 3 0 0 1 3-2h6z" />
        </svg>
      );
    case "members":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="9" cy="8" r="3" />
          <path d="M3 21v-3a6 6 0 0 1 12 0v3" />
          <path d="M16 5a3 3 0 0 1 0 6" />
          <path d="M21 21v-3a6 6 0 0 0-4-5.65" />
        </svg>
      );
    default:
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 3H20v19H6.5A2.5 2.5 0 0 1 4 19.5v-14A2.5 2.5 0 0 1 6.5 3Z" />
          <path d="M8 7h8M8 11h5" />
        </svg>
      );
  }
}

type Props = {
  classId: number;
  onBack: () => void;
  onEdit: (cls: ClassDetailType) => void;
  onDelete?: () => void;
  onStartLive?: () => void;
  onOpenSet?: (id: number) => void;
  onOpenDashboard?: () => void;
};

export function ClassDetail({
  classId,
  onBack,
  onEdit,
  onStartLive,
  onOpenSet,
  onOpenDashboard,
}: Props) {
  const { token } = useAuth();
  const [cls, setCls] = useState<ClassDetailType | null>(null);
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [studySets, setStudySets] = useState<ClassStudySet[]>([]);
  const [setModes, setSetModes] = useState<Record<string, DeliveryConfig>>({});
  const [editingModeSetId, setEditingModeSetId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("stream");
  const [material, setMaterial] = useState<MaterialKind>("study-sets");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actions, setActions] = useState<string[]>([]);

  // Invite copy feedback
  const [copiedType, setCopiedType] = useState<"code" | "link" | null>(null);
  // Study sets UI controls
  const [showAddSet, setShowAddSet] = useState(false);
  const [setSearch, setSetSearch] = useState("");
  const [setSort, setSetSort] = useState<"recent" | "due" | "title">("recent");
  // Members UI controls
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberRoleFilter, setMemberRoleFilter] = useState<"all" | "staff" | "student">("all");
  const [updatingRoleId, setUpdatingRoleId] = useState<number | null>(null);

  const can = (action: string) => actions.includes(action);
  const isOwner = cls?.myRole === "owner";
  const isTeacher = cls?.myRole === "teacher" || isOwner;

  useEffect(() => {
    if (!token) return;
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, classId]);

  async function loadData() {
    if (!token) return;
    setLoading(true);
    try {
      setError(null);
      const [clsData, access] = await Promise.all([
        classApi.get(token, classId),
        classAccessApi.me(token, classId),
      ]);
      setActions(access.actions);
      const [membersData, studySetsData, modesData] = await Promise.all([
        access.actions.includes("class-member:List")
          ? memberApi.list(token, classId)
          : Promise.resolve([]),
        access.actions.includes("class-content:ReadStudySet")
          ? classStudySetApi.list(token, classId)
          : Promise.resolve([]),
        access.actions.includes("class-content:ReadStudySet")
          ? classStudySetModes.list(token, classId).catch(() => ({} as Record<string, DeliveryConfig>))
          : Promise.resolve({} as Record<string, DeliveryConfig>),
      ]);
      const availableMaterials: MaterialKind[] = [];
      if (access.actions.includes("class-content:ReadStudySet")) availableMaterials.push("study-sets");
      if (access.actions.includes("class-content:ViewVideo") || access.actions.includes("class-content:UploadVideo")) {
        availableMaterials.push("videos");
      }
      if (access.actions.includes("class-document:Read")) availableMaterials.push("documents");
      if (access.actions.includes("class-manga:Read")) availableMaterials.push("manga");

      const available: Tab[] = [];
      if (access.actions.includes("class-stream:Read")) available.push("stream");
      if (access.actions.includes("class-module:Read")) available.push("modules");
      if (availableMaterials.length > 0) available.push("materials");
      if (
        access.actions.includes("class-assignment:Read") ||
        access.actions.includes("class-assignment:Create") ||
        access.actions.includes("class-assignment:Update") ||
        access.actions.includes("class-assignment:Delete") ||
        access.actions.includes("class-assignment:Publish")
      ) {
        available.push("assignments");
      }
      if (access.actions.includes("class-member:List")) available.push("members");

      setTab((current) => (available.includes(current) ? current : available[0] || "materials"));
      setMaterial((current) =>
        availableMaterials.includes(current) ? current : availableMaterials[0] || "study-sets",
      );
      setCls(clsData);
      setMembers(membersData);
      setStudySets(studySetsData);
      setSetModes(modesData);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const filteredSets = useMemo(() => {
    const q = setSearch.trim().toLocaleLowerCase("vi");
    const list = studySets.filter(
      (ss) => !q || (ss.title || `Học phần #${ss.studySetId}`).toLocaleLowerCase("vi").includes(q),
    );
    return [...list].sort((a, b) => {
      if (setSort === "title") {
        return (a.title ?? "").localeCompare(b.title ?? "", "vi");
      }
      if (setSort === "due") {
        if (a.dueAt && b.dueAt) return Date.parse(a.dueAt) - Date.parse(b.dueAt);
        if (a.dueAt) return -1;
        if (b.dueAt) return 1;
      }
      return Date.parse(b.addedAt) - Date.parse(a.addedAt);
    });
  }, [studySets, setSearch, setSort]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLocaleLowerCase("vi");
    return members.filter((m) => {
      if (memberRoleFilter === "staff" && m.role === "student") return false;
      if (memberRoleFilter === "student" && m.role !== "student") return false;
      if (!q) return true;
      return (
        (m.name ?? "").toLocaleLowerCase("vi").includes(q) ||
        String(m.userId).includes(q)
      );
    });
  }, [members, memberSearch, memberRoleFilter]);

  function openClassStudySet(studySetId: number) {
    const modeCfg = setModes[String(studySetId)];
    try {
      const storageKey = `hquizlet:class-delivery:${studySetId}`;
      if (modeCfg) {
        sessionStorage.setItem(storageKey, JSON.stringify({ ...modeCfg, classId, savedAt: Date.now() }));
      } else {
        sessionStorage.removeItem(storageKey);
      }
    } catch {
      // sessionStorage may be unavailable in restricted contexts
    }
    onOpenSet?.(studySetId);
  }

  function copyInvite(kind: "code" | "link") {
    if (!cls?.inviteCode) return;
    const text =
      kind === "code"
        ? cls.inviteCode
        : `${window.location.origin}/classes/join?code=${encodeURIComponent(cls.inviteCode)}`;
    void navigator.clipboard?.writeText(text);
    setCopiedType(kind);
    window.setTimeout(() => setCopiedType((cur) => (cur === kind ? null : cur)), 1800);
  }

  async function handleRoleChange(member: ClassMember, nextRole: "student" | "teacher") {
    if (!token || member.role === nextRole) return;
    setUpdatingRoleId(member.userId);
    try {
      await memberApi.updateRole(token, classId, member.userId, nextRole);
      setMembers((prev) =>
        prev.map((m) => (m.userId === member.userId ? { ...m, role: nextRole } : m)),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đổi được vai trò thành viên");
    } finally {
      setUpdatingRoleId(null);
    }
  }

  if (loading) return <div className="loading-overlay"><span>Đang tải lớp học...</span></div>;
  if (error && !cls) {
    return (
      <div className="error-state">
        <p>Lỗi: {error}</p>
        <button className="ghost-button" onClick={onBack}>Quay lại</button>
      </div>
    );
  }
  if (!cls) return null;

  const theme = classThemeIndex(cls.id);
  const existingSetIds = new Set(studySets.map((s) => s.studySetId));
  const staffCount = members.filter((m) => m.role !== "student").length;
  const studentCount = members.filter((m) => m.role === "student").length;
  const canOpenSettings =
    can("class:Update") ||
    can("class:Delete") ||
    can("class:ResetInvite") ||
    can("class-access:Manage") ||
    can("class-content:UploadVideo") ||
    can("class-video:Update") ||
    can("class-video:Delete") ||
    can("class-video:ManageAudience");

  const materialTabs: { key: MaterialKind; label: string; count?: number }[] = [];
  if (can("class-content:ReadStudySet")) {
    materialTabs.push({ key: "study-sets", label: "Học phần", count: studySets.length });
  }
  if (can("class-content:ViewVideo") || can("class-content:UploadVideo")) {
    materialTabs.push({ key: "videos", label: "Video" });
  }
  if (can("class-document:Read")) {
    materialTabs.push({ key: "documents", label: "Tài liệu" });
  }
  if (can("class-manga:Read")) {
    materialTabs.push({ key: "manga", label: "Truyện" });
  }

  function handleNavigateFromModule(nextTab: string) {
    if (nextTab === "study-sets" || nextTab === "videos" || nextTab === "documents" || nextTab === "manga") {
      setTab("materials");
      setMaterial(nextTab);
    } else if (nextTab === "assignments" || nextTab === "stream" || nextTab === "modules" || nextTab === "members") {
      setTab(nextTab);
    }
  }

  return (
    <div className={`group-detail-page cls-theme-${theme}`}>
      <button className="ghost-button group-back" onClick={onBack}>
        ← Tất cả lớp học
      </button>

      {/* ── Streamlined Hero Banner ── */}
      <section className="group-detail-hero cls-hero">
        <div className="cls-hero-stripe" aria-hidden="true" />
        <div className="cls-hero-row">
          <div className="group-avatar group-avatar-large cls-avatar" aria-hidden="true">
            {getInitials(cls.name)}
          </div>
          <div className="group-detail-copy">
            <div className="cls-hero-eyebrow-row">
              <p className="group-eyebrow">LỚP HỌC</p>
              <span className="role-badge" data-role={cls.myRole}>
                {roleLabels[cls.myRole] ?? cls.myRole}
              </span>
            </div>
            <h1>{cls.name}</h1>
            <p>{cls.description || "Không gian lớp học chung để chia sẻ học phần, bài tập và bài giảng."}</p>
            <div className="class-meta">
              <span>{cls.memberCount} thành viên</span>
              <span>{cls.studySetCount} học phần</span>
              {can("class:ResetInvite") && cls.inviteCode && (
                <button
                  type="button"
                  className="cls-code-chip"
                  onClick={() => copyInvite("code")}
                  title="Nhấn để sao chép mã tham gia lớp"
                >
                  {copiedType === "code" ? "✓ Đã sao chép" : `Mã lớp: ${cls.inviteCode}`}
                </button>
              )}
            </div>
          </div>

          <div className="class-detail-actions">
            {can("live:Host") && onStartLive && (
              <button className="primary-button" onClick={onStartLive}>
                ▶ Tổ chức Live
              </button>
            )}
            {can("class:ViewDashboard") && onOpenDashboard && (
              <button className="ghost-button" onClick={onOpenDashboard}>
                Báo cáo
              </button>
            )}
            {canOpenSettings && (
              <button className="ghost-button" onClick={() => onEdit(cls)}>
                ⚙ Cài đặt
              </button>
            )}
            {!isOwner && (
              <button
                className="ghost-button"
                onClick={async () => {
                  if (token && confirm("Bạn có chắc muốn rời lớp học này?")) {
                    await memberApi.leave(token, classId);
                    onBack();
                  }
                }}
              >
                Rời lớp
              </button>
            )}
          </div>
        </div>
      </section>

      {error && (
        <p className="error-message" role="alert" style={{ marginTop: 14 }}>
          {error}
        </p>
      )}

      {/* ── Navigation Tabs (5 focused sections) ── */}
      <nav className="class-tabs" aria-label="Nội dung lớp học">
        {can("class-stream:Read") && (
          <button
            type="button"
            aria-pressed={tab === "stream"}
            className={tab === "stream" ? "active" : ""}
            onClick={() => setTab("stream")}
          >
            <TabIcon kind="stream" />
            Bảng tin
          </button>
        )}
        {can("class-module:Read") && (
          <button
            type="button"
            aria-pressed={tab === "modules"}
            className={tab === "modules" ? "active" : ""}
            onClick={() => setTab("modules")}
          >
            <TabIcon kind="modules" />
            Chương học
          </button>
        )}
        {materialTabs.length > 0 && (
          <button
            type="button"
            aria-pressed={tab === "materials"}
            className={tab === "materials" ? "active" : ""}
            onClick={() => setTab("materials")}
          >
            <TabIcon kind="materials" />
            Học liệu
          </button>
        )}
        {actions.some((a) => a.startsWith("class-assignment:")) && (
          <button
            type="button"
            aria-pressed={tab === "assignments"}
            className={tab === "assignments" ? "active" : ""}
            onClick={() => setTab("assignments")}
          >
            <TabIcon kind="assignments" />
            Bài tập
          </button>
        )}
        {can("class-member:List") && (
          <button
            type="button"
            aria-pressed={tab === "members"}
            className={tab === "members" ? "active" : ""}
            onClick={() => setTab("members")}
          >
            <TabIcon kind="members" />
            Thành viên <span className="class-tab-count">{members.length}</span>
          </button>
        )}
      </nav>

      {/* ── Stream & Modules Tabs ── */}
      {tab === "stream" && can("class-stream:Read") && (
        <div className="tab-content">
          {can("class-goal:Read") && (
            <ClassGoalsWidget key={`goals-${classId}`} classId={classId} canManage={can("class-goal:Manage")} />
          )}
          <ClassStream key={`stream-${classId}`} classId={classId} actions={actions} />
        </div>
      )}
      {tab === "modules" && can("class-module:Read") && (
        <div className="tab-content">
          <ClassModules
            key={`modules-${classId}`}
            classId={classId}
            actions={actions}
            onOpenSet={openClassStudySet}
            onNavigateTab={handleNavigateFromModule}
          />
        </div>
      )}

      {/* ── Assignments Tab ── */}
      {tab === "assignments" && <ClassAssignments key={classId} classId={classId} actions={actions} />}

      {/* ── Unified Learning Materials Tab (Study Sets · Videos · Documents · Manga) ── */}
      {tab === "materials" && materialTabs.length > 0 && (
        <div className="cls-materials-wrap">
          {materialTabs.length > 1 && (
            <div className="cls-materials-bar" role="tablist" aria-label="Loại học liệu">
              {materialTabs.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={material === item.key}
                  className={material === item.key ? "is-active" : ""}
                  onClick={() => setMaterial(item.key)}
                >
                  <TabIcon kind={item.key} />
                  <span>{item.label}</span>
                  {item.count !== undefined && <small>{item.count}</small>}
                </button>
              ))}
            </div>
          )}

          {material === "videos" && (can("class-content:ViewVideo") || can("class-content:UploadVideo")) && (
            <ClassVideos
              key={classId}
              classId={classId}
              members={members}
              canManage={can("class-content:UploadVideo")}
              canUpload={can("class-content:UploadVideo")}
              canDelete={can("class-video:Delete")}
              canManageAudience={can("class-video:ManageAudience")}
              canSetCategory={can("class-video:Update")}
              canEditSubtitles={can("class-video:Update")}
              mode={can("class-content:ViewVideo") ? "videos" : "upload"}
            />
          )}

          {material === "manga" && can("class-manga:Read") && (
            <MangaLibrary key={classId} classId={classId} canCreate={can("class-manga:Create")} />
          )}

          {material === "documents" && can("class-document:Read") && (
            <ClassDocuments
              key={classId}
              classId={classId}
              canManage={can("class-document:Create")}
              canDelete={can("class-document:Delete")}
              canUpdate={can("class-document:Update")}
            />
          )}

          {material === "study-sets" && can("class-content:ReadStudySet") && (
        <div className="tab-content">
          <div className="class-section-heading">
            <div>
              <h2>Học phần của lớp</h2>
              <p>Tập hợp bộ thẻ ghi nhớ, bài quiz và ngữ pháp để cả lớp cùng ôn luyện.</p>
            </div>
            {can("class-content:AssignStudySet") && (
              <button
                type="button"
                className="primary-button"
                onClick={() => setShowAddSet((v) => !v)}
              >
                {showAddSet ? "Đóng bộ chọn" : "+ Thêm học phần"}
              </button>
            )}
          </div>

          {can("class-content:AssignStudySet") && showAddSet && (
            <StudySetPickerPanel
              classId={classId}
              existingSetIds={existingSetIds}
              onAdded={() => {
                void loadData();
              }}
            />
          )}

          {studySets.length > 0 && (
            <div className="cls-subtoolbar">
              <input
                type="search"
                value={setSearch}
                onChange={(e) => setSetSearch(e.target.value)}
                placeholder="Tìm học phần trong lớp..."
                aria-label="Tìm học phần trong lớp"
              />
              <select
                value={setSort}
                onChange={(e) => setSetSort(e.target.value as "recent" | "due" | "title")}
                aria-label="Sắp xếp học phần"
              >
                <option value="recent">Mới thêm gần đây</option>
                <option value="due">Theo hạn làm bài</option>
                <option value="title">Tên A → Z</option>
              </select>
            </div>
          )}

          {studySets.length === 0 ? (
            <div className="empty-state">
              <span className="class-empty-icon">
                <TabIcon kind="study-sets" />
              </span>
              <h3>Chưa có học phần nào trong lớp</h3>
              <p>
                {isTeacher
                  ? "Thêm học phần đầu tiên từ thư viện của bạn để học viên bắt đầu ôn tập."
                  : "Các bộ học phần giáo viên giao cho lớp sẽ xuất hiện ở đây."}
              </p>
              {can("class-content:AssignStudySet") && !showAddSet && (
                <button
                  type="button"
                  className="primary-button"
                  style={{ marginTop: 14 }}
                  onClick={() => setShowAddSet(true)}
                >
                  + Thêm học phần đầu tiên
                </button>
              )}
            </div>
          ) : filteredSets.length === 0 ? (
            <div className="empty-state">
              <h3>Không tìm thấy học phần phù hợp</h3>
              <p>Thử từ khóa khác để tìm trong danh sách học phần của lớp.</p>
            </div>
          ) : (
            <ul className="study-set-list group-resource-list cls-set-grid">
              {filteredSets.map((ss) => {
                const modeConfig: DeliveryConfig = setModes[String(ss.studySetId)] ?? {
                  deliveryMode: "practice",
                  dueAt: ss.dueAt ?? null,
                };
                const due = dueBadgeInfo(modeConfig.dueAt ?? ss.dueAt);
                return (
                  <li key={ss.studySetId} className="study-set-item group-resource-item cls-set-card">
                    <button
                      type="button"
                      className="group-resource-main"
                      onClick={() => openClassStudySet(ss.studySetId)}
                    >
                      <span className="group-resource-icon">
                        <TabIcon kind="study-sets" />
                      </span>
                      <span className="cls-set-copy">
                        <strong>{ss.title || `Học phần #${ss.studySetId}`}</strong>
                        <small className="cls-set-meta">
                          <span>{ss.flashcardCount != null ? `${ss.flashcardCount} mục` : "Bộ học phần"}</span>
                          <span>· Thêm ngày {new Date(ss.addedAt).toLocaleDateString("vi-VN")}</span>
                        </small>
                        <div className="cls-set-badges">
                          <StudySetModeBadge config={modeConfig} />
                          {due && (
                            <span className={`cls-due-badge cls-due-badge--${due.state}`}>
                              {due.label}
                            </span>
                          )}
                        </div>
                      </span>
                    </button>
                    <div className="cls-set-actions">
                      {modeConfig.deliveryMode === "live" && can("live:Host") && onStartLive && (
                        <button
                          type="button"
                          className="primary-button small"
                          onClick={onStartLive}
                        >
                          ▶ Live
                        </button>
                      )}
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() => openClassStudySet(ss.studySetId)}
                      >
                        Học ngay →
                      </button>
                      {can("class-content:AssignStudySet") && (
                        <button
                          type="button"
                          className="ghost-button small"
                          onClick={() => setEditingModeSetId(ss.studySetId)}
                        >
                          Chế độ
                        </button>
                      )}
                      {can("class-content:UnassignStudySet") && (
                        <button
                          type="button"
                          className="danger-button small"
                          onClick={async () => {
                            if (token && confirm("Gỡ học phần này khỏi lớp học?")) {
                              await classStudySetApi.remove(token, classId, ss.studySetId);
                              void loadData();
                            }
                          }}
                        >
                          Gỡ
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {token && editingModeSetId !== null && (
            <StudySetModeModal
              token={token}
              classId={classId}
              studySetId={editingModeSetId}
              config={
                setModes[String(editingModeSetId)] ?? {
                  deliveryMode: "practice",
                  dueAt: studySets.find((s) => s.studySetId === editingModeSetId)?.dueAt ?? null,
                }
              }
              onSaved={(saved) => {
                const targetId = editingModeSetId;
                setSetModes((prev) => ({ ...prev, [String(targetId)]: saved }));
                setStudySets((prev) =>
                  prev.map((s) =>
                    s.studySetId === targetId ? { ...s, dueAt: saved.dueAt ?? undefined } : s,
                  ),
                );
              }}
              onClose={() => setEditingModeSetId(null)}
            />
          )}
        </div>
          )}
        </div>
      )}

      {/* ── Members Tab (Search, Role Filter, Invite & Role Management) ── */}
      {tab === "members" && (
        <div className="tab-content">
          <div className="class-section-heading">
            <div>
              <h2>Thành viên lớp học</h2>
              <p>
                {members.length} thành viên ({staffCount} giáo viên/chủ lớp · {studentCount} học viên).
              </p>
            </div>
            {(can("class-member:Add") || can("class:ResetInvite")) && (
              <button
                type="button"
                className="primary-button"
                onClick={() => setShowAddMember((v) => !v)}
              >
                {showAddMember ? "Đóng" : "+ Mời thành viên"}
              </button>
            )}
          </div>

          {showAddMember && (
            <div className="cls-member-invite-stack">
              {can("class:ResetInvite") && cls.inviteCode && (
                <div className="class-compose cls-member-share-card">
                  <div className="cls-member-share-copy">
                    <h3>Chia sẻ mã hoặc mã QR</h3>
                    <p>Học viên nhập mã hoặc quét QR để tự tham gia lớp. Đổi mã mời trong <strong>Cài đặt</strong>.</p>
                    <div className="cls-invite-actions">
                      <code className="group-code">{cls.inviteCode}</code>
                      <button
                        type="button"
                        className="ghost-button cls-btn-sm"
                        onClick={() => copyInvite("code")}
                      >
                        {copiedType === "code" ? "✓ Đã sao chép mã" : "Sao chép mã"}
                      </button>
                      <button
                        type="button"
                        className="ghost-button cls-btn-sm"
                        onClick={() => copyInvite("link")}
                      >
                        {copiedType === "link" ? "✓ Đã sao chép link" : "Sao chép link mời"}
                      </button>
                    </div>
                  </div>
                  <ClassInviteQr inviteCode={cls.inviteCode} variant="card" />
                </div>
              )}
              {can("class-member:Add") && (
                <AddMemberForm
                  classId={classId}
                  onAdded={() => void loadData()}
                  canAssignTeacher={can("class-member:UpdateRole")}
                />
              )}
            </div>
          )}

          {members.length > 0 && (
            <div className="cls-subtoolbar">
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Tìm thành viên theo tên hoặc ID..."
                aria-label="Tìm thành viên"
              />
              <div className="cls-pill-filters" role="group" aria-label="Lọc theo vai trò">
                {(
                  [
                    { key: "all", label: `Tất cả (${members.length})` },
                    { key: "staff", label: `Giáo viên (${staffCount})` },
                    { key: "student", label: `Học viên (${studentCount})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={memberRoleFilter === item.key}
                    className={memberRoleFilter === item.key ? "is-active" : ""}
                    onClick={() => setMemberRoleFilter(item.key)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <ul className="member-list">
            {filteredMembers.map((m) => (
              <li key={m.userId} className="member-item">
                <span className="class-member-avatar" data-role={m.role} aria-hidden="true">
                  {getInitials(m.name, `#${m.userId}`)}
                </span>
                <div className="class-member-copy">
                  <strong>{m.name || `Thành viên #${m.userId}`}</strong>
                  <span className="member-joined">
                    ID #{m.userId} · Tham gia {new Date(m.joinedAt).toLocaleDateString("vi-VN")}
                  </span>
                </div>

                {can("class-member:UpdateRole") && m.role !== "owner" ? (
                  <select
                    className="cls-role-select"
                    aria-label={`Vai trò của ${m.name || `Thành viên #${m.userId}`}`}
                    value={m.role}
                    disabled={updatingRoleId === m.userId}
                    onChange={(e) =>
                      void handleRoleChange(m, e.target.value as "student" | "teacher")
                    }
                  >
                    <option value="student">Học viên</option>
                    <option value="teacher">Giáo viên</option>
                  </select>
                ) : (
                  <span className="role-badge" data-role={m.role}>
                    {roleLabels[m.role] ?? m.role}
                  </span>
                )}

                {can("class-member:Remove") && m.role !== "owner" && (
                  <button
                    type="button"
                    className="danger-button small"
                    onClick={async () => {
                      if (token && confirm("Xóa thành viên này khỏi lớp học?")) {
                        try {
                          await memberApi.remove(token, classId, m.userId);
                          await loadData();
                        } catch (e) {
                          setError(e instanceof Error ? e.message : "Không xóa được thành viên");
                        }
                      }
                    }}
                  >
                    Xóa
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ─── Searchable Study Set Picker (Quizlet-style "+ Add a set") ───────────────

function StudySetPickerPanel({
  classId,
  existingSetIds,
  onAdded,
}: {
  classId: number;
  existingSetIds: Set<number>;
  onAdded: () => void;
}) {
  const { token } = useAuth();
  const [mySets, setMySets] = useState<StudySet[]>([]);
  const [loadingSets, setLoadingSets] = useState(true);
  const [search, setSearch] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [manualId, setManualId] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoadingSets(true);
    studySetApi
      .list(token, { per_page: 100 })
      .then((res) => setMySets(res.items ?? []))
      .catch(() => setMySets([]))
      .finally(() => setLoadingSets(false));
  }, [token]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("vi");
    return mySets.filter(
      (s) => !q || s.title.toLocaleLowerCase("vi").includes(q),
    );
  }, [mySets, search]);

  async function assignSet(studySetId: number) {
    if (!token || busyId != null) return;
    setBusyId(studySetId);
    setError(null);
    try {
      await classStudySetApi.add(
        token,
        classId,
        studySetId,
        dueAt ? new Date(dueAt).toISOString() : undefined,
      );
      onAdded();
    } catch (err: any) {
      setError(err.message || "Không thể thêm học phần vào lớp");
    } finally {
      setBusyId(null);
    }
  }

  async function handleManualAdd() {
    const id = parseInt(manualId, 10);
    if (Number.isNaN(id) || id <= 0) {
      setError("ID học phần không hợp lệ");
      return;
    }
    await assignSet(id);
    setManualId("");
  }

  return (
    <div className="class-compose cls-picker-panel">
      <div className="class-compose-title">
        <h3>Thêm học phần từ thư viện của bạn</h3>
        <p>Chọn học phần (Flashcard, Quiz hoặc Ngữ pháp) và đặt hạn hoàn thành nếu cần.</p>
      </div>

      <div className="cls-picker-controls">
        <label>
          Tìm học phần
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nhập tên học phần cần thêm..."
          />
        </label>
        <label>
          Hạn làm bài <span>(tuỳ chọn)</span>
          <input
            type="datetime-local"
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
          />
        </label>
      </div>

      {error && <p className="error-inline">{error}</p>}

      <div className="cls-picker-list">
        {loadingSets ? (
          <p className="cls-picker-empty">Đang tải thư viện học phần...</p>
        ) : filtered.length === 0 ? (
          <p className="cls-picker-empty">Không tìm thấy học phần nào trong thư viện của bạn.</p>
        ) : (
          filtered.map((s) => {
            const added = existingSetIds.has(s.id);
            return (
              <div key={s.id} className="cls-picker-row">
                <div className="cls-picker-row-info">
                  <strong>{s.title}</strong>
                  <small>
                    <span className="cls-type-chip" data-type={s.contentType}>
                      {contentTypeLabels[s.contentType] ?? "Học phần"}
                    </span>
                    {s.flashcardCount != null && ` · ${s.flashcardCount} mục`}
                  </small>
                </div>
                <button
                  type="button"
                  className={added ? "ghost-button small" : "primary-button small"}
                  disabled={added || busyId === s.id}
                  onClick={() => void assignSet(s.id)}
                >
                  {added ? "✓ Đã trong lớp" : busyId === s.id ? "Đang thêm..." : "+ Thêm"}
                </button>
              </div>
            );
          })
        )}
      </div>

      <details className="cls-manual-id">
        <summary>Hoặc nhập ID học phần thủ công</summary>
        <div className="inline-form" style={{ marginTop: 10 }}>
          <label>
            ID học phần
            <input
              type="number"
              min="1"
              value={manualId}
              onChange={(e) => setManualId(e.target.value)}
              placeholder="Nhập ID học phần"
            />
          </label>
          <button
            type="button"
            className="primary-button small"
            disabled={busyId != null || !manualId.trim()}
            onClick={() => void handleManualAdd()}
          >
            + Thêm theo ID
          </button>
        </div>
      </details>
    </div>
  );
}

// ─── Inline Add Member Form ──────────────────────────────────────────────────

function AddMemberForm({
  classId,
  onAdded,
  canAssignTeacher,
}: {
  classId: number;
  onAdded: () => void;
  canAssignTeacher: boolean;
}) {
  const { token } = useAuth();
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("student");
  const [error, setError] = useState<string | null>(null);

  async function handleAdd() {
    if (!token || !userId.trim()) return;
    const id = parseInt(userId, 10);
    if (Number.isNaN(id) || id <= 0) {
      setError("User ID không hợp lệ");
      return;
    }
    try {
      await memberApi.add(token, classId, { userId: id, role });
      setUserId("");
      setError(null);
      onAdded();
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <div className="class-compose">
      <div className="class-compose-title">
        <h3>Mời thành viên vào lớp học</h3>
        <p>Thêm học viên hoặc giáo viên bằng ID người dùng, hoặc chia sẻ mã tham gia lớp ở trên.</p>
      </div>
      <div className="inline-form">
        <label>
          ID thành viên
          <input
            type="number"
            min="1"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="Nhập ID người dùng"
          />
        </label>
        <label>
          Vai trò
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="student">Học viên</option>
            {canAssignTeacher && <option value="teacher">Giáo viên</option>}
          </select>
        </label>
        <button type="button" className="primary-button small" onClick={() => void handleAdd()}>
          + Thêm thành viên
        </button>
        {error && <span className="error-inline">{error}</span>}
      </div>
    </div>
  );
}
