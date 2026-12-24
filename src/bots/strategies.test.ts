import { describe, expect, it } from "vitest";
import { BOARD, getRailroad } from "../data/board.ts";
import {
  BOT_STRATEGIES,
  connectsToOwned,
  type BotStrategy,
  type GameState,
} from "../engine/index.ts";
import { midGame } from "../engine/testUtils.ts";
import { chooseAction } from "./policy.ts";
import { bidLimit, FAVORITES, railroadScore } from "./strategies.ts";

// p0 is shopping in Chicago with an express, owning `mine`.
function shopping(
  strategy: BotStrategy | null,
  cash: number,
  mine: string[] = [],
): GameState {
  const s = midGame(["Chicago", "Boston", "Miami"]);
  const p = s.players[0]!;
  Object.assign(p, { strategy, cash, train: "superchief" });
  for (const r of mine) s.owners[r] = "p0";
  s.phase = { kind: "purchase" };
  return s;
}

function bought(s: GameState): string | null {
  const a = chooseAction(s, "p0");
  return a.type === "buyRailroad" ? a.railroad : null;
}

describe("strategies when buying", () => {
  it("tycoon goes for an expensive railroad", () => {
    const r = bought(shopping("tycoon", 100_000));
    expect(getRailroad(r!).price).toBeGreaterThanOrEqual(28_000);
  });

  it("tycoon saves up when its pick is within reach, but doesn't hoard", () => {
    expect(bought(shopping("tycoon", 45_000))).toBeNull();
    expect(bought(shopping("tycoon", 30_000))).not.toBeNull();
  });

  it("bargain hunter buys cheap even when rich", () => {
    const r = bought(shopping("bargain", 150_000));
    expect(getRailroad(r!).price).toBeLessThanOrEqual(18_000);
  });

  it("network builder extends its own track", () => {
    const s = shopping("network", 60_000, ["wp"]);
    expect(connectsToOwned(s, "p0", bought(s)!)).toBe(true);
  });

  it("monopolist values a line more once it owns the rival line", () => {
    const score = (mine: string[]) => {
      const s = shopping("monopolist", 60_000, mine);
      return railroadScore(s, s.players[0]!, "acl");
    };
    expect(score(["sal"])).toBeGreaterThan(score([]));
  });

  for (const fan of ["westFan", "northFan", "northeastFan"] as const) {
    it(`${fan} buys a favorite, and something else once they're gone`, () => {
      const favorites = FAVORITES[fan];
      const s = shopping(fan, 100_000);
      expect(favorites).toContain(bought(s));
      for (const r of favorites) s.owners[r] = "p1";
      const next = bought(s);
      expect(next).not.toBeNull();
      expect(favorites).not.toContain(next);
    });
  }

  it("a stand-in with no strategy still buys", () => {
    expect(bought(shopping(null, 60_000))).not.toBeNull();
  });
});

describe("strategies in auctions and debt", () => {
  it("fans bid more for a favorite than others do", () => {
    const limit = (strategy: BotStrategy) => {
      const s = shopping(strategy, 100_000);
      return bidLimit(s.players[0]!, "sp");
    };
    expect(limit("westFan")).toBeGreaterThan(limit("northFan"));
  });

  it("a fan in debt sells its favorite last", () => {
    const s = shopping("westFan", 0, ["wp", "tp", "nh"]);
    s.phase = {
      kind: "debt",
      owed: [{ to: "bank", amount: 1_000 }],
      resume: "endTurn",
    };
    expect(chooseAction(s, "p0")).not.toMatchObject({ railroad: "wp" });
  });

  it("scores an owned line as it would before buying it", () => {
    for (const strategy of BOT_STRATEGIES)
      for (const { id } of BOARD.railroads) {
        const before = shopping(strategy, 60_000, ["wp"]);
        const after = shopping(strategy, 60_000, ["wp", id]);
        if (id === "wp") continue;
        expect(railroadScore(after, after.players[0]!, id)).toBe(
          railroadScore(before, before.players[0]!, id),
        );
      }
  });
});
