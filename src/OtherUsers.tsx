import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { Group } from "three";
import { interpolate, PRESENCE_MS, type Pose, type PresenceFeed, type PresenceUser } from "./presence";
import { SPEED, useAvatar } from "./Scene";

function OtherUser({ user }: { user: PresenceUser }) {
  const g = useRef<Group>(null!);
  const leg = useRef({ from: { x: user.x, z: user.z, rotY: user.rotY } as Pose, to: user as Pose, at: performance.now() });
  const walking = useRef(false);
  const avatar = useAvatar(() => (walking.current ? "Walk" : "Idle"), { avatar: "human", avatarColor: user.avatarColor }, SPEED);
  useEffect(() => {
    const now = performance.now(), l = leg.current;
    leg.current = { from: interpolate(l.from, l.to, (now - l.at) / PRESENCE_MS), to: user, at: now };
  }, [user]);
  useFrame(() => {
    const l = leg.current, t = (performance.now() - l.at) / PRESENCE_MS, p = interpolate(l.from, l.to, t);
    // still on the way to the last pose sent, or the next one is due: no update for a while = stopped
    walking.current = t < 2 && Math.hypot(l.to.x - l.from.x, l.to.z - l.from.z) > 0.01;
    g.current.position.set(p.x, 0, p.z);
    g.current.rotation.y = p.rotY;
  });
  return (
    <group ref={g} position={[user.x, 0, user.z]}>
      <primitive object={avatar} />
      <Html position={[0, 2.05, 0]} center distanceFactor={5} className="tag">{user.displayName}</Html>
    </group>
  );
}

export function OtherUsers({ feed }: { feed: MutableRefObject<PresenceFeed> }) {
  const [users, setUsers] = useState(feed.current.users);
  useEffect(() => {
    feed.current.notify = () => setUsers(feed.current.users);
    setUsers(feed.current.users);
    return () => { feed.current.notify = null; };
  }, [feed]);
  return <>{Object.values(users).map((u) => <OtherUser key={u.userId} user={u} />)}</>;
}
