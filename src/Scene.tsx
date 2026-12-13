// The 3D office: Blender kit props, the walking player and the agent avatars.
import { Environment, Html, OrbitControls, useAnimations, useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Component, createContext, useContext, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { CanvasTexture, Group, Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace, Vector3, type Material } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { SkeletonUtils } from "three-stdlib";
import { assetUrl, KIT, type KitItem } from "./assets";
import { avatarId, fadeAvatar, tintShirt } from "./avatar";
import { move, type Box } from "./collision";
import { ZONE_LABEL } from "./minimap";
import { findPath, nearestFree, type Grid } from "./navgrid";
import { STATUS_LABEL, type AgentView, type Seat } from "./officeState";
import { personBadge } from "./people";
import { PersonBadge } from "./PersonBadge";

export type Layout = {
  shell: string;
  zones: Record<string, { x: number[]; z: number[] }>;
  walls: { x: number[]; z: number[] }[];
  seats: Seat[];
  instances: { prop: string; position: number[]; rotationY: number }[];
};

export type Positions = Record<string, [number, number]>;
export type WalkTo = (p: [number, number]) => void;

export const KitItems = createContext<Record<string, KitItem>>({});
function useKitGLTF(id: string) {
  const item = useContext(KitItems)[id] ?? { glb: `items/${id}/${id}.glb` };
  return useGLTF(assetUrl(item));
}

// một GLB tải lỗi thì bỏ cảnh 3D, HUD vẫn dùng được (không trắng trang)
export class KitBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Preload({ id }: { id: string }) {
  useKitGLTF(id);
  return null;
}

export const SPEED = 2.2; // m/s
const RADIUS = 0.25;
const WALK_SPEED = 1.2; // also the speed the kit's Walk clip is built for (blender/build_office.py)
const BUBBLE_MS = 6000;
type Pt = [number, number];
const UP = new Vector3(0, 1, 0);

function Prop({ id, position, rotationY }: { id: string; position: number[]; rotationY: number }) {
  const { scene } = useKitGLTF(id); // drei decodes the kit's Draco meshes
  const copy = useMemo(() => scene.clone(), [scene]);
  return <primitive object={copy} position={position} rotation-y={rotationY} />;
}

const CEILING = ["Ceiling", "CofferTop", "AcousticPanel", "Reveal", "LedLine", "Spot", "Downlight", "Soffit", "Diffuser"];
const CEILING_Y = 3.0;

/** The room shell with a cutaway: a wall (or the ceiling) between the camera and the room is hidden. */
function Shell({ id, room }: { id: string; room: Box }) {
  const { scene } = useKitGLTF(id);
  const parts = useMemo(() => {
    const named = (test: (n: string) => boolean) => {
      const found: Object3D[] = [];
      scene.traverse((o) => { if (o !== scene && test(o.name)) found.push(o); });
      return found;
    };
    return {
      ceiling: named((n) => CEILING.some((c) => n.startsWith(c))),
      front: named((n) => n.startsWith("FrontWall")),
      back: named((n) => n.startsWith("BackWall")),
      right: named((n) => n.startsWith("RightWall")),
    };
  }, [scene]);
  useFrame(({ camera: { position: p } }) => {
    const show = (objs: Object3D[], visible: boolean) => objs.forEach((o) => { o.visible = visible; });
    show(parts.ceiling, p.y < CEILING_Y);
    show(parts.front, p.z < room.z[1]);
    show(parts.back, p.z > room.z[0]);
    show(parts.right, p.x < room.x[1]);
  });
  return <primitive object={scene} />;
}

const TV_W = 1024, TV_H = 584; // cùng tỉ lệ màn 1.42 × 0.81 m

function drawTv(canvas: HTMLCanvasElement, lines: string[]) {
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#101826";
  c.fillRect(0, 0, TV_W, TV_H);
  c.textBaseline = "top";
  lines.forEach((text, i) => {
    c.font = i === 0 ? "600 44px system-ui, sans-serif" : "34px system-ui, sans-serif";
    c.fillStyle = i === 0 ? "#f2b544" : i === 1 ? "#5ccf86" : "#f1efe9";
    c.fillText(text, 40, i < 2 ? 40 + i * 70 : 220 + (i - 2) * 80, TV_W - 80); // maxWidth: chữ rộng hơn thì co lại, không tràn
  });
}

/** TV phòng họp: đang họp thì vẽ chương trình và lời cuối lên màn SM_TV_Screen, không họp thì để vật liệu gốc (màn tắt). */
function Tv({ position, rotationY, lines }: { position: number[]; rotationY: number; lines: string[] | null }) {
  const { scene } = useKitGLTF("SM_TV");
  const copy = useMemo(() => scene.clone(), [scene]);
  const live = useMemo(() => {
    let screen: Mesh | undefined;
    copy.traverse((o) => {
      if (!screen && o instanceof Mesh && (o.name === "SM_TV_Screen" || (o.material as Material).name === "SM_TV_Screen")) screen = o;
    });
    if (!screen) return null; // kit cũ chưa tách màn thành node riêng
    const canvas = Object.assign(document.createElement("canvas"), { width: TV_W, height: TV_H });
    const map = new CanvasTexture(canvas);
    map.flipY = false; // UV của kit theo quy ước glTF, flipY mặc định sẽ lật ngược chữ
    map.colorSpace = SRGBColorSpace;
    // clone: vật liệu gốc dùng chung với GLB trong cache và còn dùng lại làm màn tắt
    const on = (screen.material as MeshStandardMaterial).clone();
    Object.assign(on, { map, emissiveMap: map, emissiveIntensity: 0.9 });
    on.color.set("#ffffff");
    on.emissive.set("#ffffff");
    return { screen, canvas, map, on, off: screen.material };
  }, [copy]);
  useEffect(() => () => { live?.map.dispose(); live?.on.dispose(); }, [live]);
  const text = lines?.join("\n") ?? null;
  useEffect(() => {
    if (!live) return;
    if (text === null) { live.screen.material = live.off; return; }
    drawTv(live.canvas, text.split("\n"));
    live.map.needsUpdate = true;
    live.screen.material = live.on;
  }, [live, text]);
  return <primitive object={copy} position={position} rotation-y={rotationY} />;
}

export function Office({ layout, room, tv = null }: { layout: Layout; room: Box; tv?: string[] | null }) {
  return (
    <>
      <Shell id={layout.shell} room={room} />
      <Preload id="CH_Robot" />
      {Object.entries(layout.zones).map(([k, z]) => (
        <Html key={k} position={[(z.x[0] + z.x[1]) / 2, 0.05, (z.z[0] + z.z[1]) / 2]} center distanceFactor={9} className="zone-label">
          {ZONE_LABEL[k] ?? k}
        </Html>
      ))}
      {layout.instances.map((e, i) => e.prop === "SM_TV"
        ? <Tv key={i} position={e.position} rotationY={e.rotationY} lines={tv} />
        : <Prop key={i} id={e.prop} position={e.position} rotationY={e.rotationY} />)}
      {/* cùng file với preset "apartment" của drei, tự host trong kit: CSP không mở raw.githubusercontent.com */}
      <Environment files={`${KIT}/env/lebombo_1k.hdr`} environmentIntensity={0.6} />
      <hemisphereLight args={["#fff6ea", "#8a8580", 0.6]} />
      <directionalLight position={[-12, 8, -3]} intensity={1.6} color="#ffe9cc" />
    </>
  );
}

/** A skinned clone of CH_Agent or CH_Robot playing one clip at a time (plain clone() breaks the bones). */
export function useAvatar(clipFor: () => string, look: { avatar: "human" | "robot"; avatarColor?: string } = { avatar: "human" },
  speed = WALK_SPEED) {
  const { scene, animations } = useKitGLTF(avatarId(look));
  const { avatarColor } = look;
  const avatar = useMemo(() => {
    const a = SkeletonUtils.clone(scene);
    if (avatarColor) tintShirt(a, avatarColor);
    return a;
  }, [scene, avatarColor]);
  const { actions } = useAnimations(animations, avatar);
  const playing = useRef({ clip: "", root: avatar });
  useFrame(() => {
    const wanted = clipFor(), clip = actions[wanted] ? wanted : "Idle", was = playing.current;
    // a new clone (hot reload, robot toggle) needs its clip started again, or it stands in a T-pose
    if ((clip === was.clip && was.root === avatar) || !actions[clip]) return;
    if (was.root === avatar) actions[was.clip]?.fadeOut(0.3);
    // Walk is played faster for faster walkers, so the planted foot keeps up with the floor
    actions[clip]!.reset().setEffectiveTimeScale(clip === "Walk" ? speed / WALK_SPEED : 1).fadeIn(0.3).play();
    playing.current = { clip, root: avatar };
  });
  return avatar;
}

function useKeys() {
  const keys = useRef(new Set<string>());
  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const down = (e: KeyboardEvent) => { if (!typing(e)) keys.current.add(e.code); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const clear = () => keys.current.clear();
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    addEventListener("blur", clear);
    return () => { removeEventListener("keydown", down); removeEventListener("keyup", up); removeEventListener("blur", clear); };
  }, []);
  return keys;
}

