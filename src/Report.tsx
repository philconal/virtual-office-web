import { useState } from "react";
import { decidePerson, getRequirement, type PersonDecision, type Requirement, type RequirementReport, type Team } from "./api";
import type { Agent } from "./officeState";
import { agentName, canDecidePerson, partStatusLabel, personLine, substitutes } from "./partState";
import { ResultText } from "./Parts";

/** Báo cáo cuối của leader (FR-3.4), chỉ có khi yêu cầu đã kết thúc. */
export function Report({ report, agents }: { report: RequirementReport | null; agents: Agent[] }) {
  if (!report) return null;
  return (
    <>
      <div className="section">Báo cáo cuối</div>
      <div className="plan">
        <div className="req-body">{report.summary}</div>
        {report.parts.length > 0 && (
          <ul>
            {report.parts.map((p, i) => (
              <li key={i}>
                {p.title} <span className="muted">· {agentName(agents, p.agent)} · {partStatusLabel(p.status)}</span>
                {p.result && <div><ResultText result={p.result} /></div>}
              </li>
            ))}
          </ul>
        )}
        {report.unfinished.length > 0 && (
          <div>
            <div className="muted">Chưa xong</div>
            <ul>{report.unfinished.map((u, i) => <li key={i}>{u}</li>)}</ul>
          </div>
        )}
      </div>
    </>
  );
}

/**
 * Người thật yêu cầu đang cần và quyết định của owner (chờ / làm không có họ / người thay). Sau khi quyết thì tải lại yêu cầu
 * vì backend chuyển trạng thái và có thể giao lại phần việc.
 */
export function PersonNeeded({ requirement, owner, team, agents, onChanged }: {
  requirement: Requirement; owner: boolean; team: Team | undefined; agents: Agent[]; onChanged: (r: Requirement) => void;
}) {
  const [substitute, setSubstitute] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const { person } = requirement;
  if (!person) return null;
  const deciding = canDecidePerson(requirement, owner);

  const decide = async (decision: PersonDecision, agent?: string) => {
    setSending(true);
    setError("");
    try {
      await decidePerson(requirement.id, decision, agent);
      setSubstitute("");
      onChanged(await getRequirement(requirement.id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={deciding ? "approval" : ""}>
      <div>{personLine(person, new Date())}</div>
      {deciding && (
        <div className="inline-form">
          <button className="send" disabled={sending} onClick={() => decide("WAIT")}>Chờ</button>
          <button className="send reject" disabled={sending} onClick={() => decide("WITHOUT")}>Làm không có họ</button>
          <select aria-label="Người thay" value={substitute} onChange={(e) => setSubstitute(e.target.value)}>
            <option value="">Người thay…</option>
            {substitutes(team, person.agent).map((s) => <option key={s} value={s}>{agentName(agents, s)}</option>)}
          </select>
          <button className="send" disabled={sending || !substitute} onClick={() => decide("SUBSTITUTE", substitute)}>Giao người thay</button>
        </div>
      )}
      {error && <div className="error" role="alert">{error}</div>}
    </div>
  );
}
