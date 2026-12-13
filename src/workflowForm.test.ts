import { expect, test } from "vitest";
import type { WorkflowStep } from "./api";
import { addStep, moveStep, newStep, optionsOf, parseLabels, removeStep, serverStepError, setOption, validateSteps } from "./workflowForm";

const step = (id: string, type: string, options: Record<string, unknown> = {}): WorkflowStep => ({ id, type, label: id, options });
const ids = (s: WorkflowStep[]) => s.map((x) => x.id);

test("newStep: id from the type, deduplicated, default label, no options written (engine defaults apply)", () => {
  expect(newStep("meeting", [])).toEqual({ id: "meeting", type: "meeting", label: "Họp nhóm", options: {} });
  expect(newStep("meeting", [step("meeting", "meeting"), step("meeting-2", "meeting")]).id).toBe("meeting-3");
});

test("addStep appends, but keeps a trailing report last", () => {
  expect(ids(addStep([step("clarify", "clarify")], "plan"))).toEqual(["clarify", "plan"]);
  expect(ids(addStep([step("plan", "plan"), step("report", "report")], "review"))).toEqual(["plan", "review", "report"]);
  expect(ids(addStep([step("report", "report")], "report"))).toEqual(["report", "report-2"]);
});

test("removeStep and moveStep; moving past either end is a no-op", () => {
  const s = [step("a", "clarify"), step("b", "plan"), step("c", "report")];
  expect(ids(removeStep(s, 1))).toEqual(["a", "c"]);
  expect(ids(moveStep(s, 0, 1))).toEqual(["b", "a", "c"]);
  expect(ids(moveStep(s, 2, -1))).toEqual(["a", "c", "b"]);
  expect(moveStep(s, 0, -1)).toBe(s);
  expect(moveStep(s, 2, 1)).toBe(s);
});

test("optionsOf lists the type's own options then the common ones", () => {
  expect(optionsOf("clarify").map(([k]) => k)).toEqual(["maxRounds", "needsPerson", "dueInHours"]);
  expect(optionsOf("report").map(([k]) => k)).toEqual(["needsPerson", "dueInHours"]);
});

test("setOption writes a value and undefined removes it", () => {
  const s = setOption(step("a", "assign"), "deadlineHours", 48);
  expect(s.options).toEqual({ deadlineHours: 48 });
  expect(setOption(s, "deadlineHours", undefined).options).toEqual({});
  expect(parseLabels(" QA, ,Backend ")).toEqual(["QA", "Backend"]);
});

test("validateSteps enforces the backend's option limits per step", () => {
  const ok = [
    step("c", "clarify", { maxRounds: 10, needsPerson: true, dueInHours: 720 }),
    step("m", "meeting", { roundsDefault: 1, roles: ["QA"], agendaHint: "x" }),
  ];
  expect(validateSteps(ok)).toEqual({});
  const bad = validateSteps([
    step("c", "clarify", { maxRounds: 11 }),
    step("a", "assign", { dueInHours: 0 }),
    step("p", "plan", { maxRounds: 2.5 }),
    { ...step("r", "report"), label: "  " },
    step("m", "meeting", { roundsDefault: 7 }), // > roundsMax mặc định 6
    step("v", "review", { roles: Array(21).fill("QA") }),
    step("x", "approval", { maxRejections: 3.5 }),
  ]);
  expect(bad[0]).toMatch(/1–10/);
  expect(bad[1]).toMatch(/1–720/);
  expect(bad[2]).toMatch(/không dùng/);
  expect(bad[3]).toMatch(/Nhãn/);
  expect(bad[4]).toMatch(/không được lớn hơn/);
  expect(bad[5]).toMatch(/20 nhãn/);
  expect(bad[6]).toMatch(/số nguyên/);
});

test("serverStepError maps the backend's 400 to a step, by index or by id, and ignores errors without a step", () => {
  const s = [step("plan", "plan"), step("approval", "approval")];
  expect(serverStepError({ error: "Bước 2 (approval): x", stepIndex: 1, stepId: "approval" }, s)).toEqual({ index: 1, message: "Bước 2 (approval): x" });
  expect(serverStepError({ error: "e", stepIndex: 9, stepId: "plan" }, s)?.index).toBe(0);
  expect(serverStepError({ error: "name: 1–80 ký tự" }, s)).toBeNull();
  expect(serverStepError(null, s)).toBeNull();
});
