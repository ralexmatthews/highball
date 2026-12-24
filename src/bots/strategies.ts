import { BOARD, getRailroad } from "../data/board.ts";
import { getCity, type City } from "../data/cities.ts";
import {
  bankRailroads,
  connectsToOwned,
  newCities,
  ownedRailroads,
  type BotStrategy,
  type GameState,
  type Player,
} from "../engine/index.ts";

type Fan = "westFan" | "northFan" | "northeastFan";

export const FAVORITES: Record<Fan, readonly string[]> = {
  westFan: ["sp", "up", "atsf", "wp", "drgw"],
  northFan: ["gn", "np", "milw", "cnw", "cbq"],
  northeastFan: ["nyc", "bo", "co", "nh", "bm"],
};

// How much more a fan values its favorites. Tuned with bot-vs-bot games.
const FAVORITE_BOOST: Record<Fan, number> = {
  westFan: 3,
  northFan: 2,
  northeastFan: 5,
};
const BARGAIN_PRICE = 18_000;
const BARGAIN_BOOST = 3;
const TYCOON_PRICE = 24_000;
// How far short of its top pick a tycoon can be and still wait for it.
const SAVE_WITHIN = 15_000;
// What a line into an already reached city is still worth.
const REPEAT_VALUE = 0.3;
// Higher cares more about finishing off a city than getting a foothold in many.
const MONOPOLY_FOCUS = 7;
const BID_FRACTION = 0.8;
const WANTED_BID_FRACTION = 1.1;

interface Strategy {
  score(state: GameState, p: Player, railroad: string): number;
  // Worth overpaying for at auction.
  wants?(railroad: string): boolean;
  savesUp?: boolean;
}

const LINES_AT = new Map<City, string[]>();
for (const r of BOARD.railroads)
  for (const c of r.cities) LINES_AT.set(c, [...(LINES_AT.get(c) ?? []), r.id]);

const thousands = (railroad: string) => getRailroad(railroad).price / 1000;

// Busy cities few other lines serve, mostly ones the player can't reach yet. A second line into
// the same cities adds little, so only a monopolist goes after both.
function coverage(state: GameState, p: Player, railroad: string): number {
  const mine = new Set(
    ownedRailroads(state, p.id).flatMap((id) => getRailroad(id).cities),
  );
  let value = 0;
  for (const c of getRailroad(railroad).cities) {
    const lines = LINES_AT.get(c)?.length ?? 1;
    value += (getCity(c).weight / lines) * (mine.has(c) ? REPEAT_VALUE : 1);
  }
  return value;
}

// New cities reached, preferring track that joins what the player has.
function reach(
  state: GameState,
  p: Player,
  railroad: string,
  detached: number,
): number {
  const joins =
    ownedRailroads(state, p.id).length === 0 ||
    connectsToOwned(state, p.id, railroad);
  return (newCities(state, p.id, railroad).length + 1) * (joins ? 1 : detached);
}

// How much of the track into each city the player would control.
function control(state: GameState, p: Player, railroad: string): number {
  let value = 0;
  for (const c of getRailroad(railroad).cities) {
    const lines = LINES_AT.get(c) ?? [railroad];
    const owned = lines.filter((id) => state.owners[id] === p.id).length;
    value += getCity(c).weight * ((owned + 1) / lines.length) ** MONOPOLY_FOCUS;
  }
  return value;
}

function fan(name: Fan): Strategy {
  const favorite = (r: string) => FAVORITES[name].includes(r);
  return {
    score: (s, p, r) =>
      (coverage(s, p, r) / Math.sqrt(thousands(r))) *
      (favorite(r) ? FAVORITE_BOOST[name] : 1),
    wants: favorite,
  };
}

const STRATEGIES: Record<BotStrategy, Strategy> = {
  tycoon: {
    score: (s, p, r) => coverage(s, p, r) * thousands(r) ** 1.5,
    wants: (r) => getRailroad(r).price >= TYCOON_PRICE,
    savesUp: true,
  },
  bargain: {
    score: (s, p, r) =>
      (coverage(s, p, r) / thousands(r)) *
      (getRailroad(r).price <= BARGAIN_PRICE ? BARGAIN_BOOST : 1),
  },
  network: {
    score: (s, p, r) => reach(s, p, r, 0.2) / Math.sqrt(thousands(r)),
  },
  monopolist: {
    score: (s, p, r) => control(s, p, r) / Math.sqrt(thousands(r)),
  },
  westFan: fan("westFan"),
  northFan: fan("northFan"),
  northeastFan: fan("northeastFan"),
};

// A bot standing in for a human has no strategy of its own.
const strategyOf = (p: Player) => STRATEGIES[p.strategy ?? "network"];

export function railroadScore(
  state: GameState,
  p: Player,
  railroad: string,
): number {
  // An owned line is judged as if it were for sale.
  const s =
    state.owners[railroad] === p.id
      ? { ...state, owners: { ...state.owners, [railroad]: null } }
      : state;
  return strategyOf(p).score(s, p, railroad);
}

export function bidLimit(p: Player, railroad: string): number {
  const wanted = strategyOf(p).wants?.(railroad) ?? false;
  return (
    getRailroad(railroad).price * (wanted ? WANTED_BID_FRACTION : BID_FRACTION)
  );
}

export function savingUp(state: GameState, p: Player, keep: number): boolean {
  if (!strategyOf(p).savesUp) return false;
  let top: string | null = null;
  let topScore = 0;
  for (const r of bankRailroads(state)) {
    const score = railroadScore(state, p, r);
    if (score > topScore) {
      top = r;
      topScore = score;
    }
  }
  if (top === null) return false;
  const short = getRailroad(top).price + keep - p.cash;
  return short > 0 && short <= SAVE_WITHIN;
}
