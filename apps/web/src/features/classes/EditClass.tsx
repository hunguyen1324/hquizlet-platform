import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { classApi, classAccessApi, memberApi } from "../../lib/api";
import type { ClassDetail, ClassMember } from "../../types";
import { ClassInviteQr } from "./ClassInviteQr";
import { ClassRoles } from "./ClassRoles";
import { ClassVideos } from "./ClassVideos";
import "./class-detail.css";
import "./class-settings.css";

type SettingsSection = "general" | "invite" | "roles" | "videos";

type Props = {
  cls: ClassDetail;
  onSaved: (cls: ClassDetail) => void;
  onCancel: () => void;
  onDelete?: () => Promise<void> | void;
};

export function EditClass({ cls, onSaved, onCancel, onDelete }: Props) {
  const { token } = useAuth();
  const [inviteCode, setInviteCode] = useState(cls.inviteCode);
  const [name, setName] = useState(cls.name);
  const [description, setDescription] = useState(cls.description || "");
  const [actions, setActions] = useState<string[]>();
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [section, setSection] = useState<SettingsSection>("general");
  const [copiedType, setCopiedType] = useState<"code" | "link" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");

  const can = (action: string) => actions?.includes(action) ?? false;
  const canGeneral = can("class:Update") || (can("class:Delete") && Boolean(onDelete));
  const canInvite = can("class:ResetInvite");
  const canRoles = can("class-access:Manage");
  const canVideos =
    can("class-content:UploadVideo") ||
    can("class-video:Update") ||
    can("class-video:Delete") ||
    can("class-video:ManageAudience");

  useEffect(() => {
    let active = true;
    if (token) {
      classAccessApi
        .me(token, cls.id)
        .then(async (d) => {
          if (!active) return;
          setActions(d.actions);
          const hasGeneral =
            d.actions.includes("class:Update") ||
            (d.actions.includes("class:Delete") && Boolean(onDelete));
          if (!hasGeneral) {
            if (d.actions.includes("class:ResetInvite")) setSection("invite");
            else if (d.actions.includes("class-access:Manage")) setSection("roles");
            else setSection("videos");
          }
          if (d.actions.includes("class-member:List")) {
            const m = await memberApi.list(token, cls.id);
            if (active) setMembers(m);
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }
    return () => {
      active = false;
    };
  }, [token, cls.id, onDelete]);

  function copyInvite(kind: "code" | "link") {
    if (!inviteCode) return;
    const text =
      kind === "code"
        ? inviteCode
        : `${window.location.origin}/classes/join?code=${encodeURIComponent(inviteCode)}`;
    void navigator.clipboard?.writeText(text);
    setCopiedType(kind);
    window.setTimeout(() => setCopiedType((cur) => (cur === kind ? null : cur)), 1800);
  }

  return (
    <div className="group-detail-page class-settings-page">
      <button className="ghost-button group-back" onClick={onCancel}>
        ← Quay lại lớp học
      </button>
      <header className="settings-header">
        <div>
          <p className="group-eyebrow">QUẢN TRỊ KHÔNG GIAN HỌC TẬP</p>
          <h1>Cài đặt lớp học</h1>
          <p>{cls.name} · Quản lý thông tin, lời mời tham gia, phân quyền và video.</p>
        </div>
        <span className="settings-header-icon" aria-hidden="true">
          ⚙
        </span>
      </header>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="settings-success" role="status">
          {success}
        </p>
      )}
      {!actions && !error ? (
        <p role="status">Đang tải cài đặt…</p>
      ) : (
        <div className="settings-layout">
          <nav className="settings-navigation" aria-label="Cài đặt lớp">
            {canGeneral && (
              <button
                type="button"
                className={section === "general" ? "active" : ""}
                onClick={() => setSection("general")}
              >
                <span aria-hidden="true">▤</span>Thông tin chung
                <small>Tên, mô tả và xóa lớp học</small>
              </button>
            )}
            {canInvite && (
              <button
                type="button"
                className={section === "invite" ? "active" : ""}
                onClick={() => setSection("invite")}
              >
                <span aria-hidden="true">⌁</span>Lời mời & tham gia
                <small>Mã mời, liên kết và mã QR</small>
              </button>
            )}
            {canRoles && (
              <button
                type="button"
                className={section === "roles" ? "active" : ""}
                onClick={() => setSection("roles")}
              >
                <span aria-hidden="true">♧</span>Vai trò & phân quyền
                <small>Quyền thao tác và gán thành viên</small>
              </button>
            )}
            {canVideos && (
              <button
                type="button"
                className={section === "videos" ? "active" : ""}
                onClick={() => setSection("videos")}
              >
                <span aria-hidden="true">▷</span>Quản lý video
                <small>Tải lên, chủ đề và quyền xem</small>
              </button>
            )}
          </nav>
          <main className="settings-main">
            {section === "general" && canGeneral && (
              <div className="settings-stack">
                {can("class:Update") && (
                  <form
                    className="settings-card"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!token || busy) return;
                      setBusy(true);
                      setError("");
                      setSuccess("");
                      try {
                        const updated = await classApi.update(token, cls.id, {
                          name: name.trim(),
                          description: description.trim(),
                        });
                        onSaved({ ...cls, ...updated, inviteCode });
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Không lưu được cài đặt");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <div className="settings-section-title">
                      <div>
                        <h2>Thông tin chung</h2>
                        <p>Giúp thành viên nhận biết lớp và mục tiêu học tập.</p>
                      </div>
                    </div>
                    <label>
                      Tên lớp *
                      <input
                        required
                        maxLength={120}
                        value={name}
                        disabled={busy}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </label>
                    <label>
                      Mô tả
                      <textarea
                        rows={5}
                        maxLength={5000}
                        value={description}
                        disabled={busy}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Mô tả mục tiêu, nội dung và cách học của lớp…"
                      />
                    </label>
                    <div className="settings-row-actions">
                      <button className="primary-button" disabled={busy || !name.trim()}>
                        {busy ? "Đang lưu…" : "Lưu thay đổi"}
                      </button>
                      <button type="button" className="ghost-button" disabled={busy} onClick={onCancel}>
                        Hủy
                      </button>
                    </div>
                  </form>
                )}

                {can("class:Delete") && onDelete && (
                  <section className="settings-card settings-danger-zone" aria-label="Vùng nguy hiểm">
                    <div className="settings-section-title">
                      <div>
                        <h3>Vùng nguy hiểm</h3>
                        <p>
                          Xóa lớp học sẽ gỡ toàn bộ bảng tin, chương học, bài tập và danh sách thành viên khỏi lớp này. Hành động này không thể hoàn tác.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="danger-button"
                      disabled={busy}
                      onClick={() => void onDelete()}
                    >
                      Xóa lớp học
                    </button>
                  </section>
                )}
              </div>
            )}

            {section === "invite" && canInvite && (
              <section className="settings-card">
                <div className="settings-section-title">
                  <div>
                    <h2>Lời mời & tham gia lớp</h2>
                    <p>Chia sẻ mã lớp, liên kết trực tiếp hoặc mã QR để học viên tự tham gia.</p>
                  </div>
                </div>
                <div className="settings-invite-grid">
                  <div className="settings-invite-details">
                    <span className="settings-invite-eyebrow">Mã tham gia hiện tại</span>
                    <div className="settings-invite-code-row">
                      <code className="group-code settings-invite-code">{inviteCode}</code>
                    </div>
                    <div className="settings-row-actions">
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => copyInvite("code")}
                      >
                        {copiedType === "code" ? "✓ Đã sao chép mã" : "Sao chép mã"}
                      </button>
                      <button
                        type="button"
                        className="ghost-button"
                        onClick={() => copyInvite("link")}
                      >
                        {copiedType === "link" ? "✓ Đã sao chép link" : "Sao chép link mời"}
                      </button>
                    </div>
                    <div className="settings-invite-reset">
                      <p>Nếu mã mời bị chia sẻ ngoài ý muốn, bạn có thể tạo mã mới. Mã cũ sẽ lập tức hết hiệu lực.</p>
                      <button
                        type="button"
                        className="ghost-button"
                        disabled={busy}
                        onClick={async () => {
                          if (!token || !confirm("Đổi mã mời? Mã cũ sẽ không còn dùng được.")) return;
                          setBusy(true);
                          setError("");
                          setSuccess("");
                          try {
                            const d = await classApi.resetInviteCode(token, cls.id);
                            setInviteCode(d.inviteCode);
                            setSuccess(`Đã tạo mã tham gia mới: ${d.inviteCode}`);
                          } catch (e) {
                            setError(e instanceof Error ? e.message : "Không đổi được mã");
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Tạo mã mời mới
                      </button>
                    </div>
                  </div>
                  <ClassInviteQr inviteCode={inviteCode} variant="card" />
                </div>
              </section>
            )}

            {section === "roles" && canRoles && <ClassRoles classId={cls.id} />}

            {section === "videos" && canVideos && (
              <ClassVideos
                classId={cls.id}
                members={members}
                canManage={can("class-video:Update") || can("class-content:UploadVideo")}
                canUpload={can("class-content:UploadVideo")}
                canDelete={can("class-video:Delete")}
                canManageAudience={can("class-video:ManageAudience")}
                canSetCategory={can("class-video:Update")}
                canEditSubtitles={can("class-video:Update")}
                mode="permissions"
              />
            )}
          </main>
        </div>
      )}
    </div>
  );
}
