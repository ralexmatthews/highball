import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, MeshBasicMaterial, Object3D } from "three";
import { BOARD, getEdge, otherEnd } from "../data/board.ts";
import {
  actor,
  forcedStep,
  getPlayer,
  legalSteps,
  planRoute,
  targetNode,
  type GameState,
} from "../engine/index.ts";
import { useGame } from "../store/gameStore.ts";
import { LAYER, S, toWorld } from "./coords.ts";
import { circleGeo, rectGeo, TAP_SLOP } from "./shared.ts";
import {
  edgeMarks,
  edgeSegment,
  type CircleMark,
  type RectMark,
} from "./trackGeometry.ts";

function humanActor(game: GameState | null): string | null {
  if (!game) return null;
  const who = actor(game);
  if (!who) return null;
  return getPlayer(game, who).isBot ? null : who;
}

function RoutePreview({ game, player }: { game: GameState; player: string }) {
  const nodes = useMemo(() => {
    const p = getPlayer(game, player);
    const t = targetNode(p);
    if (t === null || p.at === null) return [];
    let cur = p.at;
    const out: number[] = [];
    for (const eid of planRoute(game, player, t)) {
      cur = otherEnd(getEdge(eid), cur);
      out.push(cur);
    }
    return out;
  }, [game, player]);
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

function stepShape(key: string) {
  const ids = key.split(",").filter(Boolean).map(Number);
  const segs = ids.map((id) => barOf(edgeSegment(BOARD, getEdge(id))));
  const circles: CircleMark[] = [];
  const rects: RectMark[] = [];
  for (const id of ids) {
    const m = edgeMarks(BOARD, getEdge(id), STEP_SCALE);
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
  const band = useRef<InstancedMesh>(null);
  const dots = useRef<InstancedMesh>(null);
  const bars = useRef<InstancedMesh>(null);
  const bandMat = useRef<MeshBasicMaterial>(null);
  const dotMat = useRef<MeshBasicMaterial>(null);
  const barMat = useRef<MeshBasicMaterial>(null);

  // Few instances, so placing them on every render is cheap.
  useLayoutEffect(() => {
    const bm = band.current;
    if (bm) {
      shape.segs.forEach((b, i) => {
        dummy.position.set(b.x, LAYER.highlight, b.z);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.set(b.len, 1, STEP_BAND * S);
        dummy.updateMatrix();
        bm.setMatrixAt(i, dummy.matrix);
      });
      bm.instanceMatrix.needsUpdate = true;
    }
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

  useFrame(() => {
    const t = 0.5 + Math.sin(performance.now() / 180) * 0.5;
    const bm = bandMat.current;
    if (bm) {
      bm.color.lerpColors(BAND_DIM, BAND_BRIGHT, t);
      bm.opacity = 0.7 + t * 0.25;
    }
    for (const m of [dotMat.current, barMat.current])
      if (m) m.opacity = 0.45 + t * 0.55;
  });

  return (
    <group key={key}>
      {shape.segs.length > 0 && (
        <instancedMesh
          ref={band}
          args={[rectGeo, undefined, shape.segs.length]}
          renderOrder={7}
        >
          <meshBasicMaterial
            ref={bandMat}
            transparent
            depthWrite={false}
            toneMapped={false}
          />
        </instancedMesh>
      )}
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
          if (ev.delta > TAP_SLOP) return;
          dispatch({ type: "step", player, edge: eid });
        };
        return (
          <mesh
            key={eid}
            geometry={rectGeo}
            position={[b.x, LAYER.highlight, b.z]}
            rotation-y={b.rotY}
            scale={[b.len, 1, STEP_HIT * S]}
            onClick={onClick}
          >
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
}

export function Highlights() {
  const game = useGame((s) => s.game);
  const autoRoute = useGame((s) => s.autoRoute);
  const showRoute = useGame((s) => s.showRoute);
  const human = humanActor(game);
  if (!game || !human) return null;
  const kind = game.phase.kind;
  return (
    <group>
      {(showRoute || autoRoute) &&
        (kind === "move" || kind === "moving" || kind === "bonus") && (
          <RoutePreview game={game} player={human} />
        )}
      {kind === "moving" && !autoRoute && forcedStep(game) === null && (
        <StepChoices game={game} player={human} />
      )}
    </group>
  );
}
