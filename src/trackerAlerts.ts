// Cảnh báo tracker của một yêu cầu (FR-8.3) và quyết định của leader cho từng cảnh báo.
export type AlertDecision = { action: string; reason?: string; agent?: string; applied?: boolean };
export type TrackerAlert = {
  id: string; partId: string | null; kind: string; label: string; detail: string; decision: AlertDecision | null;
  openedAt: string; resolvedAt: string | null;
};

// Backend trả mới trước; cảnh báo còn mở lên đầu vì đó là thứ owner cần xem.
export const sortAlerts = (alerts: TrackerAlert[]): TrackerAlert[] =>
  [...alerts].sort((a, b) => Number(!!a.resolvedAt) - Number(!!b.resolvedAt) || Date.parse(b.openedAt) - Date.parse(a.openedAt));

const ACTION: Record<string, (d: AlertDecision) => string> = {
  wait: () => "chờ thêm",
  reassign: (d) => `giao lại cho ${d.agent ?? "agent khác"}`,
  split: () => "bỏ phần này và chia lại",
  drop: () => "bỏ phần này",
  ask_owner: () => "hỏi owner",
  invalid: () => "quyết định không hợp lệ",
};

/** Câu ngắn cho quyết định của leader; null khi leader chưa quyết. */
export function decisionText(d: AlertDecision | null): string | null {
  if (!d) return null;
  const what = ACTION[d.action]?.(d) ?? d.action;
  // applied false: leader đã chọn nhưng hệ thống không làm được (vd agent không còn), không tự thử lại.
  const failed = d.applied === false && d.action !== "invalid" ? " (chưa thực hiện được)" : "";
  return `Leader: ${what}${failed}${d.reason ? ` · ${d.reason}` : ""}`;
}
