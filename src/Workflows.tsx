import { useEffect, useState } from "react";
import {
  archiveWorkflow, createWorkflow, getRequirements, getWorkflows, getWorkflowVersions, updateWorkflow, type Requirement,
  type Workflow, type WorkflowStep, type WorkflowVersion,
} from "./api";
import { REQUIREMENT_STATUS_LABEL } from "./requirementState";
import {
  addStep, MAX_STEPS, moveStep, OPTION_LABEL, optionsOf, parseLabels, removeStep, serverStepError, setOption, STEP_TYPES,
  TYPE_LABEL, validateSteps, type Option,
} from "./workflowForm";

const when = (ts: string) => new Date(ts).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
const VALUE_LABEL: Record<string, string> = { generic: "Chung", software: "Phần mềm (kiến trúc, nhánh, task)", owners: "Các owner" };

// id = null: quy trình mới (tạo từ đầu hoặc sao chép mẫu), lưu bằng POST; còn lại PUT = thêm phiên bản.
type Draft = { id: string | null; name: string; steps: WorkflowStep[] };

function OptionInput({ step, name, option, onChange }: { step: WorkflowStep; name: string; option: Option; onChange: (s: WorkflowStep) => void }) {
  const v = step.options[name];
  const set = (value: unknown) => onChange(setOption(step, name, value));
  const label = OPTION_LABEL[name] ?? name;
  switch (option.kind) {
    case "flag":
      return <label className="wf-flag"><input type="checkbox" checked={v === true} onChange={(e) => set(e.target.checked || undefined)} />{label}</label>;
    case "int":
      return (
        <label>{label} ({option.min}–{option.max})
          <input type="number" min={option.min} max={option.max} step={1} value={typeof v === "number" ? v : ""}
            placeholder={option.def === undefined ? "không đặt" : `mặc định ${option.def}`}
            onChange={(e) => set(e.target.value === "" ? undefined : Number(e.target.value))} />
        </label>
      );
    case "oneOf":
      return (
        <label>{label}
          <select value={(v as string) ?? option.def} onChange={(e) => set(e.target.value)}>
            {option.values.map((x) => <option key={x} value={x}>{VALUE_LABEL[x] ?? x}</option>)}
          </select>
        </label>
      );
    case "text":
      return <label className="wide">{label}<input maxLength={option.max} value={(v as string) ?? ""} onChange={(e) => set(e.target.value || undefined)} /></label>;
    case "labels":
      // Không điều khiển giá trị: gõ "QA, " mà ghi lại từ mảng đã tách thì dấu phẩy vừa gõ mất ngay.
      return (
        <label className="wide">{label}
          <input defaultValue={Array.isArray(v) ? v.join(", ") : ""} placeholder="vd QA, Backend"
            onChange={(e) => { const l = parseLabels(e.target.value); set(l.length ? l : undefined); }} />
        </label>
      );
  }
}

