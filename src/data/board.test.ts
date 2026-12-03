import { describe, expect, it } from "vitest";
import {
  BOARD,
  bfsDistances,
  buildBoard,
  heading,
  nodeOfCity,
  otherEnd,
} from "./board.ts";
import { CITIES, TWIN_CITIES } from "./cities.ts";
import { MAP_HEIGHT, MAP_WIDTH } from "./geo.ts";
import { RAILROADS, type RailroadDef } from "./railroads.ts";
import { parseTrack, type TrackData } from "./track.ts";

describe("board", () => {
  it("has a node for every city, inside the map", () => {
    for (const c of CITIES) {
      const n = BOARD.nodes[nodeOfCity(c.name)];
      expect([n?.city, n?.twin]).toContain(c.name);
      expect(n!.x).toBeGreaterThan(0);
      expect(n!.x).toBeLessThan(MAP_WIDTH);
      expect(n!.y).toBeGreaterThan(0);
      expect(n!.y).toBeLessThan(MAP_HEIGHT);
    }
  });

  it("has unique city and railroad ids and codes", () => {
    expect(new Set(CITIES.map((c) => c.name)).size).toBe(CITIES.length);
    expect(new Set(RAILROADS.map((r) => r.id)).size).toBe(RAILROADS.length);
    expect(new Set(RAILROADS.map((r) => r.code)).size).toBe(RAILROADS.length);
  });

  it("is fully connected", () => {
    const dist = bfsDistances(BOARD, 0);
    expect([...dist].every((d) => d >= 0)).toBe(true);
  });

  it("serves every city with at least one railroad", () => {
    for (const c of CITIES) {
      expect(BOARD.nodeEdges[nodeOfCity(c.name)]!.length).toBeGreaterThan(0);
    }
  });

  it("makes each railroad one connected piece of track", () => {
    for (const r of BOARD.railroads) {
      const edges = BOARD.edges.filter((e) => e.railroad === r.id);
      expect(r.dots).toBeGreaterThan(0);
      expect(r.dots).toBeLessThanOrEqual(edges.length);
      const start = edges[0]!.a;
      const seen = new Set([start]);
      const queue = [start];
      while (queue.length) {
        const n = queue.pop()!;
        for (const e of edges) {
          if (e.a !== n && e.b !== n) continue;
          const m = otherEnd(e, n);
          if (!seen.has(m)) {
            seen.add(m);
            queue.push(m);
          }
        }
      }
      const touched = new Set(edges.flatMap((e) => [e.a, e.b]));
      expect(seen.size, `${r.id} is drawn in more than one piece`).toBe(
        touched.size,
      );
    }
  });

  it("has no duplicate edges for a railroad and no self loops", () => {
    const keys = new Set<string>();
    for (const e of BOARD.edges) {
      expect(e.a).not.toBe(e.b);
      const k = `${e.railroad}:${Math.min(e.a, e.b)}:${Math.max(e.a, e.b)}`;
      expect(keys.has(k)).toBe(false);
      keys.add(k);
    }
  });

  it("uses the board game's railroad prices", () => {
    const price = (id: string) => BOARD.railroadById[id]!.price;
    expect(price("sp")).toBe(42_000);
    expect(price("atsf")).toBe(40_000);
    expect(price("rfp")).toBe(4_000);
    const total = BOARD.railroads.reduce((sum, r) => sum + r.price, 0);
    expect(total).toBe(514_000);
    for (const r of BOARD.railroads) expect(r.price % 1000).toBe(0);
  });
});

describe("twin cities", () => {
  it("share one dot but keep their own spots", () => {
    for (const [first, second] of TWIN_CITIES) {
      const n = BOARD.nodes[nodeOfCity(first)]!;
      expect(nodeOfCity(second)).toBe(n.id);
      expect(n.city).toBe(first);
      expect(n.twin).toBe(second);
      expect(BOARD.cityPos[first]).not.toEqual(BOARD.cityPos[second]);
    }
  });

  it("draws track to whichever twin a line was drawn to", () => {
    const defs = ["x", "y"].map((id) => ({
      id,
      code: id,
      name: id,
      routes: [],
    })) as unknown as RailroadDef[];
    const board = buildBoard(CITIES, defs, {
      dots: [{ id: 1, x: 100, y: 100, kind: "dot" }],
      railroads: {
        x: [["Oakland", 1]],
        y: [["San Francisco", 1, "Oakland"]],
      },
    });
    const twin = board.cityNode.Oakland!;
    expect(board.cityNode["San Francisco"]).toBe(twin);
    // The Oakland–San Francisco link is no track: they're the same dot.
    expect(board.edges).toHaveLength(2);
    const ends = board.edges.map((e) =>
      e.a === twin ? [e.ax, e.ay] : [e.bx, e.by],
    );
    expect(ends).toContainEqual(board.cityPos.Oakland);
    expect(ends).toContainEqual(board.cityPos["San Francisco"]);
    expect(board.railroadById.y!.cities.sort()).toEqual([
      "Oakland",
      "San Francisco",
    ]);
  });
});

