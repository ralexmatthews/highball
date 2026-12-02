import { describe, expect, it } from "vitest";
import { nodeOfCity } from "../data/board.ts";
import { apply, legalSteps } from "../engine/index.ts";
import {
  legEdges,
  midGame,
  must,
  newGame,
  rngFor,
} from "../engine/testUtils.ts";
import { buildPlayers } from "./gameStore.ts";
import { auctionKey, nextAutoAction } from "./automation.ts";

const opts = { speed: "fast" as const, autoRoute: false };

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
    const next = nextAutoAction(s, { speed: "fast", autoRoute: true });
    expect(next?.action.type).toBe("step");
    const after = must(s, next!.action);
    expect(after.players[0]!.at).not.toBe(nodeOfCity("Chicago"));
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
    expect(nextAutoAction(s, { ...opts, auctionDropout: key })?.action).toEqual(
      {
        type: "passBid",
        player: "p0",
      },
    );
  });
});
