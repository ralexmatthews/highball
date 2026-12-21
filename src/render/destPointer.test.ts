import { describe, expect, it } from "vitest";
import { dodge, pointerPlacement } from "./destPointer.ts";

describe("pointerPlacement", () => {
  const inset = { top: 160, right: 24, bottom: 250, left: 24 };
  const place = (x: number, y: number, behind = false) =>
    pointerPlacement(x, y, behind, 1600, 900, inset);

  it("hides when the point is inside the visible area", () => {
    expect(place(0, 0)).toBeNull();
  });

  it("clamps a far-left point to the left edge", () => {
    const p = place(-3, 0.1);
    expect(p?.x).toBeCloseTo(24);
    expect(p?.y).toBeCloseTo(405);
    expect(p?.angle).toBeCloseTo(Math.PI);
  });

  it("treats a point under the bar as off screen", () => {
    const p = place(0, -0.9);
    expect(p).not.toBeNull();
    expect(p?.y).toBeCloseTo(650);
  });

  it("hides when the point is visible but outside the pill's inset", () => {
    const visible = { top: 0, right: 0, bottom: 250, left: 0 };
    expect(
      pointerPlacement(0, 0.9, false, 1600, 900, inset, visible),
    ).toBeNull();
  });

  it("mirrors a point behind the camera", () => {
    const p = place(0, 0.5, true);
    expect(p?.angle).toBeGreaterThan(0);
  });
});

describe("dodge", () => {
  const bounds = { top: 0, left: 0, right: 800, bottom: 400 };
  const half = { w: 40, h: 12 };

  it("leaves a pill that covers nothing alone", () => {
    const panel = { top: 0, left: 560, right: 800, bottom: 150 };
    expect(dodge({ x: 300, y: 200 }, half, [panel], bounds, 10)).toEqual({
      x: 300,
      y: 200,
    });
  });

  it("drops below a card it would cover", () => {
    const panel = { top: 0, left: 560, right: 800, bottom: 150 };
    expect(dodge({ x: 750, y: 100 }, half, [panel], bounds, 10)).toEqual({
      x: 750,
      y: 172,
    });
  });

  it("steps beside a card too tall to get under", () => {
    const panel = { top: 0, left: 560, right: 800, bottom: 395 };
    expect(dodge({ x: 750, y: 100 }, half, [panel], bounds, 10)).toEqual({
      x: 510,
      y: 100,
    });
    const toasts = { top: 0, left: 0, right: 300, bottom: 395 };
    expect(dodge({ x: 20, y: 100 }, half, [toasts], bounds, 10)).toEqual({
      x: 350,
      y: 100,
    });
  });

  it("keeps dodging when getting out of one card lands on another", () => {
    const arrows = { top: 100, left: 300, right: 520, bottom: 280 };
    const panel = { top: 0, left: 560, right: 800, bottom: 395 };
    expect(
      dodge({ x: 750, y: 150 }, half, [arrows, panel], bounds, 10),
    ).toEqual({
      x: 510,
      y: 78,
    });
  });

  it("goes above a card when there's no room below or beside it", () => {
    const arrows = { top: 105, left: 330, right: 510, bottom: 385 };
    const panel = { top: 0, left: 560, right: 800, bottom: 395 };
    expect(
      dodge({ x: 750, y: 150 }, half, [arrows, panel], bounds, 10),
    ).toEqual({
      x: 510,
      y: 83,
    });
  });
});
