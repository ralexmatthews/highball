import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { Group } from "three";
import { BOARD, getEdge, nodeOfCity, otherEnd } from "../data/board.ts";
import { citiesInRegion } from "../data/cities.ts";
import {
  actor,
  forcedStep,
  getPlayer,
  homesTaken,
  legalSteps,
  planRoute,
  targetNode,
  type GameState,
} from "../engine/index.ts";
import { useGame } from "../store/gameStore.ts";
import { LAYER, toWorld } from "./coords.ts";
import { TAP_SLOP } from "./shared.ts";
import { edgeSegment } from "./trackGeometry.ts";

function humanActor(game: GameState | null): string | null {
  if (!game) return null;
  const who = actor(game);
  if (!who) return null;
  return getPlayer(game, who).isBot ? null : who;
}

function Pulse({ children }: { children: React.ReactNode }) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    const s = 1 + Math.sin(performance.now() / 180) * 0.15;
    ref.current?.scale.set(s, 1, s);
  });
  return <group ref={ref}>{children}</group>;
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

function StepChoices({ game, player }: { game: GameState; player: string }) {
  const dispatch = useGame((s) => s.dispatch);
  const edges = legalSteps(game);
  const p = getPlayer(game, player);
  return (
    <group>
      {edges.map((eid) => {
        const e = getEdge(eid);
        const road = BOARD.railroadById[e.railroad];
        const [x1, y1, x2, y2] = edgeSegment(BOARD, e);
        // Marker two thirds of the way toward the next dot.
        const fromA = e.a === p.at;
        const t = 0.62;
        const mx = fromA ? x1 + (x2 - x1) * t : x2 + (x1 - x2) * t;
        const my = fromA ? y1 + (y2 - y1) * t : y2 + (y1 - y2) * t;
        const [x, z] = toWorld(mx, my);
        const onClick = (ev: ThreeEvent<MouseEvent>) => {
          ev.stopPropagation();
          if (ev.delta > TAP_SLOP) return;
          dispatch({ type: "step", player, edge: eid });
        };
        return (
          <group key={eid} position={[x, 0, z]}>
            <Pulse>
              <mesh position={[0, 0.012, 0]} onClick={onClick} castShadow>
                <cylinderGeometry args={[0.042, 0.048, 0.024, 24]} />
                <meshStandardMaterial color="#fffaf0" roughness={0.5} />
              </mesh>
              <mesh position={[0, 0.0245, 0]} rotation-x={-Math.PI / 2}>
                <circleGeometry args={[0.03, 24]} />
                <meshBasicMaterial color={road?.color ?? "#000"} />
              </mesh>
            </Pulse>
          </group>
        );
      })}
    </group>
  );
}

function HomeChoices({ game, player }: { game: GameState; player: string }) {
  const dispatch = useGame((s) => s.dispatch);
  if (game.phase.kind !== "homeCity") return null;
  const taken = new Set(homesTaken(game));
  const cities = citiesInRegion(game.phase.region).filter(
    (c) => !taken.has(c.name),
  );
  return (
    <group>
      {cities.map((c) => {
        const node = BOARD.nodes[nodeOfCity(c.name)];
        if (!node) return null;
        const [x, z] = toWorld(node.x, node.y);
        return (
          <group key={c.name} position={[x, LAYER.highlight, z]}>
            <Pulse>
              <mesh
                rotation-x={-Math.PI / 2}
                renderOrder={7}
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (ev.delta > TAP_SLOP) return;
                  dispatch({ type: "chooseHome", player, city: c.name });
                }}
              >
                <ringGeometry args={[0.04, 0.07, 28]} />
                <meshBasicMaterial
                  color="#fff36b"
                  transparent
                  opacity={0.95}
                  depthWrite={false}
                />
              </mesh>
            </Pulse>
          </group>
        );
      })}
    </group>
  );
}

export function Highlights() {
  const game = useGame((s) => s.game);
  const autoRoute = useGame((s) => s.autoRoute);
  const human = humanActor(game);
  if (!game || !human) return null;
  const kind = game.phase.kind;
  return (
    <group>
      {(kind === "move" || kind === "moving" || kind === "bonus") && (
        <RoutePreview game={game} player={human} />
      )}
      {kind === "moving" && !autoRoute && forcedStep(game) === null && (
        <StepChoices game={game} player={human} />
      )}
      {kind === "homeCity" && <HomeChoices game={game} player={human} />}
    </group>
  );
}
