import {
  getEdge,
  getRailroad,
  nodeOfCity,
  otherEnd,
  BOARD,
} from "../data/board.ts";
import { getCity } from "../data/cities.ts";
import { REGION_IDS, REGIONS, type RegionId } from "../data/regions.ts";
import { CITY_TABLES, lookup, REGION_TABLE } from "../data/tables.ts";
import { AUCTION_INCREMENT, ROVER_PENALTY } from "./constants.ts";
import {
  activePlayers,
  atHome,
  auctionMinBid,
  bankSalePrice,
  canBuyAnything,
  canBuyRailroad,
  canBuyTrain,
  canDeclare,
  cityOfPlayer,
  currentPlayer,
  feesOwed,
  getPlayer,
  homesTaken,
  legalSteps,
  nextMinBid,
  ownedRailroads,
  payout,
  regionOfPlayer,
  stepRate,
  targetNode,
  trainPrice,
} from "./queries.ts";
import { rollDie } from "./rng.ts";
import { freshTurn } from "./setup.ts";
import type {
  Action,
  ApplyResult,
  Debt,
  GameState,
  LogKind,
  Payee,
  Player,
  Resume,
  RollKind,
  RollRecord,
} from "./types.ts";

const LOG_LIMIT = 300;

class RuleError extends Error {}

function fail(msg: string): never {
  throw new RuleError(msg);
}

export function money(n: number): string {
  return `$${n.toLocaleString("en-US")}`;
}

function nameOf(s: GameState, payee: Payee): string {
  return payee === "bank" ? "the bank" : getPlayer(s, payee).name;
}

function log(
  s: GameState,
  kind: LogKind,
  text: string,
  player: string | null,
  amount?: number,
) {
  s.logSeq++;
  s.log.push({ seq: s.logSeq, turn: s.turnNumber, player, kind, text, amount });
  if (s.log.length > LOG_LIMIT) s.log.splice(0, s.log.length - LOG_LIMIT);
}

function die(s: GameState): number {
  const [v, next] = rollDie(s.rng);
  s.rng = next;
  return v;
}

function recordRoll(
  s: GameState,
  p: Player,
  kind: RollKind,
  white: [number, number] | null,
  red: number | null,
  landed: Pick<RollRecord, "region" | "city" | "void"> = {},
) {
  s.lastRoll = {
    player: p.id,
    kind,
    white,
    red,
    seq: (s.lastRoll?.seq ?? 0) + 1,
    ...landed,
  };
}

function rollTable(s: GameState): {
  parity: "odd" | "even";
  sum: number;
  white: [number, number];
  red: number;
} {
  const red = die(s);
  const white: [number, number] = [die(s), die(s)];
  return {
    parity: red % 2 === 1 ? "odd" : "even",
    sum: white[0] + white[1],
    white,
    red,
  };
}

function transfer(s: GameState, from: Payee, to: Payee, amount: number) {
  if (from !== "bank") getPlayer(s, from).cash -= amount;
  if (to !== "bank") getPlayer(s, to).cash += amount;
}

function checkDeclaredCash(s: GameState, p: Player) {
  if (p.declared && p.cash < s.options.declareAmount) {
    p.declared = false;
    log(
      s,
      "declare",
      `${p.name} dropped below ${money(s.options.declareAmount)} and is no longer declared`,
      p.id,
    );
  }
}

function startTurn(s: GameState) {
  const p = currentPlayer(s);
  s.turn = freshTurn(p);
  if (p.home === null) {
    s.phase = { kind: "homeRegion" };
  } else if (p.destination === null && !p.declared) {
    s.phase = { kind: "startTrip" };
  } else if (p.declared && p.destination === null) {
    s.phase = { kind: "startTrip" };
  } else if (p.at !== null && p.at === targetNode(p)) {
    arrive(s);
  } else {
    s.phase = { kind: "move" };
  }
}

