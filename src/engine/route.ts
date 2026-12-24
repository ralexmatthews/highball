// Route planning for auto-route, the suggested route and the bots.
//
// A route is judged by what it costs the player: the turns it takes, valued in dollars, plus the
// fees it newly runs up. Fees are charged once per payee per trip, however far the train rides
// that payee's track, and a rival's fee also counts against you for the money it hands them.
// Dots that still arrive this turn are free.
import { BOARD, getEdge, type EdgeId, type NodeId } from "../data/board.ts";
import { ROUTE_RIVAL_FEE_WEIGHT, ROUTE_TURN_VALUE } from "./constants.ts";
import { currentPlayer, fullRate, getPlayer } from "./queries.ts";
import type { GameState, Payee, PlayerId, TrainKind } from "./types.ts";

export interface RouteGraph {
  nodes: readonly { crossing: boolean }[];
  edges: readonly { a: NodeId; b: NodeId; railroad: string }[];
  nodeEdges: readonly (readonly EdgeId[])[];
}

export interface RouteCosts {
  // Fee each railroad's payee would newly charge this trip; railroads not listed are free.
  feeOf: (railroad: string) => { payee: Payee; extra: number } | null;
  // Moves still to come this turn, bonus included. 0 before the roll.
  movesNow: number;
  dotsPerTurn: number;
  turnValue: number;
  rivalFeeWeight: number;
}

export interface RouteChoice {
  edges: EdgeId[];
  dots: number;
  turns: number;
  fees: { payee: Payee; extra: number }[];
  score: number;
}

// Expected turns to cover `dots` more spaces. Arriving this turn costs nothing; past that, the
// first extra dot costs a whole turn and each further one a share of a turn (rolls overshoot, so
// on average half a turn more than the plain ratio).
export function turnsFor(
  dots: number,
  movesNow: number,
  dotsPerTurn: number,
): number {
  const beyond = dots - movesNow;
  if (beyond <= 0) return 0;
  return Math.max(1, beyond / dotsPerTurn + 0.5);
}

// Average dots a train covers in a turn: two dice, plus the bonus die when it's due.
export function expectedDotsPerTurn(train: TrainKind): number {
  const bonusChance =
    train === "superchief" ? 1 : train === "express" ? 1 / 6 : 1 / 36;
  return 7 + bonusChance * 3.5;
}

// The best route from `from` to `target`, or null when there is none. Explores every combination
// of payees a route could newly pay (at most the bank and five rivals), keeping the fewest dots for
// each, then weighs turns against fees once the whole route is known.
export function cheapestRoute(
  graph: RouteGraph,
  from: NodeId,
  target: NodeId,
  used: ReadonlySet<EdgeId>,
  costs: RouteCosts,
): RouteChoice | null {
  if (from === target)
    return { edges: [], dots: 0, turns: 0, fees: [], score: 0 };
  const payees: { payee: Payee; extra: number }[] = [];
  const bitOf = new Map<string, number>();
  for (const e of graph.edges) {
    if (bitOf.has(e.railroad)) continue;
    const fee = costs.feeOf(e.railroad);
    if (fee === null || fee.extra <= 0) {
      bitOf.set(e.railroad, 0);
      continue;
    }
    let i = payees.findIndex((p) => p.payee === fee.payee);
    if (i < 0) i = payees.push(fee) - 1;
    bitOf.set(e.railroad, 1 << i);
  }
  const masks = 1 << payees.length;
  const n = graph.nodes.length;
  const dist = new Int32Array(n * masks).fill(-1);
  const prevState = new Int32Array(n * masks).fill(-1);
  const prevEdge = new Int32Array(n * masks).fill(-1);

  // Every step costs 0 dots (onto a crossing) or 1, so states are settled in buckets by dots.
  const start = from * masks;
  dist[start] = 0;
  let bucket: number[] = [start];
  for (let d = 0; bucket.length > 0; d++) {
    const next: number[] = [];
    for (let k = 0; k < bucket.length; k++) {
      const state = bucket[k] as number;
      if (dist[state] !== d) continue;
      const node = Math.floor(state / masks);
      // Arriving ends the move, so a route never runs on through its destination.
      if (node === target) continue;
      const mask = state % masks;
      for (const eid of graph.nodeEdges[node] ?? []) {
        if (used.has(eid)) continue;
        const e = graph.edges[eid];
        if (!e) continue;
        const to = e.a === node ? e.b : e.a;
        const step = graph.nodes[to]?.crossing ? 0 : 1;
        const toState = to * masks + (mask | (bitOf.get(e.railroad) ?? 0));
        const seen = dist[toState] as number;
        if (seen !== -1 && seen <= d + step) continue;
        dist[toState] = d + step;
        prevState[toState] = state;
        prevEdge[toState] = eid;
        (step === 0 ? bucket : next).push(toState);
      }
    }
    bucket = next;
  }

  let best: RouteChoice | null = null;
  let bestState = -1;
  for (let mask = 0; mask < masks; mask++) {
    const state = target * masks + mask;
    const dots = dist[state] as number;
    if (dots === -1) continue;
    const fees = payees.filter((_, i) => mask & (1 << i));
    const turns = turnsFor(dots, costs.movesNow, costs.dotsPerTurn);
    const score =
      turns * costs.turnValue +
      fees.reduce(
        (sum, f) =>
          sum + f.extra * (f.payee === "bank" ? 1 : costs.rivalFeeWeight),
        0,
      );
    if (
      best === null ||
      score < best.score ||
      (score === best.score && dots < best.dots)
    ) {
      best = { edges: [], dots, turns, fees, score };
      bestState = state;
    }
  }
  if (best === null) return null;
  for (let s = bestState; s !== start; s = prevState[s] as number)
    best.edges.push(prevEdge[s] as number);
  best.edges.reverse();
  return best;
}

