import { MAP_HEIGHT, MAP_WIDTH } from '../data/geo.ts'

// World units per map unit. The board lies in the XZ plane, Y is up.
export const S = 0.01

// Board extents in map units (map is 975×610, plus a border for the title and legend).
export const BOARD_MIN_X = -30
export const BOARD_MAX_X = MAP_WIDTH + 30
export const BOARD_MIN_Y = -25
export const BOARD_MAX_Y = MAP_HEIGHT + 85

export function toWorld(x: number, y: number): [number, number] {
  return [(x - MAP_WIDTH / 2) * S, (y - MAP_HEIGHT / 2) * S]
}

export function boardCenter(): [number, number] {
  return toWorld((BOARD_MIN_X + BOARD_MAX_X) / 2, (BOARD_MIN_Y + BOARD_MAX_Y) / 2)
}

// Layer heights so flat board decals draw in order.
export const LAYER = {
  ownership: 0.0008,
  track: 0.0012,
  milepost: 0.0016,
  city: 0.002,
  label: 0.0022,
  highlight: 0.003,
}
