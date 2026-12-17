import { Canvas } from "@react-three/fiber";
import { type Dispatch, Suspense, type FormEvent, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  connectEvents, createConnection, createWorkspace, getAgents, getConnections, getEvents, getMe, getPendingApprovals, getPeopleStatus,
  getRequirementMeetings, getRequirements, getUsage, inviteToken, login, logout, setBudget, setWorkspace, TOKEN_KEY, WORKSPACE_KEY,
  type Connection, type Me,
} from "./api";
import { Consent } from "./Consent";
import { Invite } from "./Invite";
import { consentToken, microsoftLabel, withPeople, type PersonStatus } from "./people";
import { PersonBadge } from "./PersonBadge";
import { Members } from "./Members";
import { Requirements } from "./Requirements";
import { requirementLink } from "./requirementOwner";
import { TelegramLink } from "./TelegramLink";
import { Teams } from "./Teams";
import { Workflows } from "./Workflows";
import { affectsUsage, budgetBar, type UsageReport } from "./usage";
import { boxesFromLayout, type Box } from "./collision";
import { buildGrid, nearestFree, type Grid } from "./navgrid";
import { AgentPanel } from "./AgentPanel";
import { Builder } from "./Builder";
import { DigestSettings } from "./Digest";
import { TrackerAsk } from "./TrackerAsk";
import { clipLine, simMeeting, speechBubbles, tvLines, tvMeeting } from "./meeting";
import {
  assignSeats, liveMeetings, reduce, reduceMeetings, standFor, STATUS_LABEL, TRACKER, withApprovals, type Agent, type Approval, type LiveMeeting,
  type Meetings, type OfficeEvent, type State,
} from "./officeState";
import { finished } from "./requirementState";
import { boundsOf } from "./minimap";
import { Minimap } from "./MinimapView";
import { AgentAvatar, KitBoundary, KitItems, Office, Player, type Layout, type Positions, type WalkTo } from "./Scene";
import { KIT, type KitItem } from "./assets";
import { OtherUsers } from "./OtherUsers";
import { reducePresence, throttle10Hz, type PresenceFeed, type Pose } from "./presence";
import { Timeline } from "./TimelineView";
import { mergeFeed } from "./timeline";
import "./ui.css";

type Action =
  | { kind: "agents"; agents: Agent[] } | { kind: "approvals"; approvals: Approval[] } | { kind: "people"; people: PersonStatus[] }
  | { kind: "event"; e: OfficeEvent };

function office(s: State | null, a: Action): State | null {
  if (a.kind === "agents") // keep the log across reconnects
    return { agents: Object.fromEntries(a.agents.map((x) => [x.id, { log: [], pendingApproval: null, ...s?.agents[x.id], ...x }])) };
  if (a.kind === "approvals") return s && withApprovals(s, a.approvals);
  if (a.kind === "people") return s && withPeople(s, a.people);
  return s && reduce(s, a.e);
}

const meetingsOf = (m: Meetings, a: OfficeEvent | LiveMeeting[]) => (Array.isArray(a) ? liveMeetings(a) : reduceMeetings(m, a));

const loadApprovals = (dispatch: Dispatch<Action>) =>
  getPendingApprovals().then((approvals) => dispatch({ kind: "approvals", approvals }), () => {});
// Không có API "cuộc họp đang chạy": chỉ hỏi biên bản của yêu cầu đang ở bước họp, để vào giữa cuộc họp vẫn thấy người ngồi đúng chỗ.
const loadMeetings = (dispatch: Dispatch<LiveMeeting[]>) =>
  getRequirements()
    .then((list) => Promise.all(list.filter((r) => !finished(r) && r.steps[r.stepIndex]?.type === "meeting").map((r) => getRequirementMeetings(r.id))))
    .then((all) => dispatch(all.flat().filter((m) => m.status === "running" || m.status === "closing")), () => {});
