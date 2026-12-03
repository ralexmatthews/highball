import { BOARD, nodeOfCity, otherEnd, type EdgeId } from "../data/board.ts";
import type { City } from "../data/cities.ts";
import { apply } from "./reducer.ts";
import { rollDie, type RngState } from "./rng.ts";
import { createGame, freshTurn } from "./setup.ts";
import type { Action, GameState, PlayerColor } from "./types.ts";

export function newGame(
  players = 3,
  seed = 1,
  declareAmount = 200_000,
): GameState {
  const colors: PlayerColor[] = [
    "red",
    "blue",
    "green",
    "yellow",
    "black",
    "white",
  ];
  return createGame({
    seed,
    declareAmount,
    players: Array.from({ length: players }, (_, i) => ({
      name: `P${i}`,
      color: colors[i]!,
      isBot: i > 0,
    })),
  });
}

export function must(state: GameState, action: Action): GameState {
  const r = apply(state, action);
  if (r.error !== undefined) throw new Error(`${action.type}: ${r.error}`);
  return r.state;
}

// Finds an RNG state whose next rolls are exactly `dice`.
export function rngFor(dice: number[]): RngState {
  for (let seed = 1; seed < 5_000_000; seed++) {
    let s = seed;
    let ok = true;
    for (const want of dice) {
      const [v, next] = rollDie(s);
      s = next;
      if (v !== want) {
        ok = false;
        break;
      }
    }
    if (ok) return seed;
  }
  throw new Error(`No rng for ${dice.join(",")}`);
}

// Puts every player at a home city with a trip in progress, current player p0 in the move phase.
export function midGame(
  homes: City[],
  opts: { destination?: City; seed?: number } = {},
): GameState {
  const s = newGame(homes.length, opts.seed ?? 1);
  s.players.forEach((p, i) => {
    const home = homes[i]!;
    p.home = home;
    p.at = nodeOfCity(home);
    p.origin = home;
  });
  const p0 = s.players[0]!;
  p0.destination = opts.destination ?? null;
  s.turn = freshTurn(p0);
  s.phase = p0.destination ? { kind: "move" } : { kind: "startTrip" };
  return s;
}

export function edgeBetween(a: number, b: number, railroad?: string): EdgeId {
  const e = BOARD.edges.find(
    (x) =>
      ((x.a === a && x.b === b) || (x.a === b && x.b === a)) &&
      (railroad === undefined || x.railroad === railroad),
  );
  if (!e) throw new Error(`No edge ${a}-${b} ${railroad ?? ""}`);
  return e.id;
}

// Shortest run of one railroad's edges from one city to another.
export function legEdges(
  fromCity: string,
  toCity: string,
  railroad: string,
): EdgeId[] {
  const start = nodeOfCity(fromCity);
  const end = nodeOfCity(toCity);
  const prev = new Map<number, EdgeId>();
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length && !seen.has(end)) {
    const n = queue.shift()!;
    for (const eid of BOARD.nodeEdges[n]!) {
      const e = BOARD.edges[eid]!;
      if (e.railroad !== railroad) continue;
      const m = otherEnd(e, n);
      if (seen.has(m)) continue;
      seen.add(m);
      prev.set(m, eid);
      queue.push(m);
    }
  }
  if (!seen.has(end))
    throw new Error(`No ${railroad} track ${fromCity}-${toCity}`);
  const out: EdgeId[] = [];
  for (let n = end; n !== start;) {
    const eid = prev.get(n)!;
    out.push(eid);
    n = otherEnd(BOARD.edges[eid]!, n);
  }
  return out.reverse();
}

// The node each step of a route moves onto.
function enteredNodes(route: EdgeId[]): number[] {
  return route.map((id, i) => {
    const e = BOARD.edges[id]!;
    const next = route[i + 1];
    const prev = route[i - 1];
    if (next !== undefined) {
      const n = BOARD.edges[next]!;
      return e.a === n.a || e.a === n.b ? e.a : e.b;
    }
    if (prev !== undefined) {
      const q = BOARD.edges[prev]!;
      return e.a === q.a || e.a === q.b ? e.b : e.a;
    }
    return BOARD.nodes[e.a]!.crossing ? e.a : e.b;
  });
}

// Moves a route costs; passing through a crossing is free.
export function moveCount(route: EdgeId[]): number {
  return enteredNodes(route).filter((n) => !BOARD.nodes[n]!.crossing).length;
}

// The steps of a route that spend moves skip+1 through skip+n.
export function moves(route: EdgeId[], n: number, skip = 0): EdgeId[] {
  const entered = enteredNodes(route);
  const out: EdgeId[] = [];
  let spent = 0;
  route.forEach((eid, i) => {
    if (spent >= skip + n) return;
    if (spent >= skip) out.push(eid);
    if (!BOARD.nodes[entered[i]!]!.crossing) spent++;
  });
  return out;
}

export function walk(state: GameState, edges: EdgeId[]): GameState {
  let s = state;
  for (const edge of edges)
    s = must(s, { type: "step", player: s.players[s.current]!.id, edge });
  return s;
}

export { otherEnd };
