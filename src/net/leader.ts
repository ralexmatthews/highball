import type { SeatView } from "./protocol.ts";

// The seat that runs the lobby of a room without a TV: the first person who is connected, so a
// locked phone never strands the rest. Falls back to the first person; -1 if nobody has joined.
export function leaderOf(
  seats: readonly Pick<SeatView, "kind" | "connected">[],
): number {
  const here = seats.findIndex((s) => s.kind === "human" && s.connected);
  return here >= 0 ? here : seats.findIndex((s) => s.kind === "human");
}
