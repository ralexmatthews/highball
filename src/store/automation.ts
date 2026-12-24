import { chooseAction } from "../bots/policy.ts";
import type { EdgeId, NodeId } from "../data/board.ts";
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

// Drive a human's train along the suggested route, or only along railroads they own.
export type AutoRoute = false | "suggested" | "own";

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

// With a TV watching, a bot's next roll waits for the region or city it just landed to show.
const REVEAL_PAUSE: Record<BotSpeed, { region: number; city: number }> = {
  normal: { region: 2400, city: 3800 },
  fast: { region: 1400, city: 2200 },
};

function delayFor(state: GameState, action: Action, opts: AutoOptions): number {
  const d = DELAYS[opts.speed];
  if (action.type === "step") return d.step;
  if (!action.type.startsWith("roll")) return d.think;
  const landed = state.lastRoll;
  if (!opts.revealPause || !landed?.region) return d.roll;
  const pause = REVEAL_PAUSE[opts.speed];
  return Math.max(d.roll, landed.city ? pause.city : pause.region);
}

// Per-player automation settings. A stand-in is a bot playing for an absent human.
export interface SeatAuto {
  autoRoute: AutoRoute;
  auctionDropout: string | null;
  standIn: boolean;
}

export interface AutoOptions {
  speed: BotSpeed;
  seat: (id: PlayerId) => SeatAuto;
  revealPause?: boolean;
}

// Single-player: the same settings for whichever human is acting.
export function soloSeat(
  autoRoute: AutoRoute,
  auctionDropout: string | null = null,
): (id: PlayerId) => SeatAuto {
  return () => ({ autoRoute, auctionDropout, standIn: false });
}

export interface SeatPrefsLike {
  autoRoute: AutoRoute;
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

// The path auto-route follows. Falls back to the suggested route if owned track can't get there.
export function autoRoutePath(
  state: GameState,
  who: PlayerId,
  target: NodeId,
  mode: AutoRoute,
): EdgeId[] {
  const own =
    mode === "own" ? planRoute(state, who, target, { ownOnly: true }) : [];
  return own.length > 0 ? own : planRoute(state, who, target);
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
    return { action, delay: delayFor(state, action, opts) };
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
      target === null
        ? undefined
        : autoRoutePath(state, who, target, seat.autoRoute)[0];
    if (first !== undefined) {
      return {
        action: { type: "step", player: who, edge: first },
        delay: DELAYS.normal.step,
      };
    }
  }
  return null;
}
