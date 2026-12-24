import type { GameState } from "../engine/index.ts";

// Clients never apply actions or run bots online, so they don't need the RNG or the bots'
// strategies; without them they can't predict upcoming rolls or read a bot's plans.
export function redactState(s: GameState): GameState {
  return {
    ...s,
    seed: 0,
    rng: 0,
    options: { ...s.options, seed: 0 },
    players: s.players.map((p) => ({ ...p, strategy: null })),
  };
}
