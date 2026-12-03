import { describe, expect, it } from "vitest";
import { BOARD, getEdge, nodeOfCity, otherEnd } from "../data/board.ts";
import { CITY_TABLES } from "../data/tables.ts";
import { BANK_FEE, STARTING_CASH } from "./constants.ts";
import { atHome, canDeclare, cityOfPlayer, payout } from "./queries.ts";
import { midGame, must, rngFor } from "./testUtils.ts";

const P0 = "p0";

// Dice that land a city-table roll on `city`: red die for parity, then two whites.
function cityDice(city: string): number[] {
  const table = CITY_TABLES["South West"];
  for (const parity of ["odd", "even"] as const) {
    const i = (table[parity] as string[]).indexOf(city);
    if (i < 0) continue;
    const sum = i + 2;
    const w1 = Math.max(1, sum - 6);
    return [parity === "odd" ? 1 : 2, w1, sum - w1];
  }
  throw new Error(`${city} not in the South West table`);
}

describe("twin cities in play", () => {
  const twin = nodeOfCity("Oakland");

  it("arrives at either twin on the shared dot and pays from the right one", () => {
    const into = BOARD.nodeEdges[twin]![0]!;
    let s = midGame(["Chicago", "Boston"], { destination: "Oakland" });
    s.players[0]!.at = otherEnd(getEdge(into), twin);
    s = must({ ...s, rng: rngFor([1, 1]) }, { type: "rollMove", player: P0 });
    s = must(s, { type: "step", player: P0, edge: into });
    const p = s.players[0]!;
    expect(s.phase.kind).toBe("purchase");
    expect(p.cash).toBe(
      STARTING_CASH + payout("Chicago", "Oakland") - BANK_FEE,
    );
    expect(p.origin).toBe("Oakland");
    expect(cityOfPlayer(p)).toBe("Oakland");
  });

  it("loses the turn when the roll is the twin you're standing in", () => {
    let s = midGame(["San Francisco", "Boston"]);
    s.phase = { kind: "destCity", region: "South West" };
    s = must(
      { ...s, rng: rngFor(cityDice("Oakland")) },
      { type: "rollCity", player: P0 },
    );
    expect(s.current).toBe(1);
    expect(s.players[0]!.destination).toBeNull();
  });

  it("counts standing in your home's twin as being home", () => {
    const s = midGame(["Oakland", "Boston"]);
    const p = s.players[0]!;
    p.origin = "San Francisco";
    p.cash = s.options.declareAmount;
    expect(cityOfPlayer(p)).toBe("San Francisco");
    expect(atHome(p)).toBe(true);
    expect(canDeclare(s, P0)).toBe(true);
    const won = must(s, { type: "declare", player: P0 });
    expect(won.winner).toBe(P0);
  });
});