/** Third-person player: WASD relative to the camera, mouse orbits, wheel zooms (walls in the way are cut away). */
export function Player({ boxes, grid, spawn, positions, walkRef, onMove }: {
  boxes: Box[]; grid: Grid; spawn: [number, number]; positions: MutableRefObject<Positions>; walkRef: MutableRefObject<WalkTo | null>;
  onMove?: (pose: { x: number; z: number; rotY: number }) => void;
}) {
  const body = useRef<Group>(null!);
  const controls = useRef<OrbitControlsImpl>(null!);
  const keys = useKeys();
  const { camera } = useThree();
  const moving = useRef(false);
  const goal = useRef<Pt[]>([]);
  useEffect(() => {
    walkRef.current = (p) => {
      const from: Pt = [body.current.position.x, body.current.position.z];
      goal.current = findPath(grid, from, p, [from])?.slice(1) ?? [p];
    };
    return () => { walkRef.current = null; };
  }, [walkRef, grid]);
  const avatar = useAvatar(() => (moving.current ? "Walk" : "Idle"), undefined, SPEED);
  const fwd = useMemo(() => new Vector3(), []), right = useMemo(() => new Vector3(), []), v = useMemo(() => new Vector3(), []);

  useEffect(() => {
    camera.position.set(spawn[0] + 0.5, 2.3, spawn[1] + 3);
    controls.current.target.set(spawn[0], 1.2, spawn[1]);
    positions.current.player = spawn;
    onMove?.({ x: spawn[0], z: spawn[1], rotY: 0 });
  }, [camera, spawn]);

  useFrame((_, dt) => {
    const k = keys.current, g = body.current;
    camera.getWorldDirection(fwd).setY(0).normalize();
    right.crossVectors(fwd, UP);
    v.set(0, 0, 0);
    if (k.has("KeyW") || k.has("ArrowUp")) v.add(fwd);
    if (k.has("KeyS") || k.has("ArrowDown")) v.sub(fwd);
    if (k.has("KeyD") || k.has("ArrowRight")) v.add(right);
    if (k.has("KeyA") || k.has("ArrowLeft")) v.sub(right);
    positions.current.player = [g.position.x, g.position.z];
    if (v.lengthSq() > 0) goal.current = [];
    else if (goal.current.length) {
      const dx = goal.current[0][0] - g.position.x, dz = goal.current[0][1] - g.position.z;
      if (Math.hypot(dx, dz) < 0.15) goal.current.shift();
      else v.set(dx, 0, dz);
    }
    moving.current = v.lengthSq() > 0;
    if (!moving.current) return;
    v.normalize().multiplyScalar(SPEED * Math.min(dt, 0.1));
    const [x, z] = move([g.position.x, g.position.z], [v.x, v.z], RADIUS, boxes);
    if (goal.current.length && Math.hypot(x - g.position.x, z - g.position.z) < 1e-4) goal.current = [];
    camera.position.x += x - g.position.x;
    camera.position.z += z - g.position.z;
    g.position.set(x, 0, z);
    g.rotation.y = Math.atan2(v.x, v.z); // the avatar's front is +Z
    controls.current.target.set(x, 1.2, z);
    onMove?.({ x, z, rotY: g.rotation.y });
  });

  return (
    <>
      <group ref={body} position={[spawn[0], 0, spawn[1]]}>
        <primitive object={avatar} />
        <Html position={[0, 2.05, 0]} center distanceFactor={5} className="tag">Bạn</Html>
      </group>
      <OrbitControls ref={controls} makeDefault enablePan={false} minDistance={1.5} maxDistance={9}
        minPolarAngle={0.15} maxPolarAngle={1.5} />
    </>
  );
}