/** Quy trình (FR-2.6): chỉ owner (backend cũng chặn 403). Lưu = phiên bản mới; yêu cầu đang chạy giữ phiên bản đã ghim. */
export function Workflows({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<Workflow[]>([]);
  const [requirements, setRequirements] = useState<Requirement[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [versions, setVersions] = useState<WorkflowVersion[]>([]);
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState<{ index: number; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [archiving, setArchiving] = useState<string | null>(null);
  const [newType, setNewType] = useState<string>("clarify");

  const reload = () => getWorkflows().then(setList, (e) => setError(e.message));
  useEffect(() => {
    reload();
    getRequirements().then(setRequirements, () => {}); // chỉ để hiện yêu cầu dùng phiên bản nào; lỗi thì bỏ qua phần đó
  }, []);
  useEffect(() => {
    setVersions([]);
    if (draft?.id) getWorkflowVersions(draft.id).then(setVersions, (e) => setError(e.message));
  }, [draft?.id]);

  const open = (d: Draft | null) => {
    setError("");
    setNotice("");
    setTried(false);
    setServerError(null);
    setDraft(d);
  };
  const setSteps = (steps: WorkflowStep[]) => {
    setDraft((d) => d && { ...d, steps });
    setServerError(null); // lỗi backend chỉ đúng với danh sách đã gửi; sửa xong thì ẩn tới lần lưu sau
  };

  const stepErrors = draft ? validateSteps(draft.steps) : {};
  const nameError = draft && (!draft.name.trim() || draft.name.trim().length > 80) ? "Tên cần 1–80 ký tự" : "";
  const countError = draft && (draft.steps.length < 1 || draft.steps.length > MAX_STEPS) ? `Cần 1–${MAX_STEPS} bước` : "";
  const invalid = !!nameError || !!countError || Object.keys(stepErrors).length > 0;

  const save = async () => {
    if (!draft) return;
    setTried(true);
    if (invalid) return;
    setBusy(true);
    setError("");
    setNotice("");
    setServerError(null);
    const input = { name: draft.name.trim(), steps: draft.steps };
    try {
      const w = draft.id ? await updateWorkflow(draft.id, input) : await createWorkflow(input);
      setDraft({ id: w.id, name: w.name, steps: w.steps });
      if (draft.id) getWorkflowVersions(w.id).then(setVersions, () => {});
      setNotice(`Đã lưu phiên bản v${w.version}. Yêu cầu đang chạy vẫn đi theo phiên bản đã ghim.`);
      reload();
    } catch (err) {
      const at = serverStepError((err as { body?: unknown }).body, draft.steps);
      if (at) setServerError(at);
      else setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const archive = async (w: Workflow) => {
    setArchiving(null);
    setError("");
    try {
      await archiveWorkflow(w.id);
      reload();
    } catch (err) {
      setError((err as Error).message); // 409: backend nêu tên nhóm đang dùng quy trình
    }
  };

  const usedBy = (versionId: string) => requirements.filter((r) => r.workflowVersionId === versionId);

  if (!draft)
    return (
      <div className="page">
        <div className="panel-head">
          <div className="title">Quy trình</div>
          <button className="close" onClick={onClose} aria-label="Đóng">×</button>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="muted">Mẫu có sẵn cũng là quy trình: sao chép để làm bản riêng, hoặc sửa thẳng (mỗi lần lưu là một phiên bản mới).</div>
        {list.length === 0 && <div className="muted">Chưa có quy trình nào.</div>}
        {list.map((w) => (
          <div key={w.id} className="member-row">
            <span className="grow">{w.name} <span className="muted">· v{w.version} · {w.steps.length} bước</span></span>
            {archiving === w.id ? (
              <>
                <span>Lưu trữ {w.name}?</span>
                <button className="send reject" onClick={() => archive(w)}>Lưu trữ</button>
                <button className="send" onClick={() => setArchiving(null)}>Giữ lại</button>
              </>
            ) : (
              <>
                <button className="edit" onClick={() => open({ id: w.id, name: w.name, steps: w.steps })}>Sửa</button>
                <button className="edit" onClick={() => open({ id: null, name: `${w.name} (bản sao)`.slice(0, 80), steps: w.steps })}>Sao chép</button>
                <button className="send reject" onClick={() => setArchiving(w.id)} aria-label={`Lưu trữ quy trình ${w.name}`}>Lưu trữ</button>
              </>
            )}
          </div>
        ))}
        <button className="send" onClick={() => open({ id: null, name: "", steps: [] })}>+ Quy trình mới</button>
      </div>
    );

  return (
    <div className="page">
      <div className="panel-head">
        <div className="title"><button className="edit" onClick={() => { open(null); reload(); }}>← Danh sách quy trình</button></div>
        <button className="close" onClick={onClose} aria-label="Đóng">×</button>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {notice && <div className="muted" role="status">{notice}</div>}
      <label className="wf-name">Tên quy trình
        <input value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-invalid={tried && !!nameError} />
      </label>
      {tried && nameError && <div className="error">{nameError}</div>}

      <div className="section">Các bước</div>
      {tried && countError && <div className="error">{countError}</div>}
      {draft.steps.map((s, i) => {
        const err = (serverError?.index === i && serverError.message) || (tried && stepErrors[i]);
        const update = (next: WorkflowStep) => setSteps(draft.steps.map((x, j) => (j === i ? next : x)));
        return (
          <div key={s.id} className={`wf-step ${err ? "invalid" : ""}`} aria-label={`Bước ${i + 1}`}>
            <div className="wf-step-head">
              <span className="grow"><b>{i + 1}.</b> {TYPE_LABEL[s.type] ?? s.type} <span className="muted">· {s.id}</span></span>
              <button className="edit" disabled={i === 0} onClick={() => setSteps(moveStep(draft.steps, i, -1))} aria-label={`Đưa bước ${i + 1} lên`}>↑</button>
              <button className="edit" disabled={i === draft.steps.length - 1} onClick={() => setSteps(moveStep(draft.steps, i, 1))} aria-label={`Đưa bước ${i + 1} xuống`}>↓</button>
              <button className="edit" onClick={() => setSteps(removeStep(draft.steps, i))} aria-label={`Xoá bước ${i + 1}`}>✕</button>
            </div>
            <div className="wf-opts">
              <label className="wide">Nhãn
                <input value={s.label} maxLength={80} onChange={(e) => update({ ...s, label: e.target.value })} />
              </label>
              {optionsOf(s.type).map(([name, o]) => <OptionInput key={name} step={s} name={name} option={o} onChange={update} />)}
            </div>
            {err && <div className="error" role="alert">{err}</div>}
          </div>
        );
      })}
      <div className="inline-form">
        <select aria-label="Loại bước mới" value={newType} onChange={(e) => setNewType(e.target.value)}>
          {STEP_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </select>
        <button className="edit" disabled={draft.steps.length >= MAX_STEPS} onClick={() => setSteps(addStep(draft.steps, newType))}>+ Thêm bước</button>
      </div>
      <div className="inline-form">
        <button className="send" disabled={busy} onClick={save}>{draft.id ? "Lưu phiên bản mới" : "Tạo quy trình"}</button>
        <button className="edit" onClick={() => open(null)}>Huỷ</button>
      </div>

      {draft.id && (
        <>
          <div className="section">Phiên bản</div>
          {versions.map((v) => {
            const reqs = usedBy(v.id);
            return (
              <details key={v.id} className="wf-version">
                <summary>v{v.version} · {when(v.createdAt)} · {v.steps.length} bước · {reqs.length ? `${reqs.length} yêu cầu dùng` : "chưa có yêu cầu dùng"}</summary>
                <ol className="steps">{v.steps.map((s) => <li key={s.id}>{s.label} <span className="muted">· {TYPE_LABEL[s.type] ?? s.type}</span></li>)}</ol>
                {reqs.map((r) => <div key={r.id} className="muted">Yêu cầu: {r.title} · {r.teamName} · {REQUIREMENT_STATUS_LABEL[r.status] ?? r.status}</div>)}
              </details>
            );
          })}
        </>
      )}
    </div>
  );
}
