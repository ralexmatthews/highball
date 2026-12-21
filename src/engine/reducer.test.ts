import { describe, expect, it } from "vitest";
import { BOARD, getRailroad, nodeOfCity } from "../data/board.ts";
import type { City } from "../data/cities.ts";
import type { RegionId } from "../data/regions.ts";
import {
  CITY_TABLES,
  REGION_TABLE,
  type Parity,
  type Table,
} from "../data/tables.ts";
import {
  BANK_FEE,
  EXPRESS_PRICE,
  FOREIGN_FEE,
  FOREIGN_FEE_ALL_SOLD,
  ROVER_PENALTY,
  STARTING_CASH,
  SUPERCHIEF_PRICE,
} from "./constants.ts";
import {
  bankSalePrice,
  cashThreshold,
  cashVisible,
  actor,
  canDeclare,
  legalSteps,
  payout,
  stepExtraFee,
} from "./queries.ts";
import { apply, upgradeSave } from "./reducer.ts";
import { createGame, freshTurn } from "./setup.ts";
import {
  legEdges,
  midGame,
  moveCount,
  moves,
  must,
  newGame,
  rngFor,
  walk,
} from "./testUtils.ts";
import type { GameState } from "./types.ts";

function slotFor<T extends string>(
  table: Table<T>,
  id: T,
): { parity: Parity; sum: number } {
  for (const parity of ["odd", "even"] as const) {
    const i = table[parity].indexOf(id);
    if (i >= 0) return { parity, sum: i + 2 };
  }
  throw new Error(`${id} not in table`);
}

function tableDice(parity: Parity, sum: number): number[] {
  const red = parity === "odd" ? 1 : 2;
  const w1 = Math.max(1, sum - 6);
  return [red, w1, sum - w1];
}

function regionDice(region: RegionId): number[] {
  const { parity, sum } = slotFor(REGION_TABLE, region);
  return tableDice(parity, sum);
}

function cityDice(region: RegionId, city: string): number[] {
  const { parity, sum } = slotFor(CITY_TABLES[region], city);
  return tableDice(parity, sum);
}

function withDice(s: GameState, dice: number[]): GameState {
  return { ...s, rng: rngFor(dice) };
}

// Rock Island from Kansas City to Oklahoma City.
function kcToOklahomaCity() {
  return legEdges("Kansas City", "Oklahoma City", "ri");
}

const P0 = "p0";
const P1 = "p1";
const P2 = "p2";

describe("setup", () => {
  it("creates players with starting cash and a freight", () => {
    const s = newGame(4);
    expect(s.players).toHaveLength(4);
    for (const p of s.players) {
      expect(p.cash).toBe(STARTING_CASH);
      expect(p.train).toBe("freight");
    }
    expect(s.phase.kind).toBe("homeRegion");
    expect(Object.values(s.owners).every((o) => o === null)).toBe(true);
  });

  it("rejects bad player counts and duplicate colors", () => {
    expect(() => newGame(1)).toThrow(/players/);
    expect(() => newGame(7)).toThrow(/players/);
    expect(() =>
      createGame({
        seed: 1,
        declareAmount: 200_000,
        players: [
          { name: "a", color: "red", isBot: false },
          { name: "b", color: "red", isBot: true },
        ],
      }),
    ).toThrow(/Colors/);
  });

  it("rolls a home region then a home city in it, like a destination", () => {
    let s = withDice(newGame(2), [
      ...regionDice("North Central"),
      ...cityDice("North Central", "Chicago"),
    ]);
    s = must(s, { type: "rollHomeRegion", player: P0 });
    expect(s.phase).toEqual({ kind: "homeCity", region: "North Central" });
    s = must(s, { type: "rollHomeCity", player: P0 });
    expect(s.players[0]!.home).toBe("Chicago");
    expect(s.players[0]!.at).toBe(nodeOfCity("Chicago"));
    expect(s.lastRoll?.kind).toBe("homeCity");
    // Destination is rolled in the same first turn.
    expect(s.phase.kind).toBe("startTrip");
  });

  it("rerolls a home city that is already someone's home", () => {
    let s = newGame(2);
    s.players[1]!.home = "Chicago";
    s = withDice(s, [
      ...regionDice("North Central"),
      ...cityDice("North Central", "Chicago"),
    ]);
    s = must(s, { type: "rollHomeRegion", player: P0 });
    s = must(s, { type: "rollHomeCity", player: P0 });
    expect(s.players[0]!.home).toBeNull();
    expect(s.phase).toEqual({ kind: "homeCity", region: "North Central" });
    s = withDice(s, cityDice("North Central", "Detroit"));
    s = must(s, { type: "rollHomeCity", player: P0 });
    expect(s.players[0]!.home).toBe("Detroit");
    expect(s.phase.kind).toBe("startTrip");
  });

  it("only rolls a home city after the home region", () => {
    const s = newGame(2);
    expect(apply(s, { type: "rollHomeCity", player: P0 }).error).toMatch(
      /Not time/,
    );
  });

  it("rejects actions from the wrong player", () => {
    const s = newGame(2);
    expect(apply(s, { type: "rollHomeRegion", player: P1 }).error).toBe(
      "Not your turn",
    );
    expect(actor(s)).toBe(P0);
  });
});

