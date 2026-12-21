import type { PlayerColor } from "../engine/index.ts";

// Wooden-token paint colors.
export const PLAYER_HEX: Record<PlayerColor, string> = {
  red: "#c0392b",
  blue: "#2463b5",
  green: "#2f8f3a",
  yellow: "#e9b824",
  black: "#2b2b2b",
  white: "#ece6d6",
};

// Text color that reads on each player color.
export const PLAYER_INK: Record<PlayerColor, string> = {
  red: "#fff",
  blue: "#fff",
  green: "#fff",
  yellow: "#2b1d10",
  black: "#fff",
  white: "#2b1d10",
};

export const PLAYER_LABEL: Record<PlayerColor, string> = {
  red: "Red",
  blue: "Blue",
  green: "Green",
  yellow: "Yellow",
  black: "Black",
  white: "White",
};
