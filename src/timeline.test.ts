import { expect, test } from "vitest";
import type { OfficeEvent } from "./officeState";
import { agentText, mergeFeed, timelineText } from "./timeline";

const ev = (type: string, payload: object, eventId = "1"): OfficeEvent =>
  ({ eventId, type, agentId: "lead", taskId: null, ts: "2026-12-13T00:00:00Z", payload });
const text = (type: string, payload: object, name = "Lan") => timelineText(ev(type, payload), name);

test("tracker alerts show the label and detail, named by the team leader", () => {
  expect(text("TRACKER_ALERT", { alertId: "a1", requirementId: "r1", kind: "part_overdue", label: "Phần việc quá hạn", detail: "API đăng nhập trễ 2 giờ" }))
    .toBe("⚠ Lan · Phần việc quá hạn: API đăng nhập trễ 2 giờ");
  expect(text("TRACKER_ALERT", { label: "Phần việc lỗi", detail: "x".repeat(200) })!.length).toBeLessThan(100);
});

test("parts: assigned (plain, waiting for the person, person ready, reassigned) and finished by status", () => {
  const part = { requirementId: "r1", partId: "p1", title: "Viết test", agent: "qa" };
  expect(text("PART_ASSIGNED", { ...part, dueAt: "2026-12-13T05:00:00Z", waitingPerson: false }, "QA")).toBe("📌 QA · nhận phần việc: Viết test");
  expect(text("PART_ASSIGNED", { ...part, waitingPerson: true }, "QA")).toBe("📌 QA · nhận phần việc (chờ người thật): Viết test");
  expect(text("PART_ASSIGNED", { ...part, personReady: true }, "QA")).toBe("📌 QA · người thật đã sẵn sàng, bắt đầu phần việc: Viết test");
  expect(text("PART_ASSIGNED", { ...part, reassigned: true }, "QA")).toBe("📌 QA · được giao lại phần việc: Viết test");
  expect(text("PART_FINISHED", { ...part, status: "done" }, "QA")).toBe("✅ QA · xong phần việc: Viết test");
  expect(text("PART_FINISHED", { ...part, status: "failed" }, "QA")).toBe("⚠️ QA · phần việc lỗi: Viết test");
  expect(text("PART_FINISHED", { ...part, status: "cancelled" }, "QA")).toBe("⛔ QA · phần việc bị huỷ: Viết test");
  expect(text("PART_FINISHED", { ...part, status: "skipped" }, "QA")).toBe("🏁 QA · phần việc kết thúc (skipped): Viết test");
});

test("plan submitted / decided and report sent", () => {
  expect(text("PLAN_SUBMITTED", { requirementId: "r1", attempt: 1, summary: "Chia 3 phần" })).toBe("📝 Lan · gửi plan chờ duyệt: Chia 3 phần");
  expect(text("PLAN_SUBMITTED", { attempt: 2, summary: "Chia 2 phần" })).toBe("📝 Lan · gửi plan chờ duyệt (lần 2): Chia 2 phần");
  expect(text("PLAN_DECIDED", { decision: "approve", via: "web" })).toBe("🗳 Lan · owner duyệt plan");
  expect(text("PLAN_DECIDED", { decision: "comment", via: "telegram" })).toBe("🗳 Lan · owner góp ý plan (qua Telegram)");
  expect(text("PLAN_DECIDED", { decision: "later", via: "web" })).toBe("🗳 Lan · owner quyết plan: later");
  expect(text("REPORT_SENT", { requirementId: "r1", summary: "Đã xong trang đăng nhập" })).toBe("📨 Lan · gửi báo cáo: Đã xong trang đăng nhập");
});

test("coordination JSON results become a short line instead of raw JSON", () => {
  const plan = JSON.stringify({ summary: "Chia 3 phần: API, UI, test", parts: [{}, {}, {}] });
  expect(text("AGENT_MESSAGE", { text: plan }, "Conal Assistant")).toBe("💬 Conal Assistant · Chia 3 phần: API, UI, test");
  const clarify = JSON.stringify({ questions: ["Đăng nhập bằng Google?", "Cần quên mật khẩu?"] });
  expect(text("AGENT_MESSAGE", { text: clarify })).toBe("💬 Lan · hỏi: Đăng nhập bằng Google?; Cần quên mật khẩu?");
});

test("other JSON shapes: text, alert decision, review, split, fallback", () => {
  expect(agentText(JSON.stringify({ text: "Tôi đồng ý", summary: "x" }))).toBe("Tôi đồng ý");
  expect(agentText(JSON.stringify({ action: "reassign", reason: "QA nghỉ ốm" }))).toBe("reassign: QA nghỉ ốm");
  expect(agentText(JSON.stringify({ passed: true }))).toBe("QA: đạt");
  expect(agentText(JSON.stringify({ passed: false, issues: [] }))).toBe("QA: chưa đạt");
  expect(agentText(JSON.stringify({ parts: [{}, {}] }))).toBe("chia 2 phần việc");
  expect(agentText(JSON.stringify({ done: true }))).toBe("xong việc điều phối");
});

test("plain text and invalid JSON-looking text stay unchanged", () => {
  expect(text("AGENT_MESSAGE", { text: "Đã sửa xong lỗi đăng nhập" })).toBe("💬 Lan · Đã sửa xong lỗi đăng nhập");
  expect(text("AGENT_MESSAGE", { text: '{"summary": "thiếu ngoặc' })).toBe('💬 Lan · {"summary": "thiếu ngoặc');
  expect(agentText("[1, 2]")).toBe("[1, 2]");
});

test("the new events stay in the feed", () => {
  const feed = mergeFeed([], [ev("TRACKER_ALERT", { label: "a", detail: "b" }, "1"), ev("PART_FINISHED", { status: "done", title: "t" }, "2")]);
  expect(feed.map((e) => e.eventId)).toEqual(["2", "1"]);
});
