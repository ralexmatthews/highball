import { describe, expect, it } from "vitest";
import { getEdge, nodeOfCity, type EdgeId } from "../data/board.ts";
import type { City } from "../data/cities.ts";
import { ROUTE_RIVAL_FEE_WEIGHT, ROUTE_TURN_VALUE } from "./constants.ts";
import {
  cheapestRoute,
  expectedDotsPerTurn,
  ownRouteDiffers,
  planRoute,
  reachChance,
  turnsFor,
  type RouteCosts,
  type RouteGraph,
} from "./route.ts";
import { legEdges, midGame, must, rngFor, walk } from "./testUtils.ts";

const A = 0;
const B = 1;

interface TestGraph extends RouteGraph {
  nodes: { crossing: boolean }[];
  nodeEdges: EdgeId[][];
}

// Lines from A to B, each a chain of `length` links on one railroad.
function lines(...defs: [railroad: string, length: number][]): TestGraph {
  const nodes = [{ crossing: false }, { crossing: false }];
  const edges: { a: number; b: number; railroad: string }[] = [];
  for (const [railroad, length] of defs) {
    let prev = A;
    for (let i = 0; i < length; i++) {
      const next = i === length - 1 ? B : nodes.push({ crossing: false }) - 1;
      edges.push({ a: prev, b: next, railroad });
      prev = next;
    }
  }
  const nodeEdges: EdgeId[][] = nodes.map(() => []);
  edges.forEach((e, id) => {
    nodeEdges[e.a]?.push(id);
    nodeEdges[e.b]?.push(id);
  });
  return { nodes, edges, nodeEdges };
}

const FEES: Record<string, { payee: string; extra: number }> = {
  rival: { payee: "p1", extra: 5_000 },
  bank: { payee: "bank", extra: 1_000 },
};

function costs(over: Partial<RouteCosts> = {}): RouteCosts {
  return {
    feeOf: (r) => FEES[r] ?? null,
    movesNow: 0,
    dotsPerTurn: expectedDotsPerTurn("freight"),
    turnValue: ROUTE_TURN_VALUE,
    rivalFeeWeight: ROUTE_RIVAL_FEE_WEIGHT,
    ...over,
  };
}

function railroadOf(graph: RouteGraph, route: { edges: EdgeId[] } | null) {
  return new Set(route?.edges.map((e) => graph.edges[e]?.railroad));
}

const none = new Set<EdgeId>();

describe("cheapestRoute", () => {
  // 5 dots on a rival's line, 10 on the bank's, 15 on your own.
  const g = lines(["rival", 5], ["bank", 10], ["own", 15]);

  it("takes your own line when every route arrives this turn", () => {
    const r = cheapestRoute(g, A, B, none, costs({ movesNow: 15 }));
    expect(railroadOf(g, r)).toEqual(new Set(["own"]));
    expect(r?.fees).toEqual([]);
  });

  it("would rather pay the bank $1,000 than ride a rival's line for $5,000", () => {
    const r = cheapestRoute(g, A, B, none, costs());
    expect(railroadOf(g, r)).toEqual(new Set(["bank"]));
  });

  it("prefers your own 15 dots over a rival's 5", () => {
    const g2 = lines(["rival", 5], ["own", 15]);
    const r = cheapestRoute(g2, A, B, none, costs());
    expect(railroadOf(g2, r)).toEqual(new Set(["own"]));
  });

  it("pays the rival when your own line takes five times as long", () => {
    const g2 = lines(["rival", 5], ["own", 25]);
    const r = cheapestRoute(g2, A, B, none, costs());
    expect(railroadOf(g2, r)).toEqual(new Set(["rival"]));
  });

  it("rides a rival already paid this trip for free", () => {
    const r = cheapestRoute(
      g,
      A,
      B,
      none,
      costs({ feeOf: (rr) => (rr === "bank" ? FEES.bank! : null) }),
    );
    expect(railroadOf(g, r)).toEqual(new Set(["rival"]));
  });

  it("charges a fee once however far the route rides that line", () => {
    const g2 = lines(["rival", 20], ["own", 21]);
    const r = cheapestRoute(g2, A, B, none, costs({ movesNow: 0 }));
    // The rival's line saves under a dot here, which isn't worth $5,000.
    expect(railroadOf(g2, r)).toEqual(new Set(["own"]));
    const forced = cheapestRoute(lines(["rival", 20]), A, B, none, costs());
    expect(forced?.fees).toEqual([{ payee: "p1", extra: 5_000 }]);
    expect(forced?.dots).toBe(20);
  });

  it("avoids links already used this turn and never runs through the destination", () => {
    const g2 = lines(["own", 3], ["bank", 4]);
    const first = g2.nodeEdges[A]?.[0];
    expect(first).toBeDefined();
    const r = cheapestRoute(g2, A, B, new Set([first!]), costs());
    expect(railroadOf(g2, r)).toEqual(new Set(["bank"]));
    expect(cheapestRoute(g2, A, A, none, costs())?.edges).toEqual([]);
    const unreachable = lines(["own", 2]);
    unreachable.nodes.push({ crossing: false });
    unreachable.nodeEdges.push([]);
    expect(cheapestRoute(unreachable, A, 3, none, costs())).toBeNull();
  });

  it("counts a crossing as no dot", () => {
    const g2 = lines(["own", 4], ["bank", 3]);
    // Make two of the own line's three middle points crossings: 2 dots instead of 4.
    g2.nodes[2] = { crossing: true };
    g2.nodes[3] = { crossing: true };
    const r = cheapestRoute(g2, A, B, none, costs());
    expect(r?.dots).toBe(2);
    expect(railroadOf(g2, r)).toEqual(new Set(["own"]));
  });
});