describe("heading", () => {
  it("names the city at the end of a generated leg", () => {
    const leg = BOARD.legs.find(
      (l) =>
        l.nodes.length >= 3 &&
        BOARD.nodes[l.nodes[0]!]!.city &&
        BOARD.nodes[l.nodes[l.nodes.length - 1]!]!.city &&
        l.railroads.length === 1,
    );
    if (!leg) return; // every railroad is hand-drawn
    const start = leg.nodes[0]!;
    const end = leg.nodes[leg.nodes.length - 1]!;
    const out = BOARD.edges.find(
      (e) => e.leg === leg.id && (e.a === start || e.b === start),
    )!;
    expect(heading(out.id, start)).toBe(BOARD.nodes[end]!.city);
  });
});

describe("hand-drawn track", () => {
  const road = (id: string, routes: string[][]) =>
    ({
      id,
      code: id.toUpperCase(),
      name: id,
      routes,
    }) as unknown as RailroadDef;
  const defs = [
    road("ic", [["Chicago", "Memphis"]]),
    road("prr", [["Indianapolis", "St. Louis"]]),
    road("gen", [["Chicago", "St. Louis"]]),
  ];
  // IC: Chicago 1 2 [crossing 3] 4 Memphis, with a branch from dot 2 to Louisville.
  // PRR crosses IC at 3. Dot 9 is never used.
  const track: TrackData = {
    dots: [
      { id: 1, x: 630, y: 270, kind: "dot" },
      { id: 2, x: 625, y: 290, kind: "dot" },
      { id: 3, x: 620, y: 310, kind: "crossing" },
      { id: 4, x: 610, y: 340, kind: "dot" },
      { id: 5, x: 650, y: 300, kind: "dot" },
      { id: 6, x: 590, y: 315, kind: "dot" },
      { id: 9, x: 500, y: 300, kind: "dot" },
    ],
    railroads: {
      ic: [
        ["Chicago", 1, 2, 3, 4, "Memphis"],
        [2, "Louisville"],
      ],
      prr: [["Indianapolis", 5, 3, 6, "St. Louis"]],
    },
  };
  const board = buildBoard(CITIES, defs, track);
  const dotNode = (x: number, y: number) =>
    board.nodes.find((n) => n.x === x && n.y === y)!.id;
  const edgeOf = (railroad: string, a: number, b: number) =>
    board.edges.find(
      (e) =>
        e.railroad === railroad &&
        ((e.a === a && e.b === b) || (e.a === b && e.b === a)),
    )!.id;

  it("uses drawn paths for drawn railroads and generated legs for the rest", () => {
    expect(board.railroadById.ic!.drawn).toBe(true);
    expect(board.railroadById.gen!.drawn).toBe(false);
    expect(board.railroadById.ic!.cities.sort()).toEqual([
      "Chicago",
      "Louisville",
      "Memphis",
    ]);
    // The unused dot never becomes a node.
    expect(board.nodes.some((n) => n.x === 500 && n.y === 300)).toBe(false);
  });

  it("shares dots between railroads and marks crossings", () => {
    const x = dotNode(620, 310);
    expect(board.nodes[x]!.crossing).toBe(true);
    const roads = new Set(
      board.nodeEdges[x]!.map((e) => board.edges[e]!.railroad),
    );
    expect(roads).toEqual(new Set(["ic", "prr"]));
  });

  it("counts a crossing as no space in a railroad's length", () => {
    // IC: 6 links, two of them halves around the crossing → 5 spaces.
    expect(board.railroadById.ic!.dots).toBe(5);
    expect(board.railroadById.prr!.dots).toBe(3);
  });

  it("heads to the next city through dots and crossings, not past a branch", () => {
    const chicago = board.cityNode.Chicago!;
    const d1 = dotNode(630, 270);
    const d2 = dotNode(625, 290);
    const d3 = dotNode(620, 310);
    expect(heading(edgeOf("prr", d3, dotNode(590, 315)), d3, board)).toBe(
      "St. Louis",
    );
    expect(heading(edgeOf("ic", d2, d3), d2, board)).toBe("Memphis");
    expect(heading(edgeOf("ic", chicago, d1), chicago, board)).toBeNull();
  });

  it("changes signature when the track changes", () => {
    const moved = {
      ...track,
      railroads: { ...track.railroads, prr: [["Indianapolis", "St. Louis"]] },
    };
    expect(buildBoard(CITIES, defs, moved).signature).not.toBe(board.signature);
    expect(buildBoard(CITIES, defs, track).signature).toBe(board.signature);
  });

  it("rejects unknown cities and dots", () => {
    expect(() =>
      buildBoard(CITIES, defs, {
        dots: [],
        railroads: { ic: [["Chicago", 42]] },
      }),
    ).toThrow(/dot 42/);
    expect(() =>
      buildBoard(CITIES, defs, {
        dots: [],
        railroads: { ic: [["Chicago", "Atlantis"]] },
      }),
    ).toThrow(/Atlantis/);
  });

  it("validates the shape of track JSON", () => {
    expect(parseTrack({ dots: [], railroads: {} })).toEqual({
      dots: [],
      railroads: {},
    });
    expect(() => parseTrack({ dots: [{ id: 1 }], railroads: {} })).toThrow(
      /bad dot/,
    );
    expect(() => parseTrack({ dots: [], railroads: { ic: [[true]] } })).toThrow(
      /bad paths for ic/,
    );
  });
});
