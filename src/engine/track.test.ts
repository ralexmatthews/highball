import { describe, expect, it, vi } from "vitest";
import { BOARD, getEdge, nodeOfCity } from "../data/board.ts";
import { forcedStep, legalSteps } from "./queries.ts";
import { planRoute } from "./route.ts";
import { legEdges, midGame, must, rngFor, walk } from "./testUtils.ts";
import type { GameState } from "./types.ts";

// IC hand-drawn Chicago 1 2 [crossing 3] 4 Memphis, branching at 2 to Louisville.
// PRR crosses it at 3 on the way from Indianapolis to St. Louis.
vi.mock("../data/track.json", () => ({
  default: {
    dots: [
      { id: 1, x: 630, y: 270, kind: "dot" },
      { id: 2, x: 625, y: 290, kind: "dot" },
      { id: 3, x: 620, y: 310, kind: "crossing" },
      { id: 4, x: 610, y: 340, kind: "dot" },
      { id: 5, x: 650, y: 300, kind: "dot" },
      { id: 6, x: 590, y: 315, kind: "dot" },
    ],
    railroads: {
      ic: [
        ["Chicago", 1, 2, 3, 4, "Memphis"],
        [2, "Louisville"],
      ],
      prr: [["Indianapolis", 5, 3, 6, "St. Louis"]],
    },
  },
}));

const P0 = "p0";

function rolled(s: GameState, a: number, b: number): GameState {
  return must({ ...s, rng: rngFor([a, b]) }, { type: "rollMove", player: P0 });
}

const dot = (x: number, y: number) =>
  BOARD.nodes.find((n) => n.x === x && n.y === y)!.id;

describe("hand-drawn track in play", () => {
  const icToMemphis = () => legEdges("Chicago", "Memphis", "ic");

  it("passes through a crossing without spending a move", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "Memphis" });
    s = rolled(s, 3, 1);
    expect(icToMemphis()).toHaveLength(5);
    s = walk(s, icToMemphis());
    expect(s.phase.kind).toBe("purchase");
  });

  it("asks at a crossing and lets the train switch lines there", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "Memphis" });
    s = rolled(s, 4, 1);
    s = walk(s, icToMemphis().slice(0, 3));
    expect(s.players[0]!.at).toBe(dot(620, 310));
    expect(s.turn.movesLeft).toBe(3);
    expect(forcedStep(s)).toBeNull();
    const roads = new Set(legalSteps(s).map((e) => getEdge(e).railroad));
    expect(roads).toEqual(new Set(["ic", "prr"]));
  });

  it("carries on past a plain dot but asks where the line branches", () => {
    let s = midGame(["Chicago", "Boston"], { destination: "Memphis" });
    s = rolled(s, 4, 1);
    const route = icToMemphis();
    s = walk(s, route.slice(0, 1));
    expect(forcedStep(s)).toBe(route[1]);
    s = walk(s, route.slice(1, 2));
    expect(s.players[0]!.at).toBe(dot(625, 290));
    expect(forcedStep(s)).toBeNull();
  });

  it("plans routes that treat crossings as free", () => {
    const s = midGame(["Chicago", "Boston"], { destination: "Memphis" });
    const plan = planRoute(s, P0, nodeOfCity("Memphis"), { ignoreFees: true });
    expect(plan).toEqual(icToMemphis());
  });
});
