// Gameplay numbers. Tune here, never inline.

// Bump when saved games stop matching the board or state shape.
export const STATE_VERSION = 2

export const STARTING_CASH = 20_000
export const DEFAULT_DECLARE_AMOUNT = 200_000
export const DECLARE_OPTIONS = [100_000, 150_000, 200_000] as const

export const BANK_FEE = 1_000
export const FOREIGN_FEE = 5_000
export const FOREIGN_FEE_ALL_SOLD = 10_000

export const EXPRESS_PRICE = 4_000
export const SUPERCHIEF_PRICE = 40_000

export const ROVER_PENALTY = 50_000

export const AUCTION_INCREMENT = 500
export const AUCTION_MIN_FRACTION = 0.5

// Destination odds scale with metro population to this power (1 = proportional).
export const DEST_POP_EXPONENT = 0.4

// Map scale: straight-line miles per milepost dot.
export const MILES_PER_DOT = 52

// Payoff = round500(PAYOUT_BASE + PAYOUT_PER_DOT * shortestDots)
export const PAYOUT_BASE = 1_000
export const PAYOUT_PER_DOT = 640

// Railroad price = clamp(round1000(PRICE_BASE + dots * PRICE_PER_DOT + cityWeight * PRICE_PER_CITY_WEIGHT))
export const PRICE_BASE = -1_500
export const PRICE_PER_DOT = 140
export const PRICE_PER_CITY_WEIGHT = 850
export const PRICE_MIN = 4_000
export const PRICE_MAX = 45_000

export const MIN_PLAYERS = 2
export const MAX_PLAYERS = 6
