import type { GameState, Player } from "../engine/index.ts";

// One-line description of what the acting player is doing, for anyone watching.
export function actorStatus(game: GameState, who: Player): string {
  const ph = game.phase;
  switch (ph.kind) {
    case "homeRegion":
    case "homeCity":
      return `${who.name} is rolling for a home city…`;
    case "startTrip":
    case "chooseRegion":
    case "destCity":
      return `${who.name} is rolling for a destination…`;
    case "move":
      return `${who.name} is about to roll…`;
    case "moving":
    case "bonus":
      return `${who.name} is moving…`;
    case "purchase":
      return `${who.name} is shopping…`;
    case "debt":
      return `${who.name} is raising cash…`;
    case "auction":
      return `${who.name} is bidding…`;
    case "gameOver":
      return "";
  }
}
