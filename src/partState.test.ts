import { expect, test } from "vitest";
import type { Part, RequirementPerson } from "./api";
import { agentName, canDecidePerson, isOverdue, partStatusLabel, personLine, sortParts, substitutes } from "./partState";
import { REQUIREMENT_STATUS_LABEL } from "./requirementState";

const now = new Date("2026-12-13T05:00:00Z");
const part = (id: string, status: Part["status"], dueAt: string | null, createdAt = "2026-12-13T01:00:00Z"): Part =>
  ({ id, title: id, details: "", agent: null, status, result: null, dueAt, createdAt, finishedAt: null });

test("part status labels are Vietnamese, unknown statuses stay visible", () => {
  expect((["running", "waiting_person", "done", "failed", "cancelled", "dropped"] as const).map(partStatusLabel))
    .toEqual(["đang làm", "chờ người thật", "xong", "lỗi", "đã huỷ", "đã bỏ"]);
  expect(partStatusLabel("paused")).toBe("paused");
  expect(REQUIREMENT_STATUS_LABEL.waiting_person).toBe("Chờ người thật");
});

test("overdue only while running or waiting for a person and past the due time", () => {
  const past = "2026-12-13T04:59:00Z", future = "2026-12-13T06:00:00Z";
  expect(isOverdue(part("a", "running", past), now)).toBe(true);
  expect(isOverdue(part("a", "waiting_person", past), now)).toBe(true);
  expect(isOverdue(part("a", "running", future), now)).toBe(false);
  expect(isOverdue(part("a", "running", null), now)).toBe(false);
  expect(isOverdue(part("a", "done", past), now)).toBe(false);
  expect(isOverdue(part("a", "failed", past), now)).toBe(false);
});

test("open parts first by nearest due (no due last), finished parts after in creation order", () => {
  const list = [
    part("done-late", "done", "2026-12-13T02:00:00Z", "2026-12-13T03:00:00Z"),
    part("run-nodue", "running", null),
    part("done-early", "dropped", null, "2026-12-13T00:30:00Z"),
    part("wait-soon", "waiting_person", "2026-12-13T06:00:00Z"),
    part("run-sooner", "running", "2026-12-13T05:30:00Z"),
  ];
  expect(sortParts(list).map((p) => p.id)).toEqual(["run-sooner", "wait-soon", "run-nodue", "done-early", "done-late"]);
  expect(list[0].id).toBe("done-late");
});

test("agent name from the agents list, slug when unknown, dash when no agent", () => {
  const agents = [{ id: "dev", name: "Minh" }];
  expect(agentName(agents, "dev")).toBe("Minh");
  expect(agentName(agents, "ghost")).toBe("ghost");
  expect(agentName(agents, null)).toBe("—");
});

const person = (p: Partial<RequirementPerson> = {}): RequirementPerson =>
  ({ agent: "lan", name: "Lan", availability: "busy", busyUntil: null, gate: null, ...p });

test("person line shows availability in Vietnamese and the end time only when it is still ahead", () => {
  const until = new Date(2026, 11, 13, 15, 30);
  expect(personLine(person({ busyUntil: until.toISOString() }), new Date(2026, 11, 13, 14, 0))).toBe("Cần Lan (agent lan): bận tới 15:30");
  expect(personLine(person({ busyUntil: until.toISOString() }), new Date(2026, 11, 13, 16, 0))).toBe("Cần Lan (agent lan): bận");
  expect(personLine(person({ availability: "out_of_office" }), now)).toBe("Cần Lan (agent lan): nghỉ phép");
  expect(personLine(person({ availability: "mystery" as never }), now)).toBe("Cần Lan (agent lan): không rõ");
});

test("owner decides about the person only when waiting for the owner and the leader has asked", () => {
  const asked = person({ gate: { asked: true } });
  expect(canDecidePerson({ status: "waiting_owner", person: asked }, true)).toBe(true);
  expect(canDecidePerson({ status: "waiting_owner", person: asked }, false)).toBe(false);
  expect(canDecidePerson({ status: "waiting_person", person: asked }, true)).toBe(false);
  expect(canDecidePerson({ status: "waiting_owner", person: person({ gate: { asked: false } }) }, true)).toBe(false);
  expect(canDecidePerson({ status: "waiting_owner", person: null }, true)).toBe(false);
});

test("substitutes are the team's leader and members without the awaited agent, no duplicates", () => {
  expect(substitutes({ leader: "lead", members: ["lan", "dev", "lead"] }, "lan")).toEqual(["lead", "dev"]);
  expect(substitutes(undefined, "lan")).toEqual([]);
});
