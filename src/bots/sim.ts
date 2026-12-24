import {
  actor,
  apply,
  createGame,
  type GameState,
  type PlayerColor,
} from "../engine/index.ts";
import { chooseAction } from "./policy.ts";

export interface SimResult {
  state: GameState;
  actions: number;
  turns: number;
  winner: string | null;
}

const COLORS: PlayerColor[] = [
  "red",
  "blue",
  "green",
  "yellow",
  "black",
  "white",
];

export function simulate(
  seed: number,
  players = 4,
  declareAmount = 200_000,
  maxActions = 200_000,
): SimResult {
  let state = createGame({
    seed,
    declareAmount,
    players: Array.from({ length: players }, (_, i) => ({
      name: `Bot ${i + 1}`,
      color: COLORS[i] ?? "red",
      isBot: true,
    })),
  });
  let actions = 0;
  while (state.phase.kind !== "gameOver" && actions < maxActions) {
    const who = actor(state);
    if (who === null) break;
    const action = chooseAction(state, who);
    const r = apply(state, action);
    if (r.error !== undefined) {
      throw new Error(
        `Bot ${who} made an illegal ${action.type} in ${state.phase.kind}: ${r.error}`,
      );
    }
    // Nothing here reads the log, and copying it every action is slow.
    state = { ...r.state, log: [] };
    actions++;
  }
  return { state, actions, turns: state.turnNumber, winner: state.winner };
}
