// Scratch file left from development; safe to delete (src/bots/sim.test.ts covers simulation).
import { expect, it } from "vitest";
import { simulate } from "./bots/sim.ts";

it("simulations are deterministic per seed", () => {
  const a = simulate(11, 3, 100_000);
  const b = simulate(11, 3, 100_000);
  expect(a.winner).toBe(b.winner);
  expect(a.actions).toBe(b.actions);
}, 30_000);
