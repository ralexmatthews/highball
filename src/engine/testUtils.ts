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

// Edges of one railroad along a leg from city a toward city b.
export function legEdges(
  fromCity: string,
  toCity: string,
  railroad: string,
): EdgeId[] {
  const start = nodeOfCity(fromCity);
  const end = nodeOfCity(toCity);
  const leg = BOARD.legs.find(
    (l) =>
      (l.nodes[0] === start && l.nodes[l.nodes.length - 1] === end) ||
      (l.nodes[0] === end && l.nodes[l.nodes.length - 1] === start),
  );
  if (!leg) throw new Error(`No leg ${fromCity}-${toCity}`);
  const nodes = leg.nodes[0] === start ? leg.nodes : [...leg.nodes].reverse();
  const out: EdgeId[] = [];
  for (let i = 0; i + 1 < nodes.length; i++)
    out.push(edgeBetween(nodes[i]!, nodes[i + 1]!, railroad));
  return out;
}

export function walk(state: GameState, edges: EdgeId[]): GameState {
  let s = state;
  for (const edge of edges)
    s = must(s, { type: "step", player: s.players[s.current]!.id, edge });
  return s;
}

export { otherEnd };
