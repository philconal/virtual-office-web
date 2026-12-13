import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  answerRequirement, connectEvents, consentStartUrl, createConnection, createTelegramLinkCode, decideApproval, decidePerson, decidePlan, eventsUrl, getAgents,
  getDigest, getPeopleStatus, getPersonLink, getRequirementAlerts, getRequirementParts, linkPerson, login, NO_TELEGRAM_BOT, peekConsent, renewConsentLink, sendTask,
  setDigest, setFakeStatus, TOKEN_KEY,
  unlinkPerson, WORKSPACE_KEY,
} from "./api";

let store: Map<string, string>;
let logouts: number;
let sockets: FakeSocket[];

class FakeSocket {
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(public url: string) { sockets.push(this); }
  close() { this.onclose?.(); }
}

const reply = (status: number, body: unknown = {}) =>
  vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  store = new Map();
  logouts = 0;
  sockets = [];
  const win = new EventTarget();
  win.addEventListener("vo:logout", () => logouts++);
  vi.stubGlobal("window", win);
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  vi.stubGlobal("location", { protocol: "http:", host: "localhost:5173" });
  vi.stubGlobal("WebSocket", FakeSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("eventsUrl encodes the token", () =>
  expect(eventsUrl({ protocol: "https:", host: "x.dev" }, "a b")).toBe("wss://x.dev/ws?token=a%20b"));

test("eventsUrl targets the API host when it is cross-origin", () =>
  expect(eventsUrl({ protocol: "https:", host: "web.dev" }, "t", "https://api.dev")).toBe("wss://api.dev/ws?token=t"));

test("a trailing slash in VITE_API_URL does not double the slash in API or WS URLs", async () => {
  vi.stubEnv("VITE_API_URL", "https://api.dev/");
  vi.resetModules();
  try {
    const api = await import("./api");
    expect(api.eventsUrl({ protocol: "https:", host: "web.dev" }, "t")).toBe("wss://api.dev/ws?token=t");
    const fetch = reply(200, { token: "t" });
    vi.stubGlobal("fetch", fetch);
    await api.login("a@b.c", "secret123");
    expect(fetch.mock.calls[0][0]).toBe("https://api.dev/api/auth/login");
    expect((await import("./assets")).KIT).toBe("https://api.dev/kit");
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});

test("login stores the token", async () => {
  vi.stubGlobal("fetch", reply(200, { token: "t", expiresAt: "2026-12-12T12:00:00Z" }));
  await login("a@b.c", "secret123");
  expect(store.get(TOKEN_KEY)).toBe("t");
});

test("login 401 throws Vietnamese message", async () => {
  vi.stubGlobal("fetch", reply(401, { error: "Sai email hoặc mật khẩu" }));
  await expect(login("a@b.c", "wrong")).rejects.toThrow("Sai email hoặc mật khẩu");
  expect(store.has(TOKEN_KEY)).toBe(false);
});

test("401 on an API call logs out", async () => {
  store.set(TOKEN_KEY, "t");
  vi.stubGlobal("fetch", reply(401));
  await expect(getAgents()).rejects.toThrow();
  expect(store.has(TOKEN_KEY)).toBe(false);
  expect(logouts).toBe(1);
});

test("sendTask sends the bearer token", async () => {
  store.set(TOKEN_KEY, "t");
  const fetch = reply(202, { taskId: "x" });
  vi.stubGlobal("fetch", fetch);
  await sendTask("coding", "hi");
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe("/api/agents/coding/tasks");
  expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer t");
});

test("decideApproval posts decision and reason", async () => {
  store.set(TOKEN_KEY, "t");
  const fetch = reply(200);
  vi.stubGlobal("fetch", fetch);
  await decideApproval("a1", "reject", "không phải repo này");
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe("/api/approvals/a1");
  expect(init?.method).toBe("POST");
  expect(JSON.parse(init?.body as string)).toEqual({ decision: "reject", reason: "không phải repo này" });
});

test("decideApproval 409 throws a short message", async () => {
  store.set(TOKEN_KEY, "t");
  vi.stubGlobal("fetch", reply(409, { error: "already decided" }));
  await expect(decideApproval("a1", "approve")).rejects.toThrow("Yêu cầu này đã được xử lý");
});

test("createConnection shows the server error for an invalid token", async () => {
  store.set(TOKEN_KEY, "t");
  const fetch = reply(400, { error: "Token GitHub không hợp lệ" });
  vi.stubGlobal("fetch", fetch);
  await expect(createConnection({ name: "gh", token: "ghp_bad" })).rejects.toThrow("Token GitHub không hợp lệ");
  expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual({ kind: "github", name: "gh", token: "ghp_bad" });
});

test("createConnection sends microsoft credentials and the demo flag as given", async () => {
  store.set(TOKEN_KEY, "t");
  const fetch = reply(201, { id: "c1" });
  vi.stubGlobal("fetch", fetch);
  await createConnection({ kind: "microsoft", name: "m365", token: "secret", tenantId: "tid", clientId: "cid" });
  await createConnection({ kind: "microsoft", name: "demo", token: "-", fake: true });
  expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual({ kind: "microsoft", name: "m365", token: "secret", tenantId: "tid", clientId: "cid" });
  expect(JSON.parse(fetch.mock.calls[1][1]?.body as string)).toEqual({ kind: "microsoft", name: "demo", token: "-", fake: true });
});

test("getPersonLink returns null when the agent has no person", async () => {
  store.set(TOKEN_KEY, "t");
  const fetch = reply(404, { error: "Chưa liên kết" });
  vi.stubGlobal("fetch", fetch);
  expect(await getPersonLink("sales")).toBeNull();
  expect(fetch.mock.calls[0][0]).toBe("/api/agents/sales/person");
});

test("linkPerson posts connection and email and shows the server error", async () => {
  store.set(TOKEN_KEY, "t");
  const fetch = reply(409, { error: "Agent đã liên kết với một người" });
  vi.stubGlobal("fetch", fetch);
  await expect(linkPerson("sales", "c1", "lan@contoso.com")).rejects.toThrow("Agent đã liên kết với một người");
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe("/api/agents/sales/person");
  expect(init?.method).toBe("POST");
  expect(JSON.parse(init?.body as string)).toEqual({ connectionId: "c1", email: "lan@contoso.com" });
});

test("person link actions hit the right endpoints", async () => {
  store.set(TOKEN_KEY, "t");
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  await unlinkPerson("sales");
  await setFakeStatus("sales", "busy", "2026-12-13T08:00:00Z");
  expect(fetch.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
    ["/api/agents/sales/person", "DELETE"],
    ["/api/agents/sales/person/fake-status", "PUT"],
  ]);
  expect(JSON.parse(fetch.mock.calls[1][1]?.body as string)).toEqual({ availability: "busy", busyUntil: "2026-12-13T08:00:00Z" });
  vi.stubGlobal("fetch", reply(200, { consentUrl: "/#/consent/x" }));
  expect(await renewConsentLink("sales")).toEqual({ consentUrl: "/#/consent/x" });
});

test("getPeopleStatus loads the shared statuses", async () => {
  store.set(TOKEN_KEY, "t");
  const fetch = reply(200, []);
  vi.stubGlobal("fetch", fetch);
  expect(await getPeopleStatus()).toEqual([]);
  expect(fetch.mock.calls[0][0]).toBe("/api/people/status");
});

test("peekConsent is public and shows the server error", async () => {
  store.set(TOKEN_KEY, "t");
  const fetch = reply(410, { error: "Link đã hết hạn" });
  vi.stubGlobal("fetch", fetch);
  await expect(peekConsent("a/b")).rejects.toThrow("Link đã hết hạn");
  expect(fetch.mock.calls[0][0]).toBe("/api/people/consent/a%2Fb");
  expect(fetch.mock.calls[0][1]).toBeUndefined();
  expect(consentStartUrl("a/b", "revoke")).toBe("/api/people/consent/a%2Fb/start?action=revoke");
});

test("closed socket with expired token logs out instead of reconnecting", async () => {
  vi.useFakeTimers();
  store.set(TOKEN_KEY, "t");
  const fetch = reply(401);
  vi.stubGlobal("fetch", fetch);
  connectEvents("t", () => {}, () => {});
  expect(sockets[0].url).toBe("ws://localhost:5173/ws?token=t");
  sockets[0].onclose?.();
  await vi.waitFor(() => expect(logouts).toBe(1));
  expect(fetch.mock.calls[0][0]).toBe("/api/me");
  expect(store.has(TOKEN_KEY)).toBe(false);
  await vi.advanceTimersByTimeAsync(2000);
  expect(sockets).toHaveLength(1);
});

test("closed socket with a valid token reconnects after 2 s", async () => {
  vi.useFakeTimers();
  store.set(TOKEN_KEY, "t");
  vi.stubGlobal("fetch", reply(200, { email: "a@b.c" }));
  connectEvents("t", () => {}, () => {});
  sockets[0].onclose?.();
  await vi.advanceTimersByTimeAsync(1999);
  expect(sockets).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(sockets).toHaveLength(2);
  expect(logouts).toBe(0);
});

test("dispose while /api/me is pending does not reconnect", async () => {
  vi.useFakeTimers();
  store.set(TOKEN_KEY, "t");
  let answer!: (r: Response) => void;
  const fetch = vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; }));
  vi.stubGlobal("fetch", fetch);
  const dispose = connectEvents("t", () => {}, () => {});
  sockets[0].onclose?.();
  expect(fetch).toHaveBeenCalledTimes(1);
  dispose();
  answer(new Response("{}", { status: 200 }));
  await vi.advanceTimersByTimeAsync(2000);
  expect(sockets).toHaveLength(1);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("dispose clears the pending reconnect timer", async () => {
  vi.useFakeTimers();
  store.set(TOKEN_KEY, "t");
  vi.stubGlobal("fetch", reply(200, { email: "a@b.c" }));
  const dispose = connectEvents("t", () => {}, () => {});
  sockets[0].onclose?.();
  await vi.advanceTimersByTimeAsync(1000);
  expect(vi.getTimerCount()).toBe(1);
  dispose();
  expect(vi.getTimerCount()).toBe(0);
  await vi.advanceTimersByTimeAsync(2000);
  expect(sockets).toHaveLength(1);
});

