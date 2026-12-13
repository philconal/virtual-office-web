import { type FormEvent, useState } from "react";
import { decidePlan, type Requirement } from "./api";
import { type DecisionChoice, decisionChoices, ownerWait, planSections } from "./requirementOwner";

/**
 * Plan đầy đủ (FR-6.3) — trang link Telegram trỏ tới — và nút quyết định của owner. Mọi nút đều qua một bước xác nhận vì quyết
 * định không rút lại được và người quyết đầu tiên thắng (Telegram hoặc web).
 */
export function PlanView({ requirement, owner, onChanged }: { requirement: Requirement; owner: boolean; onChanged: (r: Requirement) => void }) {
  const [picked, setPicked] = useState<DecisionChoice | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const wait = ownerWait(requirement);
  const choices = owner ? decisionChoices(wait) : [];
  // Owner khác quyết trước (qua Telegram) thì lựa chọn đang mở không còn hợp lệ.
  const active = picked && choices.some((c) => c.decision === picked.decision) ? picked : null;
  const { plan, rejections } = requirement;
  if (!plan && choices.length === 0) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!active) return;
    setSending(true);
    setError("");
    try {
      onChanged(await decidePlan(requirement.id, active.decision, active.text === "none" ? undefined : text.trim() || undefined));
      setPicked(null);
      setText("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="section">Plan{rejections > 0 && <span className="muted"> · đã từ chối {rejections} lần</span>}</div>
      {plan ? (
        <div className="plan">
          {planSections(plan).map((s) => (
            <div key={s.key}>
              <div className="muted">{s.label}</div>
              {s.items ? <ul>{s.items.map((x, i) => <li key={i}>{x}</li>)}</ul> : <div className="req-body">{s.text}</div>}
            </div>
          ))}
        </div>
      ) : <div className="muted">Chưa có plan.</div>}
      {wait === "stuck" && <div className="blocked">Plan đã bị từ chối quá số lần cho phép; owner cần chọn cách làm tiếp.</div>}
      {wait === "approval" && !owner && <div className="muted">Plan đang chờ owner duyệt.</div>}
      {choices.length > 0 && (
        <form className="approval" onSubmit={submit}>
          <div className="approval-actions">
            {choices.map((c) => (
              <button key={c.decision} type="button" className={`send ${c.decision === "REJECT" || c.decision === "CANCEL" ? "reject" : ""}`}
                aria-pressed={active?.decision === c.decision} disabled={sending} onClick={() => { setPicked(c); setError(""); }}>
                {c.label}
              </button>
            ))}
          </div>
          {active && (
            <>
              {active.text !== "none" && (
                <textarea rows={3} aria-label={`Nội dung: ${active.label}`} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)}
                  placeholder={active.text === "required" ? "Nội dung (bắt buộc)" : "Lý do (không bắt buộc)"} required={active.text === "required"} />
              )}
              <div className="approval-actions">
                <button className="send" disabled={sending}>Gửi: {active.label}</button>
                <button type="button" className="edit" onClick={() => setPicked(null)}>Thôi</button>
              </div>
            </>
          )}
        </form>
      )}
      {error && <div className="error" role="alert">{error}</div>}
    </>
  );
}