export interface RouteOptions {
  // Plan by dots alone.
  ignoreFees?: boolean;
  // Ride only railroads the player owns, however long that takes.
  ownOnly?: boolean;
  // Overrides for tuning with the bot sim.
  turnValue?: number;
  rivalFeeWeight?: number;
}

// Moves the player can still make this turn: the dice left, plus a bonus already rolled.
export function movesThisTurn(state: GameState, playerId: PlayerId): number {
  if (state.phase.kind !== "moving" || currentPlayer(state).id !== playerId)
    return 0;
  const t = state.turn;
  const bonus = t.bonusDue && !t.bonusTaken && t.red !== null ? t.red : 0;
  return t.movesLeft + bonus;
}

// Links the player can't use again this turn.
export function usedThisTurn(
  state: GameState,
  playerId: PlayerId,
): Set<EdgeId> {
  return currentPlayer(state).id === playerId
    ? new Set(state.turn.usedEdges)
    : new Set();
}

// How the player's routes are priced right now.
export function routeCosts(
  state: GameState,
  playerId: PlayerId,
  opts: RouteOptions = {},
): RouteCosts {
  const p = getPlayer(state, playerId);
  return {
    feeOf: (railroad) => {
      if (opts.ignoreFees) return null;
      const { payee, rate } = fullRate(state, playerId, railroad);
      if (payee === null) return null;
      return { payee, extra: rate - (p.tripOwed[payee] ?? 0) };
    },
    movesNow: movesThisTurn(state, playerId),
    dotsPerTurn: expectedDotsPerTurn(p.train),
    turnValue: opts.turnValue ?? ROUTE_TURN_VALUE,
    rivalFeeWeight: opts.rivalFeeWeight ?? ROUTE_RIVAL_FEE_WEIGHT,
  };
}

// The suggested route from the player's dot to a target node. This turn's used links are avoided.
export function planRoute(
  state: GameState,
  playerId: PlayerId,
  target: NodeId,
  opts: RouteOptions = {},
): EdgeId[] {
  const p = getPlayer(state, playerId);
  if (p.at === null) return [];
  const avoid = usedThisTurn(state, playerId);
  if (opts.ownOnly)
    for (const e of BOARD.edges)
      if (state.owners[e.railroad] !== playerId) avoid.add(e.id);
  const choice = cheapestRoute(
    BOARD,
    p.at,
    target,
    avoid,
    routeCosts(state, playerId, opts),
  );
  return choice?.edges ?? [];
}

// Whether the player could get to a target entirely on their own railroads, but the suggested
// route would take them over someone else's or the bank's.
export function ownRouteDiffers(
  state: GameState,
  playerId: PlayerId,
  target: NodeId,
): boolean {
  if (planRoute(state, playerId, target, { ownOnly: true }).length === 0)
    return false;
  return planRoute(state, playerId, target).some(
    (id) => state.owners[getEdge(id).railroad] !== playerId,
  );
}

// Where a train following `edges` from `from` stops after `moves` dots, or at `target` if it gets
// there first. Crossings cost no move.
export function stopNode(
  graph: RouteGraph,
  from: NodeId,
  edges: readonly EdgeId[],
  moves: number,
  target: NodeId | null,
): { node: NodeId; dots: number } {
  let node = from;
  let dots = 0;
  for (const eid of edges) {
    if (dots >= moves || node === target) break;
    const e = graph.edges[eid];
    if (!e) break;
    node = e.a === node ? e.b : e.a;
    if (!graph.nodes[node]?.crossing) dots++;
  }
  return { node, dots };
}

// Chance a train can cover `dots` on its next turn: two dice, plus the bonus die when it's due
// (boxcars for a Freight, doubles for an Express, always for a Super Chief).
export function reachChance(train: TrainKind, dots: number): number {
  if (dots <= 2) return 1;
  let hits = 0;
  for (let a = 1; a <= 6; a++)
    for (let b = 1; b <= 6; b++) {
      const bonus =
        train === "superchief" ||
        (train === "express" && a === b) ||
        (a === 6 && b === 6);
      if (!bonus) {
        if (a + b >= dots) hits += 6;
        continue;
      }
      for (let r = 1; r <= 6; r++) if (a + b + r >= dots) hits++;
    }
  return hits / 216;
}
