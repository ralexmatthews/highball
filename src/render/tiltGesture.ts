export interface Point {
  x: number;
  y: number;
}

export interface Pair {
  a: Point;
  b: Point;
}

export type TwoFingerKind = "tilt" | "pinch";

// A change in finger spread this big (px) means a pinch.
export const PINCH_PX = 24;
// Each finger must slide this far (px), the same way, to count as a tilt.
export const TILT_PX = 10;
// Fraction of the screen height a two-finger slide covers to go from top-down to fully tilted.
export const TILT_SPAN = 0.4;

function spread(p: Pair): number {
  return Math.hypot(p.a.x - p.b.x, p.a.y - p.b.y);
}

// Decides what a two-finger gesture is once it has moved enough, or null while it's unclear.
export function classifyTwoFinger(
  start: Pair,
  now: Pair,
): TwoFingerKind | null {
  if (Math.abs(spread(now) - spread(start)) > PINCH_PX) return "pinch";
  const ay = now.a.y - start.a.y;
  const by = now.b.y - start.b.y;
  const midX = (now.a.x + now.b.x - start.a.x - start.b.x) / 2;
  const midY = (ay + by) / 2;
  if (
    Math.sign(ay) === Math.sign(by) &&
    Math.min(Math.abs(ay), Math.abs(by)) > TILT_PX &&
    Math.abs(midY) > 2 * Math.abs(midX)
  )
    return "tilt";
  return null;
}

// New view angle for a tilt gesture: sliding up leans the board back, down flattens it.
export function tiltAngle(
  startAngle: number,
  start: Pair,
  now: Pair,
  screenHeight: number,
  maxAngle: number,
): number {
  const dy = (start.a.y + start.b.y - now.a.y - now.b.y) / 2;
  const angle = startAngle + (dy / (screenHeight * TILT_SPAN)) * maxAngle;
  return Math.round(Math.min(maxAngle, Math.max(0, angle)) * 10) / 10;
}
