import { getCity } from "../data/cities.ts";
import { REGIONS } from "../data/regions.ts";
import {
  currentPlayer,
  getPlayer,
  type Action,
  type GameState,
  type Player,
  type PlayerId,
  type RollRecord,
} from "../engine/index.ts";

export interface RollButton {
  label: string;
  action: Action;
  red: boolean;
}

// The roll the acting player makes next, when rolling is the move to make.
export function rollButton(game: GameState, p: Player): RollButton | null {
  const player = p.id;
  switch (game.phase.kind) {
    case "homeRegion":
      return {
        label: "Roll home region",
        action: { type: "rollHomeRegion", player },
        red: false,
      };
    case "homeCity":
      return {
        label: "Roll home city",
        action: { type: "rollHomeCity", player },
        red: false,
      };
    case "startTrip":
      return {
        label: p.declared
          ? "Roll alternate destination"
          : game.turn.bonusAfterArrival
            ? "Bonus: roll destination"
            : "Roll destination",
        action: { type: "rollRegion", player },
        red: false,
      };
    case "destCity":
      return {
        label: "Roll city",
        action: { type: "rollCity", player },
        red: false,
      };
    case "move":
      return {
        label: "Roll to move",
        action: { type: "rollMove", player },
        red: false,
      };
    case "bonus":
      return {
        label: "Roll bonus",
        action: { type: "rollBonus", player },
        red: true,
      };
    default:
      return null;
  }
}

export interface Reveal {
  lead: string;
  title: string;
  sub: string | null;
}

// The big "You are going to PLAINS" text for a home or destination roll.
export function revealOf(
  game: GameState,
  roll: RollRecord,
  viewer: PlayerId | null,
): Reveal | null {
  if (!roll.region) return null;
  const mine = roll.player === viewer;
  const name = getPlayer(game, roll.player).name;
  const region = REGIONS[roll.region].name;
  const home = roll.kind === "homeRegion" || roll.kind === "homeCity";
  const lead = home
    ? mine
      ? "Your home is in"
      : `${name}’s home is in`
    : mine
      ? "You are going to"
      : `${name} is going to`;
  if (!roll.city) {
    const own = !home && game.phase.kind === "chooseRegion";
    return {
      lead,
      title: region,
      sub: own ? "Your own region: pick any" : null,
    };
  }
  const city = getCity(roll.city).name;
  if (roll.void)
    return {
      lead,
      title: city,
      sub: home
        ? "Already someone’s home. Roll again."
        : "Already there. Turn lost.",
    };
  return { lead, title: city, sub: region };
}

// A region roll stays up until the city roll that follows it.
export function revealPending(game: GameState, roll: RollRecord): boolean {
  const kind = game.phase.kind;
  return (
    (kind === "homeCity" || kind === "chooseRegion" || kind === "destCity") &&
    currentPlayer(game).id === roll.player
  );
}
