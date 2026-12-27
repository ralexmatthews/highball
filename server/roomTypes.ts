import type { GameState, PlayerColor } from "../src/engine/index.ts";
import type { RoomConfig, RoomStatus, SeatPrefs } from "../src/net/protocol.ts";

export const ROOM_DATA_VERSION = 1;

// Persisted room. Connection state is not stored here: it lives in the room manager.
export interface SeatData {
  name: string;
  color: PlayerColor;
  kind: "human" | "bot";
  // sha256 of the seat's secret token; null for bots.
  tokenHash: string | null;
  // Short code to reclaim the seat from another device; null for bots.
  rejoinCode: string | null;
  // A bot is playing for this human until they take the seat back.
  standIn: boolean;
  prefs: SeatPrefs;
  // Last accepted action id, so resends are acknowledged without reapplying.
  lastActionId: string | null;
}

export interface RoomData {
  v: typeof ROOM_DATA_VERSION;
  code: string;
  createdAt: number;
  updatedAt: number;
  // Both null in a room without a TV.
  hostTokenHash: string | null;
  hostRejoinCode: string | null;
  config: RoomConfig;
  seats: SeatData[];
  // Bumped by every accepted command; persistence never overwrites a newer rev.
  rev: number;
  game: GameState | null;
  status: RoomStatus;
}
