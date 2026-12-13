import type { ByeReason, ErrorCode } from "../net/protocol.ts";

export interface Closed {
  text: string;
  action: "resume" | "retry" | "reload" | "menu";
}

export function closedInfo(
  reason: ByeReason | ErrorCode | null,
  tv: boolean,
): Closed {
  switch (reason) {
    case "superseded":
      return {
        text: tv
          ? "This game is open on another screen."
          : "This seat is open on another device.",
        action: "resume",
      };
    case "revoked":
      return {
        text: tv
          ? "Another device took over host controls with the host code."
          : "Your seat was taken over with its code.",
        action: "menu",
      };
    case "roomGone":
    case "no_room":
      return { text: "This game has ended.", action: "menu" };
    case "proto_mismatch":
    case "incompatible":
      return {
        text: "A newer version of the game is available.",
        action: "reload",
      };
    case "restarting":
      return { text: "The game server restarted.", action: "retry" };
    default:
      return { text: "Lost the connection.", action: "retry" };
  }
}
