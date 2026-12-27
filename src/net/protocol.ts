// Wire protocol shared by the multiplayer server and the browser client. Types and constants
// only: runtime validation lives in schema.ts so valibot stays out of the client bundle.
import type {
  Action,
  DECLARE_OPTIONS,
  GameState,
  PlayerColor,
  PlayerId,
} from "../engine/index.ts";
import type { AutoRoute, BotSpeed } from "../store/automation.ts";

export const PROTOCOL_VERSION = 1;
export const WS_PATH = "/ws";
export const MAX_MESSAGE_BYTES = 64 * 1024;
export const MAX_NAME_LENGTH = 16;

// Server pings every HEARTBEAT_MS and drops a socket silent for SERVER_IDLE_MS.
export const HEARTBEAT_MS = 15_000;
export const SERVER_IDLE_MS = 30_000;
// Client reconnects when it has heard nothing for CLIENT_SILENCE_MS.
export const CLIENT_SILENCE_MS = 25_000;
// A seat must be disconnected this long before others can hand it to a bot.
export const STAND_IN_GRACE_MS = 5_000;

export const SEAT_CODE_DIGITS = 4;
export const HOST_CODE_DIGITS = 6;

export type DeclareAmount = (typeof DECLARE_OPTIONS)[number];

export type Role = "host" | "seat" | "view";
export type RoomStatus = "lobby" | "playing" | "over" | "incompatible";

export type MapStyle = "classic" | "realistic";

export interface RoomConfig {
  declareAmount: number;
  speed: BotSpeed;
  // Shown on every screen in the room.
  mapStyle: MapStyle;
}

export interface SeatPrefs {
  autoRoute: AutoRoute;
  // auctionKey of the auction this seat dropped out of.
  auctionDropout: string | null;
}

export interface SeatView {
  index: number;
  // Engine player id once the game has started (seat i plays `p${i}`).
  playerId: PlayerId | null;
  name: string;
  color: PlayerColor;
  kind: "human" | "bot";
  connected: boolean;
  standIn: boolean;
}

export interface RoomView {
  code: string;
  rev: number;
  status: RoomStatus;
  config: RoomConfig;
  seats: SeatView[];
  // Redacted: no rng or seed.
  game: GameState | null;
  // A TV hosts this room. Without one everyone is on a phone, and leaderOf runs the lobby.
  tv: boolean;
  hostConnected: boolean;
  // Sent to the host and to seated players, so anyone at the table can recover the host.
  hostRejoinCode: string | null;
  // The viewer's own seat, when they hold one.
  you: { seatIndex: number; rejoinCode: string; prefs: SeatPrefs } | null;
}

export type Auth =
  | { kind: "host"; token: string }
  | { kind: "seat"; token: string }
  | { kind: "view" };

export type ClientMsg =
  | { t: "hello"; proto: number; buildId: string; code: string; auth: Auth }
  // Lobby: take a new human seat.
  | { t: "join"; name: string; color: PlayerColor }
  | { t: "reclaimSeat"; rejoinCode: string }
  | { t: "reclaimHost"; rejoinCode: string }
  | { t: "editSeat"; name?: string; color?: PlayerColor }
  | { t: "leaveSeat" }
  // Lobby controls, for the host or a TV-less room's leader.
  | {
      t: "configure";
      declareAmount?: DeclareAmount;
      speed?: BotSpeed;
      mapStyle?: MapStyle;
    }
  | { t: "addBot" }
  | { t: "removeSeat"; seatIndex: number }
  | { t: "start" }
  // Seat play. `id` makes resends idempotent.
  | { t: "action"; id: string; action: Action }
  | { t: "prefs"; autoRoute?: AutoRoute; dropOutOfAuction?: boolean }
  | { t: "standIn"; seatIndex: number; on: boolean }
  | { t: "revealCodes" }
  | { t: "ping"; n: number };

export type ErrorCode =
  | "bad_message"
  | "proto_mismatch"
  | "no_room"
  | "bad_token"
  | "bad_code"
  | "rate_limited"
  | "forbidden"
  | "not_lobby"
  | "not_playing"
  | "room_full"
  | "color_taken"
  | "too_few_players"
  | "too_soon"
  | "illegal"
  | "incompatible"
  | "unavailable";

export type ByeReason = "superseded" | "revoked" | "roomGone" | "restarting";

export type ServerMsg =
  // First reply to hello, and again whenever the role changes. Replaces all client room state.
  | { t: "welcome"; proto: number; buildId: string; role: Role; room: RoomView }
  // New secret after join/reclaim; the client stores it for reconnects.
  | {
      t: "credentials";
      role: "host" | "seat";
      token: string;
      seatIndex: number | null;
    }
  | { t: "room"; room: RoomView }
  | { t: "presence"; seats: boolean[]; hostConnected: boolean }
  | { t: "ack"; id: string }
  | { t: "reject"; id?: string; code: ErrorCode; message: string }
  | { t: "codes"; seats: { index: number; rejoinCode: string }[] }
  | { t: "pong"; n: number }
  | { t: "bye"; reason: ByeReason };

// HTTP API.
export interface CreateRoomRequest {
  // False for a room with only phones. Defaults to true.
  tv?: boolean;
  declareAmount?: DeclareAmount;
  speed?: BotSpeed;
  mapStyle?: MapStyle;
}
export interface CreateRoomResponse {
  code: string;
  // Both null in a room without a TV.
  hostToken: string | null;
  hostRejoinCode: string | null;
}
export interface RoomInfoResponse {
  code: string;
  status: RoomStatus;
  seats: number;
}

export function seatPlayerId(index: number): PlayerId {
  return `p${index}`;
}