test("requests carry X-Workspace-Id from localStorage", async () => {
  store.set(TOKEN_KEY, "t");
  store.set(WORKSPACE_KEY, "w1");
  const fetch = reply(200, []);
  vi.stubGlobal("fetch", fetch);
  await getAgents();
  expect((fetch.mock.calls[0][1]?.headers as Record<string, string>)["X-Workspace-Id"]).toBe("w1");
});

test("events url carries workspace", () => {
  store.set(WORKSPACE_KEY, "w 1");
  expect(eventsUrl({ protocol: "http:", host: "x.dev" }, "t")).toBe("ws://x.dev/ws?token=t&workspace=w%201");
});

test("403 shows permission message without logging out", async () => {
  store.set(TOKEN_KEY, "t");
  vi.stubGlobal("fetch", reply(403, { error: "Bạn không có quyền thực hiện thao tác này" }));
  await expect(createConnection({ name: "gh", token: "x" })).rejects.toThrow("Bạn không có quyền thực hiện thao tác này");
  expect(store.get(TOKEN_KEY)).toBe("t");
  expect(logouts).toBe(0);
});

test("closed socket after a 403 stops reconnecting and signals membership loss", async () => {
  vi.useFakeTimers();
  store.set(TOKEN_KEY, "t");
  let lost = 0;
  (window as unknown as EventTarget).addEventListener("vo:membership", () => lost++);
  vi.stubGlobal("fetch", reply(403, { error: "Người dùng chưa có workspace" }));
  connectEvents("t", () => {}, () => {});
  sockets[0].onclose?.();
  await vi.waitFor(() => expect(lost).toBe(1));
  await vi.advanceTimersByTimeAsync(2000);
  expect(sockets).toHaveLength(1);
});