function finishTurn(s: GameState) {
  const p = currentPlayer(s);
  const last = s.turn.usage[s.turn.usage.length - 1];
  if (last)
    p.established =
      last.payee === null ? null : { railroad: last.railroad, rate: last.rate };
  const alive = activePlayers(s);
  if (alive.length <= 1) {
    const w = alive[0];
    s.winner = w?.id ?? null;
    s.phase = { kind: "gameOver" };
    if (w)
      log(s, "win", `${w.name} is the last baron standing and wins!`, w.id);
    return;
  }
  const n = s.players.length;
  let next = s.current;
  for (let i = 0; i < n; i++) {
    next = (next + 1) % n;
    if (!s.players[next]?.out) break;
  }
  s.current = next;
  s.turnNumber++;
  startTurn(s);
}

// Pay this trip's fees (on arrival). Returns false if the player went into debt (phase set to debt).
function settle(s: GameState, resume: Resume): boolean {
  const owed = feesOwed(s);
  if (owed.length === 0) return true;
  return resolveDebt(s, owed, resume);
}

function payAll(s: GameState, p: Player, owed: Debt[]) {
  for (const d of owed) {
    transfer(s, p.id, d.to, d.amount);
    p.tripPaid[d.to] = (p.tripPaid[d.to] ?? 0) + d.amount;
    log(
      s,
      "fee",
      `${p.name} paid ${money(d.amount)} in user fees to ${nameOf(s, d.to)}`,
      p.id,
      d.amount,
    );
  }
  checkDeclaredCash(s, p);
}

function resolveDebt(s: GameState, owed: Debt[], resume: Resume): boolean {
  const p = currentPlayer(s);
  const total = owed.reduce((sum, d) => sum + d.amount, 0);
  if (p.cash >= total) {
    payAll(s, p, owed);
    return true;
  }
  if (ownedRailroads(s, p.id).length > 0) {
    s.phase = { kind: "debt", owed, resume };
    return false;
  }
  bankrupt(s, p, owed);
  return false;
}

function resumeAfterDebt(s: GameState, resume: Resume) {
  if (resume === "purchase") offerPurchase(s);
  else finishTurn(s);
}

// Skip the purchase step when there's nothing the player can afford.
function offerPurchase(s: GameState) {
  if (canBuyAnything(s, currentPlayer(s))) s.phase = { kind: "purchase" };
  else afterPurchase(s);
}

function bankrupt(s: GameState, p: Player, owed: Debt[]) {
  // Creditors are paid in full; the bank covers what the player can't.
  for (const d of owed)
    if (d.to !== "bank") transfer(s, "bank", d.to, d.amount);
  p.cash = 0;
  p.out = true;
  p.declared = false;
  for (const r of ownedRailroads(s, p.id)) s.owners[r] = null;
  log(
    s,
    "out",
    `${p.name} can't pay ${money(owed.reduce((a, d) => a + d.amount, 0))} and is out of the game`,
    p.id,
  );
  finishTurn(s);
}

function arrive(s: GameState) {
  const p = currentPlayer(s);
  if (p.declared) {
    if (!settle(s, "endTurn")) return;
    if (p.declared && p.cash >= s.options.declareAmount) {
      s.winner = p.id;
      s.phase = { kind: "gameOver" };
      log(
        s,
        "win",
        `${p.name} reached home with ${money(p.cash)} and wins the game!`,
        p.id,
      );
      return;
    }
    if (p.declared) {
      p.declared = false;
      log(
        s,
        "declare",
        `${p.name} reached home short of ${money(s.options.declareAmount)}`,
        p.id,
      );
    }
    segmentEnd(s);
    return;
  }
  const dest = p.destination;
  if (dest === null) return;
  const origin = p.declaredFrom ?? p.origin ?? dest;
  const amount = payout(origin, dest);
  p.cash += amount;
  log(
    s,
    "payout",
    `${p.name} delivered ${getCity(origin).name} → ${getCity(dest).name} for ${money(amount)}`,
    p.id,
    amount,
  );
  p.origin = dest;
  p.destination = null;
  p.declaredFrom = null;
  if (!settle(s, "purchase")) return;
  offerPurchase(s);
}

