import type { HistoryEntry, Requirement, RequirementStatus, TeamInput, WorkflowStep } from "./api";

export const REQUIREMENT_STATUS_LABEL: Record<RequirementStatus, string> = {
  active: "Đang chạy", waiting_owner: "Chờ owner", waiting_person: "Chờ người thật", blocked: "Bị chặn", done: "Hoàn thành",
  cancelled: "Đã huỷ",
};

export const finished = (r: Pick<Requirement, "status">) => r.status === "done" || r.status === "cancelled";

const stepName = (steps: WorkflowStep[], i: number | undefined) =>
  i === undefined ? "" : `bước ${i + 1}${steps[i] ? ` (${steps[i].label})` : ""}`;

/** Bước hiện tại cho danh sách; xong hết bước (stepIndex = số bước) thì không còn bước nào. */
export const currentStepLabel = (r: Pick<Requirement, "steps" | "stepIndex">): string =>
  r.stepIndex < r.steps.length ? `${r.stepIndex + 1}/${r.steps.length} · ${r.steps[r.stepIndex].label}` : "—";

/** Trạng thái từng bước để tô: trước bước hiện tại là xong; bước hiện tại chỉ "đang" khi yêu cầu chưa kết thúc. */
export function stepState(r: Pick<Requirement, "status" | "stepIndex">, i: number): "done" | "current" | "todo" {
  if (i < r.stepIndex) return "done";
  if (i === r.stepIndex && !finished(r)) return "current";
  return "todo";
}

/** Lý do của lần chặn gần nhất, chỉ khi yêu cầu đang bị chặn (lý do cũ đã qua thì không hiện). */
export const blockedReason = (r: Pick<Requirement, "status" | "history">): string | null =>
  r.status === "blocked" ? [...r.history].reverse().find((h) => h.event === "blocked")?.reason ?? "" : null;

export function historyLine(h: HistoryEntry, steps: WorkflowStep[]): string {
  const step = stepName(steps, h.stepIndex);
  switch (h.event) {
    case "created": return "Tạo yêu cầu";
    case "step_started": return `Bắt đầu ${step}`;
    case "step_completed": return `Xong ${step}`;
    case "blocked": return `Dừng ở ${step}: ${h.reason ?? ""}`;
    case "done": return "Hoàn thành mọi bước";
    case "cancelled": return "Đã huỷ";
    default: return [h.event, step].filter(Boolean).join(" · "); // loại mới từ backend vẫn hiện, không mất dòng
  }
}

export const emptyTeam = (): TeamInput => ({ name: "", leader: "", members: [], workflowId: "" });

/** Kiểm ở web cho lỗi gõ thiếu; luật thật (leader còn hoạt động, quy trình đủ người…) backend kiểm và trả lỗi. */
export function validateTeam(f: TeamInput): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.name.trim()) e.name = "Nhập tên nhóm";
  if (!f.leader) e.leader = "Chọn leader";
  if (!f.workflowId) e.workflowId = "Chọn quy trình";
  return e;
}

export const toggleMember = (f: TeamInput, slug: string): TeamInput =>
  ({ ...f, members: f.members.includes(slug) ? f.members.filter((m) => m !== slug) : [...f.members, slug] });