test("plan decision and owner answer post the backend field names, and a 409 shows the backend text", async () => {
  const fetch = reply(200, {});
  vi.stubGlobal("fetch", fetch);
  await decidePlan("r1", "COMMENT", "thêm test");
  expect(fetch.mock.calls[0][0]).toBe("/api/requirements/r1/plan/decision");
  expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual({ decision: "COMMENT", text: "thêm test" });
  vi.stubGlobal("fetch", reply(409, { error: "Yêu cầu không chờ câu trả lời" }));
  await expect(answerRequirement("r1", "ok")).rejects.toThrow("Yêu cầu không chờ câu trả lời");
});

test("parts load from the requirement, person decision posts decision and agent, and 400/409 show the backend text", async () => {
  const fetch = reply(200, []);
  vi.stubGlobal("fetch", fetch);
  await getRequirementParts("r1");
  await decidePerson("r1", "SUBSTITUTE", "dev");
  await decidePerson("r1", "WAIT");
  expect(fetch.mock.calls.map(([url, init]) => [url, init?.method ?? "GET"])).toEqual([
    ["/api/requirements/r1/parts", "GET"], ["/api/requirements/r1/person/decision", "POST"], ["/api/requirements/r1/person/decision", "POST"],
  ]);
  expect(JSON.parse(fetch.mock.calls[1][1]?.body as string)).toEqual({ decision: "SUBSTITUTE", agent: "dev" });
  expect(JSON.parse(fetch.mock.calls[2][1]?.body as string)).toEqual({ decision: "WAIT" });
  vi.stubGlobal("fetch", reply(400, { error: "agent không thuộc nhóm" }));
  await expect(decidePerson("r1", "SUBSTITUTE", "ghost")).rejects.toThrow("agent không thuộc nhóm");
  vi.stubGlobal("fetch", reply(409, { error: "Yêu cầu không chờ quyết định về người thật" }));
  await expect(decidePerson("r1", "WITHOUT")).rejects.toThrow("Yêu cầu không chờ quyết định về người thật");
});

