import { useEffect, useState } from "react";
import { getRequirementAlerts } from "./api";
import { decisionText, sortAlerts, type TrackerAlert } from "./trackerAlerts";

const when = (ts: string) => new Date(ts).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

/** Cảnh báo tracker của yêu cầu (FR-8.3); tick tăng theo sự kiện TRACKER_ALERT / REQUIREMENT_* nên tải lại thay vì tự áp payload. */
export function Alerts({ requirementId, tick }: { requirementId: string; tick: number }) {
  const [alerts, setAlerts] = useState<TrackerAlert[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    getRequirementAlerts(requirementId).then((a) => { setAlerts(sortAlerts(a)); setError(""); }, (e) => setError(e.message));
  }, [requirementId, tick]);

  if (!alerts.length && !error) return null;
  return (
    <>
      <div className="section">Cảnh báo</div>
      {error && <div className="error">{error}</div>}
      <div>
        {alerts.map((a) => (
          <div key={a.id} className={a.resolvedAt ? "member-row muted" : "member-row"}>
            <span className="muted">{when(a.openedAt)}</span>
            <span className="grow">
              {a.resolvedAt ? "✓" : "⚠"} {a.label}: {a.detail}
              {decisionText(a.decision) && <div className="muted">{decisionText(a.decision)}</div>}
            </span>
            <span className={`req-status ${a.resolvedAt ? "done" : "blocked"}`}>{a.resolvedAt ? `đã đóng ${when(a.resolvedAt)}` : "đang mở"}</span>
          </div>
        ))}
      </div>
    </>
  );
}