describe("destinations", () => {
  it("rolls region then city and starts the trip", () => {
    let s = midGame(["Chicago", "Boston"]);
    s = withDice(s, [
      ...regionDice("North West"),
      ...cityDice("North West", "Seattle"),
    ]);
    s = must(s, { type: "rollRegion", player: P0 });
    expect(s.phase).toEqual({ kind: "destCity", region: "North West" });
    s = must(s, { type: "rollCity", player: P0 });
    expect(s.players[0]!.destination).toBe("Seattle");
    expect(s.players[0]!.origin).toBe("Chicago");
    expect(s.phase.kind).toBe("move");
  });

  it("lets the player pick any region when the rolled region is their own", () => {
    let s = midGame(["Chicago", "Boston"]);
    s = withDice(s, regionDice("North Central"));
    s = must(s, { type: "rollRegion", player: P0 });
    expect(s.phase).toEqual({ kind: "chooseRegion", rolled: "North Central" });
    s = must(s, { type: "pickRegion", player: P0, region: "South Central" });
    expect(s.phase).toEqual({ kind: "destCity", region: "South Central" });
  });

  it("loses the turn when the destination is the current city", () => {
    let s = midGame(["Chicago", "Boston"]);
    s = withDice(s, regionDice("North Central"));
    s = must(s, { type: "rollRegion", player: P0 });
    s = must(s, { type: "pickRegion", player: P0, region: "North Central" });
    s = withDice(s, cityDice("North Central", "Chicago"));
    s = must(s, { type: "rollCity", player: P0 });
    expect(s.players[0]!.destination).toBeNull();
    expect(s.current).toBe(1);
    expect(s.lastRoll).toMatchObject({
      kind: "city",
      city: "Chicago",
      void: true,
    });
  });

  it("records where region and city rolls landed", () => {
    let s = midGame(["Chicago", "Boston"]);
    s = withDice(s, [
      ...regionDice("North West"),
      ...cityDice("North West", "Seattle"),
    ]);
    s = must(s, { type: "rollRegion", player: P0 });
    expect(s.lastRoll).toMatchObject({ kind: "region", region: "North West" });
    expect(s.lastRoll?.city).toBeUndefined();
    s = must(s, { type: "rollCity", player: P0 });
    expect(s.lastRoll).toMatchObject({
      kind: "city",
      region: "North West",
      city: "Seattle",
      void: false,
    });
  });
});

