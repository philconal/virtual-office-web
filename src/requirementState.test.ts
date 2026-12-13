import { expect, test } from "vitest";
import type { HistoryEntry, WorkflowStep } from "./api";
import type { OfficeEvent } from "./officeState";
import { blockedReason, currentStepLabel, emptyTeam, finished, historyLine, stepState, toggleMember, validateTeam } from "./requirementState";
import { mergeFeed, timelineText } from "./timeline";

const steps: WorkflowStep[] = [
  { id: "s1", type: "clarify", label: "Làm rõ", options: {} },
  { id: "s2", type: "plan", label: "Lập kế hoạch", options: {} },
];

test("stepState: steps before the current one are done, the current one is highlighted only while the requirement runs", () => {
  expect([0, 1].map((i) => stepState({ status: "active", stepIndex: 1 }, i))).toEqual(["done", "current"]);
  expect(stepState({ status: "blocked", stepIndex: 0 }, 0)).toBe("current");
  expect(stepState({ status: "cancelled", stepIndex: 0 }, 0)).toBe("todo");
  expect([0, 1].map((i) => stepState({ status: "done", stepIndex: 2 }, i))).toEqual(["done", "done"]);
});

test("currentStepLabel shows position and label, and a dash once every step is past", () => {
  expect(currentStepLabel({ steps, stepIndex: 0 })).toBe("1/2 · Làm rõ");
  expect(currentStepLabel({ steps, stepIndex: 2 })).toBe("—");
});

test("finished only for done and cancelled", () => {
  expect(["active", "blocked", "waiting_owner", "done", "cancelled"].map((status) => finished({ status } as never)))
    .toEqual([false, false, false, true, true]);
});

const history: HistoryEntry[] = [
  { at: "2026-12-13T01:00:00Z", event: "created" },
  { at: "2026-12-13T01:00:01Z", event: "blocked", stepIndex: 0, stepId: "s1", reason: "cũ" },
  { at: "2026-12-13T01:00:02Z", event: "blocked", stepIndex: 0, stepId: "s1", reason: "Loại bước \"clarify\" chưa chạy được" },
];

test("blockedReason is the latest block reason, and nothing when the requirement is not blocked", () => {
  expect(blockedReason({ status: "blocked", history })).toBe("Loại bước \"clarify\" chưa chạy được");
  expect(blockedReason({ status: "active", history })).toBeNull();
  expect(blockedReason({ status: "blocked", history: [] })).toBe("");
});

test("historyLine renders each event in Vietnamese with the step name, and keeps unknown events visible", () => {
  const line = (event: string, extra: Partial<HistoryEntry> = {}) => historyLine({ at: "", event, ...extra }, steps);
  expect(line("created")).toBe("Tạo yêu cầu");
  expect(line("step_started", { stepIndex: 1 })).toBe("Bắt đầu bước 2 (Lập kế hoạch)");
  expect(line("step_completed", { stepIndex: 0 })).toBe("Xong bước 1 (Làm rõ)");
  expect(line("blocked", { stepIndex: 0, reason: "hết hạn" })).toBe("Dừng ở bước 1 (Làm rõ): hết hạn");
  expect(line("done")).toBe("Hoàn thành mọi bước");
  expect(line("cancelled", { stepIndex: 0 })).toBe("Đã huỷ");
  expect(line("meeting_started", { stepIndex: 5 })).toBe("meeting_started · bước 6");
});

test("validateTeam asks for name, leader and workflow; members may be empty", () => {
  expect(Object.keys(validateTeam(emptyTeam()))).toEqual(["name", "leader", "workflowId"]);
  expect(validateTeam({ name: "  ", leader: "lead", members: [], workflowId: "w" })).toEqual({ name: "Nhập tên nhóm" });
  expect(validateTeam({ name: "Dev", leader: "lead", members: [], workflowId: "w" })).toEqual({});
});

test("toggleMember adds then removes a slug without touching the others", () => {
  const f = toggleMember({ ...emptyTeam(), members: ["a"] }, "b");
  expect(f.members).toEqual(["a", "b"]);
  expect(toggleMember(f, "a").members).toEqual(["b"]);
});

const ev = (type: string, payload: Record<string, unknown>, id = "w1"): OfficeEvent =>
  ({ eventId: id, type, agentId: "lead", taskId: null, ts: "2026-12-13T01:00:00Z", payload });

test("timeline has short lines for requirement events, named by the team leader", () => {
  expect(timelineText(ev("REQUIREMENT_CREATED", { title: "Trang đăng nhập" }), "Lan")).toBe("📋 Lan · yêu cầu mới: Trang đăng nhập");
  const step = (p: Record<string, unknown>) => timelineText(ev("REQUIREMENT_STEP_CHANGED", p), "Lan");
  expect(step({ status: "active", stepIndex: 1 })).toBe("➡ Lan · yêu cầu sang bước 2");
  expect(step({ status: "blocked", stepIndex: 0, reason: "Leader của nhóm đã bị lưu trữ" })).toBe("🚧 Lan · yêu cầu bị chặn: Leader của nhóm đã bị lưu trữ");
  expect(step({ status: "done", stepIndex: 2 })).toBe("🏁 Lan · yêu cầu hoàn thành");
  expect(step({ status: "cancelled", stepIndex: 0 })).toBe("⛔ Lan · yêu cầu đã huỷ");
  expect(mergeFeed([], [ev("REQUIREMENT_CREATED", { title: "x" })])).toHaveLength(1);
});

test("timeline has short lines for meeting start and end", () => {
  expect(timelineText(ev("MEETING_STARTED", { agenda: "Kế hoạch\n trang đăng nhập" }), "Lan")).toBe("🗣 Lan · bắt đầu họp: Kế hoạch trang đăng nhập");
  expect(timelineText(ev("MEETING_ENDED", { status: "ended" }), "Lan")).toBe("🗣 Lan · kết thúc họp");
  expect(timelineText(ev("MEETING_ENDED", { status: "cancelled" }), "Lan")).toBe("⛔ Lan · cuộc họp đã huỷ");
  expect(timelineText(ev("MEETING_TURN", { text: "x" }), "Lan")).toBeNull();
});
