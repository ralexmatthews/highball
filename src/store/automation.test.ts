import { describe, expect, it } from "vitest";
import { getEdge, nodeOfCity } from "../data/board.ts";
import { apply, legalSteps } from "../engine/index.ts";
import {
  legEdges,
  midGame,
  must,
  newGame,
  rngFor,
} from "../engine/testUtils.ts";
import { buildPlayers } from "./gameStore.ts";
import {
  auctionKey,
  nextAutoAction,
  reconcileSeatPrefs,
  soloSeat,
  type AutoRoute,
} from "./automation.ts";

const opts = { speed: "fast" as const, seat: soloSeat(false) };

describe("automation", () => {
  it("waits for the human outside of forced moves", () => {
    const s = newGame(3);
    expect(nextAutoAction(s, opts)).toBeNull();
  });

  it("plays bots", () => {
    const s = newGame(3);
    s.current = 1;
    const next = nextAutoAction(s, opts);
    expect(next?.action).toEqual({ type: "rollHomeRegion", player: "p1" });
    expect(apply(s, next!.action).error).toBeUndefined();
  });

  it("holds a bot's next roll for the TV's destination reveal", () => {
    const s = newGame(3);
    s.current = 1;
    s.lastRoll = {
      player: "p1",
      kind: "homeCity",
      white: [1, 2],
      red: 3,
      seq: 2,
      region: "Plains",
      city: "Denver",
    };
    const plain = nextAutoAction(s, opts);
    const tv = nextAutoAction(s, { ...opts, revealPause: true });
    expect(tv!.delay).toBeGreaterThan(plain!.delay);
    s.lastRoll = { ...s.lastRoll, city: undefined };
    const afterRegion = nextAutoAction(s, { ...opts, revealPause: true });
    expect(afterRegion!.delay).toBeLessThan(tv!.delay);
  });

  it("asks the human at a city with several exits", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "New Orleans" });
    s = must({ ...s, rng: rngFor([3, 3]) }, { type: "rollMove", player: "p0" });
    expect(legalSteps(s).length).toBeGreaterThan(1);
    expect(nextAutoAction(s, opts)).toBeNull();
  });

  it("continues on the same railroad between cities", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "New Orleans" });
    s = must({ ...s, rng: rngFor([3, 3]) }, { type: "rollMove", player: "p0" });
    const route = legEdges("Chicago", "St. Louis", "gmo");
    s = must(s, { type: "step", player: "p0", edge: route[0]! });
    expect(nextAutoAction(s, opts)?.action).toEqual({
      type: "step",
      player: "p0",
      edge: route[1],
    });
  });

  it("follows the planned route when auto-route is on", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "St. Louis" });
    s = must({ ...s, rng: rngFor([3, 3]) }, { type: "rollMove", player: "p0" });
    const next = nextAutoAction(s, {
      speed: "fast",
      seat: soloSeat("suggested"),
    });
    expect(next?.action.type).toBe("step");
    const after = must(s, next!.action);
    expect(after.players[0]!.at).not.toBe(nodeOfCity("Chicago"));
  });

  it("rides only the player's own railroads when asked to", () => {
    let s = midGame(["New York", "Miami"], { destination: "Buffalo" });
    s.owners.prr = "p0";
    s = must({ ...s, rng: rngFor([3, 4]) }, { type: "rollMove", player: "p0" });
    const ride = (mode: AutoRoute) => {
      let g = s;
      const roads = new Set<string>();
      for (let i = 0; i < 20 && g.phase.kind === "moving"; i++) {
        const a = nextAutoAction(g, { ...opts, seat: soloSeat(mode) })!.action;
        if (a.type === "step") roads.add(getEdge(a.edge).railroad);
        g = must(g, a);
      }
      return roads;
    };
    // NYC gets there this turn; PA is free but takes two.
    expect(ride("suggested")).toContain("nyc");
    expect(ride("own")).toEqual(new Set(["prr"]));
  });
});

describe("buildPlayers", () => {
  it("puts the human first with their color and gives bots the rest", () => {
    const players = buildPlayers({
      name: "Me",
      color: "green",
      opponents: 3,
      declareAmount: 1,
    });
    expect(players).toHaveLength(4);
    expect(players[0]).toEqual({ name: "Me", color: "green", isBot: false });
    expect(new Set(players.map((p) => p.color)).size).toBe(4);
    expect(players.slice(1).every((p) => p.isBot)).toBe(true);
  });
});

describe("auction drop-out", () => {
  it("passes automatically for a human who dropped out", () => {
    const s = newGame(3);
    s.phase = {
      kind: "auction",
      railroad: "gmo",
      seller: "p1",
      minBid: 8000,
      highBid: 8000,
      highBidder: "p2",
      bidders: ["p2", "p0"],
      turn: 1,
      passes: 0,
      owed: [],
      resume: "endTurn",
    };
    expect(nextAutoAction(s, opts)).toBeNull();
    const key = auctionKey(s);
    expect(
      nextAutoAction(s, { ...opts, seat: soloSeat(false, key) })?.action,
    ).toEqual({ type: "passBid", player: "p0" });
  });

  it("lets a stand-in bot play for an absent human", () => {
    const s = newGame(3);
    expect(nextAutoAction(s, opts)).toBeNull();
    const seat = (id: string) => ({
      autoRoute: false as const,
      auctionDropout: null,
      standIn: id === "p0",
    });
    expect(nextAutoAction(s, { speed: "fast", seat })?.action).toEqual({
      type: "rollHomeRegion",
      player: "p0",
    });
  });
});

describe("reconcileSeatPrefs", () => {
  const prefs = {
    autoRoute: "suggested" as const,
    auctionDropout: "x",
    extra: 1,
  };

  it("drops auto-route when the turn changes or the move ends", () => {
    const a = newGame(3);
    const moving = { ...a, phase: { kind: "moving" as const } } as typeof a;
    expect(reconcileSeatPrefs(moving, moving, prefs).autoRoute).toBe(
      "suggested",
    );
    expect(reconcileSeatPrefs(null, moving, prefs).autoRoute).toBe(false);
    expect(
      reconcileSeatPrefs(moving, { ...moving, current: 1 }, prefs).autoRoute,
    ).toBe(false);
    expect(reconcileSeatPrefs(moving, a, prefs).autoRoute).toBe(false);
  });

  it("forgets a dropout once that auction is over", () => {
    const s = newGame(3);
    const r = reconcileSeatPrefs(s, s, prefs);
    expect(r.auctionDropout).toBeNull();
    expect(r.extra).toBe(1);
    const same = { autoRoute: false as const, auctionDropout: null };
    expect(reconcileSeatPrefs(s, s, same)).toBe(same);
  });
});