describe("movement", () => {
  it("moves exactly the roll, runs up the bank fee and ends the turn without paying yet", () => {
    // Chicago → St. Louis on GM&O, heading for New Orleans.
    let s = midGame(["Chicago", "Boston"], { destination: "New Orleans" });
    const route = legEdges("Chicago", "St. Louis", "gmo");
    const roll = Math.min(moveCount(route), 5);
    s = withDice(s, [roll - 1, 1]);
    s = must(s, { type: "rollMove", player: P0 });
    expect(s.turn.movesLeft).toBe(roll);
    s = walk(s, moves(route, roll));
    expect(s.current).toBe(1);
    expect(s.players[0]!.cash).toBe(STARTING_CASH);
    expect(s.players[0]!.tripOwed).toEqual({ bank: BANK_FEE });
  });

  it("stops on arrival, pays the payoff and offers a purchase", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "St. Louis" });
    const route = legEdges("Chicago", "St. Louis", "gmo");
    s = withDice(s, [5, 6]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, route);
    const pay = payout("Chicago", "St. Louis");
    expect(s.phase.kind).toBe("purchase");
    expect(s.players[0]!.cash).toBe(STARTING_CASH + pay - BANK_FEE);
    expect(s.players[0]!.destination).toBeNull();
    expect(s.players[0]!.origin).toBe("St. Louis");
    expect(s.turn.movesLeft).toBeGreaterThan(0);
    expect(legalSteps(s)).toEqual([]);
  });

  it("skips the purchase when nothing is affordable", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "St. Louis" });
    s.players[0]!.cash = BANK_FEE - payout("Chicago", "St. Louis");
    s.players[0]!.train = "superchief";
    s.turn.trainAtStart = "superchief";
    s = withDice(s, [5, 6, 1]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, legEdges("Chicago", "St. Louis", "gmo"));
    expect(s.phase.kind).toBe("startTrip");
    expect(s.turn.bonusAfterArrival).toBe(true);
  });

  it("rejects edges that are not at the train", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "New Orleans" });
    s = withDice(s, [2, 3]);
    s = must(s, { type: "rollMove", player: P0 });
    const far = legEdges("Houston", "New Orleans", "sp")[0]!;
    expect(apply(s, { type: "step", player: P0, edge: far }).error).toMatch(
      /not available/,
    );
  });

  it("enforces the once-per-turn rule per railroad link", () => {
    // Two railroads running the same pair of dots.
    const byPair = new Map<string, number[]>();
    for (const e of BOARD.edges) {
      const key = `${Math.min(e.a, e.b)}-${Math.max(e.a, e.b)}`;
      byPair.set(key, [...(byPair.get(key) ?? []), e.id]);
    }
    const [out, back] = [...byPair.values()].find((ids) => ids.length >= 2)!;
    const start = BOARD.edges[out!]!.a;
    let s = midGame(["Chicago", "Boston"], { destination: "Miami" });
    s.players[0]!.at = start;
    s = withDice(s, [2, 1]);
    s = must(s, { type: "rollMove", player: P0 });
    s = must(s, { type: "step", player: P0, edge: out! });
    expect(legalSteps(s)).not.toContain(out);
    // Same dots, other railroad: allowed.
    expect(legalSteps(s)).toContain(back);
    s = must(s, { type: "step", player: P0, edge: back! });
    expect(s.players[0]!.at).toBe(start);
  });
});

describe("bonus turns", () => {
  function rollWith(
    train: "freight" | "express" | "superchief",
    white: [number, number],
    red = 4,
  ) {
    let s = midGame(["Chicago", "Boston"], { destination: "New Orleans" });
    s.players[0]!.train = train;
    s.turn.trainAtStart = train;
    s = withDice(s, [...white, red]);
    return must(s, { type: "rollMove", player: P0 });
  }

  it("freight gets a bonus only on boxcars", () => {
    expect(rollWith("freight", [6, 6]).turn.bonusDue).toBe(true);
    expect(rollWith("freight", [3, 3]).turn.bonusDue).toBe(false);
  });

  it("express gets a bonus on any doubles", () => {
    expect(rollWith("express", [3, 3]).turn.bonusDue).toBe(true);
    expect(rollWith("express", [3, 4]).turn.bonusDue).toBe(false);
  });

  it("super chief always gets a bonus", () => {
    expect(rollWith("superchief", [1, 2]).turn.bonusDue).toBe(true);
  });

  it("rolls the colored die with the white dice when a bonus is due", () => {
    const s = rollWith("superchief", [1, 2], 5);
    expect(s.turn.red).toBe(5);
    expect(s.lastRoll?.white).toEqual([1, 2]);
    expect(s.lastRoll?.red).toBe(5);
    expect(rollWith("freight", [1, 2]).turn.red).toBeNull();
  });

  it("uses the train owned at the start of the turn", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "New Orleans" });
    s.players[0]!.train = "superchief";
    s = withDice(s, [1, 2]);
    s = must(s, { type: "rollMove", player: P0 });
    expect(s.turn.bonusDue).toBe(false);
  });

  it("moves the colored die after the normal roll", () => {
    let s = rollWith("superchief", [1, 2], 2);
    const route = legEdges("Chicago", "Mobile", "gmo");
    s = walk(s, moves(route, 3));
    expect(s.phase.kind).toBe("moving");
    expect(s.turn.bonusTaken).toBe(true);
    expect(s.turn.movesLeft).toBe(2);
    s = walk(s, moves(route, 2, 3));
    expect(s.current).toBe(1);
  });

  it("still takes a separate bonus roll in older saves", () => {
    let s = rollWith("superchief", [1, 2], 2);
    s.turn.red = null;
    s = walk(s, moves(legEdges("Chicago", "Mobile", "gmo"), 3));
    expect(s.phase.kind).toBe("bonus");
    s = withDice(s, [3]);
    s = must(s, { type: "rollBonus", player: P0 });
    expect(s.turn.movesLeft).toBe(3);
  });

  it("starts the next trip with the bonus after arriving mid-turn", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "St. Louis" });
    s.players[0]!.train = "superchief";
    s.turn.trainAtStart = "superchief";
    s = withDice(s, [6, 5, 1]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, legEdges("Chicago", "St. Louis", "gmo"));
    expect(s.phase.kind).toBe("purchase");
    s = must(s, { type: "skipPurchase", player: P0 });
    expect(s.phase.kind).toBe("startTrip");
    expect(s.turn.usedEdges).toEqual([]);
    s = withDice(s, [
      ...regionDice("North West"),
      ...cityDice("North West", "Seattle"),
    ]);
    s = must(s, { type: "rollRegion", player: P0 });
    s = must(s, { type: "rollCity", player: P0 });
    expect(s.phase.kind).toBe("moving");
    expect(s.turn.movesLeft).toBe(1);
    expect(s.current).toBe(0);
  });
});

