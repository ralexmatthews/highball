// The rover play from the bots' side: catch a declared rival when one is in reach, and while
// declared, don't finish a turn where a rival can catch you.
import {
  BOARD,
  getEdge,
  otherEnd,
  type EdgeId,
  type NodeId,
} from "../data/board.ts";
import {
  activePlayers,
  cheapestRoute,
  legalSteps,
  reachChance,
  ROVER_PENALTY,
  routeCosts,
  stopNode,
  targetNode,
  usedThisTurn,
  type GameState,
  type Player,
  type RouteChoice,
} from "../engine/index.ts";

// Being caught costs the $50,000 and the trip home it undoes; counted double.
const CAUGHT_COST = ROVER_PENALTY * 2;

// Dots from `from` to every node; crossings are free, as they are for moves.
export function dotDistances(from: NodeId): Int32Array {
  const dist = new Int32Array(BOARD.nodes.length).fill(-1);
  dist[from] = 0;
  let bucket: NodeId[] = [from];
  for (let d = 0; bucket.length > 0; d++) {
    const next: NodeId[] = [];
    for (let k = 0; k < bucket.length; k++) {
      const n = bucket[k] as NodeId;
      if (dist[n] !== d) continue;
      for (const eid of BOARD.nodeEdges[n] ?? []) {
        const m = otherEnd(getEdge(eid), n);
        const step = BOARD.nodes[m]?.crossing ? 0 : 1;
        const seen = dist[m] as number;
        if (seen !== -1 && seen <= d + step) continue;
        dist[m] = d + step;
        (step === 0 ? bucket : next).push(m);
      }
    }
    bucket = next;
  }
  return dist;
}

// Chance some rival can reach `node` on their next turn.
export function catchRisk(state: GameState, p: Player, node: NodeId): number {
  const dist = dotDistances(node);
  let safe = 1;
  for (const q of activePlayers(state)) {
    if (q.id === p.id || q.at === null) continue;
    const d = dist[q.at] as number;
    if (d === -1) continue;
    safe *= 1 - reachChance(q.train, d);
  }
  return 1 - safe;
}

// First step toward a declared rival this bot can reach this turn. Catching one pays $50,000 and
// turns them away from home, worth more than any detour.
export function catchStep(state: GameState, p: Player): EdgeId | null {
  if (p.at === null) return null;
  const costs = routeCosts(state, p.id, { ignoreFees: true });
  const moves = costs.movesNow;
  const own = targetNode(p);
  const used = usedThisTurn(state, p.id);
  let best: RouteChoice | null = null;
  for (const q of state.players) {
    if (q.id === p.id || q.out || !q.declared || q.at === null) continue;
    if (q.at === p.at) continue;
    const r = cheapestRoute(BOARD, p.at, q.at, used, costs);
    if (!r || r.edges.length === 0 || r.dots > moves) continue;
    // Arriving at our own destination on the way ends the move short of them.
    if (own !== null && own !== q.at) {
      const stop = stopNode(BOARD, p.at, r.edges, moves, own);
      if (stop.node === own) continue;
    }
    if (best === null || r.dots < best.dots) best = r;
  }
  return best?.edges[0] ?? null;
}

// For a declared bot: the step home that weighs turns and fees against the chance of being
// caught where this turn's move ends. Null when there's no choice to make.
export function safeHomeStep(state: GameState, p: Player): EdgeId | null {
  const home = targetNode(p);
  if (!p.declared || p.at === null || home === null) return null;
  const legal = legalSteps(state);
  if (legal.length < 2) return null;
  const costs = routeCosts(state, p.id);
  const used = usedThisTurn(state, p.id);
  const risks = new Map<NodeId, number>();
  let best: { edge: EdgeId; score: number } | null = null;
  for (const eid of legal) {
    const e = getEdge(eid);
    const next = otherEnd(e, p.at);
    const step = BOARD.nodes[next]?.crossing ? 0 : 1;
    const rest =
      next === home
        ? null
        : cheapestRoute(BOARD, next, home, new Set([...used, eid]), {
            ...costs,
            movesNow: costs.movesNow - step,
          });
    if (next !== home && rest === null) continue;
    const fee = costs.feeOf(e.railroad);
    const newFee =
      fee !== null &&
      fee.extra > 0 &&
      !rest?.fees.some((f) => f.payee === fee.payee)
        ? fee.extra * (fee.payee === "bank" ? 1 : costs.rivalFeeWeight)
        : 0;
    const stop = stopNode(
      BOARD,
      p.at,
      [eid, ...(rest?.edges ?? [])],
      costs.movesNow,
      home,
    );
    let risk = 0;
    if (stop.node !== home) {
      risk = risks.get(stop.node) ?? catchRisk(state, p, stop.node);
      risks.set(stop.node, risk);
    }
    const score = (rest?.score ?? 0) + newFee + risk * CAUGHT_COST;
    if (best === null || score < best.score) best = { edge: eid, score };
  }
  return best?.edge ?? null;
}
