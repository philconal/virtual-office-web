import { type FormEvent, useEffect, useState } from "react";
import { archiveTeam, createTeam, getTeams, getWorkflows, updateTeam, type Team, type TeamInput, type Workflow } from "./api";
import type { Agent } from "./officeState";
import { emptyTeam, toggleMember, validateTeam } from "./requirementState";

/** Nhóm (FR-1.1): owner tạo/sửa/lưu trữ; member chỉ xem (cần biết nhóm để giao yêu cầu). */
export function Teams({ agents, owner, onClose }: { agents: Agent[]; owner: boolean; onClose: () => void }) {
  const [list, setList] = useState<Team[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [error, setError] = useState("");
  // null = không sửa; "" = nhóm mới; id = đang sửa nhóm đó
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<TeamInput>(emptyTeam);
  const [tried, setTried] = useState(false);
  const [archiving, setArchiving] = useState<string | null>(null);
  const reload = () => getTeams().then(setList, (e) => setError(e.message));
  useEffect(() => {
    reload();
    if (owner) getWorkflows().then(setWorkflows, (e) => setError(e.message)); // quy trình chỉ owner đọc được
  }, [owner]);

  const name = (slug: string) => agents.find((a) => a.id === slug)?.name ?? slug;
  const workflowName = (id: string) => workflows.find((w) => w.id === id)?.name;
  const errors = validateTeam(form);

  const open = (t: Team | null) => {
    setError("");
    setTried(false);
    setEditing(t?.id ?? "");
    setForm(t ? { name: t.name, leader: t.leader, members: t.members, workflowId: t.workflowId } : emptyTeam());
  };

  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
      await reload();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (Object.keys(errors).length) return;
    const input = { ...form, name: form.name.trim() };
    if (await run(() => (editing ? updateTeam(editing, input) : createTeam(input)))) setEditing(null);
  };

  return (
    <div className="page">
      <div className="panel-head">
        <div className="title">Nhóm</div>
        <button className="close" onClick={onClose} aria-label="Đóng">×</button>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {list.length === 0 && <div className="muted">Chưa có nhóm nào.</div>}
      {list.map((t) => (
        <div key={t.id} className="member-row">
          <span className="grow">
            {t.name} <span className="muted">· leader {name(t.leader)} · {t.members.length} thành viên
              {workflowName(t.workflowId) && ` · ${workflowName(t.workflowId)}`}</span>
          </span>
          {owner && (archiving === t.id ? (
            <>
              <span>Lưu trữ {t.name}?</span>
              <button className="send reject" onClick={() => { setArchiving(null); run(() => archiveTeam(t.id)); }}>Lưu trữ</button>
              <button className="send" onClick={() => setArchiving(null)}>Giữ lại</button>
            </>
          ) : (
            <>
              <button className="edit" onClick={() => open(t)}>Sửa</button>
              <button className="send reject" onClick={() => setArchiving(t.id)} aria-label={`Lưu trữ nhóm ${t.name}`}>Lưu trữ</button>
            </>
          ))}
        </div>
      ))}
      {owner && editing === null && <button className="send" onClick={() => open(null)}>+ Nhóm mới</button>}
      {owner && editing !== null && (
        <form className="connections" onSubmit={submit} noValidate>
          <div className="section">{editing ? "Sửa nhóm" : "Nhóm mới"}</div>
          <input placeholder="Tên nhóm" aria-label="Tên nhóm" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          {tried && errors.name && <div className="error">{errors.name}</div>}
          <select aria-label="Leader" value={form.leader} onChange={(e) => setForm({ ...form, leader: e.target.value })}>
            <option value="">Chọn leader…</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          {tried && errors.leader && <div className="error">{errors.leader}</div>}
          <select aria-label="Quy trình" value={form.workflowId} onChange={(e) => setForm({ ...form, workflowId: e.target.value })}>
            <option value="">Chọn quy trình…</option>
            {workflows.map((w) => <option key={w.id} value={w.id}>{w.name} (v{w.version}, {w.steps.length} bước)</option>)}
          </select>
          {tried && errors.workflowId && <div className="error">{errors.workflowId}</div>}
          <fieldset className="checks">
            <legend className="muted">Thành viên (leader không cần nằm trong danh sách)</legend>
            {agents.map((a) => (
              <label key={a.id}>
                <input type="checkbox" checked={form.members.includes(a.id)} onChange={() => setForm(toggleMember(form, a.id))} />
                {a.name} <span className="muted">· {a.role}</span>
              </label>
            ))}
          </fieldset>
          <div className="inline-form">
            <button className="send">{editing ? "Lưu nhóm" : "Tạo nhóm"}</button>
            <button type="button" className="edit" onClick={() => setEditing(null)}>Huỷ</button>
          </div>
        </form>
      )}
    </div>
  );
}