describe("user fees", () => {
  function rideChicagoStLouis(setup: (s: GameState) => void, steps?: number) {
    let s = midGame(["Chicago", "Boston", "Miami"], {
      destination: "New Orleans",
    });
    setup(s);
    const route = legEdges("Chicago", "St. Louis", "gmo");
    const n = steps ?? moveCount(route);
    s = withDice(s, [n - 1, 1]);
    s = must(s, { type: "rollMove", player: P0 });
    return walk(s, moves(route, n));
  }

  it("is free on your own railroad", () => {
    const s = rideChicagoStLouis((g) => (g.owners["gmo"] = P0));
    expect(s.players[0]!.tripOwed).toEqual({});
  });

  it("owes another player for their railroad, payable on arrival", () => {
    const s = rideChicagoStLouis((g) => (g.owners["gmo"] = P1));
    expect(s.players[0]!.tripOwed).toEqual({ [P1]: FOREIGN_FEE });
    expect(s.players[0]!.cash).toBe(STARTING_CASH);
    expect(s.players[1]!.cash).toBe(STARTING_CASH);
  });

  it("settles the trip's fees on arrival, after the payoff", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "St. Louis" });
    s.players[0]!.cash = EXPRESS_PRICE;
    s = withDice(s, [6, 5]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, legEdges("Chicago", "St. Louis", "gmo"));
    expect(s.phase.kind).toBe("purchase");
    expect(s.players[0]!.cash).toBe(
      EXPRESS_PRICE + payout("Chicago", "St. Louis") - BANK_FEE,
    );
    expect(s.players[0]!.tripPaid).toEqual({ bank: BANK_FEE });
  });

  it("owes each owner only once, whichever of their lines you ride", () => {
    let s = midGame(["St. Louis", "Boston", "Miami"], {
      destination: "Denver",
    });
    s.owners["mp"] = P1;
    s.owners["ri"] = P1;
    const route = [
      ...legEdges("St. Louis", "Kansas City", "mp"),
      kcToOklahomaCity()[0]!,
      ...kcToOklahomaCity().slice(1),
    ];
    const n = Math.min(moveCount(route), 11);
    s = withDice(s, [n - 6 > 0 ? n - 6 : 1, n - 6 > 0 ? 6 : n - 1]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, moves(route, n));
    expect(s.players[0]!.tripOwed).toEqual({ [P1]: FOREIGN_FEE });
  });

  it("owes the bank and each different owner", () => {
    let s = midGame(["St. Louis", "Boston", "Miami"], {
      destination: "Denver",
    });
    s.owners["mp"] = P1;
    const a = legEdges("St. Louis", "Kansas City", "mp");
    const b = kcToOklahomaCity();
    s = withDice(s, [moveCount(a), 1]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, [...a, b[0]!]);
    expect(s.players[0]!.tripOwed).toEqual({
      [P1]: FOREIGN_FEE,
      bank: BANK_FEE,
    });
    s = midGame(["St. Louis", "Boston", "Miami"], { destination: "Denver" });
    s.owners["mp"] = P1;
    s.owners["ri"] = P2;
    s = withDice(s, [moveCount(a), 1]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, [...a, b[0]!]);
    expect(s.players[0]!.tripOwed).toEqual({
      [P1]: FOREIGN_FEE,
      [P2]: FOREIGN_FEE,
    });
  });

  it("charges $10,000 once every railroad has been sold, even after a sale back to the bank", () => {
    let s = midGame(["Chicago", "Boston", "Miami"], {
      destination: "St. Louis",
    });
    for (const r of BOARD.railroads) s.owners[r.id] = P2;
    s.owners["gmo"] = null;
    s.players[0]!.cash = 100_000;
    s = withDice(s, [6, 5]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, legEdges("Chicago", "St. Louis", "gmo"));
    s = must(s, { type: "buyRailroad", player: P0, railroad: "gmo" });
    expect(s.allSoldOnce).toBe(true);
    s.owners["prr"] = null;
    expect(s.allSoldOnce).toBe(true);
  });

  it("uses the $10,000 fee for foreign lines after all are sold", () => {
    const s = rideChicagoStLouis((g) => {
      g.owners["gmo"] = P1;
      g.allSoldOnce = true;
    });
    expect(s.players[0]!.tripOwed).toEqual({ [P1]: FOREIGN_FEE_ALL_SOLD });
  });

  it("keeps an established train on the old rate while it stays on the line", () => {
    const route = legEdges("Chicago", "Mobile", "gmo");
    // Turn 1: ride two dots of bank-owned GM&O.
    let s = midGame(["Chicago", "Boston"], { destination: "New Orleans" });
    s = withDice(s, [1, 1]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, moves(route, 2));
    expect(s.players[0]!.established).toEqual({
      railroad: "gmo",
      rate: BANK_FEE,
    });
    // p1 buys GM&O before p0's next turn.
    s.owners["gmo"] = P1;
    // Skip p1's turn.
    s.current = 0;
    s.turn = {
      ...s.turn,
      usedEdges: [],
      usage: [],
      establishedActive: true,
      movesLeft: 0,
    };
    s.phase = { kind: "move" };
    s = withDice(s, [1, 1]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, moves(route, 2, 2));
    expect(s.players[0]!.tripOwed).toEqual({ bank: BANK_FEE, [P1]: BANK_FEE });
  });

  it("charges the bank and each owner once per trip, however many turns it takes", () => {
    // Bank GM&O, then p1's MoPac, then p0's own Rock Island, two dots a turn.
    let s = midGame(["Chicago", "Boston", "Miami"], {
      destination: "Oklahoma City",
    });
    s.owners["mp"] = P1;
    s.owners["ri"] = P0;
    const route = [
      ...legEdges("Chicago", "St. Louis", "gmo"),
      ...legEdges("St. Louis", "Kansas City", "mp"),
      ...kcToOklahomaCity(),
    ];
    let turns = 0;
    for (let done = 0; s.players[0]!.destination !== null; done += 2) {
      s.current = 0;
      s.turn = freshTurn(s.players[0]!);
      s.phase = { kind: "move" };
      s = withDice(s, [1, 1]);
      s = must(s, { type: "rollMove", player: P0 });
      s = walk(s, moves(route, 2, done));
      turns++;
    }
    expect(turns).toBeGreaterThan(4);
    expect(s.players[0]!.cash).toBe(
      STARTING_CASH +
        payout("Chicago", "Oklahoma City") -
        BANK_FEE -
        FOREIGN_FEE,
    );
    expect(s.players[1]!.cash).toBe(STARTING_CASH + FOREIGN_FEE);
  });

  it("doesn't charge or quote a fee to an owner already owed this trip", () => {
    const s = rideChicagoStLouis((g) => {
      g.owners["gmo"] = P1;
      g.players[0]!.tripOwed = { [P1]: FOREIGN_FEE };
      expect(
        stepExtraFee(g, P0, legEdges("Chicago", "St. Louis", "gmo")[0]!).extra,
      ).toBe(0);
    });
    expect(s.players[0]!.tripOwed).toEqual({ [P1]: FOREIGN_FEE });
  });

  it("starts charging afresh when the next trip begins", () => {
    let s = midGame(["Chicago", "Boston"]);
    s.players[0]!.tripOwed = { [P1]: FOREIGN_FEE, bank: BANK_FEE };
    s.players[0]!.tripPaid = { [P1]: FOREIGN_FEE, bank: BANK_FEE };
    s = withDice(s, [
      ...regionDice("South Central"),
      ...cityDice("South Central", "New Orleans"),
    ]);
    s = must(s, { type: "rollRegion", player: P0 });
    s = must(s, { type: "rollCity", player: P0 });
    expect(s.players[0]!.destination).toBe("New Orleans");
    expect(s.players[0]!.tripOwed).toEqual({});
    expect(s.players[0]!.tripPaid).toEqual({});
  });

  it("loses establishment after riding another line", () => {
    let s = midGame(["St. Louis", "Boston"], {
      destination: "New Orleans",
    });
    s.players[0]!.established = { railroad: "prr", rate: BANK_FEE };
    s.owners["gmo"] = P1;
    s.turn.establishedActive = true;
    s = withDice(s, [1, 1]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, moves(legEdges("St. Louis", "Mobile", "gmo"), 2));
    expect(s.players[0]!.tripOwed).toEqual({ [P1]: FOREIGN_FEE });
  });
});

