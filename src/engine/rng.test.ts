import { describe, expect, it } from "vitest";
import { nextFloat, rollDie } from "./rng.ts";

describe("rng", () => {
  it("is deterministic for a given seed", () => {
    expect(nextFloat(42)).toEqual(nextFloat(42));
  });

  it("rolls fair-looking d6 values in range", () => {
    let state = 1234;
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60_000; i++) {
      const [v, next] = rollDie(state);
      state = next;
      counts[v - 1]!++;
    }
    for (const c of counts) expect(c).toBeGreaterThan(9_000);
    for (const c of counts) expect(c).toBeLessThan(11_000);
  });
});
