import { MAP_HEIGHT, MAP_WIDTH } from "../data/geo.ts";

// World units per map unit. The board lies in the XZ plane, Y is up.
export const S = 0.01;

// Board extents in map units (map is 975×610, plus a border the photo map fades out over).
// Side margins leave room for west-coast labels like "San Francisco–Oakland".
export const BOARD_MIN_X = -48;
export const BOARD_MAX_X = MAP_WIDTH + 48;
export const BOARD_MIN_Y = -25;
export const BOARD_MAX_Y = MAP_HEIGHT + 85;

export function toWorld(x: number, y: number): [number, number] {
  return [(x - MAP_WIDTH / 2) * S, (y - MAP_HEIGHT / 2) * S];
}

export function toMap(wx: number, wz: number): [number, number] {
  return [wx / S + MAP_WIDTH / 2, wz / S + MAP_HEIGHT / 2];
}

// Layer heights so flat board decals draw in order.
export const LAYER = {
  selection: 0.0005,
  ownership: 0.0008,
  track: 0.0012,
  milepost: 0.0016,
  city: 0.002,
  label: 0.0022,
  highlight: 0.003,
};
