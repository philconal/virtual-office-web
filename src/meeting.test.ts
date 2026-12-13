import { expect, test } from "vitest";
import { BUBBLE_MAX, clipLine, speechBubbles, TV_LINE_MAX, tvLines, tvMeeting } from "./meeting";
import type { LiveMeeting, MeetingTurn } from "./officeState";

const turn = (seq: number, speaker: string | null, text: string, speakerName = speaker ? speaker.toUpperCase() : "Phil"): MeetingTurn =>
  ({ seq, speaker, speakerName, text });
const meeting = (turns: MeetingTurn[], id = "m1", agenda = "Kế hoạch trang đăng nhập"): LiveMeeting =>
  ({ id, requirementId: "r1", participants: ["lan", "minh"], agenda, turns });
const name = (slug: string) => ({ lan: "Lan" })[slug] ?? slug;

test("clipLine collapses whitespace and ends with an ellipsis at the limit", () => {
  expect(clipLine("  a\n\n b  ", 10)).toBe("a b");
  expect(clipLine("x".repeat(20), 10)).toBe(`${"x".repeat(9)}…`);
  expect(clipLine("x".repeat(10), 10)).toBe("x".repeat(10));
});

test("tvLines before anyone speaks: agenda and who opens", () => {
  expect(tvLines(meeting([]), name)).toEqual(["Họp: Kế hoạch trang đăng nhập", "Chờ Lan mở đầu"]);
});

test("tvLines shows the last speaker and only the last 3 lines, owner marked, each line clipped", () => {
  const long = "rất dài ".repeat(20);
  const lines = tvLines(meeting([turn(1, "lan", "mở đầu"), turn(2, "minh", "ý kiến"), turn(3, null, "thêm Google"), turn(4, "lan", long)], "m1", long), name);
  expect(lines).toHaveLength(5);
  expect(lines[1]).toBe("Vừa nói: LAN");
  expect(lines.slice(2, 4)).toEqual(["MINH: ý kiến", "Phil (owner): thêm Google"]);
  expect(lines.every((l) => l.length <= TV_LINE_MAX)).toBe(true);
  expect(lines[0].endsWith("…") && lines[4].endsWith("…")).toBe(true);
});

test("TV shows the meeting started last", () => {
  expect(tvMeeting({})).toBeUndefined();
  expect(tvMeeting({ m1: meeting([], "m1"), m2: meeting([], "m2") })?.id).toBe("m2");
});

test("speech bubble goes to the last agent speaker, keyed per turn, clipped", () => {
  const b = speechBubbles({ m1: meeting([turn(1, "lan", "x".repeat(200)), turn(2, null, "owner nói")]), m2: meeting([], "m2") });
  expect(Object.keys(b)).toEqual(["lan"]);
  expect(b.lan.key).toBe("m1:1");
  expect(b.lan.text).toHaveLength(BUBBLE_MAX);
});