test("tracker alerts and digest hit the backend paths, and a 400 on the digest shows the backend text", async () => {
  const fetch = reply(200, { hour: 8, timeZone: "Asia/Tokyo" });
  vi.stubGlobal("fetch", fetch);
  await getRequirementAlerts("r1");
  expect(await getDigest("w1")).toEqual({ hour: 8, timeZone: "Asia/Tokyo" });
  await setDigest("w1", { hour: 8, timeZone: "Asia/Tokyo" });
  expect(fetch.mock.calls.map(([url, init]) => [url, init?.method ?? "GET"])).toEqual([
    ["/api/requirements/r1/alerts", "GET"], ["/api/workspaces/w1/digest", "GET"], ["/api/workspaces/w1/digest", "PUT"],
  ]);
  expect(JSON.parse(fetch.mock.calls[2][1]?.body as string)).toEqual({ hour: 8, timeZone: "Asia/Tokyo" });
  vi.stubGlobal("fetch", reply(400, { error: "timeZone: múi giờ không hợp lệ Mars/Base" }));
  await expect(setDigest("w1", { hour: 8, timeZone: "Mars/Base" })).rejects.toThrow("timeZone: múi giờ không hợp lệ Mars/Base");
});

test("link code 409 (workspace has no bot) says a Telegram connection is needed first", async () => {
  vi.stubGlobal("fetch", reply(409, { error: "Workspace chưa có bot Telegram" }));
  await expect(createTelegramLinkCode()).rejects.toThrow(NO_TELEGRAM_BOT);
});