const loadPeople = (dispatch: Dispatch<Action>) =>
  getPeopleStatus().then((people) => dispatch({ kind: "people", people }), () => {});

// plain fetch, not getJSON: the kit must not receive the session token (it is served from the API host, CORS without credentials)
async function kitJSON<T>(file: string): Promise<T> {
  const r = await fetch(`${KIT}/${file}`);
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  return r.json();
}

type Kit = { layout: Layout; items: Record<string, KitItem>; boxes: Box[]; grid: Grid; room: Box; spawn: [number, number] };

async function loadKit(): Promise<Kit> {
  const [layout, manifest] = await Promise.all([
    kitJSON<Layout>("layout.json"),
    kitJSON<{ items: (KitItem & { id: string; size_m: { x: number; y: number; z: number } })[] }>("manifest.json"),
  ]);
  const room = boundsOf(Object.values(layout.zones));
  const r = layout.zones.reception;
  const items = Object.fromEntries(manifest.items.map((i) => [i.id, i]));
  return {
    layout, items, boxes: boxesFromLayout(layout, manifest.items), grid: buildGrid(layout, items),
    room, spawn: [(r.x[0] + r.x[1]) / 2, (r.z[0] + r.z[1]) / 2] };
}

export function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  useEffect(() => {
    const out = () => setToken(null);
    window.addEventListener("vo:logout", out);
    return () => window.removeEventListener("vo:logout", out);
  }, []);
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const change = () => setHash(location.hash);
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const consent = consentToken(hash);
  if (consent) return <Consent token={consent.token} result={consent.result} />;
  const invite = inviteToken(hash);
  if (invite) return <Invite token={invite} onDone={() => { location.hash = ""; setToken(localStorage.getItem(TOKEN_KEY)); }} />;
  return token ? <OfficeView token={token} /> : <Login onLogin={() => setToken(localStorage.getItem(TOKEN_KEY))} />;
}

const switchTo = (id: string | null) => { setWorkspace(id); location.reload(); };

function NewWorkspace() {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      switchTo((await createWorkspace(name.trim())).id);
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <input placeholder="Tên workspace mới" aria-label="Tên workspace mới" value={name} onChange={(e) => setName(e.target.value)} required />
      <button className="send">Tạo workspace</button>
      {error && <div className="error" role="alert">{error}</div>}
    </form>
  );
}

function OfficeView({ token }: { token: string }) {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const load = () => getMe().catch((e) => {
      if (!localStorage.getItem(WORKSPACE_KEY)) throw e;
      setWorkspace(null);
      return getMe();
    }).then(setMe, (e) => { setMe(null); setError(e.message); });
    load();
    window.addEventListener("vo:membership", load);
    return () => window.removeEventListener("vo:membership", load);
  }, [token]);
  if (me) return <OfficeScene key={me.workspace.id} token={token} me={me} />;
  if (!error) return <div className="app" />;
  return (
    <div className="app">
      <div className="hud login">
        <div className="title">Chưa có workspace</div>
        <div className="error" role="alert">{error}</div>
        <NewWorkspace />
        <button className="send" onClick={() => { logout(); window.dispatchEvent(new Event("vo:logout")); }}>Đăng xuất</button>
      </div>
    </div>
  );
}

function Login({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      await login(email, password);
      onLogin();
    } catch (err) {
      setError((err as Error).message);
      setSending(false);
    }
  };

  return (
    <div className="app">
      <form className="hud login" onSubmit={submit}>
        <div className="title">Virtual Office</div>
        <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Mật khẩu" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <div className="error">{error}</div>}
        <button className="send" disabled={sending}>Đăng nhập</button>
      </form>
    </div>
  );
}