describe("purchasing", () => {
  function atPurchase(cash = 60_000): GameState {
    let s = midGame(["Chicago", "Boston"], { destination: "St. Louis" });
    s.players[0]!.cash = cash;
    s = withDice(s, [6, 5]);
    s = must(s, { type: "rollMove", player: P0 });
    return walk(s, legEdges("Chicago", "St. Louis", "gmo"));
  }

  it("only allows buying right after a payoff", () => {
    const s = midGame(["Chicago", "Boston"], { destination: "St. Louis" });
    expect(
      apply(s, { type: "buyRailroad", player: P0, railroad: "gmo" }).error,
    ).toBeDefined();
  });

  it("buys one railroad and ends the turn", () => {
    let s = atPurchase();
    const before = s.players[0]!.cash;
    s = must(s, { type: "buyRailroad", player: P0, railroad: "atsf" });
    expect(s.owners["atsf"]).toBe(P0);
    expect(s.players[0]!.cash).toBe(before - getRailroad("atsf").price);
    expect(s.current).toBe(1);
  });

  it("cannot buy an owned railroad or without cash", () => {
    let s = atPurchase();
    s.owners["atsf"] = P1;
    expect(
      apply(s, { type: "buyRailroad", player: P0, railroad: "atsf" }).error,
    ).toMatch(/not for sale/);
    s = atPurchase();
    s.players[0]!.cash = 0;
    expect(
      apply(s, { type: "buyRailroad", player: P0, railroad: "atsf" }).error,
    ).toMatch(/cash/);
  });

  it("upgrades to express, then super chief at full price", () => {
    let s = atPurchase();
    const before = s.players[0]!.cash;
    s = must(s, { type: "buyTrain", player: P0, train: "express" });
    expect(s.players[0]!.train).toBe("express");
    expect(s.players[0]!.cash).toBe(before - EXPRESS_PRICE);
    let t = atPurchase();
    t.players[0]!.train = "express";
    expect(
      apply(t, { type: "buyTrain", player: P0, train: "express" }).error,
    ).toBeDefined();
    const c = t.players[0]!.cash;
    t = must(t, { type: "buyTrain", player: P0, train: "superchief" });
    expect(t.players[0]!.cash).toBe(c - SUPERCHIEF_PRICE);
  });
});

