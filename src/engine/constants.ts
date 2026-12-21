// Gameplay numbers. Tune here, never inline.

// Bump when saved games stop matching the board or state shape.
export const STATE_VERSION = 3;

export const STARTING_CASH = 20_000;
export const DEFAULT_DECLARE_AMOUNT = 200_000;
export const DECLARE_OPTIONS = [100_000, 150_000, 200_000] as const;

// Cash is secret until it reaches this share of the declare amount ($150,000 of $200,000).
export const CASH_PUBLIC_FRACTION = 0.75;

export const BANK_FEE = 1_000;
export const FOREIGN_FEE = 5_000;
export const FOREIGN_FEE_ALL_SOLD = 10_000;

export const EXPRESS_PRICE = 4_000;
export const SUPERCHIEF_PRICE = 40_000;

export const ROVER_PENALTY = 50_000;

export const AUCTION_INCREMENT = 500;
export const AUCTION_MIN_FRACTION = 0.5;

// Map scale: straight-line miles per milepost dot.
export const MILES_PER_DOT = 52;

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

// Route planning: what a turn of travel is worth against fees, and how much more a rival's fee
// weighs than the bank's (it also pays them). Tuned with bot-vs-bot games.
export const ROUTE_TURN_VALUE = 5_000;
export const ROUTE_RIVAL_FEE_WEIGHT = 1.5;
