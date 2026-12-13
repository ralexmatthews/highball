import type { GameState } from "../engine/index.ts";

// Clients never apply actions online, so they don't need the RNG; without it they can't
// predict upcoming rolls.
export function redactState(s: GameState): GameState {
  return { ...s, seed: 0, rng: 0, options: { ...s.options, seed: 0 } };
}