describe("debt and auctions", () => {
  // Arrives broke: the payoff doesn't cover the fee owed to p1.
  const PAY = payout("Chicago", "St. Louis");
  function inDebt(withRailroad: boolean): GameState {
    let s = midGame(["Chicago", "Boston", "Miami"], {
      destination: "St. Louis",
    });
    s.owners["gmo"] = P1;
    s.players[0]!.cash = 0;
    if (withRailroad) s.owners["wp"] = P0;
    s = withDice(s, [6, 5]);
    s = must(s, { type: "rollMove", player: P0 });
    return walk(s, legEdges("Chicago", "St. Louis", "gmo"));
  }

  it("eliminates a player who has nothing to sell, bank covers creditors", () => {
    const s = inDebt(false);
    expect(s.players[0]!.out).toBe(true);
    expect(s.players[1]!.cash).toBe(STARTING_CASH + FOREIGN_FEE);
    expect(s.current).toBe(1);
  });

  it("forces a sale; the bank buys unsold railroads at half price", () => {
    let s = inDebt(true);
    expect(s.phase.kind).toBe("debt");
    expect(
      apply(s, { type: "sellRailroad", player: P0, railroad: "gmo" }).error,
    ).toBeDefined();
    s = must(s, { type: "sellRailroad", player: P0, railroad: "wp" });
    expect(s.phase.kind).toBe("auction");
    expect(actor(s)).toBe(P1);
    s = must(s, { type: "passBid", player: P1 });
    s = must(s, { type: "passBid", player: P2 });
    expect(s.owners["wp"]).toBeNull();
    const half = getRailroad("wp").price / 2;
    expect(s.players[0]!.cash).toBe(PAY + half - FOREIGN_FEE);
    // Nothing left to afford, so the purchase is skipped and the turn ends.
    expect(s.current).toBe(1);
  });

  it("sells straight to the bank at half price, with no auction", () => {
    const pre = inDebt(true);
    expect(
      apply(pre, { type: "sellToBank", player: P0, railroad: "gmo" }).error,
    ).toBeDefined();
    const s = must(pre, { type: "sellToBank", player: P0, railroad: "wp" });
    expect(s.owners["wp"]).toBeNull();
    expect(bankSalePrice("wp")).toBe(getRailroad("wp").price / 2);
    expect(s.players[0]!.cash).toBe(PAY + bankSalePrice("wp") - FOREIGN_FEE);
    expect(
      s.log.some((e) => e.kind === "sell" && /bank bought/.test(e.text)),
    ).toBe(true);
    expect(s.current).toBe(1);
  });

  it("only sells to the bank to pay a debt", () => {
    const s = midGame(["Chicago", "Boston", "Miami"], {
      destination: "St. Louis",
    });
    s.owners["wp"] = P0;
    expect(
      apply(s, { type: "sellToBank", player: P0, railroad: "wp" }).error,
    ).toMatch(/owe/);
  });

  it("runs an auction to the highest bidder", () => {
    let s = inDebt(true);
    s = must(s, { type: "sellRailroad", player: P0, railroad: "wp" });
    const ph = s.phase;
    if (ph.kind !== "auction") throw new Error("expected auction");
    expect(
      apply(s, { type: "bid", player: P1, amount: ph.minBid - 500 }).error,
    ).toMatch(/Minimum/);
    expect(
      apply(s, { type: "bid", player: P1, amount: ph.minBid + 250 }).error,
    ).toMatch(/steps/);
    s = must(s, { type: "bid", player: P1, amount: ph.minBid });
    expect(actor(s)).toBe(P2);
    s = must(s, { type: "bid", player: P2, amount: ph.minBid + 1000 });
    expect(actor(s)).toBe(P1);
    s = must(s, { type: "passBid", player: P1 });
    expect(s.owners["wp"]).toBe(P2);
    expect(s.players[2]!.cash).toBe(STARTING_CASH - ph.minBid - 1000);
    expect(s.players[0]!.cash).toBe(PAY + ph.minBid + 1000 - FOREIGN_FEE);
  });
});