function afterPurchase(s: GameState) {
  if (s.turn.bonusDue && !s.turn.bonusTaken) {
    s.turn.bonusAfterArrival = true;
    s.turn.usedEdges = [];
    s.phase = { kind: "startTrip" };
  } else {
    endTurn(s);
  }
}

// Fees aren't paid at the end of a turn; they wait for arrival.
function endTurn(s: GameState) {
  finishTurn(s);
}

function segmentEnd(s: GameState) {
  if (s.turn.bonusDue && !s.turn.bonusTaken) beginBonus(s);
  else endTurn(s);
}

// The colored die is rolled with the white dice, so the bonus moves start right away.
// Saves from before that still wait in the bonus phase for a separate roll.
function beginBonus(s: GameState) {
  const red = s.turn.red;
  if (red === null) {
    s.phase = { kind: "bonus" };
    return;
  }
  s.turn.movesLeft = red;
  s.turn.bonusTaken = true;
  s.phase = { kind: "moving" };
  afterMovesChange(s);
}

function afterMovesChange(s: GameState) {
  if (legalSteps(s).length === 0) {
    if (s.turn.bonusTaken || !s.turn.bonusDue) endTurn(s);
    else beginBonus(s);
  }
}

function startAuction(
  s: GameState,
  seller: Player,
  railroad: string,
  owed: Debt[],
  resume: Resume,
) {
  const n = s.players.length;
  const idx = s.players.findIndex((q) => q.id === seller.id);
  const bidders: string[] = [];
  for (let i = 1; i < n; i++) {
    const q = s.players[(idx + i) % n];
    if (q && !q.out) bidders.push(q.id);
  }
  const r = getRailroad(railroad);
  log(s, "sell", `${seller.name} put the ${r.name} up for auction`, seller.id);
  if (bidders.length === 0) {
    bankBuys(s, seller, railroad);
    afterSale(s, owed, resume);
    return;
  }
  s.phase = {
    kind: "auction",
    railroad,
    seller: seller.id,
    minBid: auctionMinBid(r.price),
    highBid: null,
    highBidder: null,
    bidders,
    turn: 0,
    passes: 0,
    owed,
    resume,
  };
}

function bankBuys(s: GameState, seller: Player, railroad: string) {
  const r = getRailroad(railroad);
  const amount = bankSalePrice(railroad);
  seller.cash += amount;
  s.owners[railroad] = null;
  log(
    s,
    "sell",
    `The bank bought the ${r.name} from ${seller.name} for ${money(amount)}`,
    seller.id,
    amount,
  );
}

function afterSale(s: GameState, owed: Debt[], resume: Resume) {
  if (resolveDebt(s, owed, resume)) resumeAfterDebt(s, resume);
}

type Handler<T extends Action["type"]> = (
  s: GameState,
  p: Player,
  a: Extract<Action, { type: T }>,
) => void;

