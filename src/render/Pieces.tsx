import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
  Vector3,
} from "three";
import { BOARD, cityPoint, type NodeId } from "../data/board.ts";
import { targetCity, type Player } from "../engine/index.ts";
import { useGame } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";
import { PLAYER_HEX } from "./colors.ts";
import { LAYER, toWorld } from "./coords.ts";
import { frameDt, rectGeo, tokenMotion } from "./shared.ts";
import { tokenGeometry } from "./tokenShapes.ts";

const TOKEN_SCALE = 0.12;

function grainTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) {
      const v = 0.5 + 0.5 * Math.sin(y * 0.6 + Math.sin(y * 0.13) * 3);
      ctx.fillStyle = `rgba(0,0,0,${0.04 + v * 0.1})`;
      ctx.fillRect(0, y, 128, 1);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function slotOffset(index: number, count: number): [number, number] {
  if (count <= 1) return [0, 0];
  const a = (index / count) * Math.PI * 2;
  return [Math.cos(a) * 0.07, Math.sin(a) * 0.07];
}

function nodeWorld(node: number): [number, number] {
  const n = BOARD.nodes[node];
  return n ? toWorld(n.x, n.y) : [0, 0];
}

// Map units per second; speeds up with the number of dots still to cover so fast bots don't lag.
const TOKEN_SPEED = 1.6;

function Token({
  player,
  offset,
  grain,
}: {
  player: Player;
  offset: [number, number];
  grain: CanvasTexture;
}) {
  const ref = useRef<Group>(null);
  const target = useMemo(() => new Vector3(), []);
  const heading = useRef(0);
  // Dots still to visit, oldest first, so the token follows the track instead of cutting across.
  const queue = useRef<NodeId[]>([]);
  const lastAt = useRef<NodeId | null>(null);
  const placed = useRef(false);
  const at = player.at;

  useEffect(() => {
    if (at === null) return;
    if (lastAt.current !== null && lastAt.current !== at)
      queue.current.push(at);
    lastAt.current = at;
  }, [at]);

  useEffect(() => () => void tokenMotion.delete(player.id), [player.id]);

  useFrame(({ invalidate }, delta) => {
    const g = ref.current;
    if (!g || at === null) return;
    const dt = frameDt(delta);
    const q = queue.current;
    if (!placed.current) {
      const [x, z] = nodeWorld(at);
      g.position.set(x + offset[0], 0, z + offset[1]);
      q.length = 0;
      placed.current = true;
    }
    let budget = dt * TOKEN_SPEED * Math.max(1, q.length);
    let dirX = 0;
    let dirZ = 0;
    for (;;) {
      const next = q[0] ?? at;
      const [x, z] = nodeWorld(next);
      const last = q.length <= 1;
      target.set(x + (last ? offset[0] : 0), 0, z + (last ? offset[1] : 0));
      const dx = target.x - g.position.x;
      const dz = target.z - g.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2) {
        g.position.copy(target);
        q.shift();
        if (q.length === 0) break;
        continue;
      }
      if (dist > 0.0005) {
        dirX = dx;
        dirZ = dz;
      }
      if (dist <= budget) {
        g.position.copy(target);
        budget -= dist;
        if (q.length === 0) break;
        q.shift();
        continue;
      }
      g.position.x += (dx / dist) * budget;
      g.position.z += (dz / dist) * budget;
      break;
    }
    const moving = dirX !== 0 || dirZ !== 0;
    if (moving) {
      const want = Math.atan2(-dirZ, dirX);
      let diff = want - heading.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      heading.current += diff * Math.min(1, dt * 10);
    }
    g.rotation.y = heading.current;
    // A little bob while moving.
    g.position.y = moving
      ? Math.abs(Math.sin(performance.now() / 70)) * 0.006
      : 0;
    tokenMotion.set(player.id, {
      x: g.position.x,
      z: g.position.z,
      moving: moving || q.length > 0,
    });
    if (moving || q.length > 0) invalidate();
  });

  if (at === null || player.out) return null;
  return (
    <group ref={ref}>
      <mesh
        geometry={tokenGeometry(player.train)}
        scale={TOKEN_SCALE}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color={PLAYER_HEX[player.color]}
          map={grain}
          roughness={0.65}
        />
      </mesh>
    </group>
  );
}

const DEST_HEIGHT = 0.035;
const ORIGIN_HEIGHT = 0.018;

function Disc({
  city,
  color,
  base,
  height,
}: {
  city: string;
  color: string;
  // Height of the discs already stacked under this one.
  base: number;
  height: number;
}) {
  const [x, z] = toWorld(...cityPoint(city));
  return (
    <mesh position={[x, base + height / 2, z]} castShadow receiveShadow>
      <cylinderGeometry args={[0.045, 0.045, height, 28]} />
      <meshStandardMaterial color={color} roughness={0.55} />
    </mesh>
  );
}

