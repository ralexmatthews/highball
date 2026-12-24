import { describe, expect, it } from "vitest";
import { newGame } from "./testUtils.ts";

const dealt = (players: number, seed: number) =>
  newGame(players, seed).players.map((p) => p.strategy);

describe("bot strategies", () => {
  it("gives every bot a different one and humans none", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const [human, ...bots] = dealt(6, seed);
      expect(human).toBeNull();
      expect(bots).not.toContain(null);
      expect(new Set(bots).size).toBe(5);
    }
  });

  it("depends only on the seed, and varies with it", () => {
    expect(dealt(4, 7)).toEqual(dealt(4, 7));
    const deals = Array.from({ length: 20 }, (_, i) => dealt(4, i).join());
    expect(new Set(deals).size).toBeGreaterThan(10);
  });

  it("leaves the dice alone", () => {
    expect(newGame(4, 1234).rng).toBe(1234);
  });
});
