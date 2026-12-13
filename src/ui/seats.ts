import type { PlayerColor } from "../engine/index.ts";
import type { SeatView } from "../net/protocol.ts";

// Colors held by other seats.
export function takenColors(
  seats: readonly SeatView[],
  except: number | null = null,
): Set<PlayerColor> {
  return new Set(seats.filter((s) => s.index !== except).map((s) => s.color));
}
