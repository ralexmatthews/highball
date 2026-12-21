import { getRailroad } from "../data/board.ts";
import { getCity, type City } from "../data/cities.ts";
import { RAILROADS } from "../data/railroads.ts";
import {
  cashVisible,
  cityOfPlayer,
  feesOwed,
  ownedRailroads,
  payout,
  type GameState,
  type Player,
  type PlayerColor,
  type PlayerId,
} from "../engine/index.ts";

// What one player's card on the TV bar shows.
export interface TvTicket {
  id: PlayerId;
  name: string;
  color: PlayerColor;
  bot: boolean;
  train: "Freight" | "Express" | "Super Chief";
  headline: string;
  line: { kind: "pays"; amount: number } | { kind: "declared" } | null;
  home: string | null;
  cash: number | null;
  owes: { name: string; color: PlayerColor | null; amount: number }[];
  railroads: { code: string; price: number }[];
  active: boolean;
  out: boolean;
}

const TRAIN_LABEL = {
  freight: "Freight",
  express: "Express",
  superchief: "Super Chief",
} as const;

const cityName = (c: City) => getCity(c).name;
const railroadIndex = (id: string) => RAILROADS.findIndex((r) => r.id === id);

function headline(p: Player): string {
  if (p.out) return "Out";
  if (!p.home) return "Choosing home";
  const from = p.declared ? (p.declaredFrom ?? p.origin) : p.origin;
  const to = p.declared ? p.home : p.destination;
  if (from && to) return `${cityName(from)} → ${cityName(to)}`;
  return cityName(cityOfPlayer(p) ?? p.home);
}

function line(p: Player): TvTicket["line"] {
  if (p.out) return null;
  if (p.declared) return { kind: "declared" };
  if (p.origin && p.destination)
    return { kind: "pays", amount: payout(p.origin, p.destination) };
  return null;
}

export function tvTickets(state: GameState): TvTicket[] {
  const over = state.phase.kind === "gameOver";
  return state.players.map((p, i) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    bot: p.isBot,
    train: TRAIN_LABEL[p.train],
    headline: headline(p),
    line: line(p),
    home: p.home ? cityName(p.home) : null,
    cash: !p.out && cashVisible(state, null, p) ? p.cash : null,
    owes: p.out
      ? []
      : feesOwed(state, p.id).map(({ to, amount }) => {
          const q = state.players.find((x) => x.id === to);
          return q
            ? { name: q.name, color: q.color, amount }
            : { name: "Bank", color: null, amount };
        }),
    railroads: ownedRailroads(state, p.id)
      .sort((a, b) => railroadIndex(a) - railroadIndex(b))
      .map((id) => {
        const r = getRailroad(id);
        return { code: r.code, price: r.price };
      }),
    active: i === state.current && !over,
    out: p.out,
  }));
}

// Smallest share of its CSS size a headline may shrink to. Six narrow cards need more room to
// fit the longest city pairs.
export function headlineFloor(players: number): number {
  return players >= 5 ? 0.45 : 0.55;
}
