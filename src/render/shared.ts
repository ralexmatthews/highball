import { CircleGeometry, PlaneGeometry } from "three";
import type { PlayerId } from "../engine/index.ts";

// Flat unit shapes lying on the board, shared by instanced decals.
export const circleGeo = new CircleGeometry(1, 14).rotateX(-Math.PI / 2);
export const rectGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

export const CITY_SIZE = { 1: 3.4, 2: 4.2, 3: 5 } as const;

// Pointer travel (px) beyond which a click counts as a drag.
export const TAP_SLOP = 8;

// World position of each token, for the camera to follow. Written every frame.
export const tokenMotion = new Map<
  PlayerId,
  { x: number; z: number; moving: boolean }
>();

// The HUD element holding the move arrows; the scene moves it over the train each frame.
export const stepAnchor: { el: HTMLElement | null } = { el: null };

// The board renders on demand, so after an idle stretch the first frame's delta is the whole gap.
// Motion steps by at most this.
const MAX_FRAME_DT = 1 / 20;

export function frameDt(dt: number): number {
  return Math.min(dt, MAX_FRAME_DT);
}
