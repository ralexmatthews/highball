import { BOARD } from "../data/board.ts";
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  STARTING_CASH,
  STATE_VERSION,
} from "./constants.ts";
import { nextFloat } from "./rng.ts";
import {
  BOT_STRATEGIES,
  type BotStrategy,
  type GameOptions,
  type GameState,
  type Player,
  type TurnState,
} from "./types.ts";

// Keeps the strategy deal off the dice's random stream.
const STRATEGY_SEED = 0x5bd1e995;

function shuffledStrategies(seed: number): BotStrategy[] {
  let rng = seed ^ STRATEGY_SEED;
  const left = [...BOT_STRATEGIES];
  const out: BotStrategy[] = [];
  while (left.length > 0) {
    const [f, next] = nextFloat(rng);
    rng = next;
    out.push(...left.splice(Math.floor(f * left.length), 1));
  }
  return out;
}

export function freshTurn(p: Player): TurnState {
  return {
    usedEdges: [],
    path: p.at === null ? [] : [p.at],
    usage: [],
    trainAtStart: p.train,
    white: null,
    red: null,
    movesLeft: 0,
    bonusDue: false,
    bonusTaken: false,
    bonusAfterArrival: false,
    establishedActive: p.established !== null,
  };
}

export function createGame(options: GameOptions): GameState {
  const n = options.players.length;
  if (n < MIN_PLAYERS || n > MAX_PLAYERS)
    throw new Error(`Need ${MIN_PLAYERS}-${MAX_PLAYERS} players`);
  if (new Set(options.players.map((p) => p.color)).size !== n)
    throw new Error("Colors must differ");
  const strategies = shuffledStrategies(options.seed);
  const players: Player[] = options.players.map((setup, i) => ({
    id: `p${i}`,
    name: setup.name,
    color: setup.color,
    isBot: setup.isBot,
    strategy: setup.isBot ? (strategies[i] ?? null) : null,
    cash: STARTING_CASH,
    train: "freight",
    home: null,
    at: null,
    origin: null,
    destination: null,
    declared: false,
    declaredFrom: null,
    established: null,
    tripOwed: {},
    tripPaid: {},
    out: false,
  }));
  const first = players[0];
  if (!first) throw new Error("No players");
  return {
    version: STATE_VERSION,
    board: BOARD.signature,
    seed: options.seed,
    rng: options.seed | 0,
    options,
    players,
    current: 0,
    turnNumber: 1,
    owners: Object.fromEntries(BOARD.railroads.map((r) => [r.id, null])),
    allSoldOnce: false,
    turn: freshTurn(first),
    phase: { kind: "homeRegion" },
    log: [],
    logSeq: 0,
    lastRoll: null,
    winner: null,
  };
}
