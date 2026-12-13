import type { Part, PartStatus, Requirement, RequirementPerson, Team } from "./api";
import { personBadge } from "./people";

export const PART_STATUS_LABEL: Record<PartStatus, string> = {
  running: "đang làm", waiting_person: "chờ người thật", done: "xong", failed: "lỗi", cancelled: "đã huỷ", dropped: "đã bỏ",
};
export const partStatusLabel = (s: string) => PART_STATUS_LABEL[s as PartStatus] ?? s;

const open = (s: string) => s === "running" || s === "waiting_person";

/** Chỉ phần còn đang chạy mới quá hạn được: phần đã xong/huỷ muộn hơn hạn không còn là việc owner cần để ý. */
export const isOverdue = (p: Pick<Part, "status" | "dueAt">, now: Date) =>
  open(p.status) && !!p.dueAt && Date.parse(p.dueAt) < now.getTime();

const time = (ts: string | null) => (ts ? Date.parse(ts) : Infinity);

/** Phần còn chạy lên đầu, hạn gần trước (không hạn xuống cuối); phần đã kết thúc giữ thứ tự tạo. */
export const sortParts = (parts: Part[]): Part[] =>
  [...parts].sort((a, b) =>
    Number(open(b.status)) - Number(open(a.status))
    || (open(a.status) ? time(a.dueAt) - time(b.dueAt) : 0)
    || Date.parse(a.createdAt) - Date.parse(b.createdAt));

export const agentName = (agents: { id: string; name: string }[], slug: string | null) =>
  slug ? agents.find((a) => a.id === slug)?.name ?? slug : "—";

/** "Cần Lan (agent lan): bận tới 15:30"; giờ chỉ hiện khi busyUntil còn ở tương lai (như huy hiệu người thật trong văn phòng). */
export const personLine = (p: RequirementPerson, now: Date) =>
  `Cần ${p.name} (agent ${p.agent}): ${personBadge(p.availability, p.busyUntil, now).label}`;

/** Owner chỉ quyết khi leader đã hỏi (gate.asked); trước đó backend trả 409 nên không hiện nút. */
export const canDecidePerson = (r: Pick<Requirement, "status" | "person">, owner: boolean) =>
  owner && r.status === "waiting_owner" && !!r.person?.gate?.asked;

/** Agent của nhóm có thể thay người thật: leader và thành viên, trừ chính agent đang được chờ. */
export const substitutes = (team: Pick<Team, "leader" | "members"> | undefined, waitingFor: string | undefined): string[] =>
  team ? [...new Set([team.leader, ...team.members])].filter((s) => s && s !== waitingFor) : [];
