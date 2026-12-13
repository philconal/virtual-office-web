import { describe, expect, it } from "vitest";
import {
  assignSeats, initState, liveMeetings, reduce, reduceMeetings, seatFor, standFor, withApprovals, type Agent, type Meetings, type OfficeEvent,
} from "./officeState";

const agents: Agent[] = [
  { id: "assistant", name: "Conal Assistant", role: "lead", avatar: "robot", status: "idle", deskSeat: "workspace-1", avatarColor: "#8fa8c8" },
  { id: "coding", name: "Coding Agent", role: "code", avatar: "human", status: "working", deskSeat: "workspace-2", avatarColor: "#8fa8c8" },
];
const ev = (type: string, agentId: string | null, payload: object = {}, taskId: string | null = "t1"): OfficeEvent => ({
  eventId: Math.random().toString(), type, agentId, taskId, ts: "2026-12-11T00:00:00Z", payload,
});

describe("reduce", () => {
  it("starts from the agents the API returned", () => {
    const s = initState(agents);
    expect(s.agents.coding.status).toBe("working");
    expect(s.agents.coding.log).toEqual([]);
  });

  it("applies a snapshot", () => {
    const s = reduce(initState(agents), ev("SNAPSHOT", null, { agents: { assistant: "working", coding: "idle" } }));
    expect(s.agents.assistant.status).toBe("working");
    expect(s.agents.coding.status).toBe("idle");
  });

  it("builds a conversation log from task events", () => {
    let s = initState(agents);
    for (const e of [
      ev("TASK_STARTED", "coding", { input: "read README" }),
      ev("AGENT_TOOL_STARTED", "coding", { tool: "read_file", args: { path: "README.md" } }),
      ev("AGENT_TOOL_COMPLETED", "coding", { tool: "read_file", preview: "# x", error: false }),
      ev("AGENT_MESSAGE", "coding", { text: "It is a 3D office." }),
      ev("TASK_FAILED", "coding", { error: "boom" }),
    ]) s = reduce(s, e);
    expect(s.agents.coding.log.map((l) => [l.kind, l.text])).toEqual([
      ["user", "read README"],
      ["tool", 'read_file {"path":"README.md"}'],
      ["agent", "It is a 3D office."],
      ["error", "boom"],
    ]);
  });

  it("shows a tool error but not a tool success", () => {
    const s = reduce(initState(agents), ev("AGENT_TOOL_COMPLETED", "coding", { tool: "grep", preview: "bad regex", error: true }));
    expect(s.agents.coding.log).toEqual([expect.objectContaining({ kind: "error", text: "grep: bad regex" })]);
  });

  it("tracks status changes and ignores events for unknown agents", () => {
    let s = reduce(initState(agents), ev("AGENT_STATUS_CHANGED", "assistant", { status: "working" }));
    expect(s.agents.assistant.status).toBe("working");
    s = reduce(s, ev("AGENT_MESSAGE", "ghost", { text: "boo" }));
    expect(Object.keys(s.agents)).toEqual(["assistant", "coding"]);
  });

  it("APPROVAL_REQUESTED sets pendingApproval and waiting", () => {
    const args = { owner: "o", repo: "r", pullNumber: 1 };
    const s = reduce(initState(agents), ev("APPROVAL_REQUESTED", "coding", { approvalId: "a1", tool: "github.create_pull_request_review", args }));
    expect(s.agents.coding.status).toBe("waiting");
    expect(s.agents.coding.pendingApproval).toEqual({
      approvalId: "a1", tool: "github.create_pull_request_review", argsPreview: JSON.stringify(args),
    });
  });

  it("APPROVAL_REQUESTED uses the server preview when large args are omitted", () => {
    const s = reduce(initState(agents), ev("APPROVAL_REQUESTED", "coding", { approvalId: "a2", tool: "github.x", argsPreview: "{\"diff\":\"…" }));
    expect(s.agents.coding.pendingApproval?.argsPreview).toBe("{\"diff\":\"…");
  });

  it("APPROVAL_DECIDED clears pendingApproval", () => {
    let s = reduce(initState(agents), ev("APPROVAL_REQUESTED", "coding", { approvalId: "a1", tool: "github.x", args: {} }));
    s = reduce(s, ev("APPROVAL_DECIDED", "coding", { approvalId: "other", decision: "approve" }));
    expect(s.agents.coding.pendingApproval?.approvalId).toBe("a1");
    s = reduce(s, ev("APPROVAL_DECIDED", null, { approvalId: "a1", decision: "approve" }));
    expect(s.agents.coding.pendingApproval).toBeNull();
  });

  it("TASK_CANCELLED clears the approval card and logs the cancel", () => {
    let s = reduce(initState(agents), ev("APPROVAL_REQUESTED", "coding", { approvalId: "a1", tool: "github.x", args: {} }));
    s = reduce(s, ev("TASK_CANCELLED", "coding"));
    s = reduce(s, ev("AGENT_STATUS_CHANGED", "coding", { status: "idle" }));
    expect(s.agents.coding.pendingApproval).toBeNull();
    expect(s.agents.coding.status).toBe("idle");
    expect(s.agents.coding.log).toEqual([expect.objectContaining({ kind: "error", text: "Task đã bị huỷ" })]);
  });

  it("args preview is truncated to 2000 chars in the card model", () => {
    const diff = "x".repeat(1_000_000);
    const s = reduce(initState(agents), ev("APPROVAL_REQUESTED", "coding", { approvalId: "a1", tool: "github.x", args: { diff } }));
    const card = s.agents.coding.pendingApproval!;
    expect(card.argsPreview).toHaveLength(2000);
    expect(card.argsPreview.startsWith('{"diff":"xxx')).toBe(true);
  });

  it("seeds pending approvals from the API and drops stale ones", () => {
    let s = reduce(initState(agents), ev("APPROVAL_REQUESTED", "assistant", { approvalId: "old", tool: "github.x", args: {} }));
    s = withApprovals(s, [
      { id: "a2", agentId: "coding", taskId: "t1", tool: "github.y", args: { a: 1 }, argsPreview: '{"a":1}', createdAt: "2026-12-12T00:00:00Z" },
    ]);
    expect(s.agents.assistant.pendingApproval).toBeNull();
    expect(s.agents.coding.pendingApproval).toEqual({ approvalId: "a2", tool: "github.y", argsPreview: '{"a":1}' });
  });

  it("AGENT_CREATED adds, AGENT_UPDATED merges, AGENT_DELETED removes", () => {
    const docs = { id: "docs", name: "Docs Agent", role: "docs", avatar: "human", status: "idle", deskSeat: "workspace-4", avatarColor: "#123456" };
    let s = reduce(initState(agents), ev("AGENT_CREATED", "docs", { agent: docs }, null));
    expect(s.agents.docs).toEqual({ ...docs, log: [], pendingApproval: null });
    s = reduce(s, ev("AGENT_UPDATED", "docs", { agent: { ...docs, status: "working" } }));
    expect(s.agents.docs.status).toBe("idle");
    s = reduce(s, ev("TASK_STARTED", "docs", { input: "hi" }));
    s = reduce(s, ev("AGENT_UPDATED", "docs", { agent: { ...docs, name: "Tài liệu", deskSeat: null } }));
    expect(s.agents.docs).toMatchObject({ name: "Tài liệu", deskSeat: null, log: [expect.objectContaining({ text: "hi" })] });
    s = reduce(s, ev("AGENT_DELETED", "docs"));
    expect(Object.keys(s.agents)).toEqual(["assistant", "coding"]);
  });
});

