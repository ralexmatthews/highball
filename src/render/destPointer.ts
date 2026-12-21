import type { City } from "../data/cities.ts";

// Off-screen destination pointer: placement math and the DOM handles it moves.

export interface Inset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

// Pixel spot on the inset rectangle's edge toward a point, or null when the point shows inside
// `visible` (by default the inset itself). `behind` means the point is behind the camera, where
// projection flips it.
export function pointerPlacement(
  ndcX: number,
  ndcY: number,
  behind: boolean,
  width: number,
  height: number,
  inset: Inset,
  visible: Inset = inset,
): { x: number; y: number; angle: number } | null {
  let x = ((ndcX + 1) / 2) * width;
  let y = ((1 - ndcY) / 2) * height;
  if (behind) {
    x = width - x;
    y = height - y;
  }
  const shows =
    x >= visible.left &&
    x <= width - visible.right &&
    y >= visible.top &&
    y <= height - visible.bottom;
  if (!behind && shows) return null;
  const x0 = inset.left;
  const x1 = width - inset.right;
  const y0 = inset.top;
  const y1 = height - inset.bottom;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const dx = x - cx;
  const dy = y - cy;
  const t = Math.min(
    dx === 0 ? Infinity : (x1 - x0) / 2 / Math.abs(dx),
    dy === 0 ? Infinity : (y1 - y0) / 2 / Math.abs(dy),
  );
  if (!Number.isFinite(t)) return null;
  return { x: cx + dx * t, y: cy + dy * t, angle: Math.atan2(dy, dx) };
}

export interface Box {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

// Moves a pill centered at `at` off any card it overlaps: just above or below the card, whichever
// is nearer and fits inside `bounds`, otherwise beside it, on the pill's own side if there's room.
export function dodge(
  at: { x: number; y: number },
  half: { w: number; h: number },
  cards: Box[],
  bounds: Box,
  gap: number,
): { x: number; y: number } {
  let { x, y } = at;
  // Getting out from under one card can land on another; a few rounds settle it.
  for (let round = 0; round <= cards.length; round++) {
    let moved = false;
    for (const c of cards) {
      const overlaps =
        x + half.w > c.left &&
        x - half.w < c.right &&
        y + half.h > c.top &&
        y - half.h < c.bottom;
      if (!overlaps) continue;
      moved = true;
      const below = c.bottom + gap + half.h;
      const above = c.top - gap - half.h;
      const right = c.right + gap + half.w;
      const left = c.left - gap - half.w;
      const belowFits = below <= bounds.bottom - half.h;
      const aboveFits = above >= bounds.top + half.h;
      const rightFits = right <= bounds.right - half.w;
      const leftFits = left >= bounds.left + half.w;
      if (belowFits && (!aboveFits || below - y <= y - above)) y = below;
      else if (aboveFits) y = above;
      else if (rightFits && (x > (c.left + c.right) / 2 || !leftFits))
        x = right;
      else x = left;
    }
    if (!moved) break;
  }
  return { x, y };
}

// What the HUD hands the scene each frame: the pill, the box it travels in, the part of the screen
// where the destination counts as visible, and the city to point at. HUD cards the pill must not
// cover carry a `data-pointer-avoid` attribute.
export const destPointer: {
  el: HTMLElement | null;
  area: HTMLElement | null;
  view: HTMLElement | null;
  city: City | null;
} = { el: null, area: null, view: null, city: null };
