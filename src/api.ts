import type { TrackerAlert } from "./trackerAlerts";
import type { Digest } from "./digestForm";
import type { Agent, Approval, OfficeEvent } from "./officeState";
import type { Availability, ConsentState, PersonStatus } from "./people";
import type { UsageReport } from "./usage";

export const TOKEN_KEY = "vo.token";
export const WORKSPACE_KEY = "vo.workspace";
export const FORBIDDEN = "Bạn không có quyền thực hiện thao tác này";

// origin của API khi backend ở host khác (vd https://api.example.com, gắn lúc build); bỏ trống = cùng origin (dev proxy)
// bỏ "/" cuối: https://api.x/ không được thành https://api.x//api/... hay wss://api.x//ws
export const API: string = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

export class Forbidden extends Error {}

export function logout(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export function setWorkspace(id: string | null): void {
  if (id) localStorage.setItem(WORKSPACE_KEY, id);
  else localStorage.removeItem(WORKSPACE_KEY);
}

async function request(url: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<Response> {
  const workspace = localStorage.getItem(WORKSPACE_KEY);
  const r = await fetch(API + url, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${localStorage.getItem(TOKEN_KEY)}`, ...(workspace && { "X-Workspace-Id": workspace }) },
  });
  if (r.status === 401) {
    logout();
    window.dispatchEvent(new Event("vo:logout"));
  }
  if (r.status === 403) throw new Forbidden((await r.json().catch(() => null))?.error ?? FORBIDDEN);
  return r;
}

export async function login(email: string, password: string): Promise<void> {
  const r = await fetch(`${API}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (r.status === 401) throw new Error("Sai email hoặc mật khẩu");
  if (!r.ok) throw new Error(`Đăng nhập thất bại (${r.status})`);
  localStorage.setItem(TOKEN_KEY, (await r.json()).token);
}

export async function getJSON<T>(url: string): Promise<T> {
  const r = await request(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

export const getAgents = () => getJSON<Agent[]>("/api/agents");

export type ApprovalMode = "auto" | "ask";
export type ToolConfig = { name: string; approval: ApprovalMode; connection?: string | null };
export type AgentInput = {
  name: string; role: string; avatar: "human" | "robot"; avatarColor: string; systemPrompt: string; model: string;
  temperature: number; deskSeat: string | null; maxSteps: number; tools: ToolConfig[];
};
export type AgentDetail = AgentInput & { id: string; version: number };
export type CatalogTool = { name: string; description: string; readOnly: boolean; requires?: string | null };
export type Catalog = { builtin: CatalogTool[]; connections: { id: string; name: string; kind: string; tools: CatalogTool[] }[] };

export const GONE = "Agent không còn tồn tại";

async function agentCall<T>(url: string, init: RequestInit & { headers?: Record<string, string> }, failed: string): Promise<T> {
  const r = await request(url, init);
  const body = r.status === 204 ? null : await r.json().catch(() => null);
  if (r.status === 404) throw new Error(GONE);
  if (!r.ok) throw new Error(body?.error ?? `${failed} (${r.status})`);
  return body;
}

const json = (method: string, input: AgentInput, headers: Record<string, string> = {}) =>
  ({ method, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(input) });

export const getAgent = (slug: string) => agentCall<AgentDetail>(`/api/agents/${slug}`, {}, "Tải agent thất bại");
export const createAgent = (input: AgentInput) => agentCall<AgentDetail>("/api/agents", json("POST", input), "Tạo agent thất bại");
export const updateAgent = (slug: string, version: number, input: AgentInput) =>
  agentCall<AgentDetail>(`/api/agents/${slug}`, json("PUT", input, { "If-Match": String(version) }), "Lưu agent thất bại");
export const archiveAgent = (slug: string) => agentCall<null>(`/api/agents/${slug}`, { method: "DELETE" }, "Xoá agent thất bại");
export const getTools = () => getJSON<Catalog>("/api/tools");
export const getModels = () => getJSON<string[]>("/api/models");

export async function sendTask(agentId: string, text: string): Promise<void> {
  const r = await request(`/api/agents/${agentId}/tasks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!r.ok) throw new Error(`Gửi việc thất bại (${r.status})`);
}

export const getPendingApprovals = () => getJSON<Approval[]>("/api/approvals?status=pending");

export async function decideApproval(id: string, decision: "approve" | "reject", reason?: string): Promise<void> {
  const r = await request(`/api/approvals/${id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision, reason }),
  });
  if (r.status === 409) throw new Error("Yêu cầu này đã được xử lý");
  if (!r.ok) throw new Error(`Gửi quyết định thất bại (${r.status})`);
}

export type Connection = {
  id: string; kind: string; name: string; meta: { login?: string; tenantId?: string; clientId?: string; fake?: boolean }; toolCount: number; createdAt: string;
};

export const getConnections = () => getJSON<Connection[]>("/api/connections");

export async function createConnection(c: {
  name: string; token: string; kind?: "github" | "anthropic" | "microsoft"; tenantId?: string; clientId?: string; fake?: boolean;
}): Promise<Connection> {
  const r = await request("/api/connections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "github", ...c }),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(body?.error ?? `Thêm kết nối thất bại (${r.status})`);
  return body;
}

export const eventsUrl = (loc: { protocol: string; host: string }, token: string, api = API) => {
  const workspace = localStorage.getItem(WORKSPACE_KEY);
  const base = api ? api.replace(/^http/, "ws") : `${loc.protocol === "https:" ? "wss" : "ws"}://${loc.host}`;
  return `${base}/ws?token=${encodeURIComponent(token)}` +
    (workspace ? `&workspace=${encodeURIComponent(workspace)}` : "");
};

export function connectEvents(token: string, onEvent: (e: OfficeEvent) => void, onOpen: (open: boolean) => void) {
  let ws: WebSocket, timer: ReturnType<typeof setTimeout>, closed = false;
  const retry = () => { if (!closed) timer = setTimeout(open, 2000); };
  const open = () => {
    ws = new WebSocket(eventsUrl(location, token));
    ws.onopen = () => onOpen(true);
    ws.onmessage = (m) => onEvent(JSON.parse(m.data));
    ws.onclose = () => {
      onOpen(false);
      if (!closed)
        request("/api/me").then(
          (r) => r.status !== 401 && retry(),
          (e) => (e instanceof Forbidden ? window.dispatchEvent(new Event("vo:membership")) : retry()),
        );
    };
  };
  open();
  const dispose = () => {
    closed = true;
    clearTimeout(timer);
    ws.close();
  };
  return Object.assign(dispose, { send: (m: object) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); } });
}

export type TaskView = {
  id: string; agentId: string; input: string; status: string; result: string | null; error: string | null;
  createdAt: string; finishedAt: string | null;
};
export const TASK_PAGE = 20;

export const getTasks = (agent: string, older?: TaskView) =>
  getJSON<TaskView[]>(`/api/tasks?agent=${encodeURIComponent(agent)}&limit=${TASK_PAGE}` +
    (older ? `&before=${encodeURIComponent(older.createdAt)}&beforeId=${older.id}` : ""));

export const EVENT_PAGE = 500;

export const getTaskEvents = (id: string, after = 0) =>
  getJSON<OfficeEvent[]>(`/api/tasks/${id}/events?after=${after}&limit=${EVENT_PAGE}`);

export async function cancelTask(id: string): Promise<"cancelled" | "cancelling"> {
  const r = await request(`/api/tasks/${id}/cancel`, { method: "POST" });
  if (r.status === 409) throw new Error("Task đã kết thúc");
  if (r.status === 404) throw new Error("Task không còn tồn tại");
  if (!r.ok) throw new Error(`Huỷ task thất bại (${r.status})`);
  return (await r.json()).status;
}

export const getEvents = (limit: number) => getJSON<OfficeEvent[]>(`/api/events?limit=${limit}`);

export type WorkspaceRole = "owner" | "member";
export type WorkspaceInfo = { id: string; name: string; role: WorkspaceRole };
export type Me = { email: string; displayName: string; workspace: WorkspaceInfo; workspaces: WorkspaceInfo[] };
export type Member = { userId: string; email: string; displayName: string; role: WorkspaceRole; joinedAt: string };
export type InvitePeek = { workspaceName: string; email: string; existingUser: boolean };

export const getMe = () => getJSON<Me>("/api/me");

async function call<T>(url: string, method: string, body: unknown, failed: string, map: Record<number, string> = {}): Promise<T> {
  const r = await request(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const out = r.status === 204 ? null : await r.json().catch(() => null);
  // body đi kèm lỗi để trang cần thêm trường (vd stepIndex của lỗi quy trình) đọc được, không chỉ câu báo.
  if (!r.ok) throw Object.assign(new Error(map[r.status] ?? out?.error ?? `${failed} (${r.status})`), { body: out });
  return out;
}

export const createWorkspace = (name: string) => call<WorkspaceInfo>("/api/workspaces", "POST", { name }, "Tạo workspace thất bại");
export const getMembers = () => getJSON<Member[]>("/api/members");
export const changeRole = (userId: string, role: WorkspaceRole) => call<null>(`/api/members/${userId}`, "PATCH", { role }, "Đổi quyền thất bại");
export const removeMember = (userId: string) => call<null>(`/api/members/${userId}`, "DELETE", undefined, "Xoá thành viên thất bại");
export const createInvite = (email: string, role: WorkspaceRole) =>
  call<{ inviteUrl: string }>("/api/members/invites", "POST", { email, role }, "Tạo lời mời thất bại", { 409: "Người này đã là thành viên" })
    .then((r) => location.origin + r.inviteUrl);

export const inviteToken = (hash: string) => /^#\/invite\/([^/?]+)/.exec(hash)?.[1] ?? null;

async function publicCall<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(API + url, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const out = await r.json().catch(() => null);
  if (r.status === 410) throw new Error("Lời mời đã hết hạn hoặc đã được dùng");
  if (r.status === 404) throw new Error("Lời mời không tồn tại");
  if (r.status === 401) throw new Error("Sai mật khẩu");
  if (!r.ok) throw new Error(out?.error ?? `Yêu cầu thất bại (${r.status})`);
  return out;
}

export const peekInvite = (token: string) => publicCall<InvitePeek>(`/api/invites/${encodeURIComponent(token)}`);

export async function acceptInvite(token: string, peek: InvitePeek, input: { displayName: string; password: string }): Promise<void> {
  const body = peek.existingUser ? { password: input.password } : input;
  const { token: jwt, workspaceId } = await publicCall<{ token: string; workspaceId: string }>(`/api/invites/${encodeURIComponent(token)}/accept`, body);
  localStorage.setItem(TOKEN_KEY, jwt);
  setWorkspace(workspaceId);
}

export type PersonLink = {
  agentId: string; connectionId: string; email: string; displayName: string; consent: ConsentState; consentedAt: string | null; linkExpiresAt: string | null;
};
export type ConsentAction = "accept" | "pause" | "resume" | "revoke";
export type ConsentPeek = {
  workspaceName: string; agentName: string; personName: string; consent: ConsentState; reads: string[]; neverReads: string[]; actions: ConsentAction[];
};

export const getPeopleStatus = () => getJSON<PersonStatus[]>("/api/people/status");

export async function getPersonLink(slug: string): Promise<PersonLink | null> {
  const r = await request(`/api/agents/${slug}/person`);
  if (r.status === 404) return null;
  const out = await r.json().catch(() => null);
  if (!r.ok) throw new Error(out?.error ?? `Tải liên kết thất bại (${r.status})`);
  return out;
}
export const linkPerson = (slug: string, connectionId: string, email: string) =>
  call<{ consentUrl: string; link: PersonLink }>(`/api/agents/${slug}/person`, "POST", { connectionId, email }, "Liên kết thất bại");
export const renewConsentLink = (slug: string) =>
  call<{ consentUrl: string }>(`/api/agents/${slug}/person/consent-link`, "POST", undefined, "Tạo lại link thất bại");
export const unlinkPerson = (slug: string) => call<null>(`/api/agents/${slug}/person`, "DELETE", undefined, "Gỡ liên kết thất bại");
export const setFakeStatus = (slug: string, availability: Availability, busyUntil?: string) =>
  call<null>(`/api/agents/${slug}/person/fake-status`, "PUT", { availability, busyUntil }, "Đặt trạng thái thất bại");

// trang công khai: không gửi token phiên, người được mời không có tài khoản
export async function peekConsent(token: string): Promise<ConsentPeek> {
  const r = await fetch(`${API}/api/people/consent/${encodeURIComponent(token)}`);
  const out = await r.json().catch(() => null);
  if (!r.ok) throw new Error(out?.error ?? `Tải trang đồng ý thất bại (${r.status})`);
  return out;
}
// phải điều hướng cả trang (không fetch) vì backend chuyển sang đăng nhập Microsoft rồi quay lại
export const consentStartUrl = (token: string, action: ConsentAction) =>
  `${API}/api/people/consent/${encodeURIComponent(token)}/start?action=${action}`;

export const getUsage = () => getJSON<UsageReport>("/api/usage");
export const setBudget = (workspaceId: string, monthlyBudgetUsd: number) =>
  call<{ monthlyBudgetUsd: number }>(`/api/workspaces/${workspaceId}`, "PATCH", { monthlyBudgetUsd }, "Lưu hạn mức thất bại");

// Nhóm và yêu cầu (VIRT-59). Agent ghi bằng slug như mọi API agent khác.
export type TeamInput = { name: string; leader: string; members: string[]; workflowId: string };
export type Team = TeamInput & { id: string; archivedAt: string | null };
export type WorkflowStep = { id: string; type: string; label: string; options: Record<string, unknown> };
export type Workflow = { id: string; name: string; versionId: string; version: number; steps: WorkflowStep[] };
export type WorkflowVersion = { id: string; version: number; steps: WorkflowStep[]; createdBy: string | null; createdAt: string };
export type WorkflowInput = { name: string; steps: WorkflowStep[] };
export type RequirementStatus = "active" | "waiting_owner" | "waiting_person" | "blocked" | "done" | "cancelled";
// Một dòng lịch sử bước, cũ trước; event: created | step_started | step_completed | blocked | done | cancelled (backend có thể thêm loại).
export type HistoryEntry = { at: string; event: string; stepIndex?: number; stepId?: string; reason?: string; [k: string]: unknown };
export type Requirement = {
  id: string; teamId: string; teamName: string; title: string; body: string; status: RequirementStatus; stepIndex: number;
  workflowVersionId: string; steps: WorkflowStep[]; history: HistoryEntry[]; createdBy: string; createdAt: string; updatedAt: string; finishedAt: string | null;
  plan: Record<string, unknown> | null; rejections: number; report: RequirementReport | null; person: RequirementPerson | null;
};
// Báo cáo cuối của leader khi yêu cầu kết thúc (FR-3.4); unfinished là các câu leader tự viết về phần chưa xong.
export type RequirementReport = { summary: string; parts: { title: string; agent: string | null; status: string; result: string | null }[]; unfinished: string[] };
// Người thật mà yêu cầu đang cần; gate.asked = đã hỏi owner chờ hay làm không có họ.
export type RequirementPerson = {
  agent: string; name: string; availability: Availability; busyUntil: string | null; gate: { asked?: boolean; [k: string]: unknown } | null;
};
export type PartStatus = "running" | "waiting_person" | "done" | "failed" | "cancelled" | "dropped";
export type Part = {
  id: string; title: string; details: string; agent: string | null; status: PartStatus; result: string | null; dueAt: string | null;
  createdAt: string; finishedAt: string | null;
};
export type PersonDecision = "WAIT" | "WITHOUT" | "SUBSTITUTE";

export const getTeams = () => getJSON<Team[]>("/api/teams");
export const createTeam = (input: TeamInput) => call<Team>("/api/teams", "POST", input, "Tạo nhóm thất bại");
export const updateTeam = (id: string, input: TeamInput) => call<Team>(`/api/teams/${id}`, "PUT", input, "Lưu nhóm thất bại");
export const archiveTeam = (id: string) => call<null>(`/api/teams/${id}`, "DELETE", undefined, "Lưu trữ nhóm thất bại");
export const getWorkflows = () => getJSON<Workflow[]>("/api/workflows");
export const getWorkflowVersions = (id: string) => getJSON<WorkflowVersion[]>(`/api/workflows/${id}/versions`);
export const createWorkflow = (input: WorkflowInput) => call<Workflow>("/api/workflows", "POST", input, "Tạo quy trình thất bại");
export const updateWorkflow = (id: string, input: WorkflowInput) => call<Workflow>(`/api/workflows/${id}`, "PUT", input, "Lưu quy trình thất bại");
export const archiveWorkflow = (id: string) => call<null>(`/api/workflows/${id}`, "DELETE", undefined, "Lưu trữ quy trình thất bại");
export const getRequirements = () => getJSON<Requirement[]>("/api/requirements");
export const getRequirement = (id: string) => getJSON<Requirement>(`/api/requirements/${id}`);
export const createRequirement = (input: { teamId: string; title: string; body: string }) =>
  call<Requirement>("/api/requirements", "POST", input, "Giao yêu cầu thất bại");
export const cancelRequirement = (id: string) =>
  call<Requirement>(`/api/requirements/${id}/cancel`, "POST", undefined, "Huỷ yêu cầu thất bại", { 409: "Yêu cầu đã kết thúc" });
export const getRequirementParts = (id: string) => getJSON<Part[]>(`/api/requirements/${id}/parts`);
export const decidePerson = (id: string, decision: PersonDecision, agent?: string) =>
  call<unknown>(`/api/requirements/${id}/person/decision`, "POST", { decision, agent }, "Gửi quyết định thất bại");

// Hội thoại owner ↔ leader và duyệt plan (VIRT-63). direction "in" = owner nói, "out" = leader nói.
export type RequirementMessage = {
  id: string; direction: "in" | "out"; kind: string; text: string; authorUserId: string | null; author: string | null; createdAt: string;
};
export type PlanDecision = "APPROVE" | "REJECT" | "COMMENT" | "RESTART" | "REVISE" | "CANCEL";
export const getRequirementMessages = (id: string) => getJSON<RequirementMessage[]>(`/api/requirements/${id}/messages`);
export const answerRequirement = (id: string, text: string) =>
  call<RequirementMessage[]>(`/api/requirements/${id}/messages`, "POST", { text }, "Gửi trả lời thất bại");
export const decidePlan = (id: string, decision: PlanDecision, text?: string) =>
  call<Requirement>(`/api/requirements/${id}/plan/decision`, "POST", { decision, text }, "Gửi quyết định thất bại");

export type TelegramLinkStatus = { linked: boolean; linkedAt: string | null; botUsername: string | null };
export type TelegramLinkCode = { code: string; expiresAt: string; botUsername: string };
export const NO_TELEGRAM_BOT = "Workspace chưa có bot Telegram: owner cần thêm kết nối Telegram trước.";
export const getTelegramLink = () => getJSON<TelegramLinkStatus>("/api/telegram/link");
export const createTelegramLinkCode = () =>
  call<TelegramLinkCode>("/api/telegram/link-code", "POST", undefined, "Tạo mã liên kết thất bại", { 409: NO_TELEGRAM_BOT });
export const unlinkTelegram = () => call<null>("/api/telegram/link", "DELETE", undefined, "Huỷ liên kết thất bại");

// Tracker (VIRT-72): cảnh báo của yêu cầu, giờ báo cáo buổi sáng (chỉ owner, member nhận 403).
export const getRequirementAlerts = (id: string) => getJSON<TrackerAlert[]>(`/api/requirements/${id}/alerts`);
export const getDigest = (workspaceId: string) => getJSON<Digest>(`/api/workspaces/${workspaceId}/digest`);
export const setDigest = (workspaceId: string, d: Digest) =>
  call<Digest>(`/api/workspaces/${workspaceId}/digest`, "PUT", d, "Lưu giờ báo cáo thất bại");

// Cuộc họp (VIRT-64): speaker là slug agent, null khi owner nói (userId, speakerName là tên hiển thị của owner).
export type MeetingStatus = "running" | "closing" | "ended" | "cancelled";
export type MeetingTurnView = {
  id: number; round: number; seq: number; speaker: string | null; userId: string | null; speakerName: string; text: string;
  taskId: string | null; createdAt: string;
};
export type Meeting = {
  id: string; requirementId: string; teamId: string; stepIndex: number; agenda: string; participants: string[]; roundsDefault: number;
  roundsMax: number; round: number; status: MeetingStatus; summary: string | null; decisions: string[] | null; startedAt: string;
  endedAt: string | null; turns: MeetingTurnView[];
};
export const getRequirementMeetings = (id: string) => getJSON<Meeting[]>(`/api/requirements/${id}/meetings`);
export const sayInMeeting = (id: string, text: string) =>
  call<MeetingTurnView>(`/api/meetings/${id}/turns`, "POST", { text }, "Gửi lời trong cuộc họp thất bại", { 409: "Cuộc họp không còn nhận lời (đang chốt hoặc đã kết thúc)" });