describe("seatFor", () => {
  const seat = (id: string) => ({ id, zone: id.replace(/-\d+$/, ""), position: [0, 0, 0], rotationY: 0 });
  const seats = ["lounge-1", "lounge-2", "workspace-1", "workspace-2", "workspace-4", "meeting_room-1", "meeting_room-2"].map(seat);
  const agent = (id: string, deskSeat: string | null): Agent =>
    ({ id, name: id, role: "", avatar: "human", status: "idle", deskSeat, avatarColor: "#8fa8c8" });

  it("working agent sits at its deskSeat", () => {
    expect(seatFor(agent("docs", "workspace-4"), "working", seats, new Set())?.id).toBe("workspace-4");
    expect(seatFor(agent("docs", "workspace-4"), "waiting", seats, new Set(["workspace-4"]))?.id).toBe("workspace-4");
  });

  it("idle agents take free lounge seats in id order, then meeting seats", () => {
    const taken = new Set<string>();
    const ids = ["a", "b", "c", "d"].map((id, i) => {
      const s = seatFor(agent(id, `workspace-${i + 1}`), "idle", seats, taken);
      if (s) taken.add(s.id);
      return s?.id;
    });
    expect(ids).toEqual(["lounge-1", "lounge-2", "meeting_room-1", "meeting_room-2"]);
    expect(seatFor(agent("e", "workspace-9"), "idle", seats, taken)).toBeUndefined();
  });

  it("agent without desk stands in reception", () => {
    expect(seatFor(agent("x", null), "idle", seats, new Set())).toBeUndefined();
    expect(seatFor(agent("x", null), "working", seats, new Set())).toBeUndefined();
  });

  it("seatless agents line up in reception, off the player's spawn at its centre, inside the zone", () => {
    const reception = { x: [-0.6, 7.0], z: [-2.5, 3.2] };
    const spots = [0, 1, 2, 3, 4, 9].map((i) => standFor(i, reception));
    expect(spots[0][0]).toBeCloseTo(4.2);
    expect(spots[0][1]).toBeCloseTo(-0.85);
    expect(new Set(spots.map((p) => p.join())).size).toBe(spots.length);
    for (const [x, z] of spots) {
      expect(x).toBeGreaterThanOrEqual(-0.6);
      expect(x).toBeLessThanOrEqual(7.0);
      expect(z).toBeGreaterThanOrEqual(-2.5);
      expect(Math.hypot(x - 3.2, z - 0.35)).toBeGreaterThan(1);
    }
  });
});

