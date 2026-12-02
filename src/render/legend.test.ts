import { describe, expect, it } from "vitest";
import { BOARD } from "../data/board.ts";
import { BOARD_MAX_X, BOARD_MAX_Y, BOARD_MIN_X } from "./coords.ts";
import { legendAt, legendCells } from "./legend.ts";

describe("legend", () => {
  it("has one card per railroad, inside the board, without overlaps", () => {
    const cells = legendCells();
    expect(cells.map((c) => c.railroad).sort()).toEqual(
      BOARD.railroads.map((r) => r.id).sort(),
    );
    for (const c of cells) {
      expect(c.x).toBeGreaterThanOrEqual(BOARD_MIN_X);
      expect(c.x + c.w).toBeLessThanOrEqual(BOARD_MAX_X);
      expect(c.y + c.h).toBeLessThanOrEqual(BOARD_MAX_Y);
    }
    for (const a of cells)
      for (const b of cells) {
        if (a === b) continue;
        const overlap =
          a.x < b.x + b.w &&
          b.x < a.x + a.w &&
          a.y < b.y + b.h &&
          b.y < a.y + a.h;
        expect(overlap).toBe(false);
      }
  });

  it("finds the card under a point", () => {
    for (const c of legendCells())
      expect(legendAt(c.x + c.w / 2, c.y + c.h / 2)).toBe(c.railroad);
    expect(legendAt(400, 300)).toBeNull();
  });
});
