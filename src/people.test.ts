import { describe, expect, it } from "vitest";
import { initState, reduce, type Agent, type OfficeEvent } from "./officeState";
import {
  AVAILABILITY, consentLink, consentResultMessage, consentToken, microsoftLabel, personBadge, withPeople, type Availability, type PersonStatus,
} from "./people";

const agents: Agent[] = [
  { id: "sales", name: "Lan", role: "sales", avatar: "human", status: "idle", deskSeat: "workspace-1", avatarColor: "#8fa8c8" },
  { id: "coding", name: "Coding Agent", role: "code", avatar: "robot", status: "idle", deskSeat: "workspace-2", avatarColor: "#8fa8c8" },
];
const changed = (agentId: string, status: string | null, until: string | null = null): OfficeEvent => ({
  eventId: "transient", type: "PERSON_STATUS_CHANGED", agentId, taskId: null, ts: "2026-12-13T00:00:00Z", payload: { agentId, status, until },
});
const status = (agentId: string, availability: Availability, busyUntil: string | null = null): PersonStatus =>
  ({ agentId, availability, busyUntil, nextBusyAt: null, updatedAt: "2026-12-13T00:00:00Z" });

describe("personBadge", () => {
  const now = new Date(2026, 11, 13, 9, 0);

  it("labels every availability in Vietnamese", () => {
    expect(AVAILABILITY.map((a) => personBadge(a, null, now).label)).toEqual([
      "sẵn sàng", "bận", "đang họp", "không làm phiền", "vắng", "ngoại tuyến", "nghỉ phép", "không rõ",
    ]);
  });

  it("appends the local end time only while it is in the future", () => {
    expect(personBadge("in_meeting", new Date(2026, 11, 13, 14, 5).toISOString(), now).label).toBe("đang họp tới 14:05");
    expect(personBadge("busy", new Date(2026, 11, 13, 8, 30).toISOString(), now).label).toBe("bận");
  });

  it("groups colors: green, red, amber, grey", () => {
    const color = (a: Availability) => personBadge(a, null, now).color;
    expect(color("available")).toBe("#5ccf86");
    expect(color("busy")).toBe(color("dnd"));
    expect(color("in_meeting")).not.toBe(color("available"));
    expect(color("away")).toBe("#f2b544");
    expect(new Set([color("offline"), color("out_of_office"), color("unknown")]).size).toBe(1);
  });

  it("dims only offline and out of office", () => {
    expect(AVAILABILITY.filter((a) => personBadge(a, null, now).dim)).toEqual(["offline", "out_of_office"]);
  });
});

describe("person status in office state", () => {
  it("seeds from /api/people/status and drops people no longer listed", () => {
    let s = reduce(initState(agents), changed("coding", "busy"));
    s = withPeople(s, [status("sales", "in_meeting", "2026-12-13T07:00:00Z"), status("ghost", "busy")]);
    expect(s.agents.sales.person).toEqual({ availability: "in_meeting", until: "2026-12-13T07:00:00Z" });
    expect(s.agents.coding).not.toHaveProperty("person");
    expect(Object.keys(s.agents)).toEqual(["sales", "coding"]);
  });

  it("PERSON_STATUS_CHANGED sets and clears the badge without touching the agent status", () => {
    let s = reduce(initState(agents), changed("sales", "away", "2026-12-13T08:00:00Z"));
    expect(s.agents.sales.person).toEqual({ availability: "away", until: "2026-12-13T08:00:00Z" });
    expect(s.agents.sales.status).toBe("idle");
    expect(s.agents.sales.log).toEqual([]);
    s = reduce(s, changed("sales", null));
    expect(s.agents.sales).not.toHaveProperty("person");
    expect(reduce(s, changed("ghost", "busy"))).toBe(s);
  });
});

describe("consent", () => {
  it("parses token and result from the hash", () => {
    expect(consentToken("#/consent/abc-_1")).toEqual({ token: "abc-_1", result: null });
    expect(consentToken("#/consent/abc?result=wrong_account")).toEqual({ token: "abc", result: "wrong_account" });
    expect(consentToken("#/consent/")).toBeNull();
    expect(consentToken("#/invite/abc")).toBeNull();
    expect(consentToken("")).toBeNull();
  });

  it("has a Vietnamese message for every result", () => {
    expect(consentResultMessage("wrong_account")).toBe("Tài khoản Microsoft vừa đăng nhập không phải người được mời.");
    const results = ["accepted", "paused", "revoked", "wrong_account", "session_mismatch", "signin_failed", "expired", "cancelled", "conflict"];
    const messages = results.map(consentResultMessage);
    expect(new Set(messages).size).toBe(results.length);
    expect(messages).not.toContain(consentResultMessage("???"));
  });

  it("builds the full link without a double slash", () => {
    expect(consentLink("https://o.dev", "/", "/#/consent/t")).toBe("https://o.dev/#/consent/t");
    expect(consentLink("https://o.dev", "/office/", "/#/consent/t")).toBe("https://o.dev/office/#/consent/t");
  });

  it("labels microsoft connections", () => {
    expect(microsoftLabel({ tenantId: "contoso.onmicrosoft.com" })).toBe("Microsoft 365 · contoso.onmicrosoft.com");
    expect(microsoftLabel({ fake: true })).toBe("Microsoft 365 giả");
  });
});
