import { chooseAction } from "../bots/policy.ts";
import {
  actor,
  forcedStep,
  getPlayer,
  planRoute,
  targetNode,
  type Action,
  type GameState,
  type PlayerId,
} from "../engine/index.ts";

export type BotSpeed = "normal" | "fast";

export function auctionKey(state: GameState): string | null {
  const ph = state.phase;
  return ph.kind === "auction"
    ? `${ph.railroad}:${ph.seller}:${ph.minBid}`
    : null;
}

export interface AutoAction {
  action: Action;
  delay: number;
}

const DELAYS: Record<BotSpeed, { step: number; roll: number; think: number }> =
  {
    normal: { step: 170, roll: 900, think: 1100 },
    fast: { step: 60, roll: 250, think: 300 },
  };

// Held when the turn passes, so everyone can see where the last train stopped.
export const TURN_PAUSE_MS = 500;

function delayFor(action: Action, speed: BotSpeed): number {
  const d = DELAYS[speed];
  if (action.type === "step") return d.step;
  if (action.type.startsWith("roll")) return d.roll;
  return d.think;
}

// Per-player automation settings. A stand-in is a bot playing for an absent human.
export interface SeatAuto {
  autoRoute: boolean;
  auctionDropout: string | null;
  standIn: boolean;
}

export interface AutoOptions {
  speed: BotSpeed;
  seat: (id: PlayerId) => SeatAuto;
}

// Single-player: the same settings for whichever human is acting.
export function soloSeat(
  autoRoute: boolean,
  auctionDropout: string | null = null,
): (id: PlayerId) => SeatAuto {
  return () => ({ autoRoute, auctionDropout, standIn: false });
}

export interface SeatPrefsLike {
  autoRoute: boolean;
  auctionDropout: string | null;
}

// Clears per-seat settings that only make sense for the move or auction they were set in.
export function reconcileSeatPrefs<T extends SeatPrefsLike>(
  prev: GameState | null,
  next: GameState,
  prefs: T,
): T {
  const turnChanged = !prev || prev.current !== next.current;
  const autoRoute =
    next.phase.kind === "moving" && !turnChanged ? prefs.autoRoute : false;
  const auctionDropout =
    auctionKey(next) === prefs.auctionDropout ? prefs.auctionDropout : null;
  return autoRoute === prefs.autoRoute &&
    auctionDropout === prefs.auctionDropout
    ? prefs
    : { ...prefs, autoRoute, auctionDropout };
}

// What happens next without human input: a bot's move, or a human's forced/auto-routed step.
export function nextAutoAction(
  state: GameState,
  opts: AutoOptions,
): AutoAction | null {
  const who = actor(state);
  if (who === null) return null;
  const p = getPlayer(state, who);
  const seat = opts.seat(who);
  if (p.isBot || seat.standIn) {
    const action = chooseAction(state, who);
    return { action, delay: delayFor(action, opts.speed) };
  }
  if (seat.auctionDropout && seat.auctionDropout === auctionKey(state)) {
    return {
      action: { type: "passBid", player: who },
      delay: DELAYS.fast.think,
    };
  }
  if (state.phase.kind !== "moving") return null;
  const forced = forcedStep(state);
  if (forced !== null) {
    return {
      action: { type: "step", player: who, edge: forced },
      delay: DELAYS.normal.step,
    };
  }
  if (seat.autoRoute) {
    const target = targetNode(p);
    const first =
      target === null ? undefined : planRoute(state, who, target)[0];
    if (first !== undefined) {
      return {
        action: { type: "step", player: who, edge: first },
        delay: DELAYS.normal.step,
      };
    }
  }
  return null;
}
