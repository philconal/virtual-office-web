import type { PlanDecision, Requirement, RequirementMessage } from "./api";

export const shortTime = (ts: string) =>
  new Date(ts).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

/** Mã yêu cầu trong link Telegram gửi kèm plan; backend dựng `${webUrl}/#/requirements/<id>`. */
export const requirementLink = (hash: string) => /^#\/requirements\/([^/?#]+)/.exec(hash)?.[1] ?? null;

export type OwnerWait = "answer" | "approval" | "stuck" | null;

/**
 * Owner đang được chờ làm gì ở bước hiện tại. API không trả step_state nên "kẹt" (plan bị từ chối quá số lần) suy từ lịch sử:
 * ở bước duyệt hiện tại, dòng plan_stuck mới hơn dòng plan_submitted cuối.
 */
export function ownerWait(r: Pick<Requirement, "status" | "stepIndex" | "steps" | "history">): OwnerWait {
  if (r.status !== "waiting_owner") return null;
  const type = r.steps[r.stepIndex]?.type;
  if (type === "clarify") return "answer";
  if (type !== "approval") return null;
  const last = [...r.history].reverse()
    .find((h) => h.stepIndex === r.stepIndex && (h.event === "plan_submitted" || h.event === "plan_stuck"));
  return last?.event === "plan_stuck" ? "stuck" : "approval";
}

export type DecisionChoice = { decision: PlanDecision; label: string; text: "none" | "optional" | "required" };

// text "required" khớp với backend (COMMENT/REVISE thiếu nội dung trả 400).
export const DECISION_CHOICES: Record<"approval" | "stuck", DecisionChoice[]> = {
  approval: [
    { decision: "APPROVE", label: "Duyệt", text: "none" },
    { decision: "REJECT", label: "Từ chối", text: "optional" },
    { decision: "COMMENT", label: "Góp ý", text: "required" },
  ],
  stuck: [
    { decision: "RESTART", label: "Làm lại từ cuộc họp", text: "none" },
    { decision: "REVISE", label: "Sửa yêu cầu", text: "required" },
    { decision: "CANCEL", label: "Huỷ yêu cầu", text: "none" },
  ],
};

export const decisionChoices = (wait: OwnerWait): DecisionChoice[] =>
  wait === "approval" || wait === "stuck" ? DECISION_CHOICES[wait] : [];

export const MESSAGE_KIND_LABEL: Record<string, string> = {
  question: "Câu hỏi", answer: "Trả lời", note: "Ghi chú", plan: "Plan", decision: "Quyết định", report: "Báo cáo",
};
export const kindLabel = (kind: string) => MESSAGE_KIND_LABEL[kind] ?? kind;

export type MessageGroup = { side: "owner" | "leader"; author: string; messages: RequirementMessage[] };

/** Gộp các tin liền nhau của cùng một người để tên người nói chỉ hiện một lần. */
export function groupMessages(messages: RequirementMessage[]): MessageGroup[] {
  const groups: MessageGroup[] = [];
  for (const m of messages) {
    const side = m.direction === "in" ? "owner" : "leader";
    const author = m.author ?? (side === "owner" ? "Owner" : "Leader");
    const last = groups[groups.length - 1];
    if (last && last.side === side && last.author === author) last.messages.push(m);
    else groups.push({ side, author, messages: [m] });
  }
  return groups;
}

const PLAN_LABEL: Record<string, string> = {
  summary: "Tóm tắt", details: "Chi tiết", architecture: "Kiến trúc", branches: "Nhánh / luồng việc", tasks: "Đầu việc",
};

export type PlanSection = { key: string; label: string; text?: string; items?: string[] };

const show = (v: unknown): string =>
  typeof v === "string" ? v
  : v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).map(([k, x]) => `${k}: ${show(x)}`).join(" · ")
  : JSON.stringify(v);

/** Các mục plan theo thứ tự cố định, khoá lạ từ leader vẫn hiện ở cuối; bỏ mục rỗng (architecture null, branches []). */
export function planSections(plan: Record<string, unknown>): PlanSection[] {
  const keys = [...Object.keys(PLAN_LABEL), ...Object.keys(plan).filter((k) => !(k in PLAN_LABEL))];
  return keys.flatMap((key) => {
    const v = plan[key];
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) return [];
    const label = PLAN_LABEL[key] ?? key;
    return [Array.isArray(v) ? { key, label, items: v.map(show) } : { key, label, text: show(v) }];
  });
}

export const telegramStartLink = (bot: string, code: string) =>
  `https://t.me/${encodeURIComponent(bot.replace(/^@/, ""))}?start=${encodeURIComponent(code)}`;
