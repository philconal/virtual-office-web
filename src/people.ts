import type { State } from "./officeState";

export type Availability = "available" | "busy" | "in_meeting" | "dnd" | "away" | "offline" | "out_of_office" | "unknown";
export const AVAILABILITY: Availability[] = ["available", "busy", "in_meeting", "dnd", "away", "offline", "out_of_office", "unknown"];
export type Person = { availability: Availability; until: string | null };
export type PersonStatus = { agentId: string; availability: Availability; busyUntil: string | null; nextBusyAt: string | null; updatedAt: string };
export type ConsentState = "pending" | "accepted" | "paused" | "revoked";
export const CONSENT_LABEL: Record<ConsentState, string> = { pending: "chờ đồng ý", accepted: "đã đồng ý", paused: "tạm dừng", revoked: "đã rút lại" };

const GREEN = "#5ccf86", RED = "#ff6b5b", PURPLE = "#b48cff", AMBER = "#f2b544", GREY = "#8d8a83";
const BADGE: Record<Availability, [string, string]> = {
  available: ["sẵn sàng", GREEN],
  busy: ["bận", RED],
  in_meeting: ["đang họp", PURPLE],
  dnd: ["không làm phiền", RED],
  away: ["vắng", AMBER],
  offline: ["ngoại tuyến", GREY],
  out_of_office: ["nghỉ phép", GREY],
  unknown: ["không rõ", GREY],
};

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export function personBadge(availability: Availability, until: string | null, now: Date): { label: string; color: string; dim: boolean } {
  const [label, color] = BADGE[availability] ?? BADGE.unknown;
  const end = until ? new Date(until) : null;
  return {
    label: end && end > now ? `${label} tới ${hhmm(end)}` : label,
    color,
    dim: availability === "offline" || availability === "out_of_office",
  };
}

export const microsoftLabel = (meta: { tenantId?: string; fake?: boolean }) => (meta.fake ? "Microsoft 365 giả" : `Microsoft 365 · ${meta.tenantId}`);

export function withPerson(state: State, agentId: string, person: Person | null): State {
  const a = state.agents[agentId];
  if (!a) return state;
  const { person: _, ...rest } = a;
  return { agents: { ...state.agents, [agentId]: person ? { ...rest, person } : rest } };
}

// danh sách từ API là toàn bộ người đang chia sẻ: ai không có trong đó thì bỏ huy hiệu cũ
export function withPeople(state: State, list: PersonStatus[]): State {
  let next = state;
  for (const id of Object.keys(state.agents)) {
    const p = list.find((x) => x.agentId === id);
    next = withPerson(next, id, p ? { availability: p.availability, until: p.busyUntil } : null);
  }
  return next;
}

const RESULT: Record<string, string> = {
  accepted: "Cảm ơn bạn, đã bật chia sẻ trạng thái.",
  paused: "Đã tạm dừng chia sẻ trạng thái.",
  revoked: "Đã rút lại đồng ý. Không còn dữ liệu nào được đọc từ tài khoản của bạn.",
  wrong_account: "Tài khoản Microsoft vừa đăng nhập không phải người được mời.",
  session_mismatch: "Phiên đăng nhập không khớp, hãy mở lại link và thử lại trên cùng trình duyệt.",
  signin_failed: "Đăng nhập Microsoft thất bại, hãy thử lại.",
  expired: "Link đã hết hạn, hãy xin chủ workspace gửi link mới.",
  cancelled: "Bạn đã huỷ đăng nhập, chưa có gì thay đổi.",
  conflict: "Trạng thái đã thay đổi ở nơi khác, hãy tải lại trang rồi thử lại.",
};
export const CONSENT_OK = ["accepted", "paused", "revoked"];

export const consentResultMessage = (result: string) => RESULT[result] ?? "Có lỗi không xác định, hãy thử lại.";

export function consentToken(hash: string): { token: string; result: string | null } | null {
  const m = /^#\/consent\/([^/?]+)(?:\?(.*))?/.exec(hash);
  return m ? { token: m[1], result: new URLSearchParams(m[2] ?? "").get("result") } : null;
}

// pathname thường là "/": nối thẳng với "/#/consent/..." sẽ thành "//#/..."
export const consentLink = (origin: string, pathname: string, consentUrl: string) => origin + pathname.replace(/\/+$/, "") + consentUrl;
