import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import {
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Shape,
  ShapeGeometry,
  Vector3,
} from "three";
import { BOARD, getEdge, otherEnd } from "../data/board.ts";
import {
  actor,
  forcedStep,
  getPlayer,
  legalSteps,
  targetNode,
  type GameState,
} from "../engine/index.ts";
import { autoRoutePath, type AutoRoute } from "../store/automation.ts";
import { useGame } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";
import { LAYER, S, toWorld } from "./coords.ts";
import { circleGeo, rectGeo, stepAnchor, TAP_SLOP } from "./shared.ts";
import {
  edgeMarks,
  edgeSegment,
  spreadLanes,
  type CircleMark,
  type RectMark,
} from "./trackGeometry.ts";

// The acting player when it's this device's turn to choose.
function localActor(
  game: GameState | null,
  localPlayerId: string | null,
): string | null {
  if (!game) return null;
  const who = actor(game);
  return who !== null && who === localPlayerId ? who : null;
}

function RoutePreview({
  game,
  player,
  mode,
}: {
  game: GameState;
  player: string;
  mode: AutoRoute;
}) {
  const nodes = useMemo(() => {
    const p = getPlayer(game, player);
    const t = targetNode(p);
    if (t === null || p.at === null) return [];
    let cur = p.at;
    const out: number[] = [];
    for (const eid of autoRoutePath(game, player, t, mode)) {
      cur = otherEnd(getEdge(eid), cur);
      out.push(cur);
    }
    return out;
  }, [game, player, mode]);
  return (
    <group>
      {nodes.map((n, i) => {
        const node = BOARD.nodes[n];
        if (!node) return null;
        const [x, z] = toWorld(node.x, node.y);
        return (
          <mesh
            key={`${n}-${i}`}
            position={[x, LAYER.highlight, z]}
            rotation-x={-Math.PI / 2}
            renderOrder={6}
          >
            <ringGeometry args={[0.016, 0.032, 20]} />
            <meshBasicMaterial
              color="#ffd21f"
              transparent
              opacity={0.95}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

const STEP_SCALE = 2;
const STEP_BAND = 4.6;
const STEP_HIT = 7;
// Choices sharing a leg are pulled apart this far (band width plus a small gap).
const STEP_LANE = STEP_BAND + 1.2;
const BAND_DIM = new Color("#fff3c4");
const BAND_BRIGHT = new Color("#fffdf5");
const dummy = new Object3D();
const tint = new Color();

interface Bar {
  x: number;
  z: number;
  rotY: number;
  len: number;
}

function barOf([x1, y1, x2, y2]: [number, number, number, number]): Bar {
  const [ax, az] = toWorld(x1, y1);
  const [bx, bz] = toWorld(x2, y2);
  return {
    x: (ax + bx) / 2,
    z: (az + bz) / 2,
    rotY: -Math.atan2(bz - az, bx - ax),
    len: Math.hypot(bx - ax, bz - az),
  };
}

// Flat pill (stadium) lying on the board along x, with fully rounded ends.
// Cached by length; bounded by the board's track segments.
const pillCache = new Map<number, ShapeGeometry>();
function pillGeo(len: number) {
  const hit = pillCache.get(len);
  if (hit) return hit;
  const wid = STEP_BAND * S;
  const r = Math.min(wid, len) / 2;
  const h = Math.max(0, len / 2 - r);
  const s = new Shape();
  s.moveTo(-h, -r);
  s.lineTo(h, -r);
  s.absarc(h, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(-h, r);
  s.absarc(-h, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  const geo = new ShapeGeometry(s, 12).rotateX(-Math.PI / 2);
  pillCache.set(len, geo);
  return geo;
}

function stepShape(key: string) {
  const ids = key.split(",").filter(Boolean).map(Number);
  const lanes = spreadLanes(BOARD, ids, STEP_LANE);
  // Spread choices get tap targets as wide as their lane so neighbors don't overlap.
  const segs = ids.map((id) => ({
    ...barOf(edgeSegment(BOARD, getEdge(id), lanes.get(id))),
    hit: lanes.has(id) ? STEP_LANE : STEP_HIT,
  }));
  const circles: CircleMark[] = [];
  const rects: RectMark[] = [];
  for (const id of ids) {
    const m = edgeMarks(BOARD, getEdge(id), STEP_SCALE, lanes.get(id));
    circles.push(...m.circles);
    rects.push(...m.rects);
  }
  return { segs, circles, rects };
}

// Each line you can take next is drawn bold, in its own color and pattern, flashing on a pale band.
function StepChoices({ game, player }: { game: GameState; player: string }) {
  const dispatch = useGame((s) => s.dispatch);
  const edges = legalSteps(game);
  const key = edges.join(",");
  const shape = stepShape(key);
  const dots = useRef<InstancedMesh>(null);
  const bars = useRef<InstancedMesh>(null);
  const dotMat = useRef<MeshBasicMaterial>(null);
  const barMat = useRef<MeshBasicMaterial>(null);

  const bands = useRef<Group>(null);

  // Few instances, so placing them on every render is cheap.
  useLayoutEffect(() => {
    const dm = dots.current;
    if (dm) {
      shape.circles.forEach((m, i) => {
        const [x, z] = toWorld(m.x, m.y);
        dummy.position.set(x, LAYER.highlight + 0.0004, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(m.r * S);
        dummy.updateMatrix();
        dm.setMatrixAt(i, dummy.matrix);
        dm.setColorAt(i, tint.set(m.color));
      });
      dm.instanceMatrix.needsUpdate = true;
      if (dm.instanceColor) dm.instanceColor.needsUpdate = true;
    }
    const rm = bars.current;
    if (rm) {
      shape.rects.forEach((m, i) => {
        const [x, z] = toWorld(m.x, m.y);
        dummy.position.set(x, LAYER.highlight + 0.0004, z);
        dummy.rotation.set(0, -m.angle, 0);
        dummy.scale.set(m.len * S, 1, m.wid * S);
        dummy.updateMatrix();
        rm.setMatrixAt(i, dummy.matrix);
        rm.setColorAt(i, tint.set(m.color));
      });
      rm.instanceMatrix.needsUpdate = true;
      if (rm.instanceColor) rm.instanceColor.needsUpdate = true;
    }
  });

  useFrame(({ invalidate }) => {
    invalidate();
    const t = 0.5 + Math.sin(performance.now() / 180) * 0.5;
    for (const child of bands.current?.children ?? []) {
      const m = child instanceof Mesh ? child.material : null;
      if (!(m instanceof MeshBasicMaterial)) continue;
      m.color.lerpColors(BAND_DIM, BAND_BRIGHT, t);
      m.opacity = 0.45 + t * 0.2;
    }
    for (const m of [dotMat.current, barMat.current])
      if (m) m.opacity = 0.45 + t * 0.55;
  });

  return (
    <group key={key}>
      <group ref={bands}>
        {shape.segs.map((b, i) => (
          <mesh
            key={i}
            geometry={pillGeo(b.len)}
            position={[b.x, LAYER.highlight, b.z]}
            rotation-y={b.rotY}
            renderOrder={7}
          >
            <meshBasicMaterial
              transparent
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
      {shape.circles.length > 0 && (
        <instancedMesh
          ref={dots}
          args={[circleGeo, undefined, shape.circles.length]}
          renderOrder={8}
        >
          <meshBasicMaterial ref={dotMat} transparent depthWrite={false} />
        </instancedMesh>
      )}
      {shape.rects.length > 0 && (
        <instancedMesh
          ref={bars}
          args={[rectGeo, undefined, shape.rects.length]}
          renderOrder={8}
        >
          <meshBasicMaterial ref={barMat} transparent depthWrite={false} />
        </instancedMesh>
      )}
      {edges.map((eid, i) => {
        const b = shape.segs[i];
        if (!b) return null;
        const onClick = (ev: ThreeEvent<MouseEvent>) => {
          ev.stopPropagation();
          // Online: wait for the server to take the last step first.
          if (ev.delta > TAP_SLOP || useNet.getState().pendingActionId) return;
          dispatch({ type: "step", player, edge: eid });
        };
        return (
          <mesh
            key={eid}
            geometry={rectGeo}
            position={[b.x, LAYER.highlight, b.z]}
            rotation-y={b.rotY}
            scale={[b.len, 1, b.hit * S]}
            onClick={onClick}
          >
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
}

// Keeps the HUD's move arrows pinned over the train's node as the camera moves.
const projected = new Vector3();

function ArrowAnchor({ node }: { node: number }) {
  const size = useThree((s) => s.size);
  useFrame(({ camera }) => {
    const el = stepAnchor.el;
    const n = BOARD.nodes[node];
    if (!el || !n) return;
    const [x, z] = toWorld(n.x, n.y);
    projected.set(x, LAYER.highlight, z).project(camera);
    const px = ((projected.x + 1) / 2) * size.width;
    const py = ((1 - projected.y) / 2) * size.height;
    el.style.transform = `translate(${px}px, ${py}px)`;
  });
  return null;
}

export function Highlights() {
  const game = useGame((s) => s.game);
  const autoRoute = useGame((s) => s.autoRoute);
  const showRoute = useGame((s) => s.showRoute);
  const localPlayerId = useGame((s) => s.localPlayerId);
  const human = localActor(game, localPlayerId);
  if (!game || !human) return null;
  const kind = game.phase.kind;
  const at = getPlayer(game, human).at;
  return (
    <group>
      {(showRoute || autoRoute) &&
        (kind === "move" || kind === "moving" || kind === "bonus") && (
          <RoutePreview game={game} player={human} mode={autoRoute} />
        )}
      {kind === "moving" && !autoRoute && forcedStep(game) === null && (
        <>
          <StepChoices game={game} player={human} />
          {at !== null && <ArrowAnchor node={at} />}
        </>
      )}
    </group>
  );
}
