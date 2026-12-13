import { useEffect, useState } from "react";
import { getRequirementParts, type Part } from "./api";
import { clipLine } from "./meeting";
import type { Agent } from "./officeState";
import { agentName, isOverdue, partStatusLabel, sortParts } from "./partState";
import { shortTime } from "./requirementOwner";

const RESULT_SHORT = 80;

/** Kết quả dài thì gập lại, để bảng không bị một phần việc chiếm hết chỗ. */
export function ResultText({ result }: { result: string | null }) {
  if (!result) return <span className="muted">—</span>;
  if (result.length <= RESULT_SHORT) return <>{result}</>;
  return <details><summary>{clipLine(result, RESULT_SHORT)}</summary><div className="req-body">{result}</div></details>;
}

/** Phần việc của yêu cầu (FR-3.4); tick tăng theo sự kiện PART_* nên tải lại cả bảng thay vì tự áp payload. */
export function Parts({ requirementId, tick, agents }: { requirementId: string; tick: number; agents: Agent[] }) {
  const [parts, setParts] = useState<Part[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    getRequirementParts(requirementId).then((p) => { setParts(sortParts(p)); setError(""); }, (e) => setError(e.message));
  }, [requirementId, tick]);

  if (!parts.length && !error) return null;
  const now = new Date();
  return (
    <>
      <div className="section">Phần việc</div>
      {error && <div className="error">{error}</div>}
      <table className="parts">
        <thead>
          <tr><th>Phần việc</th><th>Người làm</th><th>Hạn</th><th>Trạng thái</th><th>Kết quả</th></tr>
        </thead>
        <tbody>
          {parts.map((p) => (
            <tr key={p.id}>
              <td title={p.details || undefined}>{p.title}</td>
              <td>{agentName(agents, p.agent)}</td>
              <td>
                {p.dueAt ? shortTime(p.dueAt) : "—"}
                {isOverdue(p, now) && <div className="error">quá hạn</div>}
              </td>
              <td><span className={`req-status ${p.status}`}>{partStatusLabel(p.status)}</span></td>
              <td><ResultText result={p.result} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