describe("declaring and winning", () => {
  function richAt(city: City, home: City, cash = 250_000): GameState {
    const s = midGame([home, "Boston", "Miami"]);
    const p = s.players[0]!;
    p.at = nodeOfCity(city);
    p.origin = city;
    p.cash = cash;
    s.turn.path = [p.at];
    return s;
  }

  it("requires the declare amount", () => {
    const s = richAt("Denver", "Chicago", 150_000);
    expect(canDeclare(s, P0)).toBe(false);
    expect(apply(s, { type: "declare", player: P0 }).error).toBeDefined();
  });

  it("wins immediately when declaring at home", () => {
    const s = must(richAt("Chicago", "Chicago"), {
      type: "declare",
      player: P0,
    });
    expect(s.winner).toBe(P0);
    expect(s.phase.kind).toBe("gameOver");
  });

  it("heads home after declaring and wins on arrival with enough cash", () => {
    let s = must(richAt("St. Louis", "Chicago"), {
      type: "declare",
      player: P0,
    });
    expect(s.players[0]!.declared).toBe(true);
    s = withDice(s, [
      ...regionDice("North West"),
      ...cityDice("North West", "Seattle"),
    ]);
    s = must(s, { type: "rollRegion", player: P0 });
    s = must(s, { type: "rollCity", player: P0 });
    expect(s.players[0]!.destination).toBe("Seattle");
    s = withDice(s, [6, 5]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, legEdges("St. Louis", "Chicago", "gmo"));
    expect(s.winner).toBe(P0);
  });

  it("a rover passing through a declared train collects $50,000", () => {
    let s = richAt("Chicago", "New Orleans");
    s.players[0]!.declared = true;
    s.players[0]!.declaredFrom = "Denver";
    s.players[0]!.destination = "Seattle";
    // p1 is the mover; put p0 one dot down the GM&O.
    const route = legEdges("Chicago", "St. Louis", "gmo");
    const dot = BOARD.edges[route[0]!]!;
    s.players[0]!.at = dot.a === nodeOfCity("Chicago") ? dot.b : dot.a;
    s.current = 1;
    s.players[1]!.at = nodeOfCity("Chicago");
    s.players[1]!.destination = "New Orleans";
    s.turn = {
      ...s.turn,
      path: [nodeOfCity("Chicago")],
      trainAtStart: "freight",
    };
    s.phase = { kind: "move" };
    s = withDice(s, [2, 1]);
    s = must(s, { type: "rollMove", player: P1 });
    s = walk(s, moves(route, 2));
    expect(s.players[1]!.cash).toBe(STARTING_CASH + ROVER_PENALTY);
    expect(s.players[0]!.cash).toBe(250_000 - ROVER_PENALTY);
    expect(s.players[0]!.declared).toBe(false);
  });

  it("pays the alternate destination from the declaration city once undeclared", () => {
    let s = richAt("Chicago", "New Orleans", 100_000);
    const p = s.players[0]!;
    p.declared = false;
    p.declaredFrom = "Denver";
    p.destination = "St. Louis";
    p.origin = "Chicago";
    s.phase = { kind: "move" };
    s = withDice(s, [6, 5]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, legEdges("Chicago", "St. Louis", "gmo"));
    expect(s.players[0]!.cash).toBe(
      100_000 + payout("Denver", "St. Louis") - BANK_FEE,
    );
  });

  it("a declarer whose fees on arrival leave them short doesn't win", () => {
    let s = richAt("St. Louis", "Chicago", 200_500);
    s.players[0]!.declared = true;
    s.players[0]!.destination = "Seattle";
    s.phase = { kind: "move" };
    s = withDice(s, [6, 5]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, legEdges("St. Louis", "Chicago", "gmo"));
    expect(s.winner).toBeNull();
    expect(s.players[0]!.declared).toBe(false);
    expect(s.players[0]!.cash).toBe(200_500 - BANK_FEE);
  });

  it("ends when only one player is left", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "St. Louis" });
    s.owners["gmo"] = P1;
    s.players[0]!.cash = 0;
    s = withDice(s, [6, 5]);
    s = must(s, { type: "rollMove", player: P0 });
    s = walk(s, legEdges("Chicago", "St. Louis", "gmo"));
    expect(s.phase.kind).toBe("gameOver");
    expect(s.winner).toBe(P1);
  });
});

