import { describe, expect, it } from "vitest";
import {
  BOARD,
  getEdge,
  nodeOfCity,
  otherEnd,
  type NodeId,
} from "../data/board.ts";
import {
  freshTurn,
  planRoute,
  stopNode,
  type GameState,
} from "../engine/index.ts";
import { midGame, must, rngFor } from "../engine/testUtils.ts";
import { chooseAction } from "./policy.ts";
import { catchRisk, dotDistances } from "./rover.ts";

const P0 = "p0";

function rollMoves(s: GameState, a: number, b: number): GameState {
  return must({ ...s, rng: rngFor([a, b]) }, { type: "rollMove", player: P0 });
}

// Lets the p0 bot play out its moves.
function playMoves(state: GameState): GameState {
  let s = state;
  while (s.phase.kind === "moving" && s.current === 0)
    s = must(s, chooseAction(s, P0));
  return s;
}

function dotAt(from: NodeId, dots: number, avoid: NodeId[] = []): NodeId {
  const dist = dotDistances(from);
  const n = BOARD.nodes.find(
    (x) => dist[x.id] === dots && !x.crossing && !avoid.includes(x.id),
  );
  if (!n) throw new Error(`No dot ${dots} away`);
  return n.id;
}

function declare(s: GameState, i: number, at: NodeId) {
  const q = s.players[i]!;
  q.declared = true;
  q.at = at;
  q.cash = 250_000;
}

describe("bots and the rover play", () => {
  it("catch a declared rival they can reach this turn", () => {
    let s = midGame(["Chicago", "Boston", "Denver"], {
      destination: "Memphis",
    });
    s = rollMoves(s, 4, 3);
    // Somewhere off the bot's own route, so only a detour catches them.
    const chicago = nodeOfCity("Chicago");
    let n = chicago;
    const onRoute = planRoute(s, P0, nodeOfCity("Memphis")).map((e) => {
      n = otherEnd(getEdge(e), n);
      return n;
    });
    declare(s, 1, dotAt(chicago, 3, onRoute));
    s = playMoves(s);
    expect(s.log.some((e) => e.kind === "rover")).toBe(true);
    expect(s.players[0]!.cash).toBe(20_000 + 50_000);
    expect(s.players[1]!.declared).toBe(false);
  });

  it("leave a declared rival alone when they're out of reach", () => {
    let s = midGame(["Chicago", "Boston", "Denver"], {
      destination: "Memphis",
    });
    s = rollMoves(s, 4, 3);
    const chicago = nodeOfCity("Chicago");
    const before = planRoute(s, P0, nodeOfCity("Memphis"));
    declare(s, 1, dotAt(chicago, 12));
    expect(chooseAction(s, P0)).toEqual({
      type: "step",
      player: P0,
      edge: before[0],
    });
  });

  it("won't end a declared trip home where a rival sits waiting", () => {
    const s0 = midGame(["New York", "Boston", "Denver"], {
      destination: "Denver",
    });
    const p0 = s0.players[0]!;
    p0.at = nodeOfCity("Chicago");
    p0.origin = "Chicago";
    p0.declared = true;
    p0.declaredFrom = "Chicago";
    p0.cash = 250_000;
    s0.turn = freshTurn(p0);
    let s = rollMoves(s0, 4, 3);
    const home = nodeOfCity("New York");
    const naive = stopNode(BOARD, p0.at, planRoute(s, P0, home), 7, home);
    s.players[1]!.at = naive.node;
    expect(catchRisk(s, s.players[0]!, naive.node)).toBe(1);
    s = playMoves(s);
    const end = s.players[0]!.at!;
    expect(end).not.toBe(naive.node);
    expect(catchRisk(s, s.players[0]!, end)).toBeLessThan(0.5);
  });
});
