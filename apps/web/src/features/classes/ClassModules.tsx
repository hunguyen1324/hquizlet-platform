import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import {
  classModulesApi, type ClassModule, type ModuleChoice, type ModuleDraft, type ModuleKind,
} from "../../lib/api/classModules";
import "./ClassModules.css";

type Props = {
  classId: number;
  actions: string[];
  onOpenSet?: (studySetId: number) => void;
  onNavigateTab?: (tab: string) => void;
};
const labels = { study_set: "Học phần", video: "Video", document: "Tài liệu", assignment: "Bài tập" };
const tabs = { video: "videos", document: "documents", assignment: "assignments" };

export function openModuleItem(item: ModuleChoice, callbacks: Pick<Props, "onOpenSet" | "onNavigateTab">) {
  if (item.itemType === "study_set") callbacks.onOpenSet?.(item.itemId);
  else callbacks.onNavigateTab?.(tabs[item.itemType]);
}

export function ClassModules(props: Props) {
  const { token } = useAuth();
  if (!token || !props.actions.includes("class-module:Read")) return null;
  return <ModuleList key={props.classId + ":" + props.actions.join(",")} {...props} token={token} />;
}

type Editor = { mode: "edit"; module?: ClassModule } | { mode: "pick"; id: number };

function ModuleList(props: Props & { token: string }) {
  const { classId, token, actions } = props;
  const manage = actions.includes("class-module:Manage");
  const api = useMemo(() => classModulesApi(token, classId), [token, classId]);
  const [modules, setModules] = useState<ClassModule[]>([]);
  const [editor, setEditor] = useState<Editor>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [revision, setRevision] = useState(0);
  const reload = () => {
    setEditor(undefined);
    setBusy(true);
    setError("");
    setRevision(n => n + 1);
  };

  useEffect(() => {
    let live = true;
    api.list().then(data => { if (live) setModules(data); })
      .catch(() => { if (live) setError("Không tải được chương học."); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [api, revision]);

  async function change(request: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request();
      reload();
    } catch {
      setError("Không thể lưu thay đổi. Hãy tải lại danh sách để kiểm tra.");
      setBusy(false);
    }
  }

  function form(module?: ClassModule) {
    return <ModuleForm key={module?.id ?? "new"} module={module} cancel={() => setEditor(undefined)}
      save={draft => change(() => api.save(draft, module?.id))} />;
  }

  return <fieldset className="class-modules" disabled={busy} aria-busy={busy}>
    <legend>Chương học</legend>
    {manage && <button className="cm-primary" onClick={() => setEditor({ mode: "edit" })}>+ Tạo chương</button>}
    {error && <p role="alert">{error} <button onClick={reload}>Tải lại</button></p>}
    {busy && <p role="status">Đang cập nhật…</p>}
    {editor?.mode === "edit" && !editor.module && form()}
    {!busy && !error && modules.length === 0 && <p>Chưa có chương học nào.</p>}
    {modules.map((m, index) => (
      <details key={m.id} open={index === 0}>
        <summary>{m.title} <small>{m.items.length} mục{!m.published && " · Bản nháp"}</small></summary>
        {m.description && <p>{m.description}</p>}
        {manage && <div className="cm-row">
          <Move rows={modules} index={index} save={ids => change(() => api.reorder(ids))} />
          <button onClick={() => setEditor({ mode: "edit", module: m })}>Sửa</button>
          <button onClick={() => {
            if (window.confirm("Xóa chương “" + m.title + "”? Học liệu gốc vẫn được giữ lại."))
              void change(() => api.remove(m.id));
          }}>Xóa chương</button>
        </div>}
        {editor?.mode === "edit" && editor.module?.id === m.id && form(m)}
        <ol>
          {m.items.map((item, i) => <li key={item.id}>
            <div className="cm-row">
              <button className="cm-link" onClick={() => openModuleItem(item, props)}>
                <small>{labels[item.itemType]}</small>{item.title}
              </button>
              {manage && <>
                <Move rows={m.items} index={i} save={ids => change(() => api.reorderItems(m.id, ids))} />
                <button aria-label={"Gỡ " + item.title} onClick={() => {
                  if (window.confirm("Gỡ “" + item.title + "” khỏi chương?"))
                    void change(() => api.detach(m.id, item.id));
                }}>Gỡ</button>
              </>}
            </div>
            {item.note && <p>{item.note}</p>}
          </li>)}
        </ol>
        {manage && (editor?.mode === "pick" && editor.id === m.id
          ? <Picker module={m} load={api.choices} cancel={() => setEditor(undefined)}
              add={(kind, id, note) => change(() => api.attach(m.id, kind, id, note))} />
          : <button onClick={() => setEditor({ mode: "pick", id: m.id })}>+ Thêm mục vào chương</button>)}
      </details>
    ))}
  </fieldset>;
}

function Move({ rows, index, save }: {
  rows: { id: number; title: string }[]; index: number; save: (ids: number[]) => void;
}) {
  return <>{[-1, 1].map(step => {
    const next = index + step;
    return <button key={step} disabled={!rows[next]}
      aria-label={"Di chuyển " + rows[index].title + (step < 0 ? " lên" : " xuống")}
      onClick={() => {
        const ids = rows.map(row => row.id);
        [ids[index], ids[next]] = [ids[next], ids[index]];
        save(ids);
      }}>{step < 0 ? "↑" : "↓"}</button>;
  })}</>;
}

function ModuleForm({ module, save, cancel }: {
  module?: ClassModule; save: (draft: ModuleDraft) => void; cancel: () => void;
}) {
  return <form onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    save({ title: String(data.get("title")).trim(), description: String(data.get("description")).trim(),
      published: data.has("published") });
  }}>
    <label>Tên chương<input name="title" required pattern=".*\S.*" maxLength={200} defaultValue={module?.title} placeholder="Tuần 1" /></label>
    <label>Mô tả<textarea name="description" defaultValue={module?.description} /></label>
    <label><input type="checkbox" name="published" defaultChecked={module?.published ?? true} /> Công bố cho học viên</label>
    <div className="cm-row"><button className="cm-primary">Lưu chương</button>
      <button type="button" onClick={cancel}>Hủy</button></div>
  </form>;
}