const handlers: { [K in Action["type"]]: Handler<K> } = {
  rollHomeRegion(s, p) {
    if (s.phase.kind !== "homeRegion")
      fail("Not time to roll for a home region");
    const r = rollTable(s);
    const region = lookup(REGION_TABLE, r.parity, r.sum);
    recordRoll(s, p, "homeRegion", r.white, r.red, { region });
    log(
      s,
      "roll",
      `${p.name} rolled ${r.parity} ${r.sum}: home region ${REGIONS[region].name}`,
      p.id,
    );
    s.phase = { kind: "homeCity", region };
  },

  rollHomeCity(s, p) {
    if (s.phase.kind !== "homeCity") fail("Not time to roll for a home city");
    const r = rollTable(s);
    const city = lookup(CITY_TABLES[s.phase.region], r.parity, r.sum);
    const taken = homesTaken(s).includes(city);
    recordRoll(s, p, "homeCity", r.white, r.red, {
      region: s.phase.region,
      city,
      void: taken,
    });
    const name = getCity(city).name;
    if (taken) {
      log(
        s,
        "roll",
        `${p.name} rolled ${r.parity} ${r.sum}: ${name}, already someone's home. Roll again.`,
        p.id,
      );
      return;
    }
    p.home = city;
    p.origin = null;
    p.at = nodeOfCity(city);
    s.turn.path = [p.at];
    log(
      s,
      "roll",
      `${p.name} rolled ${r.parity} ${r.sum}: home city ${name}`,
      p.id,
    );
    s.phase = { kind: "startTrip" };
  },

  declare(s, p) {
    if (!canDeclare(s, p.id)) fail("You cannot declare now");
    const here = cityOfPlayer(p);
    if (here === null) fail("Not in a city");
    if (atHome(p)) {
      s.winner = p.id;
      s.phase = { kind: "gameOver" };
      log(
        s,
        "win",
        `${p.name} declared at home with ${money(p.cash)} and wins the game!`,
        p.id,
      );
      return;
    }
    p.declared = true;
    p.declaredFrom = here;
    log(
      s,
      "declare",
      `${p.name} declared for home (${getCity(p.home ?? here).name})!`,
      p.id,
    );
  },

  rollRegion(s, p) {
    if (s.phase.kind !== "startTrip")
      fail("Not time to roll for a destination");
    const r = rollTable(s);
    const region = lookup(REGION_TABLE, r.parity, r.sum);
    recordRoll(s, p, "region", r.white, r.red, { region });
    log(
      s,
      "roll",
      `${p.name} rolled ${r.parity} ${r.sum}: region ${REGIONS[region].name}`,
      p.id,
    );
    s.phase =
      region === regionOfPlayer(p)
        ? { kind: "chooseRegion", rolled: region }
        : { kind: "destCity", region };
  },

  pickRegion(s, p, a) {
    if (s.phase.kind !== "chooseRegion") fail("Not time to pick a region");
    if (!REGION_IDS.includes(a.region)) fail("Unknown region");
    if (a.region !== s.phase.rolled)
      log(
        s,
        "info",
        `${p.name} picked ${REGIONS[a.region].name} instead`,
        p.id,
      );
    s.phase = { kind: "destCity", region: a.region };
  },

  rollCity(s, p) {
    if (s.phase.kind !== "destCity") fail("Not time to roll for a city");
    const r = rollTable(s);
    const region: RegionId = s.phase.region;
    const city = lookup(CITY_TABLES[region], r.parity, r.sum);
    // Rolling the city you're in, or its twin on the same dot, loses the turn.
    const lost = nodeOfCity(city) === p.at;
    recordRoll(s, p, "city", r.white, r.red, { region, city, void: lost });
    const here = cityOfPlayer(p);
    if (lost) {
      log(
        s,
        "roll",
        `${p.name} rolled ${r.parity} ${r.sum}: ${getCity(city).name}, where they already are. Turn lost.`,
        p.id,
      );
      endTurn(s);
      return;
    }
    p.destination = city;
    p.origin = here;
    // New trip: owners are charged afresh. The finished trip's fees were settled on arrival.
    p.tripOwed = {};
    p.tripPaid = {};
    s.turn.usage = [];
    const label = p.declared ? "alternate destination" : "destination";
    log(
      s,
      "roll",
      `${p.name} rolled ${r.parity} ${r.sum}: ${label} ${getCity(city).name}`,
      p.id,
    );
    if (s.turn.bonusAfterArrival) beginBonus(s);
    else s.phase = { kind: "move" };
  },

  rollMove(s, p) {
    if (s.phase.kind !== "move") fail("Not time to roll for movement");
    const white: [number, number] = [die(s), die(s)];
    const doubles = white[0] === white[1];
    const t = s.turn;
    t.white = white;
    t.movesLeft = white[0] + white[1];
    t.bonusDue =
      (white[0] === 6 && white[1] === 6) ||
      (t.trainAtStart === "express" && doubles) ||
      t.trainAtStart === "superchief";
    t.red = t.bonusDue ? die(s) : null;
    recordRoll(s, p, "move", white, t.red);
    log(
      s,
      "roll",
      `${p.name} rolled ${white[0]} + ${white[1]} = ${t.movesLeft}${t.red === null ? "" : `, bonus ${t.red}`}`,
      p.id,
    );
    s.phase = { kind: "moving" };
    afterMovesChange(s);
  },

  rollBonus(s, p) {
    if (s.phase.kind !== "bonus") fail("No bonus roll due");
    const red = die(s);
    s.turn.red = red;
    s.turn.movesLeft = red;
    s.turn.bonusTaken = true;
    recordRoll(s, p, "bonus", null, red);
    log(s, "roll", `${p.name} rolled a bonus ${red}`, p.id);
    s.phase = { kind: "moving" };
    afterMovesChange(s);
  },

  step(s, p, a) {
    if (s.phase.kind !== "moving") fail("Not moving");
    if (!legalSteps(s).includes(a.edge))
      fail("That railroad is not available here");
    const edge = getEdge(a.edge);
    const from = p.at;
    if (from === null) fail("Train is not on the board");
    const rate = stepRate(s, p.id, a.edge);
    const t = s.turn;
    if (t.establishedActive && p.established?.railroad !== edge.railroad)
      t.establishedActive = false;
    p.at = otherEnd(edge, from);
    t.usedEdges.push(a.edge);
    t.path.push(p.at);
    t.usage.push({
      railroad: edge.railroad,
      payee: rate.payee,
      rate: rate.rate,
    });
    if (rate.payee !== null && rate.rate > 0)
      p.tripOwed[rate.payee] = Math.max(p.tripOwed[rate.payee] ?? 0, rate.rate);
    // Passing through a crossing is free; the move is spent on the dot after it.
    if (!BOARD.nodes[p.at]?.crossing) t.movesLeft--;

    for (const q of s.players) {
      if (q.id === p.id || q.out || !q.declared || q.at !== p.at) continue;
      transfer(s, q.id, p.id, ROVER_PENALTY);
      q.declared = false;
      log(
        s,
        "rover",
        `${p.name} caught ${q.name}'s declared train and collected ${money(ROVER_PENALTY)}!`,
        p.id,
        ROVER_PENALTY,
      );
    }

    if (p.at === targetNode(p)) {
      arrive(s);
      return;
    }
    if (t.movesLeft === 0) {
      segmentEnd(s);
      return;
    }
    afterMovesChange(s);
  },

  buyRailroad(s, p, a) {
    if (s.phase.kind !== "purchase")
      fail("You can only buy right after a payoff");
    const r = getRailroad(a.railroad);
    if (s.owners[r.id] !== null) fail(`${r.name} is not for sale`);
    if (!canBuyRailroad(s, p, r.id)) fail(`Not enough cash for the ${r.name}`);
    p.cash -= r.price;
    s.owners[r.id] = p.id;
    if (
      BOARD.railroads.every((x) => s.owners[x.id] !== null) &&
      !s.allSoldOnce
    ) {
      s.allSoldOnce = true;
      log(
        s,
        "info",
        "Every railroad has been sold: user fees for other players’ railroads are now $10,000",
        null,
      );
    }
    log(
      s,
      "buy",
      `${p.name} bought the ${r.name} for ${money(r.price)}`,
      p.id,
      r.price,
    );
    afterPurchase(s);
  },

  buyTrain(s, p, a) {
    if (s.phase.kind !== "purchase")
      fail("You can only buy right after a payoff");
    if (!canBuyTrain(p, a.train)) fail("You cannot buy that train");
    const price = trainPrice(a.train);
    p.cash -= price;
    p.train = a.train;
    log(
      s,
      "buy",
      `${p.name} bought ${a.train === "express" ? "an Express" : "a Super Chief"} for ${money(price)}`,
      p.id,
      price,
    );
    afterPurchase(s);
  },

  skipPurchase(s) {
    if (s.phase.kind !== "purchase") fail("Nothing to skip");
    afterPurchase(s);
  },

  sellRailroad(s, p, a) {
    if (s.phase.kind !== "debt")
      fail("You can only sell when you owe more than you have");
    if (s.owners[a.railroad] !== p.id) fail("You do not own that railroad");
    startAuction(s, p, a.railroad, s.phase.owed, s.phase.resume);
  },

  sellToBank(s, p, a) {
    if (s.phase.kind !== "debt")
      fail("You can only sell when you owe more than you have");
    if (s.owners[a.railroad] !== p.id) fail("You do not own that railroad");
    const { owed, resume } = s.phase;
    bankBuys(s, p, a.railroad);
    afterSale(s, owed, resume);
  },

  bid(s, p, a) {
    const ph = s.phase;
    if (ph.kind !== "auction") fail("No auction running");
    const min = nextMinBid(ph);
    if (a.amount < min) fail(`Minimum bid is ${money(min)}`);
    if (a.amount % AUCTION_INCREMENT !== 0)
      fail(`Bids are in steps of ${money(AUCTION_INCREMENT)}`);
    if (a.amount > p.cash) fail("Not enough cash for that bid");
    ph.highBid = a.amount;
    ph.highBidder = p.id;
    ph.passes = 0;
    log(s, "info", `${p.name} bid ${money(a.amount)}`, p.id, a.amount);
    advanceBidder(ph);
  },

  passBid(s, p) {
    const ph = s.phase;
    if (ph.kind !== "auction") fail("No auction running");
    ph.passes++;
    log(s, "info", `${p.name} passed`, p.id);
    const needed =
      ph.highBidder === null ? ph.bidders.length : ph.bidders.length - 1;
    if (ph.passes < needed) {
      advanceBidder(ph);
      return;
    }
    const seller = getPlayer(s, ph.seller);
    const r = getRailroad(ph.railroad);
    if (ph.highBidder === null || ph.highBid === null) {
      bankBuys(s, seller, ph.railroad);
    } else {
      transfer(s, ph.highBidder, seller.id, ph.highBid);
      s.owners[ph.railroad] = ph.highBidder;
      log(
        s,
        "sell",
        `${getPlayer(s, ph.highBidder).name} won the ${r.name} for ${money(ph.highBid)}`,
        ph.highBidder,
        ph.highBid,
      );
    }
    const { owed, resume } = ph;
    afterSale(s, owed, resume);
  },
};

