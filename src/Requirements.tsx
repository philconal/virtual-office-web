import { type FormEvent, useEffect, useState } from "react";
import { cancelRequirement, createRequirement, getRequirement, getRequirements, getTeams, type Requirement, type Team } from "./api";
import { blockedReason, currentStepLabel, finished, historyLine, REQUIREMENT_STATUS_LABEL, stepState } from "./requirementState";
import { Alerts } from "./Alerts";
import { Conversation } from "./Conversation";
import { PlanView } from "./PlanView";

const when = (ts: string) => new Date(ts).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

/**
 * Yêu cầu (FR-3.1, FR-3.4 phần bước/lịch sử). tick tăng mỗi khi có sự kiện REQUIREMENT_* trên WebSocket: tải lại
 * danh sách và trang đang mở thay vì tự áp payload, vì sự kiện không mang đủ bước/lịch sử.
 */
export function Requirements({ tick, owner, openFirst = null, onClose }: { tick: number; owner: boolean; openFirst?: string | null; onClose: () => void }) {
  const [list, setList] = useState<Requirement[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [openId, setOpenId] = useState<string | null>(openFirst);
  const [detail, setDetail] = useState<Requirement | null>(null);
  const [error, setError] = useState("");
  const [teamId, setTeamId] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => { getTeams().then(setTeams, (e) => setError(e.message)); }, []);
  useEffect(() => { getRequirements().then(setList, (e) => setError(e.message)); }, [tick]);
  useEffect(() => {
    setDetail(null);
    setConfirming(false);
  }, [openId]);
  useEffect(() => {
    if (openId) getRequirement(openId).then(setDetail, (e) => setError(e.message));
  }, [openId, tick]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      const r = await createRequirement({ teamId, title: title.trim(), body: body.trim() });
      setTitle("");
      setBody("");
      setOpenId(r.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const cancel = async () => {
    if (!detail) return;
    setConfirming(false);
    setError("");
    try {
      setDetail(await cancelRequirement(detail.id));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const reason = detail && blockedReason(detail);

  return (
    <div className="page">
      <div className="panel-head">
        <div className="title">{openId ? <button className="edit" onClick={() => setOpenId(null)}>← Danh sách yêu cầu</button> : "Yêu cầu"}</div>
        <button className="close" onClick={onClose} aria-label="Đóng">×</button>
      </div>
      {error && <div className="error" role="alert">{error}</div>}

      {openId && detail && (
        <>
          <div>
            <div className="title">{detail.title}</div>
            <div className="muted">{detail.teamName} · {REQUIREMENT_STATUS_LABEL[detail.status] ?? detail.status} · tạo {when(detail.createdAt)}</div>
          </div>
          {reason !== null && <div className="blocked" role="alert">Bị chặn: {reason || "không rõ lý do"}</div>}
          <div className="req-body">{detail.body}</div>
          <PlanView requirement={detail} owner={owner} onChanged={setDetail} />
          <Alerts requirementId={detail.id} tick={tick} />
          <Conversation requirement={detail} owner={owner} tick={tick} onChanged={setDetail} />
          <div className="section">Các bước</div>
          <ol className="steps">
            {detail.steps.map((s, i) => (
              <li key={s.id} className={stepState(detail, i)} aria-current={stepState(detail, i) === "current" ? "step" : undefined}>
                {s.label} <span className="muted">· {s.type}</span>
              </li>
            ))}
          </ol>
          <div className="section">Lịch sử</div>
          <div>
            {detail.history.map((h, i) => (
              <div key={i} className="member-row">
                <span className="muted">{when(h.at)}</span>
                <span className="grow">{historyLine(h, detail.steps)}</span>
              </div>
            ))}
          </div>
          {!finished(detail) && (confirming ? (
            <div className="inline-form">
              <span>Huỷ yêu cầu này và mọi task đang chạy của nó?</span>
              <button className="send reject" onClick={cancel}>Huỷ yêu cầu</button>
              <button className="send" onClick={() => setConfirming(false)}>Giữ lại</button>
            </div>
          ) : (
            <button className="send reject" onClick={() => setConfirming(true)}>Huỷ yêu cầu</button>
          ))}
        </>
      )}

      {!openId && (
        <>
          {list.length === 0 && <div className="muted">Chưa có yêu cầu nào.</div>}
          {list.map((r) => (
            <button key={r.id} className="req-row" onClick={() => setOpenId(r.id)}>
              <span className="grow">{r.title} <span className="muted">· {r.teamName}</span></span>
              <span className={`req-status ${r.status}`}>{REQUIREMENT_STATUS_LABEL[r.status] ?? r.status}</span>
              <span className="muted">{currentStepLabel(r)}</span>
            </button>
          ))}
          <form className="connections" onSubmit={submit}>
            <div className="section">Giao yêu cầu</div>
            {teams.length === 0 && <div className="muted">Chưa có nhóm nào; owner cần tạo nhóm trước.</div>}
            <select aria-label="Nhóm nhận yêu cầu" value={teamId} onChange={(e) => setTeamId(e.target.value)} required>
              <option value="">Chọn nhóm…</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <input placeholder="Tiêu đề" aria-label="Tiêu đề yêu cầu" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} required />
            <textarea rows={5} placeholder="Nội dung yêu cầu" aria-label="Nội dung yêu cầu" maxLength={20000} value={body}
              onChange={(e) => setBody(e.target.value)} required />
            <button className="send" disabled={sending}>Giao yêu cầu</button>
          </form>
        </>
      )}
    </div>
  );
}
