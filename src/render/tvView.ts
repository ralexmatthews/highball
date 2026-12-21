// TV camera numbers and math.

// Camera distance while the TV follows the active train.
export const TV_DISTANCE = 3.6;
// Share of the screen height under the player bar. Pairs with `.tv-bar` in index.css.
export const TV_BAR_FRACTION = 0.26;
// After the map is panned or zoomed on the TV, it goes back to following the train after this
// long without a touch.
export const TV_IDLE_MS = 5000;

export function idleExpired(
  now: number,
  lastActive: number,
  holding: boolean,
): boolean {
  return !holding && now - lastActive >= TV_IDLE_MS;
}

// World +z offset that centers a point in the part of the screen above a bottom bar.
export function barShift(
  distance: number,
  fovDeg: number,
  tilt: number,
  fraction: number,
): number {
  return (
    (fraction * distance * Math.tan((fovDeg * Math.PI) / 360)) / Math.cos(tilt)
  );
}
