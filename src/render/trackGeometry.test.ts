import { describe, expect, it } from "vitest";
import { BOARD } from "../data/board.ts";
import {
  buildTrackMarks,
  edgeOffset,
  edgeSegment,
  nearestRailroad,
  spreadLanes,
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

  it("spreads choices that share a leg apart by the given spacing, in lane order", () => {
    const shared = BOARD.legs.find((l) => l.railroads.length >= 2)!;
    const edges = shared.railroads.map((rid) =>
      BOARD.edges.find((x) => x.leg === shared.id && x.railroad === rid)!,
    );
    const ids = [...edges].reverse().map((e) => e.id);
    const lanes = spreadLanes(BOARD, ids, 6);
    const offs = edges.map((e) => lanes.get(e.id));
    const k = edges.length;
    offs.forEach((o, i) => expect(o).toBeCloseTo((i - (k - 1) / 2) * 6));
  });

  it("leaves a choice alone when no other choice shares its leg", () => {
    const shared = BOARD.legs.find((l) => l.railroads.length >= 2)!;
    const one = BOARD.edges.find((x) => x.leg === shared.id)!;
    const other = BOARD.edges.find((x) => x.leg !== shared.id)!;
    expect(spreadLanes(BOARD, [one.id, other.id], 6).size).toBe(0);
  });

  it("can draw an edge at a lane offset other than its own", () => {
    const e = BOARD.edges[0]!;
    const { nx, ny } = edgeOffset(BOARD, e);
    const [x1, y1] = edgeSegment(BOARD, e, 3);
    expect(x1).toBeCloseTo(e.ax + nx * 3);
    expect(y1).toBeCloseTo(e.ay + ny * 3);
  });

  it("finds nothing far from any track", () => {
    expect(nearestRailroad(BOARD, -40, -20, 5)).toBeNull();
  });
});
