import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CanvasTexture, Group, SRGBColorSpace, Vector3 } from "three";
import { BOARD, cityPoint, type NodeId } from "../data/board.ts";
import type { Player } from "../engine/index.ts";
import { useGame } from "../store/gameStore.ts";
import { PLAYER_HEX } from "./colors.ts";
import { toWorld } from "./coords.ts";
import { tokenMotion } from "./shared.ts";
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

  useFrame((_, dt) => {
    const g = ref.current;
    if (!g || at === null) return;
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

function Disc({
  city,
  color,
  offset,
  height,
}: {
  city: string;
  color: string;
  offset: [number, number];
  height: number;
}) {
  const [x, z] = toWorld(...cityPoint(city));
  return (
    <mesh
      position={[x + offset[0], height / 2, z + offset[1]]}
      castShadow
      receiveShadow
    >
      <cylinderGeometry args={[0.045, 0.045, height, 28]} />
      <meshStandardMaterial color={color} roughness={0.55} />
    </mesh>
  );
}

function HomeRing({ city, color }: { city: string; color: string }) {
  const [x, z] = toWorld(...cityPoint(city));
  return (
    <mesh position={[x, 0.004, z]} rotation-x={-Math.PI / 2}>
      <ringGeometry args={[0.055, 0.075, 32]} />
      <meshBasicMaterial
        color={color}
        transparent
        opacity={0.9}
        depthWrite={false}
      />
    </mesh>
  );
}

export function Pieces() {
  const players = useGame((s) => s.game?.players);
  const grain = useMemo(() => grainTexture(), []);
  if (!players) return null;
  const live = players.filter((p) => !p.out);
  const byNode = new Map<number, string[]>();
  for (const p of live) {
    if (p.at === null) continue;
    byNode.set(p.at, [...(byNode.get(p.at) ?? []), p.id]);
  }
  return (
    <group>
      {live.map((p, i) => {
        const here = p.at === null ? [] : (byNode.get(p.at) ?? []);
        const offset = slotOffset(here.indexOf(p.id), here.length);
        const hex = PLAYER_HEX[p.color];
        const discOff = slotOffset(i, live.length).map((v) => v * 0.9) as [
          number,
          number,
        ];
        const dest = p.declared ? p.home : p.destination;
        return (
          <group key={p.id}>
            <Token player={p} offset={offset} grain={grain} />
            {p.home && <HomeRing city={p.home} color={hex} />}
            {dest && (
              <Disc city={dest} color={hex} offset={discOff} height={0.035} />
            )}
            {dest && p.origin && p.origin !== dest && (
              <Disc
                city={p.origin}
                color={hex}
                offset={discOff}
                height={0.018}
              />
            )}
          </group>
        );
      })}
    </group>
  );
}
