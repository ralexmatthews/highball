import { describe, expect, it } from "vitest";
import { classifyTwoFinger, tiltAngle, type Pair } from "./tiltGesture.ts";

const start: Pair = { a: { x: 100, y: 400 }, b: { x: 200, y: 400 } };

function moved(ax: number, ay: number, bx: number, by: number): Pair {
  return {
    a: { x: start.a.x + ax, y: start.a.y + ay },
    b: { x: start.b.x + bx, y: start.b.y + by },
  };
}

describe("classifyTwoFinger", () => {
  it("waits while the fingers have barely moved", () => {
    expect(classifyTwoFinger(start, moved(2, -4, 1, -5))).toBeNull();
  });

  it("calls a shared vertical slide a tilt", () => {
    expect(classifyTwoFinger(start, moved(0, -15, 2, -14))).toBe("tilt");
    expect(classifyTwoFinger(start, moved(0, 15, 2, 14))).toBe("tilt");
  });

  it("calls a change in spread a pinch", () => {
    expect(classifyTwoFinger(start, moved(-15, 0, 15, 0))).toBe("pinch");
  });

  it("doesn't tilt when the fingers move apart vertically", () => {
    expect(classifyTwoFinger(start, moved(0, -15, 0, 15))).toBeNull();
  });

  it("doesn't tilt on a mostly sideways slide", () => {
    expect(classifyTwoFinger(start, moved(40, -12, 40, -12))).toBeNull();
  });
});

describe("tiltAngle", () => {
  it("leans back when sliding up and flattens when sliding down", () => {
    expect(tiltAngle(20, start, moved(0, -80, 0, -80), 800, 45)).toBeCloseTo(
      31.3,
      1,
    );
    expect(tiltAngle(20, start, moved(0, 80, 0, 80), 800, 45)).toBeCloseTo(
      8.8,
      1,
    );
  });

  it("stays within range", () => {
    expect(tiltAngle(40, start, moved(0, -400, 0, -400), 800, 45)).toBe(45);
    expect(tiltAngle(5, start, moved(0, 400, 0, 400), 800, 45)).toBe(0);
  });
});