function Picker({ module, load, cancel, add }: {
  module: ClassModule; load: () => Promise<ModuleChoice[]>; cancel: () => void;
  add: (kind: ModuleKind, id: number, note: string) => void;
}) {
  const [kind, setKind] = useState<ModuleKind>("study_set");
  const [choices, setChoices] = useState<ModuleChoice[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    load().then(data => { if (live) setChoices(data); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [load]);
  const available = choices?.filter(c => c.itemType === kind &&
    !module.items.some(i => i.itemType === kind && i.itemId === c.itemId));

  return <form onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (available?.length) add(kind, Number(data.get("id")), String(data.get("note")).trim());
  }}>
    <div className="cm-row" role="group" aria-label="Loại học liệu">
      {(Object.keys(labels) as ModuleKind[]).map(k =>
        <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{labels[k]}</button>)}
    </div>
    {failed ? <p role="alert">Không tải được học liệu.</p> : !available ? <p>Đang tải học liệu…</p> :
      available.length ? <>
        <label>Chọn học liệu<select key={kind} name="id" required>
          {available.map(c => <option key={c.itemId} value={c.itemId}>{c.title}</option>)}
        </select></label>
        <label>Ghi chú<input name="note" maxLength={300} /></label>
      </> : <p>Không còn mục nào để thêm trong nhóm này.</p>}
    <div className="cm-row"><button className="cm-primary" disabled={!available?.length}>Thêm vào chương</button>
      <button type="button" onClick={cancel}>Hủy</button></div>
  </form>;
}
