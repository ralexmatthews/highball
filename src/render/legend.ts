import { RAILROADS } from "../data/railroads.ts";
import { BOARD_MAX_X, BOARD_MIN_X } from "./coords.ts";

export interface LegendCell {
  railroad: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const TOP = 624;
const ROW_H = 22;

// Railroad cards along the bottom border, in map units.
export function legendCells(): LegendCell[] {
  const roads = RAILROADS;
  const perRow = Math.ceil(roads.length / 2);
  const colW = (BOARD_MAX_X - BOARD_MIN_X - 40) / perRow;
  return roads.map((r, i) => ({
    railroad: r.id,
    x: BOARD_MIN_X + 20 + (i % perRow) * colW,
    y: TOP + Math.floor(i / perRow) * ROW_H,
    w: colW - 4,
    h: 18,
  }));
}

export function legendAt(x: number, y: number): string | null {
  const hit = legendCells().find(
    (c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h,
  );
  return hit?.railroad ?? null;
}
