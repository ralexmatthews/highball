import { chooseAction } from "../bots/policy.ts";
import {
  actor,
  forcedStep,
  getPlayer,
  planRoute,
  targetNode,
  type Action,
  type GameState,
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

function delayFor(action: Action, speed: BotSpeed): number {
  const d = DELAYS[speed];
  if (action.type === "step") return d.step;
  if (action.type.startsWith("roll")) return d.roll;
  return d.think;
}

// What happens next without human input: a bot's move, or the human's forced/auto-routed step.
export function nextAutoAction(
  state: GameState,
  opts: { speed: BotSpeed; autoRoute: boolean; auctionDropout?: string | null },
): AutoAction | null {
  const who = actor(state);
  if (who === null) return null;
  const p = getPlayer(state, who);
  if (p.isBot) {
    const action = chooseAction(state, who);
    return { action, delay: delayFor(action, opts.speed) };
  }
  if (opts.auctionDropout && opts.auctionDropout === auctionKey(state)) {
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
  if (opts.autoRoute) {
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