function OfficeScene({ token, me }: { token: string; me: Me }) {
  const owner = me.workspace.role === "owner";
  const [kit, setKit] = useState<Kit | null>(null);
  const [kitError, setKitError] = useState("");
  const [state, dispatch] = useReducer(office, null);
  const [meetings, dispatchMeeting] = useReducer(meetingsOf, {});
  const stateRef = useRef(state);
  stateRef.current = state;
  const presence = useRef<PresenceFeed>({ users: {}, notify: null });
  const rotY = useRef(0);
  const sendRef = useRef<(m: object) => void>(() => {});
  const sendPose = useMemo(() => throttle10Hz((p: Pose) => sendRef.current({ type: "PRESENCE", ...p })), []);
  const onMove = useMemo(() => (p: Pose) => { rotY.current = p.rotY; sendPose(p); }, [sendPose]);
  const [online, setOnline] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  // Mở bằng link #/requirements/<id> thì vào thẳng trang yêu cầu ngay lần render đầu: dựng văn phòng 3D rồi gỡ ngay
  // làm React báo "synchronously unmount a root" / removeChild (VIRT-84).
  const [view, setView] = useState<"office" | "builder" | "members" | "teams" | "requirements" | "workflows">(
    () => (requirementLink(location.hash) ? "requirements" : "office"));
  const [requirementTick, setRequirementTick] = useState(0);
  const [linkedRequirement, setLinkedRequirement] = useState<string | null>(() => requirementLink(location.hash));
  // Link "Xem đầy đủ" trong tin plan Telegram (#/requirements/<id>): mở thẳng yêu cầu đó, rồi xoá hash để đóng/mở lại trang không nhảy về nó.
  useEffect(() => {
    const open = () => {
      const id = requirementLink(location.hash);
      if (!id) return;
      history.replaceState(null, "", location.pathname + location.search);
      setLinkedRequirement(id);
      setView("requirements");
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  const [editing, setEditing] = useState<string | null>(null);
  const [feed, setFeed] = useState<OfficeEvent[]>([]);
  const [usage, setUsage] = useState<UsageReport | null>(null);
  const loadUsage = () => getUsage().then(setUsage, () => {});
  const positions = useRef<Positions>({});
  const walkRef = useRef<WalkTo | null>(null);
  const openBuilder = (slug: string | null) => { setEditing(slug); setView("builder"); };

  useEffect(() => { loadKit().then(setKit, (e) => setKitError(String(e))); }, []);
  useEffect(() => {
    const events = connectEvents(
      token,
      (e) => {
        const users = reducePresence(presence.current.users, e);
        if (users !== presence.current.users) {
          presence.current.users = users;
          presence.current.notify?.();
        }
        if (e.type === "USER_PRESENCE" || e.type === "USER_LEFT") return;
        if (affectsUsage(e.type)) loadUsage();
        if (e.type.startsWith("REQUIREMENT_") || e.type.startsWith("PLAN_") || e.type.startsWith("PART_") || e.type.startsWith("MEETING_")
          || e.type === "TRACKER_ALERT" || e.type === "REPORT_SENT") setRequirementTick((t) => t + 1);
        dispatch({ kind: "event", e });
        dispatchMeeting(e);
        setFeed((f) => mergeFeed(f, [e]));
      },
      (open) => {
        setOnline(open);
        const me = positions.current.player;
        if (open && me) sendRef.current({ type: "PRESENCE", x: me[0], z: me[1], rotY: rotY.current });
        if (open) loadUsage();
        if (open) getEvents(50).then((events) => setFeed((f) => mergeFeed(f, events)), () => {});
        if (open) loadMeetings(dispatchMeeting);
        if (open) getAgents().then((agents) => { dispatch({ kind: "agents", agents }); loadApprovals(dispatch); loadPeople(dispatch); }, () => {});
      },
    );
    sendRef.current = events.send;
    return events;
  }, [token]);

  const agents = state ? Object.values(state.agents) : [];
  const current = selected && state ? state.agents[selected] : null;
  const seatOf = kit ? assignSeats(agents, kit.layout.seats, meetings) : {};
  // Agent không có ghế (Tracker, hoặc hết chỗ) đứng thành hàng ở lễ tân thay vì chồng lên chỗ người chơi xuất hiện.
  const standOf: Record<string, [number, number]> = {};
  if (kit)
    for (const a of [...agents].sort((x, y) => x.id.localeCompare(y.id)))
      if (!seatOf[a.id]) standOf[a.id] = standFor(Object.keys(standOf).length, kit.layout.zones.reception);
  const meetingNow = tvMeeting(meetings);
  const bubbles = speechBubbles(meetings);
  const openMinutes = (requirementId: string | null) => { setLinkedRequirement(requirementId); setView("requirements"); };
  // Owner vào phòng họp bằng chính đường đi bộ + PRESENCE như bấm minimap; ghế là khối va chạm nên đứng ở ô trống sát ghế.
  const joinMeeting = () => {
    if (!kit) return;
    const used = new Set(Object.values(seatOf).map((s) => s?.id));
    const seat = kit.layout.seats.find((s) => s.zone === "meeting_room" && !used.has(s.id));
    const z = kit.layout.zones.meeting_room;
    const to: [number, number] = seat ? [seat.position[0], seat.position[2]] : [(z.x[0] + z.x[1]) / 2, (z.z[0] + z.z[1]) / 2];
    walkRef.current?.(nearestFree(kit.grid, to));
  };

  // Chỉ khi dev: đo fps lúc họp đông người, ?simMeeting=8 hoặc gõ simMeeting(8) trong console (hàm trả về dùng để dừng).
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const run = (n = 8) => simMeeting(Object.keys(stateRef.current?.agents ?? {}), n, (e) => { dispatch({ kind: "event", e }); dispatchMeeting(e); });
    Object.assign(window, { simMeeting: run });
    const n = Number(new URLSearchParams(location.search).get("simMeeting"));
    if (!(n > 0 && state && kit)) return;
    // chờ ảnh chụp cuộc họp từ REST lúc mở WebSocket về trước, không thì nó thay mất cuộc họp giả
    let stop = () => {};
    const t = setTimeout(() => { stop = run(n); }, 2000);
    return () => { clearTimeout(t); stop(); };
  }, [!!state, !!kit]);

  if (view === "builder")
    return (
      <div className="app">
        <Builder key={editing ?? ""} slug={editing} agents={agents} seats={kit?.layout.seats ?? []} onClose={() => setView("office")} />
      </div>
    );

  if (view === "members")
    return (
      <div className="app">
        <Members onClose={() => setView("office")} />
      </div>
    );

  if (view === "teams")
    return (
      <div className="app">
        <Teams agents={agents} owner={owner} onClose={() => setView("office")} />
      </div>
    );

  // Quy trình chỉ owner (backend trả 403 cho member): member không có nút, nên cũng không tới được view này.
  if (view === "workflows" && owner)
    return (
      <div className="app">
        <Workflows onClose={() => setView("office")} />
      </div>
    );

  if (view === "requirements")
    return (
      <div className="app">
        <Requirements key={linkedRequirement ?? ""} tick={requirementTick} owner={owner} agents={agents} openFirst={linkedRequirement}
          onClose={() => { setLinkedRequirement(null); setView("office"); }} />
      </div>
    );

  return (
    <div className="app">
      <Canvas camera={{ fov: 55, near: 0.05, far: 80 }} dpr={[1, 2]}>
        <KitBoundary>
          <Suspense fallback={null}>
            {kit && (
              <KitItems.Provider value={kit.items}>
                <Office layout={kit.layout} room={kit.room}
                  tv={meetingNow ? tvLines(meetingNow, (slug) => state?.agents[slug]?.name ?? slug) : null} />
                <Player boxes={kit.boxes} grid={kit.grid} spawn={kit.spawn} positions={positions} walkRef={walkRef} onMove={onMove} />
                <OtherUsers feed={presence} />
                {agents.map((a) => (
                  <AgentAvatar key={a.id} agent={a} seat={seatOf[a.id]} stand={standOf[a.id] ?? kit.spawn} grid={kit.grid}
                    selected={a.id === selected} onSelect={setSelected} positions={positions} say={bubbles[a.id]} />
                ))}
              </KitItems.Provider>
            )}
          </Suspense>
        </KitBoundary>
      </Canvas>

      <div className="hud top-left">
        <div className="title">Virtual Office <span className={`dot ${online ? "online" : "offline"}`} /></div>
        <select aria-label="Workspace" value={me.workspace.id} onChange={(e) => switchTo(e.target.value)}>
          {me.workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <NewWorkspace />
        {kitError && <div className="error">Không tải được kit 3D: {kitError}</div>}
        {!online && <div className="muted">Chưa kết nối backend…</div>}
        {agents.map((a) => (
          <button key={a.id} className={`agent-row ${a.id === selected ? "selected" : ""}`} onClick={() => setSelected(a.id)}>
            <span className={`dot ${a.status}`} /> {a.name} <span className="muted">· {STATUS_LABEL[a.status]}</span>
            {a.person && <> · <PersonBadge person={a.person} /></>}
          </button>
        ))}
        {owner && <button className="send" onClick={() => openBuilder(null)}>+ Agent mới</button>}
        {owner && <button className="send" onClick={() => setView("members")}>Thành viên</button>}
        <button className="send" onClick={() => setView("teams")}>Nhóm</button>
        <button className="send" onClick={() => openMinutes(null)}>Yêu cầu</button>
        {meetingNow && (
          <div className="meeting-now">
            <div className="section">Đang họp</div>
            <div className="muted">{clipLine(meetingNow.agenda, 80)}</div>
            {owner && <button className="send" onClick={joinMeeting}>Tham gia</button>}
            <button className="edit" onClick={() => openMinutes(meetingNow.requirementId)}>Xem biên bản</button>
          </div>
        )}
        {owner && <button className="send" onClick={() => setView("workflows")}>Quy trình</button>}
        {state?.agents[TRACKER] && <TrackerAsk onAsked={() => setSelected(TRACKER)} />}
        {usage && <Costs usage={usage} workspaceId={me.workspace.id} owner={owner} onSaved={loadUsage} />}
        {owner && <DigestSettings workspaceId={me.workspace.id} />}
        {owner && <Connections />}
        {owner && <TelegramLink />}
        <div className="muted hint">WASD: đi · chuột: xoay · cuộn: zoom · click agent: giao việc</div>
      </div>

      {usage && budgetBar(usage).exceeded && (
        <div className="hud banner" role="alert">
          Đã vượt hạn mức chi phí tháng này ({usage.totalUsd.toFixed(2)} / {usage.budgetUsd.toFixed(2)} USD). Task dùng model Anthropic sẽ chờ tới khi tăng hạn mức.
        </div>
      )}

      <Timeline feed={feed} names={Object.fromEntries(agents.map((a) => [a.id, a.name]))} onSelect={setSelected} />
      {kit && <Minimap layout={kit.layout} bounds={kit.room} positions={positions} selected={selected} shifted={!!current}
        onGo={(p) => walkRef.current?.(p)} />}

      {current && <AgentPanel key={current.id} agent={current} online={online} onClose={() => setSelected(null)}
        onRefresh={() => loadApprovals(dispatch)} onEdit={owner ? () => openBuilder(current.id) : undefined} />}
    </div>
  );
}

function Costs({ usage, workspaceId, owner, onSaved }: { usage: UsageReport; workspaceId: string; owner: boolean; onSaved: () => void }) {
  const [budget, setBudgetText] = useState(String(usage.budgetUsd));
  const [error, setError] = useState("");
  const { percent, exceeded } = budgetBar(usage);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await setBudget(workspaceId, Number(budget));
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <form className="connections" onSubmit={submit}>
      <div className="section">Chi phí</div>
      <div>{usage.totalUsd.toFixed(2)} / {usage.budgetUsd.toFixed(2)} USD tháng này</div>
      <progress className={exceeded ? "over" : ""} max={100} value={percent} aria-label="Chi phí so với hạn mức" />
      {owner && (
        <>
          <input type="number" min={0} step={0.01} aria-label="Hạn mức USD mỗi tháng" value={budget}
            onChange={(e) => setBudgetText(e.target.value)} required />
          {error && <div className="error">{error}</div>}
          <button className="send">Lưu hạn mức</button>
        </>
      )}
    </form>
  );
}

type Kind = "github" | "anthropic" | "microsoft" | "microsoft-fake";
const SUBMIT: Record<Kind, string> = {
  github: "Thêm kết nối GitHub", anthropic: "Thêm API key Anthropic", microsoft: "Thêm kết nối Microsoft 365", "microsoft-fake": "Thêm Microsoft giả",
};
const SECRET: Record<Exclude<Kind, "microsoft-fake">, [placeholder: string, label: string]> = {
  github: ["GitHub token (PAT)", "Mã truy cập GitHub (PAT)"],
  anthropic: ["API key Anthropic", "API key Anthropic"],
  microsoft: ["Client secret", "Client secret của ứng dụng Microsoft"],
};

function Connections() {
  const [list, setList] = useState<Connection[]>([]);
  const [kind, setKind] = useState<Kind>("github");
  const [name, setName] = useState("");
  const [pat, setPat] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [clientId, setClientId] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const reload = () => getConnections().then(setList, () => {});
  useEffect(() => { reload(); }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      await createConnection(
        kind === "microsoft-fake" ? { kind: "microsoft", name: name.trim(), token: "-", fake: true }
        : kind === "microsoft" ? { kind, name: name.trim(), token: pat.trim(), tenantId: tenantId.trim(), clientId: clientId.trim() }
        : { kind, name: name.trim(), token: pat.trim() },
      );
      setName("");
      setPat("");
      setTenantId("");
      setClientId("");
      reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="connections" onSubmit={submit}>
      <div className="section">Kết nối</div>
      {list.length === 0 && <div className="muted">Chưa có kết nối nào.</div>}
      {list.map((c) => (
        <div key={c.id}>{c.name} <span className="muted">· {
          c.kind === "anthropic" ? "Anthropic" : c.kind === "microsoft" ? microsoftLabel(c.meta) : `${c.meta.login} · ${c.toolCount} tool`
        }</span></div>
      ))}
      <select aria-label="Loại kết nối" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
        <option value="github">GitHub</option>
        <option value="anthropic">Anthropic</option>
        <option value="microsoft">Microsoft 365</option>
        {import.meta.env.DEV && <option value="microsoft-fake">Microsoft giả (demo)</option>}
      </select>
      <input placeholder="Tên kết nối" aria-label="Tên kết nối" value={name} onChange={(e) => setName(e.target.value)} required />
      {kind === "microsoft" && (
        <>
          <input placeholder="Tenant ID" aria-label="Tenant ID Microsoft" autoComplete="off" value={tenantId}
            onChange={(e) => setTenantId(e.target.value)} required />
          <input placeholder="Client ID" aria-label="Client ID ứng dụng Microsoft" autoComplete="off" value={clientId}
            onChange={(e) => setClientId(e.target.value)} required />
        </>
      )}
      {kind !== "microsoft-fake" && (
        <input type="password" placeholder={SECRET[kind][0]} aria-label={SECRET[kind][1]} autoComplete="off" value={pat}
          onChange={(e) => setPat(e.target.value)} required />
      )}
      {error && <div className="error">{error}</div>}
      <button className="send" disabled={sending}>{SUBMIT[kind]}</button>
    </form>
  );
}