describe("old saves", () => {
  it("moves a mid-trip end-of-turn debt onto the trip's bill and ends the turn", () => {
    const s = midGame(["Chicago", "Boston"], { destination: "New Orleans" });
    const p = s.players[0]!;
    p.at = BOARD.edges[legEdges("Chicago", "St. Louis", "gmo")[0]!]!.b;
    p.cash = 0;
    s.owners["wp"] = P0;
    s.phase = {
      kind: "debt",
      owed: [{ to: "bank", amount: BANK_FEE }],
      resume: "endTurn",
    };
    for (const q of s.players) delete (q as Partial<typeof q>).tripOwed;
    const up = upgradeSave(s);
    expect(up.players[0]!.tripOwed).toEqual({ bank: BANK_FEE });
    expect(up.players[0]!.cash).toBe(0);
    expect(up.current).toBe(1);
    expect(up.players[1]!.tripOwed).toEqual({});
  });

  it("leaves a current save alone", () => {
    const s = midGame(["Chicago", "Boston"], { destination: "New Orleans" });
    expect(upgradeSave(s)).toEqual(s);
  });
});

describe("determinism", () => {
  it("replays identically from the same seed and actions", () => {
    const run = () => {
      let s = newGame(2, 99);
      s = must(s, { type: "rollHomeRegion", player: P0 });
      s = must(s, { type: "rollHomeCity", player: P0 });
      return must(s, { type: "rollRegion", player: P0 });
    };
    expect(run()).toEqual(run());
  });
});

describe("cash secrecy", () => {
  it("hides other players' cash until it reaches the announce threshold", () => {
    const s = midGame(["Chicago", "Boston"]);
    const [me, other] = s.players;
    expect(cashThreshold(s)).toBe(150_000);
    expect(cashVisible(s, me!.id, me!)).toBe(true);
    other!.cash = 149_500;
    expect(cashVisible(s, me!.id, other!)).toBe(false);
    other!.cash = 150_000;
    expect(cashVisible(s, me!.id, other!)).toBe(true);
  });
});
