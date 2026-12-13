// Nội dung TV phòng họp và bong bóng lời nói, tách khỏi canvas/three để test được.
import type { Agent, LiveMeeting, Meetings, MeetingTurn, OfficeEvent } from "./officeState";

// canvas TV 1024 px ngang, chữ ~19 px: quá số ký tự này thì tràn khỏi màn
export const TV_LINE_MAX = 46;
export const TV_TURNS = 3;
export const BUBBLE_MAX = 90;

export const clipLine = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

export const turnSpeaker = (t: Pick<MeetingTurn, "speaker" | "speakerName">) =>
  t.speaker ? t.speakerName || t.speaker : `${t.speakerName || "Owner"} (owner)`;

/** Dòng vẽ lên TV: chương trình họp, người vừa nói, rồi tối đa 3 lời cuối (cũ trước). */
export function tvLines(m: LiveMeeting, name: (slug: string) => string): string[] {
  const last = m.turns.at(-1);
  return [
    clipLine(`Họp: ${m.agenda}`, TV_LINE_MAX),
    clipLine(last ? `Vừa nói: ${turnSpeaker(last)}` : `Chờ ${name(m.participants[0] ?? "")} mở đầu`, TV_LINE_MAX),
    ...m.turns.slice(-TV_TURNS).map((t) => clipLine(`${turnSpeaker(t)}: ${t.text}`, TV_LINE_MAX)),
  ];
}

/** Cuộc họp lên TV khi có nhiều cuộc cùng lúc: cuộc bắt đầu sau cùng. */
export const tvMeeting = (meetings: Meetings): LiveMeeting | undefined => Object.values(meetings).at(-1);

/** Bong bóng trên đầu agent vừa nói; key đổi theo lượt để bong bóng hiện lại dù cùng người nói. */
export function speechBubbles(meetings: Meetings): Record<string, { key: string; text: string }> {
  const out: Record<string, { key: string; text: string }> = {};
  for (const m of Object.values(meetings)) {
    const t = [...m.turns].reverse().find((x) => x.speaker);
    if (t?.speaker) out[t.speaker] = { key: `${m.id}:${t.seq}`, text: clipLine(t.text, BUBBLE_MAX) };
  }
  return out;
}

let simSeq = 0;
const simEvent = (type: string, agentId: string | null, payload: Record<string, unknown>): OfficeEvent =>
  ({ eventId: `sim-${++simSeq}`, type, agentId, taskId: null, ts: new Date().toISOString(), payload });

/**
 * Chỉ dùng khi dev (?simMeeting=8 hoặc simMeeting(8) trong console): thêm agent giả nếu thiếu, mở một cuộc họp giả,
 * mỗi chu kỳ một lượt nói, và in fps ra console để đo khi đủ người họp. Trả về hàm dừng (kết thúc cuộc họp giả).
 */
export function simMeeting(ids: string[], n: number, dispatch: (e: OfficeEvent) => void, periodMs = 2500): () => void {
  const slugs = ids.slice(0, n);
  for (let i = slugs.length; i < n; i++) {
    const agent: Agent = {
      id: `sim-${i + 1}`, name: `Giả lập ${i + 1}`, role: "sim", avatar: i % 2 ? "robot" : "human", status: "idle", deskSeat: null, avatarColor: "#8fa8c8",
    };
    dispatch(simEvent("AGENT_CREATED", agent.id, { agent }));
    slugs.push(agent.id);
  }
  const meetingId = `sim-meeting-${Date.now()}`;
  dispatch(simEvent("MEETING_STARTED", slugs[0], { meetingId, requirementId: "sim", participants: slugs, agenda: "Họp giả lập để đo fps", roundsDefault: 2 }));
  let seq = 0;
  const timer = setInterval(() => {
    const speaker = slugs[seq % slugs.length];
    seq++;
    dispatch(simEvent("MEETING_TURN", speaker, {
      meetingId, round: Math.ceil(seq / slugs.length), seq, speaker, userId: null, speakerName: speaker,
      text: `Lượt giả lập số ${seq}: tôi đồng ý với hướng làm, cần thêm test cho phần đăng nhập và kiểm tra hiệu năng.`,
    }));
  }, periodMs);
  let frames = 0, from = performance.now(), raf = 0;
  const tick = (t: number) => {
    frames++;
    if (t - from >= 2000) {
      console.info(`[simMeeting] ${slugs.length} người họp: ${((frames * 1000) / (t - from)).toFixed(1)} fps`);
      frames = 0;
      from = t;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => {
    clearInterval(timer);
    cancelAnimationFrame(raf);
    dispatch(simEvent("MEETING_ENDED", slugs[0], { meetingId, requirementId: "sim", status: "ended", summary: null }));
  };
}
