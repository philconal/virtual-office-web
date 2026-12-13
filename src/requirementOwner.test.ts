import { expect, test } from "vitest";
import type { HistoryEntry, RequirementMessage, RequirementStatus, WorkflowStep } from "./api";
import { decisionChoices, groupMessages, kindLabel, ownerWait, planSections, requirementLink, telegramStartLink } from "./requirementOwner";

const steps: WorkflowStep[] = [
  { id: "s1", type: "clarify", label: "Làm rõ", options: {} },
  { id: "s2", type: "plan", label: "Lập plan", options: {} },
  { id: "s3", type: "approval", label: "Duyệt", options: {} },
];
const at = "2026-12-13T01:00:00Z";
const req = (status: RequirementStatus, stepIndex: number, history: HistoryEntry[] = []) => ({ status, stepIndex, steps, history });

test("requirementLink reads the id from the hash the backend puts in Telegram plan messages", () => {
  expect(requirementLink("#/requirements/3f1c-uuid")).toBe("3f1c-uuid");
  expect(requirementLink("#/requirements/abc?x=1")).toBe("abc");
  expect(requirementLink("#/invite/abc")).toBeNull();
  expect(requirementLink("")).toBeNull();
});

test("ownerWait: answer on a waiting clarify step, approval on a waiting approval step, nothing otherwise", () => {
  expect(ownerWait(req("waiting_owner", 0))).toBe("answer");
  expect(ownerWait(req("waiting_owner", 2, [{ at, event: "plan_submitted", stepIndex: 2 }]))).toBe("approval");
  expect(ownerWait(req("active", 2))).toBeNull();
  expect(ownerWait(req("waiting_owner", 1))).toBeNull();
  expect(ownerWait(req("waiting_owner", 3))).toBeNull();
});

test("ownerWait is stuck only when plan_stuck is newer than the last plan submission on the current step", () => {
  const stuck: HistoryEntry[] = [{ at, event: "plan_submitted", stepIndex: 2 }, { at, event: "plan_stuck", stepIndex: 2 }];
  expect(ownerWait(req("waiting_owner", 2, stuck))).toBe("stuck");
  expect(ownerWait(req("waiting_owner", 2, [...stuck, { at, event: "plan_decided", stepIndex: 2 }, { at, event: "plan_submitted", stepIndex: 2 }])))
    .toBe("approval");
});

test("decisionChoices: approve/reject/comment while waiting, restart/revise/cancel when stuck; comment and revise need text", () => {
  expect(decisionChoices("approval").map((c) => c.decision)).toEqual(["APPROVE", "REJECT", "COMMENT"]);
  expect(decisionChoices("stuck").map((c) => c.decision)).toEqual(["RESTART", "REVISE", "CANCEL"]);
  expect(decisionChoices("answer")).toEqual([]);
  expect(decisionChoices(null)).toEqual([]);
  expect([...decisionChoices("approval"), ...decisionChoices("stuck")].filter((c) => c.text === "required").map((c) => c.decision))
    .toEqual(["COMMENT", "REVISE"]);
});

const msg = (direction: "in" | "out", author: string | null, text: string, kind = "note"): RequirementMessage =>
  ({ id: text, direction, kind, text, authorUserId: null, author, createdAt: at });

test("groupMessages joins consecutive messages of the same speaker and puts owner/leader on their sides", () => {
  const groups = groupMessages([msg("out", "lead", "q1"), msg("out", "lead", "q2"), msg("in", "Phil", "a1"), msg("out", "lead", "p")]);
  expect(groups.map((g) => [g.side, g.author, g.messages.map((m) => m.text)])).toEqual([
    ["leader", "lead", ["q1", "q2"]], ["owner", "Phil", ["a1"]], ["leader", "lead", ["p"]],
  ]);
  expect(groupMessages([msg("in", "An", "x"), msg("in", "Bình", "y")])).toHaveLength(2);
  expect(groupMessages([msg("in", null, "x"), msg("out", null, "y")]).map((g) => g.author)).toEqual(["Owner", "Leader"]);
  expect(groupMessages([])).toEqual([]);
});

test("kindLabel is Vietnamese for known kinds and keeps new kinds visible", () => {
  expect(kindLabel("question")).toBe("Câu hỏi");
  expect(kindLabel("decision")).toBe("Quyết định");
  expect(kindLabel("meeting_summary")).toBe("meeting_summary");
});

test("planSections keeps a fixed order, renders lists as items, drops empty fields and keeps unknown keys", () => {
  const sections = planSections({
    tasks: ["Làm API", { name: "UI", owner: "dev" }], extra: 3, summary: "Tóm tắt", details: "Chi tiết", architecture: null, branches: [],
  });
  expect(sections).toEqual([
    { key: "summary", label: "Tóm tắt", text: "Tóm tắt" },
    { key: "details", label: "Chi tiết", text: "Chi tiết" },
    { key: "tasks", label: "Đầu việc", items: ["Làm API", "name: UI · owner: dev"] },
    { key: "extra", label: "extra", text: "3" },
  ]);
});

test("telegramStartLink builds the t.me deep link with the code as start parameter", () => {
  expect(telegramStartLink("vo_bot", "AB12CD")).toBe("https://t.me/vo_bot?start=AB12CD");
  expect(telegramStartLink("@vo_bot", "x y")).toBe("https://t.me/vo_bot?start=x%20y");
});
