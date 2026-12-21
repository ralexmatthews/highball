import type { PlayerColor, PlayerId } from "../engine/index.ts";
import type { SeatView } from "../net/protocol.ts";

// Colors held by other seats.
export function takenColors(
  seats: readonly SeatView[],
  except: number | null = null,
): Set<PlayerColor> {
  return new Set(seats.filter((s) => s.index !== except).map((s) => s.color));
}

// A human player's seat and its rejoin code, once the host has revealed them.
export function seatCode(
  seats: readonly SeatView[],
  codes: readonly { index: number; rejoinCode: string }[] | null,
  playerId: PlayerId,
): { seatIndex: number; code: string | null } | null {
  const seat = seats.find((s) => s.playerId === playerId && s.kind === "human");
  if (!seat) return null;
  const code = codes?.find((c) => c.index === seat.index)?.rejoinCode ?? null;
  return { seatIndex: seat.index, code };
}