describe("meetings", () => {
  const seat = (id: string, zone: string) => ({ id, zone, position: [0, 0, 0], rotationY: 0 });
  const room = Array.from({ length: 8 }, (_, i) => seat(`meeting_room-${i + 1}`, "meeting_room"));
  const desks = Array.from({ length: 10 }, (_, i) => seat(`workspace-${i + 1}`, "workspace"));
  const seats = [seat("lounge-1", "lounge"), ...desks, ...room];
  const crew: Agent[] = Array.from({ length: 10 }, (_, i) => ({
    id: `a${i}`, name: `A${i}`, role: "", avatar: "human", status: "working", deskSeat: `workspace-${i + 1}`, avatarColor: "#8fa8c8",
  }));
  const started = (meetingId: string, participants: string[]) =>
    ev("MEETING_STARTED", participants[0], { meetingId, requirementId: `r-${meetingId}`, participants, agenda: "Kế hoạch", roundsDefault: 2 }, null);
  const ended = (meetingId: string, status = "ended") =>
    ev("MEETING_ENDED", "a0", { meetingId, requirementId: `r-${meetingId}`, status, summary: null }, null);
  const ids = (m: Meetings) => Object.fromEntries(Object.entries(assignSeats(crew, seats, m)).map(([k, s]) => [k, s?.id]));

  it("8 participants sit in meeting_room seats in participant order (leader first), over their desks", () => {
    const order = ["a7", "a1", "a2", "a3", "a4", "a5", "a6", "a0"];
    const s = ids(reduceMeetings({}, started("m1", order)));
    expect(order.map((id) => s[id])).toEqual(room.map((r) => r.id));
    expect([s.a8, s.a9]).toEqual(["workspace-9", "workspace-10"]);
  });

  it("two meetings fill seats in start order; when seats run out the rest keep their desk", () => {
    let m = reduceMeetings({}, started("m1", ["a0", "a1", "a2", "a3", "a4", "a5"]));
    m = reduceMeetings(m, started("m2", ["a6", "a7", "a8", "a9"]));
    const s = ids(m);
    expect(["a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7"].map((id) => s[id])).toEqual(room.map((r) => r.id));
    expect([s.a8, s.a9]).toEqual(["workspace-9", "workspace-10"]);
  });

  it("MEETING_ENDED (ended or cancelled) releases the seats back to normal seating", () => {
    let m = reduceMeetings({}, started("m1", ["a0", "a1"]));
    m = reduceMeetings(m, started("m2", ["a2", "a3"]));
    m = reduceMeetings(m, ended("m1"));
    expect(Object.keys(m)).toEqual(["m2"]);
    expect([ids(m).a0, ids(m).a2]).toEqual(["workspace-1", "meeting_room-1"]);
    m = reduceMeetings(m, ended("m2", "cancelled"));
    expect(m).toEqual({});
    expect(ids(m)).toEqual(ids({}));
  });

  it("idle agents do not take meeting seats held by participants; unknown slugs take no seat", () => {
    const idle = crew.map((a) => ({ ...a, status: "idle" as const }));
    const m = reduceMeetings({}, started("m1", ["ghost", "a5", "a6"]));
    const s = assignSeats(idle, seats, m);
    expect([s.a5?.id, s.a6?.id]).toEqual(["meeting_room-1", "meeting_room-2"]);
    expect(s.a0?.id).toBe("lounge-1");
    expect(s.a1?.id).toBe("meeting_room-3");
    expect("ghost" in s).toBe(false);
  });

  it("keeps the last 3 turns in seq order, ignores repeats and turns of unknown meetings", () => {
    let m = reduceMeetings({}, started("m1", ["a0", "a1"]));
    const turn = (seq: number, speaker: string | null, meetingId = "m1") =>
      ev("MEETING_TURN", speaker, { meetingId, round: 1, seq, speaker, userId: speaker ? null : "u1", speakerName: speaker ?? "Phil", text: `t${seq}` }, null);
    for (const e of [turn(1, "a0"), turn(3, "a0"), turn(2, null), turn(3, "a0"), turn(4, "a1"), turn(1, "a0", "other")]) m = reduceMeetings(m, e);
    expect(m.m1.turns.map((t) => [t.seq, t.speaker, t.text])).toEqual([[2, null, "t2"], [3, "a0", "t3"], [4, "a1", "t4"]]);
    expect(Object.keys(m)).toEqual(["m1"]);
    expect(reduceMeetings(m, ev("AGENT_MESSAGE", "a0", { text: "x" }))).toBe(m);
  });

  it("liveMeetings seeds from the REST meetings, trimming the transcript", () => {
    const turns = [1, 2, 3, 4].map((seq) => ({ seq, speaker: "a0", speakerName: "A0", text: `t${seq}`, round: 1 }));
    const m = liveMeetings([{ id: "m1", requirementId: "r1", participants: ["a0"], agenda: "x", turns }]);
    expect(m.m1.turns.map((t) => t.seq)).toEqual([2, 3, 4]);
  });
});