function advanceBidder(ph: Extract<GameState["phase"], { kind: "auction" }>) {
  const n = ph.bidders.length;
  for (let i = 0; i < n; i++) {
    ph.turn = (ph.turn + 1) % n;
    if (ph.bidders[ph.turn] !== ph.highBidder) return;
  }
}

export function apply(state: GameState, action: Action): ApplyResult {
  if (state.phase.kind === "gameOver") return { error: "The game is over" };
  const expected =
    state.phase.kind === "auction"
      ? state.phase.bidders[state.phase.turn]
      : currentPlayer(state).id;
  if (action.player !== expected) return { error: "Not your turn" };
  const s = structuredClone(state);
  const p = getPlayer(s, action.player);
  try {
    const handler = handlers[action.type] as Handler<typeof action.type>;
    handler(s, p, action as never);
  } catch (e) {
    if (e instanceof RuleError) return { error: e.message };
    throw e;
  }
  return { state: s };
}

// Brings an older save up to date. Saves from before fees were settled on arrival lack tripOwed,
// and may sit in an end-of-turn debt mid-trip: that debt goes onto the trip's bill instead.
export function upgradeSave(state: GameState): GameState {
  const s = structuredClone(state);
  for (const p of s.players) {
    if (p.tripOwed) continue;
    p.tripOwed = { ...p.tripPaid };
  }
  const p = currentPlayer(s);
  const ph = s.phase;
  if (
    ph.kind === "debt" &&
    ph.resume === "endTurn" &&
    p.at !== null &&
    p.at !== targetNode(p)
  ) {
    for (const d of ph.owed)
      p.tripOwed[d.to] = (p.tripPaid[d.to] ?? 0) + d.amount;
    finishTurn(s);
  }
  return s;
}
