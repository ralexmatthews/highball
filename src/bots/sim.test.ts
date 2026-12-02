import { describe, expect, it } from "vitest";
import { BOARD } from "../data/board.ts";
import { simulate } from "./sim.ts";

describe("bot simulation", () => {
  const cases = [
    [1, 2, 100_000],
    [2, 4, 150_000],
    [3, 6, 200_000],
    [4, 3, 200_000],
  ] as const;
  for (const [seed, players, amount] of cases) {
    it(`plays a full ${players}-bot game to $${amount / 1000}k (seed ${seed})`, () => {
      const r = simulate(seed, players, amount);
      expect(r.state.phase.kind).toBe("gameOver");
      expect(r.winner).not.toBeNull();
      for (const p of r.state.players) expect(p.cash).toBeGreaterThanOrEqual(0);
      const outIds = r.state.players.filter((p) => p.out).map((p) => p.id);
      for (const owner of Object.values(r.state.owners))
        expect(outIds).not.toContain(owner);
      expect(Object.keys(r.state.owners)).toHaveLength(BOARD.railroads.length);
    }, 30_000);
  }
});
