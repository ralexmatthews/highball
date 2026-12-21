import {
  currentPlayer,
  targetCity,
  type GameState,
  type Player,
  type PlayerId,
} from "../engine/index.ts";
import type { City } from "../data/cities.ts";

// Whose destination the off-screen pointer shows: the active player's on the TV; on a phone, your
// own, and only on your turn.
export function pointerTarget(
  game: GameState,
  localPlayerId: PlayerId | null,
  tv: boolean,
): { player: Player; city: City } | null {
  if (game.phase.kind === "gameOver") return null;
  const player = currentPlayer(game);
  if (!tv && player.id !== localPlayerId) return null;
  const city = player.out ? null : targetCity(player);
  return city ? { player, city } : null;
}
