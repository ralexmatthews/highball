import { describe, expect, it } from "vitest";
import { edgeMarks } from "../render/trackGeometry.ts";
import { BOARD } from "./board.ts";
import {
  assignLineStyles,
  conflictKey,
  LINE_COLORS,
  LINE_PATTERNS,
} from "./railroadStyles.ts";

function roadsAt(node: number): string[] {
  return [
    ...new Set(
      (BOARD.nodeEdges[node] ?? []).map((e) => BOARD.edges[e]!.railroad),
    ),
  ];
}

describe("railroad line styles", () => {
  it("gives every railroad its own color + pattern from the palette", () => {
    const combos = BOARD.railroads.map((r) => `${r.color}/${r.pattern}`);
    expect(new Set(combos).size).toBe(BOARD.railroads.length);
    const hexes = LINE_COLORS.map((c) => c.hex) as string[];
    for (const r of BOARD.railroads) {
      expect(hexes).toContain(r.color);
      expect(LINE_PATTERNS).toContain(r.pattern);
    }
  });

  it("never runs two railroads of one color side by side", () => {
    for (const leg of BOARD.legs) {
      const colors = leg.railroads.map((r) => BOARD.railroadById[r]!.color);
      expect(new Set(colors).size).toBe(colors.length);
    }
  });

  it("repeats a color at a city only when it has more railroads than colors", () => {
    BOARD.nodes.forEach((n, i) => {
      if (!n.city) return;
      const roads = roadsAt(i);
      const colors = new Set(roads.map((r) => BOARD.railroadById[r]!.color));
      expect(roads.length - colors.size, `${n.city}: ${roads.join(", ")}`).toBe(
        Math.max(0, roads.length - LINE_COLORS.length),
      );
    });
  });

  it("separates conflicting railroads and is deterministic", () => {
    const ids = ["a", "b", "c"];
    const conflicts = new Map([
      [conflictKey("a", "b"), 5],
      [conflictKey("b", "c"), 5],
      [conflictKey("a", "c"), 5],
    ]);
    const first = assignLineStyles(ids, conflicts);
    expect(new Set(ids.map((id) => first[id]!.color)).size).toBe(3);
    expect(assignLineStyles(ids, conflicts)).toEqual(first);
  });

  it("refuses more railroads than there are styles", () => {
    const ids = Array.from({ length: 33 }, (_, i) => `r${i}`);
    expect(() => assignLineStyles(ids, new Map())).toThrow(/line styles/);
  });

  it.each([
    ["solid", { circles: false, rects: "one" }],
    ["squares", { circles: false, rects: "some" }],
    ["dots", { circles: true, rects: "none" }],
    ["chevrons", { circles: false, rects: "pairs" }],
  ] as const)("draws %s with the right kind of marks", (pattern, want) => {
    const road = BOARD.railroads.find((r) => r.pattern === pattern)!;
    const edge = BOARD.edges.find((e) => {
      const m = edgeMarks(BOARD, e);
      return e.railroad === road.id && m.rects.length + m.circles.length > 0;
    })!;
    const { circles, rects } = edgeMarks(BOARD, edge);
    const kind =
      rects.length === 0
        ? "none"
        : rects.length === 1
          ? "one"
          : rects.length % 2 === 0 && pattern === "chevrons"
            ? "pairs"
            : "some";
    expect({ circles: circles.length > 0, rects: kind }).toEqual(want);
    // Bold step markers are bigger.
    const size = (m: typeof circles, r: typeof rects) =>
      Math.max(...r.map((x) => x.wid), ...m.map((c) => c.r));
    const bold = edgeMarks(BOARD, edge, 2);
    expect(size(bold.circles, bold.rects)).toBeGreaterThan(
      size(circles, rects),
    );
  });
});
