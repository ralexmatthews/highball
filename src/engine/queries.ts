import {
  BOARD,
  cityAt,
  getEdge,
  getRailroad,
  nodeOfCity,
  otherEnd,
  type EdgeId,
  type NodeId,
} from "../data/board.ts";
import { getCity, type City } from "../data/cities.ts";
import type { RegionId } from "../data/regions.ts";
import {
  AUCTION_INCREMENT,
  AUCTION_MIN_FRACTION,
  BANK_FEE,
  CASH_PUBLIC_FRACTION,
  EXPRESS_PRICE,
  FOREIGN_FEE,
  FOREIGN_FEE_ALL_SOLD,
  SUPERCHIEF_PRICE,
} from "./constants.ts";
import type { GameState, Payee, Phase, Player, PlayerId } from "./types.ts";
import payoffs from "./payoffs.json" with { type: "json" };

export function getPlayer(state: GameState, id: PlayerId): Player {
  const p = state.players.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown player ${id}`);
  return p;
}

export function currentPlayer(state: GameState): Player {
  const p = state.players[state.current];
  if (!p) throw new Error(`Bad current player index ${state.current}`);
  return p;
}

// Who must act next (null when the game is over).
export function actor(state: GameState): PlayerId | null {
  if (state.phase.kind === "gameOver") return null;
  if (state.phase.kind === "auction")
    return state.phase.bidders[state.phase.turn] ?? null;
  return currentPlayer(state).id;
}

export function targetCity(p: Player): City | null {
  return p.declared ? p.home : p.destination;
}

// The city a train is in. At a twin-city dot that's the twin the trip ended in (or home), since
// payoffs differ between the two.
export function cityOfPlayer(p: Player): City | null {
  if (p.at === null) return null;
  for (const c of [p.origin, p.home])
    if (c !== null && nodeOfCity(c) === p.at) return c;
  return cityAt(p.at);
}

// On the home dot, which for a twin city includes standing in its twin.
export function atHome(p: Player): boolean {
  return p.at !== null && p.home !== null && p.at === nodeOfCity(p.home);
}

export function regionOfPlayer(p: Player): RegionId | null {
  const c = cityOfPlayer(p);
  return c ? getCity(c).region : null;
}

export function payout(origin: City, destination: City) {
  return payoffs[origin][destination];
}

export function foreignFee(state: GameState): number {
  return state.allSoldOnce ? FOREIGN_FEE_ALL_SOLD : FOREIGN_FEE;
}

// Full (non-established) fee for a player riding a railroad right now.
export function fullRate(
  state: GameState,
  playerId: PlayerId,
  railroad: string,
): { payee: Payee | null; rate: number } {
  const owner = state.owners[railroad] ?? null;
  if (owner === playerId) return { payee: null, rate: 0 };
  if (owner === null) return { payee: "bank", rate: BANK_FEE };
  return { payee: owner, rate: foreignFee(state) };
}

// Fee that would apply to taking this edge as the next step, considering establishment.
export function stepRate(
  state: GameState,
  playerId: PlayerId,
  edgeId: EdgeId,
): { payee: Payee | null; rate: number } {
  const edge = getEdge(edgeId);
  const p = getPlayer(state, playerId);
  const full = fullRate(state, playerId, edge.railroad);
  if (
    state.turn.establishedActive &&
    p.established &&
    p.established.railroad === edge.railroad &&
    full.payee !== null
  ) {
    return { payee: full.payee, rate: Math.min(full.rate, p.established.rate) };
  }
  return full;
}

// Fees run up so far this trip, per payee, less what's been paid. Players who went out are owed
// nothing.
export function feesOwed(
  state: GameState,
  playerId: PlayerId = currentPlayer(state).id,
): { to: Payee; amount: number }[] {
  const p = getPlayer(state, playerId);
  const out: { to: Payee; amount: number }[] = [];
  for (const [to, amount] of Object.entries(p.tripOwed)) {
    if (to !== "bank" && state.players.find((q) => q.id === to)?.out) continue;
    const due = amount - (p.tripPaid[to] ?? 0);
    if (due > 0) out.push({ to, amount: due });
  }
  return out;
}

// Extra fee the player would run up by taking this step now (0 if already covered this trip).
export function stepExtraFee(
  state: GameState,
  playerId: PlayerId,
  edgeId: EdgeId,
): { payee: Payee | null; extra: number } {
  const { payee, rate } = stepRate(state, playerId, edgeId);
  if (payee === null) return { payee, extra: 0 };
  const covered = getPlayer(state, playerId).tripOwed[payee] ?? 0;
  return { payee, extra: Math.max(0, rate - covered) };
}

export function legalSteps(state: GameState): EdgeId[] {
  if (state.phase.kind !== "moving" || state.turn.movesLeft <= 0) return [];
  const p = currentPlayer(state);
  if (p.at === null) return [];
  const used = new Set(state.turn.usedEdges);
  return (BOARD.nodeEdges[p.at] ?? []).filter((e) => !used.has(e));
}

export function ownedRailroads(state: GameState, playerId: PlayerId): string[] {
  return Object.keys(state.owners).filter((r) => state.owners[r] === playerId);
}

// Every node each railroad touches, built once.
let railroadNodes: Map<string, Set<NodeId>> | null = null;
function nodesOf(railroad: string): Set<NodeId> {
  if (!railroadNodes) {
    railroadNodes = new Map();
    for (const e of BOARD.edges) {
      const set = railroadNodes.get(e.railroad) ?? new Set<NodeId>();
      set.add(e.a);
      set.add(e.b);
      railroadNodes.set(e.railroad, set);
    }
  }
  return railroadNodes.get(railroad) ?? new Set();
}

// Whether a railroad meets one the player already owns at any city or junction.
export function connectsToOwned(
  state: GameState,
  playerId: PlayerId,
  railroad: string,
): boolean {
  const mine = ownedRailroads(state, playerId).filter((r) => r !== railroad);
  if (mine.length === 0) return false;
  const nodes = nodesOf(railroad);
  return mine.some((r) => [...nodesOf(r)].some((n) => nodes.has(n)));
}

export function bankRailroads(state: GameState): string[] {
  return Object.keys(state.owners).filter((r) => state.owners[r] === null);
}

export function canDeclare(state: GameState, playerId: PlayerId): boolean {
  if (state.phase.kind !== "startTrip") return false;
  const p = currentPlayer(state);
  if (p.id !== playerId || p.declared || p.home === null) return false;
  // Must be at a previous destination: i.e. finished at least one trip.
  if (p.origin === null || p.at !== nodeOfCity(p.origin)) return false;
  return p.cash >= state.options.declareAmount;
}

export function trainPrice(train: "express" | "superchief"): number {
  return train === "express" ? EXPRESS_PRICE : SUPERCHIEF_PRICE;
}

export function canBuyTrain(
  p: Player,
  train: "express" | "superchief",
): boolean {
  if (train === "express" && p.train !== "freight") return false;
  if (train === "superchief" && p.train === "superchief") return false;
  return p.cash >= trainPrice(train);
}

export function canBuyRailroad(
  state: GameState,
  p: Player,
  railroad: string,
): boolean {
  return (
    state.owners[railroad] === null && p.cash >= getRailroad(railroad).price
  );
}

export function canBuyAnything(state: GameState, p: Player): boolean {
  return (
    canBuyTrain(p, "express") ||
    canBuyTrain(p, "superchief") ||
    bankRailroads(state).some((r) => canBuyRailroad(state, p, r))
  );
}

// Cash is secret until a player reaches CASH_PUBLIC_FRACTION of the declare amount.
export function cashThreshold(state: GameState): number {
  return state.options.declareAmount * CASH_PUBLIC_FRACTION;
}

export function cashVisible(
  state: GameState,
  viewer: PlayerId | null,
  p: Player,
): boolean {
  return (
    p.id === viewer ||
    p.out ||
    state.phase.kind === "gameOver" ||
    p.cash >= cashThreshold(state)
  );
}

export function auctionMinBid(price: number): number {
  return (
    Math.ceil((price * AUCTION_MIN_FRACTION) / AUCTION_INCREMENT) *
    AUCTION_INCREMENT
  );
}

export function nextMinBid(phase: Extract<Phase, { kind: "auction" }>): number {
  return phase.highBid === null
    ? phase.minBid
    : phase.highBid + AUCTION_INCREMENT;
}

export function homesTaken(state: GameState): string[] {
  return state.players.flatMap((p) => (p.home ? [p.home] : []));
}

export function activePlayers(state: GameState): Player[] {
  return state.players.filter((p) => !p.out);
}

export interface RouteOptions {
  // Extra cost (in dots) for a step that adds a fee, per $1,000 of fee.
  feeWeight?: number;
}

// Cheapest path from the current player's dot to a target node. Cost is dots plus a fee penalty.
// The once-per-turn rule is respected for the current turn's used edges.
export function planRoute(
  state: GameState,
  playerId: PlayerId,
  target: NodeId,
  opts: RouteOptions = {},
): EdgeId[] {
  const p = getPlayer(state, playerId);
  if (p.at === null) return [];
  const feeWeight = opts.feeWeight ?? 0.6;
  const used = new Set(state.turn.usedEdges);
  const edgePenalty = new Map<string, number>();
  const penaltyFor = (railroad: string): number => {
    let v = edgePenalty.get(railroad);
    if (v === undefined) {
      const { payee, rate } = fullRate(state, playerId, railroad);
      const owed = payee === null ? 0 : rate - (p.tripOwed[payee] ?? 0);
      v = owed <= 0 ? 0 : (owed / 1000) * feeWeight * 0.25;
      edgePenalty.set(railroad, v);
    }
    return v;
  };
  const n = BOARD.nodes.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  dist[p.at] = 0;
  // Small graph: O(n^2) Dijkstra is fine.
  for (;;) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const d = dist[i] as number;
      if (!done[i] && d < best) {
        best = d;
        u = i;
      }
    }
    if (u === -1 || u === target) break;
    done[u] = 1;
    for (const eid of BOARD.nodeEdges[u] ?? []) {
      if (used.has(eid)) continue;
      const e = getEdge(eid);
      const v = otherEnd(e, u);
      const step = BOARD.nodes[v]?.crossing ? 0 : 1;
      const cost = best + step + penaltyFor(e.railroad);
      if (cost < (dist[v] as number)) {
        dist[v] = cost;
        prev[v] = eid;
      }
    }
  }
  if (!Number.isFinite(dist[target] as number)) return [];
  const path: EdgeId[] = [];
  let cur = target;
  while (cur !== p.at) {
    const eid = prev[cur] as number;
    if (eid < 0) return [];
    path.push(eid);
    cur = otherEnd(getEdge(eid), cur);
  }
  return path.reverse();
}

export function targetNode(p: Player): NodeId | null {
  const c = targetCity(p);
  return c ? nodeOfCity(c) : null;
}

// The step to take without asking: the only legal one, or carrying on along the same railroad when
// the track only goes one way from here. Cities, junction dots and crossings, where the line could
// go more than one place, always ask. Null when the player has a real choice.
export function forcedStep(state: GameState): EdgeId | null {
  const legal = legalSteps(state);
  if (legal.length === 1) return legal[0] ?? null;
  if (legal.length === 0) return null;
  const p = currentPlayer(state);
  const at = p.at;
  if (at === null || cityAt(at) !== null) return null;
  const lastUsed = state.turn.usedEdges[state.turn.usedEdges.length - 1];
  if (lastUsed === undefined) return null;
  const prev = getEdge(lastUsed);
  const cameFrom = otherEnd(prev, at);
  const onward = legal.filter((e) => otherEnd(getEdge(e), at) !== cameFrom);
  const places = new Set(onward.map((e) => otherEnd(getEdge(e), at)));
  if (places.size !== 1) return null;
  // Parallel railroads to the same next dot: stay on the one we're riding.
  const same = onward.filter((e) => getEdge(e).railroad === prev.railroad);
  if (same.length === 1) return same[0] ?? null;
  return onward.length === 1 ? (onward[0] ?? null) : null;
}
