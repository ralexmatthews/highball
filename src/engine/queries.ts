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

// Cities a player could reach on their own track by adding this railroad, but can't yet. Twin
// cities share a dot, so track to either reaches both.
export function newCities(
  state: GameState,
  playerId: PlayerId,
  railroad: string,
): City[] {
  const reached = new Set(
    ownedRailroads(state, playerId).flatMap((r) =>
      getRailroad(r).cities.map(nodeOfCity),
    ),
  );
  const added = new Set(getRailroad(railroad).cities.map(nodeOfCity));
  return [...added]
    .filter((n) => !reached.has(n))
    .flatMap((n) => {
      const node = BOARD.nodes[n];
      return [node?.city, node?.twin].filter((c) => c != null);
    });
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

// What the bank pays for a railroad sold back to it, and the opening bid at auction.
export function bankSalePrice(railroad: string): number {
  return auctionMinBid(getRailroad(railroad).price);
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
