import type { OfficeEvent } from "./officeState";

const FEED_MAX = 50;
const clip = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").slice(0, 60);

export function timelineText(e: OfficeEvent, name: string): string | null {
  const p = e.payload;
  const line = (icon: string, detail: string) => `${icon} ${[name, detail].filter(Boolean).join(" · ")}`;
  switch (e.type) {
    case "TASK_STARTED": return line("▶", clip(p.input));
    case "AGENT_MESSAGE": return line("💬", clip(p.text));
    case "AGENT_TOOL_STARTED": return line("🔧", p.tool);
    case "TASK_COMPLETED": return line("✅", "hoàn thành");
    case "TASK_FAILED": return line("⚠️", "lỗi");
    case "TASK_CANCELLED": return line("⛔", "đã huỷ");
    case "APPROVAL_REQUESTED": return line("⏸", `chờ duyệt ${p.tool}`);
    case "APPROVAL_DECIDED": return String(p.decision).startsWith("approve") ? line("✔", "đã duyệt") : line("✖", "đã từ chối");
    case "AGENT_CREATED": return line("✨", "agent mới");
    // name ở hai dòng dưới là leader của nhóm (backend gắn slug leader vào sự kiện yêu cầu)
    case "REQUIREMENT_CREATED": return line("📋", `yêu cầu mới: ${clip(p.title)}`);
    case "REQUIREMENT_STEP_CHANGED": return requirementLine(p, line);
    default: return null;
  }
}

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
