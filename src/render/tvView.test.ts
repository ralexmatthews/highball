import { describe, expect, it } from "vitest";
import { barShift, idleExpired, TV_IDLE_MS } from "./tvView.ts";

describe("barShift", () => {
  it("doesn't shift without a bar", () => {
    expect(barShift(4, 38, 0.001, 0)).toBe(0);
  });

  it("shifts by a fraction of the half-height", () => {
    expect(barShift(4, 38, 0.001, 0.25)).toBeCloseTo(
      0.25 * 4 * Math.tan((19 * Math.PI) / 180),
      4,
    );
  });
});

describe("idleExpired", () => {
  it("waits TV_IDLE_MS after the last touch", () => {
    expect(idleExpired(1000 + TV_IDLE_MS - 1, 1000, false)).toBe(false);
    expect(idleExpired(1000 + TV_IDLE_MS, 1000, false)).toBe(true);
  });

  it("never expires mid-gesture", () => {
    expect(idleExpired(1000 + TV_IDLE_MS * 10, 1000, true)).toBe(false);
  });
});
