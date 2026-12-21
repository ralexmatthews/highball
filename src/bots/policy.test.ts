import { describe, expect, it } from "vitest";
import { BOARD } from "../data/board.ts";
import {
  bankSalePrice,
  connectsToOwned,
  type GameState,
} from "../engine/index.ts";
import { midGame } from "../engine/testUtils.ts";
import { chooseAction } from "./policy.ts";

// p0 owes the bank and owns only the Western Pacific.
function owing(): GameState {
  const s = midGame(["Chicago", "Boston", "Miami"], { destination: "Denver" });
  s.owners["wp"] = "p0";
  s.players[0]!.cash = 0;
  s.phase = {
    kind: "debt",
    owed: [{ to: "bank", amount: 5_000 }],
    resume: "endTurn",
  };
  return s;
}

describe("bots in debt", () => {
  it("sell to the bank rather than hand a rival a railroad that joins their lines", () => {
    const s = owing();
    const joins = BOARD.railroads.find((r) => {
      if (r.id === "wp") return false;
      s.owners[r.id] = "p1";
      const ok = connectsToOwned(s, "p1", "wp");
      s.owners[r.id] = null;
      return ok;
    });
    expect(joins).toBeDefined();
    s.owners[joins!.id] = "p1";
    expect(s.players[1]!.cash).toBeGreaterThanOrEqual(bankSalePrice("wp"));
    expect(chooseAction(s, "p0")).toEqual({
      type: "sellToBank",
      player: "p0",
      railroad: "wp",
    });
  });

  it("auction when no rival's lines would gain from it", () => {
    expect(chooseAction(owing(), "p0")).toEqual({
      type: "sellRailroad",
      player: "p0",
      railroad: "wp",
    });
  });
});
