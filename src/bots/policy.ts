import {
  BOARD,
  bfsDistances,
  getEdge,
  getRailroad,
  nodeOfCity,
  otherEnd,
} from "../data/board.ts";
import { citiesInRegion, getCity, type City } from "../data/cities.ts";
import { REGION_IDS, type RegionId } from "../data/regions.ts";
import { CITY_TABLES, tableProbability } from "../data/tables.ts";
import {
  bankRailroads,
  canBuyRailroad,
  canBuyTrain,
  canDeclare,
  cityOfPlayer,
  EXPRESS_PRICE,
  getPlayer,
  homesTaken,
  legalSteps,
  nextMinBid,
  ownedRailroads,
  payout,
  planRoute,
  SUPERCHIEF_PRICE,
  targetNode,
  type Action,
  type GameState,
  type Player,
  type PlayerId,
} from "../engine/index.ts";

function reserve(state: GameState): number {
  return state.allSoldOnce ? 22_000 : 12_000;
}

export function bestHome(state: GameState, region: RegionId): City {
  const taken = new Set(homesTaken(state));
  const options = citiesInRegion(region).filter((c) => !taken.has(c.name));
  let best = options[0];
  let bestScore = -1;
  for (const c of options) {
    const score =
      (BOARD.nodeEdges[nodeOfCity(c.name)]?.length ?? 0) * 10 + c.weight;
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  if (!best) throw new Error(`No free home in ${region}`);
  return best.name;
}

export function bestRegion(here: City): RegionId {
  let best = REGION_IDS[0] as RegionId;
  let bestValue = -1;
  for (const r of REGION_IDS) {
    let value = 0;
    for (const c of citiesInRegion(r)) {
      if (c.name === here) continue;
      value += tableProbability(CITY_TABLES[r], c.name) * payout(here, c.name);
    }
    if (value > bestValue) {
      best = r;
      bestValue = value;
    }
  }
  return best;
}

function railroadScore(state: GameState, p: Player, railroad: string): number {
  const r = getRailroad(railroad);
  const mine = new Set(
    ownedRailroads(state, p.id).flatMap((id) => getRailroad(id).cities),
  );
  let score = 0;
  for (const c of r.cities) {
    score += getCity(c).weight * 2;
    if (mine.has(c)) score += 3;
    if (c === p.home) score += 4;
  }
  score += r.dots * 0.4;
  return score / (r.price / 1000);
}

function purchase(state: GameState, p: Player): Action {
  const keep = reserve(state);
  const owned = ownedRailroads(state, p.id).length;
  if (
    p.train !== "superchief" &&
    owned >= 3 &&
    p.cash >= SUPERCHIEF_PRICE + keep * 2 &&
    canBuyTrain(p, "superchief")
  ) {
    return { type: "buyTrain", player: p.id, train: "superchief" };
  }
  if (p.train === "freight" && p.cash >= EXPRESS_PRICE + keep && owned >= 1) {
    return { type: "buyTrain", player: p.id, train: "express" };
  }
  let best: string | null = null;
  let bestScore = 0;
  for (const r of bankRailroads(state)) {
    if (!canBuyRailroad(state, p, r) || p.cash - getRailroad(r).price < keep)
      continue;
    const score = railroadScore(state, p, r);
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  if (best) return { type: "buyRailroad", player: p.id, railroad: best };
  if (p.train === "freight" && p.cash >= EXPRESS_PRICE + keep) {
    return { type: "buyTrain", player: p.id, train: "express" };
  }
  return { type: "skipPurchase", player: p.id };
}

function moveStep(state: GameState, p: Player): Action {
  const legal = legalSteps(state);
  const target = targetNode(p);
  if (target !== null) {
    const first = planRoute(state, p.id, target)[0];
    if (first !== undefined && legal.includes(first)) {
      return { type: "step", player: p.id, edge: first };
    }
  }
  // Fallback: the legal step that ends closest to the target.
  const dist = target === null ? null : bfsDistances(BOARD, target);
  let best = legal[0];
  let bestDist = Infinity;
  for (const eid of legal) {
    const next = otherEnd(getEdge(eid), p.at ?? 0);
    const d = dist ? (dist[next] ?? Infinity) : 0;
    if (d < bestDist) {
      best = eid;
      bestDist = d;
    }
  }
  if (best === undefined) throw new Error("Bot has no legal step");
  return { type: "step", player: p.id, edge: best };
}

function sellChoice(state: GameState, p: Player): Action {
  const owned = ownedRailroads(state, p.id).sort(
    (a, b) => railroadScore(state, p, a) - railroadScore(state, p, b),
  );
  const r = owned[0];
  if (!r) throw new Error("Bot has nothing to sell");
  return { type: "sellRailroad", player: p.id, railroad: r };
}

function auctionChoice(state: GameState, p: Player): Action {
  const ph = state.phase;
  if (ph.kind !== "auction") throw new Error("Not an auction");
  const bid = nextMinBid(ph);
  const value = getRailroad(ph.railroad).price * 0.8;
  if (bid <= value && p.cash - bid >= reserve(state)) {
    return { type: "bid", player: p.id, amount: bid };
  }
  return { type: "passBid", player: p.id };
}

export function chooseAction(state: GameState, playerId: PlayerId): Action {
  const p = getPlayer(state, playerId);
  const ph = state.phase;
  switch (ph.kind) {
    case "homeRegion":
      return { type: "rollHomeRegion", player: p.id };
    case "homeCity":
      return {
        type: "chooseHome",
        player: p.id,
        city: bestHome(state, ph.region),
      };
    case "startTrip":
      return canDeclare(state, p.id)
        ? { type: "declare", player: p.id }
        : { type: "rollRegion", player: p.id };
    case "chooseRegion": {
      const here = cityOfPlayer(p);
      return {
        type: "pickRegion",
        player: p.id,
        region: here ? bestRegion(here) : ph.rolled,
      };
    }
    case "destCity":
      return { type: "rollCity", player: p.id };
    case "move":
      return { type: "rollMove", player: p.id };
    case "moving":
      return moveStep(state, p);
    case "bonus":
      return { type: "rollBonus", player: p.id };
    case "purchase":
      return purchase(state, p);
    case "debt":
      return sellChoice(state, p);
    case "auction":
      return auctionChoice(state, p);
    case "gameOver":
      throw new Error("Game is over");
  }
}