/** An agent: walks a path around the furniture to its desk when working (stands there while waiting for approval) and to the lounge when idle; click to select. */
export function AgentAvatar({ agent, seat, stand, grid, selected, onSelect, positions, say }: {
  agent: AgentView; seat: Seat | undefined; stand: Pt; grid: Grid; selected: boolean; onSelect: (id: string) => void;
  positions: MutableRefObject<Positions>; say?: { key: string; text: string };
}) {
  const [bubble, setBubble] = useState<string | null>(null);
  useEffect(() => {
    setBubble(say?.text ?? null);
    if (!say) return;
    const t = setTimeout(() => setBubble(null), BUBBLE_MS);
    return () => clearTimeout(t);
  }, [say?.key]);
  const g = useRef<Group>(null!);
  const spot = seat ?? { position: [stand[0], 0, stand[1]], rotationY: 0 };
  const arrived = useRef(false), walking = useRef(false);
  const route = useRef<{ to: Pt; pts: Pt[] }>({ to: [spot.position[0], spot.position[2]], pts: [] });
  const avatar = useAvatar(
    () => (walking.current ? "Walk" : !arrived.current || !seat || agent.status === "waiting" ? "Idle" : agent.status === "working" ? "Sit_Typing" : "Sit_Idle"),
    agent,
  );
  const start = useRef(spot.position); // first frame: appear seated, no walk
  const dim = !!agent.person && personBadge(agent.person.availability, null, new Date()).dim;

  useEffect(() => () => { delete positions.current[agent.id]; }, [positions, agent.id]);
  useEffect(() => fadeAvatar(avatar, dim), [avatar, dim]);

  useFrame((_, dt) => {
    const p = g.current.position, [tx, , tz] = spot.position, r = route.current;
    positions.current[agent.id] = [p.x, p.z];
    if (r.to[0] !== tx || r.to[1] !== tz) {
      const from: Pt = [p.x, p.z], to: Pt = [tx, tz];
      let pts = findPath(grid, from, to, [from, to]);
      if (!pts) {
        console.warn(`agent ${agent.id}: no path to (${tx.toFixed(2)}, ${tz.toFixed(2)}), standing at the nearest free spot`);
        pts = findPath(grid, from, nearestFree(grid, to), [from]) ?? [from];
      }
      route.current = { to, pts: pts.slice(1) };
    }
    const next = route.current.pts[0];
    walking.current = !!next;
    if (next) {
      const d = Math.hypot(next[0] - p.x, next[1] - p.z), step = WALK_SPEED * Math.min(dt, 0.1);
      g.current.rotation.y = Math.atan2(next[0] - p.x, next[1] - p.z);
      if (d <= step) { p.x = next[0]; p.z = next[1]; route.current.pts.shift(); }
      else { p.x += ((next[0] - p.x) * step) / d; p.z += ((next[1] - p.z) * step) / d; }
    }
    arrived.current = !route.current.pts.length && Math.hypot(tx - p.x, tz - p.z) < 0.02;
    if (arrived.current) {
      p.set(tx, spot.position[1], tz);
      g.current.rotation.y = spot.rotationY;
    }
  });

  return (
    <group ref={g} position={start.current as [number, number, number]} rotation-y={spot.rotationY}
      onClick={(e) => { e.stopPropagation(); onSelect(agent.id); }}>
      <primitive object={avatar} />
      <Html position={[0, 2.05, 0]} center distanceFactor={5} className={`tag ${selected ? "selected" : ""}`}>
        <span className={`dot ${agent.status}`} role="img" aria-label={STATUS_LABEL[agent.status]} /> {agent.name}
        {agent.person && <> · <PersonBadge person={agent.person} /></>}
      </Html>
      {bubble && <Html position={[0, 2.45, 0]} center distanceFactor={5} className="bubble">{bubble}</Html>}
    </group>
  );
}