describe("turnsFor", () => {
  it("is free this turn, then a whole turn, then a share per dot", () => {
    expect(turnsFor(8, 8, 7)).toBe(0);
    expect(turnsFor(9, 8, 7)).toBe(1);
    expect(turnsFor(8 + 21, 8, 7)).toBeCloseTo(3.5);
  });

  it("knows faster trains cover more ground", () => {
    expect(expectedDotsPerTurn("freight")).toBeCloseTo(7.097, 3);
    expect(expectedDotsPerTurn("express")).toBeCloseTo(7.583, 3);
    expect(expectedDotsPerTurn("superchief")).toBe(10.5);
  });
});

describe("reachChance", () => {
  it("knows the odds of covering a distance next turn", () => {
    expect(reachChance("freight", 2)).toBe(1);
    expect(reachChance("freight", 7)).toBeCloseTo(21 / 36, 5);
    // Past 12 a Freight needs boxcars and then the bonus die.
    expect(reachChance("freight", 13)).toBeCloseTo(1 / 36, 5);
    expect(reachChance("freight", 18)).toBeCloseTo(1 / 216, 5);
    expect(reachChance("superchief", 13)).toBeGreaterThan(0.25);
    expect(reachChance("superchief", 19)).toBe(0);
  });
});

describe("own-railroads route", () => {
  const trip = (from: City, to: City, owned: string[]) => {
    const s = midGame([from, "Miami"], { destination: to });
    for (const r of owned) s.owners[r] = "p0";
    return { s, target: nodeOfCity(to) };
  };
  const roadsOn = (edges: EdgeId[]) =>
    new Set(edges.map((e) => getEdge(e).railroad));

  it("stays on owned track even when it's longer", () => {
    const { s, target } = trip("New York", "Buffalo", ["prr"]);
    const own = planRoute(s, "p0", target, { ownOnly: true });
    expect(roadsOn(own)).toEqual(new Set(["prr"]));
    expect(own.length).toBeGreaterThan(planRoute(s, "p0", target).length);
    expect(ownRouteDiffers(s, "p0", target)).toBe(true);
  });

  it("isn't offered when owned track doesn't go all the way", () => {
    const { s, target } = trip("New York", "Miami", ["prr"]);
    expect(planRoute(s, "p0", target, { ownOnly: true })).toEqual([]);
    expect(ownRouteDiffers(s, "p0", target)).toBe(false);
  });

  it("isn't offered when the suggested route is already all yours", () => {
    const { s, target } = trip("New York", "Buffalo", ["prr", "nyc"]);
    expect(ownRouteDiffers(s, "p0", target)).toBe(false);
  });

  it("doesn't reuse links already ridden this turn", () => {
    const { s, target } = trip("New York", "Buffalo", ["prr"]);
    s.rng = rngFor([3, 4]);
    const first = legEdges("New York", "Buffalo", "prr")[0]!;
    const moved = walk(must(s, { type: "rollMove", player: "p0" }), [first]);
    const rest = planRoute(moved, "p0", target, { ownOnly: true });
    expect(rest.length).toBeGreaterThan(0);
    expect(rest).not.toContain(first);
  });
});
