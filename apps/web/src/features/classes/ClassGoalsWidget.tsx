import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthContext";
import { classGoalsApi, type GoalSettings, type WeeklyGoals } from "../../lib/api/classGoals";
import "./ClassGoalsWidget.css";

type Props = { classId: number; canManage: boolean };

export function ClassGoalsWidget(props: Props) {
  const { token } = useAuth();
  return token ? <GoalsLoader key={`${props.classId}:${token}`} {...props} token={token} /> : null;
}

function GoalsLoader({ token, classId, canManage }: Props & { token: string }) {
  const [data, setData] = useState<WeeklyGoals>();
  const [failed, setFailed] = useState(false);
  const [version, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    classGoalsApi.sync(token, classId, signal)
      .then(() => classGoalsApi.weekly(token, classId, signal))
      .then(result => { if (!signal.aborted) setData(result); })
      .catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [token, classId, version]);

  if (failed) return <div role="alert">Không tải được mục tiêu tuần. <button type="button" onClick={() => refresh(v => v + 1)}>Thử lại</button></div>;
  if (!data) return <p role="status">Đang tải mục tiêu tuần…</p>;
  return <GoalsCard data={data} canManage={canManage} save={async settings => {
    await classGoalsApi.update(token, classId, settings);
    setData(undefined);
    refresh(v => v + 1);
  }} />;
}

export function GoalsCard({ data, canManage, save }: {
  data: WeeklyGoals; canManage: boolean; save: (settings: GoalSettings) => Promise<void>;
}) {
  const { goal, myProgress: me, classSummary: group, leaderboard } = data;
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(false);
    try {
      await save({ enabled: form.has("enabled"), targetXp: Number(form.get("xp")), targetSessions: Number(form.get("sessions")) });
      setEditing(false);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return <section className="class-goals" aria-label="Mục tiêu tuần của lớp">
    <header>
      <h3>Mục tiêu tuần của lớp</h3>
      <strong>🔥 {me.streakDays} ngày liên tiếp</strong>
    </header>
    {goal.enabled ? <>
      <div className="class-goals-bars">
        <label>{me.xp} / {goal.targetXp} XP
          <progress value={Math.min(me.xp, goal.targetXp)} max={goal.targetXp} />
        </label>
        <label>{me.sessions} / {goal.targetSessions} phiên học
          <progress value={Math.min(me.sessions, goal.targetSessions)} max={goal.targetSessions} />
        </label>
      </div>
      <div>{me.completedGoal ? "Bạn đã đạt mục tiêu tuần!" : "Đạt một trong hai chỉ tiêu để hoàn thành."}</div>
      <div>{group.completedMembers}/{group.totalMembers} thành viên đã đạt mục tiêu ({group.completionPct}%)</div>
    </> : <div>Mục tiêu tuần đang tắt.</div>}
    {leaderboard.length > 0 && <div>
      <b>Xếp hạng tuần này{me.rank > 0 && ` · Bạn đứng thứ ${me.rank}`}</b>
      <ol>{leaderboard.slice(0, 5).map(member => <li key={member.userId}>
        <span>{member.name || `Thành viên #${member.userId}`}</span>
        <b>{member.xp} XP</b>
      </li>)}</ol>
    </div>}
    {canManage && (editing ? <form onSubmit={submit}>
      <label>XP mỗi tuần <input name="xp" type="number" min={10} max={10000} defaultValue={goal.targetXp} required /></label>
      <label>Số phiên <input name="sessions" type="number" min={1} max={50} defaultValue={goal.targetSessions} required /></label>
      <label><input name="enabled" type="checkbox" defaultChecked={goal.enabled} /> Bật mục tiêu tuần</label>
      <button disabled={saving} type="submit">{saving ? "Đang lưu…" : "Lưu"}</button>
      <button disabled={saving} type="button" onClick={() => setEditing(false)}>Hủy</button>
      {error && <span role="alert">Không lưu được mục tiêu. Vui lòng thử lại.</span>}
    </form> : <button type="button" onClick={() => { setError(false); setEditing(true); }}>Chỉnh mục tiêu tuần</button>)}
  </section>;
}
