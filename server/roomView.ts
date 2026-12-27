import { redactState } from "../src/net/redact.ts";
import {
  seatPlayerId,
  type RoomView,
  type ServerMsg,
} from "../src/net/protocol.ts";
import { hasTv } from "./room.ts";
import type { RoomData } from "./roomTypes.ts";

export type Viewer =
  { kind: "host" } | { kind: "seat"; index: number } | { kind: "view" };

export interface Presence {
  // Per seat, whether a socket holds it. Bots always count as connected.
  seats: boolean[];
  hostConnected: boolean;
}

export function presenceMsg(presence: Presence): ServerMsg {
  return {
    t: "presence",
    seats: presence.seats,
    hostConnected: presence.hostConnected,
  };
}

export function roomViewFor(
  room: RoomData,
  viewer: Viewer,
  presence: Presence,
): RoomView {
  const started = room.game !== null;
  const mine = viewer.kind === "seat" ? room.seats[viewer.index] : undefined;
  return {
    code: room.code,
    rev: room.rev,
    status: room.status,
    config: room.config,
    seats: room.seats.map((s, i) => ({
      index: i,
      playerId: started ? seatPlayerId(i) : null,
      name: s.name,
      color: s.color,
      kind: s.kind,
      connected: s.kind === "bot" || (presence.seats[i] ?? false),
      standIn: s.standIn,
    })),
    game:
      room.game === null || room.status === "incompatible"
        ? null
        : redactState(room.game),
    tv: hasTv(room),
    hostConnected: presence.hostConnected,
    hostRejoinCode: viewer.kind === "view" ? null : room.hostRejoinCode,
    you:
      viewer.kind === "seat" && mine && mine.rejoinCode !== null
        ? {
            seatIndex: viewer.index,
            rejoinCode: mine.rejoinCode,
            prefs: mine.prefs,
          }
        : null,
  };
}
