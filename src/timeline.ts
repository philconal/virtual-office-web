import type { OfficeEvent } from "./officeState";

const FEED_MAX = 50;
const clip = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").slice(0, 60);

// Task điều phối của workflow yêu cầu (clarify, plan, split, review, report, họp, quyết định cảnh báo) trả kết quả
// là chuỗi JSON; in nguyên văn thì timeline hiện "{"summary…" nên rút ra một dòng người đọc được.
export function agentText(s: unknown): string {
  const raw = String(s ?? "");
  if (!raw.trim().startsWith("{")) return clip(raw);
  let o: Record<string, any>;
  try {
    o = JSON.parse(raw);
  } catch {
    return clip(raw);
  }
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : "");
  if (str(o.text)) return clip(o.text);
  if (str(o.summary)) return clip(o.summary);
  if (Array.isArray(o.questions)) {
    // câu hỏi có thể là chuỗi hoặc object tuỳ phiên bản prompt
    const qs = o.questions.map((q: any) => str(q) || str(q?.question) || str(q?.text)).filter(Boolean);
    if (qs.length) return clip(`hỏi: ${qs.join("; ")}`);
  }
  if (str(o.action)) return clip(str(o.reason) ? `${o.action}: ${o.reason}` : o.action);
  if (typeof o.passed === "boolean") return o.passed ? "QA: đạt" : "QA: chưa đạt";
  if (Array.isArray(o.parts)) return `chia ${o.parts.length} phần việc`;
  return "xong việc điều phối";
}

export function timelineText(e: OfficeEvent, name: string): string | null {
  const p = e.payload;
  const line = (icon: string, detail: string) => `${icon} ${[name, detail].filter(Boolean).join(" · ")}`;
  switch (e.type) {
    case "TASK_STARTED": return line("▶", clip(p.input));
    case "AGENT_MESSAGE": return line("💬", agentText(p.text));
    case "AGENT_TOOL_STARTED": return line("🔧", p.tool);
    case "TASK_COMPLETED": return line("✅", "hoàn thành");
    case "TASK_FAILED": return line("⚠️", "lỗi");
    case "TASK_CANCELLED": return line("⛔", "đã huỷ");
    case "APPROVAL_REQUESTED": return line("⏸", `chờ duyệt ${p.tool}`);
    case "APPROVAL_DECIDED": return String(p.decision).startsWith("approve") ? line("✔", "đã duyệt") : line("✖", "đã từ chối");
    case "AGENT_CREATED": return line("✨", "agent mới");
    // name ở các dòng dưới là leader của nhóm (backend gắn slug leader vào sự kiện yêu cầu và sự kiện mở/đóng cuộc họp)
    case "REQUIREMENT_CREATED": return line("📋", `yêu cầu mới: ${clip(p.title)}`);
    case "REQUIREMENT_STEP_CHANGED": return requirementLine(p, line);
    case "PLAN_SUBMITTED": return line("📝", `gửi plan chờ duyệt${Number(p.attempt) > 1 ? ` (lần ${p.attempt})` : ""}: ${clip(p.summary)}`);
    case "PLAN_DECIDED":
      return line("🗳", `${PLAN_DECISION[p.decision] ?? `owner quyết plan: ${p.decision}`}${p.via === "telegram" ? " (qua Telegram)" : ""}`);
    case "REPORT_SENT": return line("📨", `gửi báo cáo: ${clip(p.summary)}`);
    case "TRACKER_ALERT": return line("⚠", `${clip(p.label)}: ${clip(p.detail)}`);
    // name ở hai dòng dưới là agent nhận phần việc
    case "PART_ASSIGNED": return line("📌", `${partAssigned(p)}: ${clip(p.title)}`);
    case "PART_FINISHED": {
      const [icon, what] = PART_FINISHED[p.status] ?? ["🏁", `phần việc kết thúc (${p.status})`];
      return line(icon, `${what}: ${clip(p.title)}`);
    }
    case "MEETING_STARTED": return line("🗣", `bắt đầu họp: ${clip(p.agenda)}`);
    case "MEETING_ENDED": return p.status === "cancelled" ? line("⛔", "cuộc họp đã huỷ") : line("🗣", "kết thúc họp");
    default: return null;
  }
}

const PLAN_DECISION: Record<string, string> = {
  approve: "owner duyệt plan", reject: "owner từ chối plan", comment: "owner góp ý plan",
  restart: "owner cho làm lại từ cuộc họp", revise: "owner sửa yêu cầu", cancel: "owner huỷ yêu cầu",
};

const PART_FINISHED: Record<string, [icon: string, detail: string]> = {
  done: ["✅", "xong phần việc"], failed: ["⚠️", "phần việc lỗi"], cancelled: ["⛔", "phần việc bị huỷ"],
};
const partAssigned = (p: Record<string, any>) =>
  p.reassigned ? "được giao lại phần việc" : p.personReady ? "người thật đã sẵn sàng, bắt đầu phần việc"
  : p.waitingPerson ? "nhận phần việc (chờ người thật)" : "nhận phần việc";

function requirementLine(p: Record<string, any>, line: (icon: string, detail: string) => string): string {
  switch (p.status) {
    case "done": return line("🏁", "yêu cầu hoàn thành");
    case "cancelled": return line("⛔", "yêu cầu đã huỷ");
    case "blocked": return line("🚧", `yêu cầu bị chặn: ${clip(p.reason)}`);
    default: return line("➡", `yêu cầu sang bước ${Number(p.stepIndex) + 1}`);
  }
}

export const mergeFeed = (feed: OfficeEvent[], incoming: OfficeEvent[]): OfficeEvent[] => {
  const seen = new Set<string>();
  return [...incoming, ...feed]
    .filter((e) => timelineText(e, "") !== null && !seen.has(e.eventId) && seen.add(e.eventId))
    .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts) || b.eventId.localeCompare(a.eventId, undefined, { numeric: true }))
    .slice(0, FEED_MAX);
};