// Rings that ripple out from a point, sized to stay visible at any zoom.
function Beacon({ x, z, color }: { x: number; z: number; color: string }) {
  const group = useRef<Group>(null);
  const rings = useRef<(Mesh | null)[]>([]);
  useFrame(({ camera, invalidate }) => {
    invalidate();
    const g = group.current;
    if (!g) return;
    g.scale.setScalar(camera.position.distanceTo(g.position) / 4);
    const t = performance.now() / 1400;
    rings.current.forEach((m, i) => {
      if (!m) return;
      const phase = (t + i / BEACON_RINGS) % 1;
      m.scale.setScalar(0.4 + phase * 1.6);
      (m.material as MeshBasicMaterial).opacity = 0.9 * (1 - phase);
    });
  });
  return (
    <group ref={group} position={[x, LAYER.highlight, z]}>
      <mesh rotation-x={-Math.PI / 2} renderOrder={7}>
        <ringGeometry args={[0.045, 0.062, 40]} />
        <meshBasicMaterial color={color} depthWrite={false} />
      </mesh>
      {Array.from({ length: BEACON_RINGS }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => void (rings.current[i] = m)}
          rotation-x={-Math.PI / 2}
          renderOrder={7}
        >
          <ringGeometry args={[0.06, 0.075, 40]} />
          <meshBasicMaterial color={color} transparent depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

const BEACON_RINGS = 2;

// While the route overview is on, marks where the local player's train is and where it's going.
function OverviewMarks() {
  const on = useGame((s) => s.overview);
  const game = useGame((s) => s.game);
  const me = useGame((s) => s.localPlayerId);
  const p = game?.players.find((x) => x.id === me);
  const dest = p && targetCity(p);
  const node = p?.at == null ? null : BOARD.nodes[p.at];
  if (!on || !p || !dest || !node) return null;
  const hex = PLAYER_HEX[p.color];
  const [tx, tz] = toWorld(node.x, node.y);
  const [dx, dz] = toWorld(...cityPoint(dest));
  return (
    <>
      <Beacon x={tx} z={tz} color={hex} />
      <Beacon x={dx} z={dz} color={hex} />
    </>
  );
}

// The TV marks each player's home with a diamond in their color, just south of the city.
const HOME_MARK_SIZE = 0.055;
const HOME_MARK_BORDER = 0.012;
const HOME_MARK_OFFSET = 0.075;

function HomeMark({ city, color }: { city: string; color: string }) {
  const [x, z] = toWorld(...cityPoint(city));
  const at = [x, LAYER.highlight, z + HOME_MARK_OFFSET] as const;
  return (
    <group position={at} rotation-y={Math.PI / 4}>
      <mesh
        geometry={rectGeo}
        scale={HOME_MARK_SIZE + HOME_MARK_BORDER * 2}
        renderOrder={6}
      >
        <meshBasicMaterial color="#ffffff" depthWrite={false} />
      </mesh>
      <mesh geometry={rectGeo} scale={HOME_MARK_SIZE} renderOrder={6.1}>
        <meshBasicMaterial color={color} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function Pieces() {
  const players = useGame((s) => s.game?.players);
  const tv = useNet((s) => s.route.kind === "tv");
  const grain = useMemo(() => grainTexture(), []);
  if (!players) return null;
  const live = players.filter((p) => !p.out);
  const byNode = new Map<number, string[]>();
  for (const p of live) {
    if (p.at === null) continue;
    byNode.set(p.at, [...(byNode.get(p.at) ?? []), p.id]);
  }
  // Trip markers sit centered on their city; several at one city stack like chips.
  const stackTop = new Map<string, number>();
  const discs: {
    key: string;
    city: string;
    color: string;
    base: number;
    height: number;
  }[] = [];
  const addDisc = (
    key: string,
    city: string,
    color: string,
    height: number,
  ) => {
    const base = stackTop.get(city) ?? 0;
    stackTop.set(city, base + height);
    discs.push({ key, city, color, base, height });
  };
  for (const p of live) {
    const dest = p.declared ? p.home : p.destination;
    if (!dest) continue;
    const hex = PLAYER_HEX[p.color];
    addDisc(`${p.id}-dest`, dest, hex, DEST_HEIGHT);
    if (p.origin && p.origin !== dest)
      addDisc(`${p.id}-origin`, p.origin, hex, ORIGIN_HEIGHT);
  }
  return (
    <group>
      {live.map((p) => {
        const here = p.at === null ? [] : (byNode.get(p.at) ?? []);
        const offset = slotOffset(here.indexOf(p.id), here.length);
        return <Token key={p.id} player={p} offset={offset} grain={grain} />;
      })}
      <OverviewMarks />
      {tv &&
        live.map(
          (p) =>
            p.home && (
              <HomeMark
                key={`${p.id}-home`}
                city={p.home}
                color={PLAYER_HEX[p.color]}
              />
            ),
        )}
      {discs.map((d) => (
        <Disc
          key={d.key}
          city={d.city}
          color={d.color}
          base={d.base}
          height={d.height}
        />
      ))}
    </group>
  );
}
