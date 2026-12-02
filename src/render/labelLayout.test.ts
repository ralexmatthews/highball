import { describe, expect, it } from "vitest";
import { BOARD, nodeOfCity } from "../data/board.ts";
import { CITIES } from "../data/cities.ts";
import {
  BOARD_MAX_X,
  BOARD_MAX_Y,
  BOARD_MIN_X,
  BOARD_MIN_Y,
} from "./coords.ts";
import {
  labelRect,
  placeLabels,
  rectsOverlap,
  type LabelItem,
} from "./labelLayout.ts";
import { CITY_SIZE } from "./shared.ts";
import { edgeSegment } from "./trackGeometry.ts";

const BOUNDS = { x0: -1000, y0: -1000, x1: 1000, y1: 1000 };

function item(id: string, x: number, y: number, w = 20): LabelItem {
  return { id, x, y, half: 2, w, h: 7, priority: 1 };
}

describe("label layout", () => {
  it("puts a lone label on the right", () => {
    const a = item("a", 0, 0);
    const r = placeLabels([a], {
      squares: [],
      segments: [],
      bounds: BOUNDS,
    }).get("a");
    expect(r).toEqual(labelRect(a, "r"));
  });

  it("moves a label off a neighboring city square", () => {
    const a = item("a", 0, 0);
    const r = placeLabels([a], {
      squares: [{ x: 10, y: 0, half: 2 }],
      segments: [],
      bounds: BOUNDS,
    }).get("a")!;
    expect(r.x1).toBeLessThanOrEqual(0);
  });

  it("keeps labels inside the bounds", () => {
    const a = item("a", 0, 0);
    const r = placeLabels([a], {
      squares: [],
      segments: [],
      bounds: { x0: -100, y0: -100, x1: 10, y1: 100 },
    }).get("a")!;
    expect(r.x1).toBeLessThanOrEqual(10);
  });

  it("avoids crossing track when it can", () => {
    const a = item("a", 0, 0);
    const r = placeLabels([a], {
      squares: [],
      segments: [[0, 0, 30, 0]],
      bounds: BOUNDS,
    }).get("a")!;
    expect(r.x1).toBeLessThanOrEqual(0);
  });

  it("lays out the real board without labels covering labels, squares or the edge", () => {
    const items: LabelItem[] = [];
    const squares = CITIES.map((c) => {
      const n = BOARD.nodes[nodeOfCity(c.name)]!;
      const half = CITY_SIZE[c.weight] / 2;
      items.push({
        id: c.name,
        x: n.x,
        y: n.y,
        half: half + 0.8,
        // Rough Georgia 600 width at the board's label height.
        w: 1.5 + 3.3 * c.name.length,
        h: 7,
        priority: c.weight,
      });
      return { x: n.x, y: n.y, half };
    });
    const bounds = {
      x0: BOARD_MIN_X + 6,
      y0: BOARD_MIN_Y + 6,
      x1: BOARD_MAX_X - 6,
      y1: BOARD_MAX_Y - 6,
    };
    const layout = placeLabels(items, {
      squares,
      segments: BOARD.edges.map((e) => edgeSegment(BOARD, e)),
      bounds,
    });
    const rects = [...layout.entries()];
    const problems: string[] = [];
    for (const [id, r] of rects) {
      if (
        r.x0 < bounds.x0 ||
        r.x1 > bounds.x1 ||
        r.y0 < bounds.y0 ||
        r.y1 > bounds.y1
      )
        problems.push(`${id} off board`);
      for (const [other, o] of rects)
        if (other < id && rectsOverlap(r, o)) problems.push(`${id}/${other}`);
      squares.forEach((sq, i) => {
        const c = CITIES[i]!;
        const box = {
          x0: sq.x - sq.half,
          y0: sq.y - sq.half,
          x1: sq.x + sq.half,
          y1: sq.y + sq.half,
        };
        if (c.name !== id && rectsOverlap(r, box))
          problems.push(`${id} covers ${c.name}`);
      });
    }
    expect(problems).toEqual([]);
  });
});
