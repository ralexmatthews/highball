import { describe, expect, it } from "vitest";
import { fanOut } from "./fanOut.ts";

const gapOf = (a: number[]) => {
  const s = a
    .map((x) => ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI))
    .sort((x, y) => x - y);
  return Math.min(
    ...s.map(
      (x, i) =>
        ((s[(i + 1) % s.length] ?? 0) - x + 2 * Math.PI) % (2 * Math.PI) ||
        2 * Math.PI,
    ),
  );
};

describe("fanOut", () => {
  it("leaves well-spaced angles alone", () => {
    expect(fanOut([0, Math.PI / 2, Math.PI], 0.8)).toEqual([
      0,
      Math.PI / 2,
      Math.PI,
    ]);
  });

  it("pulls apart angles that point the same way, symmetrically", () => {
    const [a = 0, b = 0] = fanOut([1, 1], 0.8);
    expect(b - a).toBeCloseTo(0.8);
    expect((a + b) / 2).toBeCloseTo(1);
  });

  it("spaces angles across the zero line", () => {
    expect(gapOf(fanOut([-0.05, 0.05, 6.2], 0.8))).toBeGreaterThan(0.79);
  });

  it("shrinks the gap when there are too many to fit", () => {
    const out = fanOut([0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0.8);
    expect(gapOf(out)).toBeGreaterThan((2 * Math.PI) / 10 - 0.01);
  });
});
