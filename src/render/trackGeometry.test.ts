import { describe, expect, it } from "vitest";
import { BOARD } from "../data/board.ts";
import {
  buildTrackMarks,
  edgeOffset,
  edgeSegment,
  nearestRailroad,
} from "./trackGeometry.ts";

describe("track geometry", () => {
  it("draws marks for every railroad", () => {
    const { circles, rects } = buildTrackMarks();
    const colors = new Set([...circles, ...rects].map((m) => m.color));
    for (const r of BOARD.railroads) expect(colors).toContain(r.color);
  });

  it("spreads parallel railroads into separate lanes", () => {
    const shared = BOARD.legs.find((l) => l.railroads.length >= 2)!;
    const offs = shared.railroads.map((rid) => {
      const e = BOARD.edges.find(
        (x) => x.leg === shared.id && x.railroad === rid,
      )!;
      return edgeOffset(BOARD, e).off;
    });
    expect(new Set(offs).size).toBe(offs.length);
  });

  it("picks the railroad whose lane is nearest a point, even on shared legs", () => {
    const shared = BOARD.legs.find((l) => l.railroads.length >= 2)!;
    for (const rid of shared.railroads) {
      const e = BOARD.edges.find(
        (x) => x.leg === shared.id && x.railroad === rid,
      )!;
      const [x1, y1, x2, y2] = edgeSegment(BOARD, e);
      expect(nearestRailroad(BOARD, (x1 + x2) / 2, (y1 + y2) / 2, 5)).toBe(rid);
    }
  });

  it("finds nothing far from any track", () => {
    expect(nearestRailroad(BOARD, -40, -20, 5)).toBeNull();
  });
});
