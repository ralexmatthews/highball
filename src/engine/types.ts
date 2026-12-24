import type { EdgeId, NodeId } from "../data/board.ts";
import type { City } from "../data/cities.ts";
import type { RegionId } from "../data/regions.ts";
import type { RngState } from "./rng.ts";

export type PlayerColor =
  "red" | "blue" | "green" | "yellow" | "black" | "white";
export const PLAYER_COLORS: readonly PlayerColor[] = [
  "red",
  "blue",
  "green",
  "yellow",
  "black",
  "white",
];

// What a bot likes to buy. Fans favor the railroads of one part of the country.
export const BOT_STRATEGIES = [
  "tycoon",
  "bargain",
  "network",
  "monopolist",
  "westFan",
  "northFan",
  "northeastFan",
] as const;
export type BotStrategy = (typeof BOT_STRATEGIES)[number];

export type TrainKind = "freight" | "express" | "superchief";
export type PlayerId = string;
export type Payee = PlayerId | "bank";

export interface PlayerSetup {
  name: string;
  color: PlayerColor;
  isBot: boolean;
}

export interface GameOptions {
  seed: number;
  declareAmount: number;
  players: PlayerSetup[];
}

export interface Player {
  id: PlayerId;
  name: string;
  color: PlayerColor;
  isBot: boolean;
  // Secret: never shown, and null for humans and in online clients.
  strategy: BotStrategy | null;
  cash: number;
  train: TrainKind;
  home: City | null;
  at: NodeId | null;
  origin: City | null;
  // Rolled destination. While declared this is the alternate destination.
  destination: City | null;
  declared: boolean;
  // City where the player declared; origin for the alternate-destination payoff.
  declaredFrom: City | null;
  established: { railroad: string; rate: number } | null;
  // Highest fee run up with each payee this trip, and what's been paid of it. Each payee is
  // charged once per trip, and the bill is settled on arrival.
  tripOwed: Record<string, number>;
  tripPaid: Record<string, number>;
  out: boolean;
}

export interface StepUsage {
  railroad: string;
  payee: Payee | null;
  rate: number;
}

export interface TurnState {
  usedEdges: EdgeId[];
  path: NodeId[];
  usage: StepUsage[];
  trainAtStart: TrainKind;
  white: [number, number] | null;
  red: number | null;
  movesLeft: number;
  bonusDue: boolean;
  bonusTaken: boolean;
  // Arrived during the normal roll with a bonus still due: the bonus starts the next trip.
  bonusAfterArrival: boolean;
  // Still riding the line we were established on at turn start.
  establishedActive: boolean;
}

export interface Debt {
  to: Payee;
  amount: number;
}

export type Resume = "purchase" | "endTurn" | "afterArrival";

export type Phase =
  | { kind: "homeRegion" }
  | { kind: "homeCity"; region: RegionId }
  | { kind: "startTrip" }
  | { kind: "chooseRegion"; rolled: RegionId }
  | { kind: "destCity"; region: RegionId }
  | { kind: "move" }
  | { kind: "moving" }
  | { kind: "bonus" }
  | { kind: "purchase" }
  | { kind: "debt"; owed: Debt[]; resume: Resume }
  | {
      kind: "auction";
      railroad: string;
      seller: PlayerId;
      minBid: number;
      highBid: number | null;
      highBidder: PlayerId | null;
      bidders: PlayerId[];
      turn: number;
      passes: number;
      owed: Debt[];
      resume: Resume;
    }
  | { kind: "gameOver" };

export type RollKind =
  "homeRegion" | "homeCity" | "region" | "city" | "move" | "bonus";

export interface RollRecord {
  player: PlayerId;
  kind: RollKind;
  white: [number, number] | null;
  red: number | null;
  seq: number;
  // What a home or destination roll landed on. Absent in saves from before it was recorded.
  region?: RegionId;
  city?: City;
  // The city roll didn't stick: someone's home already, or where the player stands.
  void?: boolean;
}

export type LogKind =
  | "info"
  | "roll"
  | "payout"
  | "fee"
  | "buy"
  | "sell"
  | "declare"
  | "rover"
  | "win"
  | "out";

export interface LogEntry {
  seq: number;
  turn: number;
  player: PlayerId | null;
  kind: LogKind;
  text: string;
  amount?: number;
}

export interface GameState {
  version: number;
  // Board.signature the game was started on; node and edge ids only mean something on that track.
  board: string;
  seed: number;
  rng: RngState;
  options: GameOptions;
  players: Player[];
  current: number;
  turnNumber: number;
  owners: Record<string, PlayerId | null>;
  allSoldOnce: boolean;
  turn: TurnState;
  phase: Phase;
  log: LogEntry[];
  logSeq: number;
  lastRoll: RollRecord | null;
  winner: PlayerId | null;
}

export type Action =
  | { type: "rollHomeRegion"; player: PlayerId }
  | { type: "rollHomeCity"; player: PlayerId }
  | { type: "declare"; player: PlayerId }
  | { type: "rollRegion"; player: PlayerId }
  | { type: "pickRegion"; player: PlayerId; region: RegionId }
  | { type: "rollCity"; player: PlayerId }
  | { type: "rollMove"; player: PlayerId }
  | { type: "step"; player: PlayerId; edge: EdgeId }
  | { type: "rollBonus"; player: PlayerId }
  | { type: "buyRailroad"; player: PlayerId; railroad: string }
  | { type: "buyTrain"; player: PlayerId; train: "express" | "superchief" }
  | { type: "skipPurchase"; player: PlayerId }
  | { type: "sellRailroad"; player: PlayerId; railroad: string }
  // Debt only: straight back to the bank at half price, instead of an auction.
  | { type: "sellToBank"; player: PlayerId; railroad: string }
  | { type: "bid"; player: PlayerId; amount: number }
  | { type: "passBid"; player: PlayerId };

export type ApplyResult =
  | { state: GameState; error?: undefined }
  | { error: string; state?: undefined };
