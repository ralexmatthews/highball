import { describe, expect, it } from "vitest";
import { CITIES } from "./cities.ts";
import { flatProjection, project } from "./geo.ts";

describe("geo", () => {
  it("flat projection matches the board projection in the lower 48", () => {
    for (const c of CITIES) {
      const [x, y] = project(c.lon, c.lat);
      const flat = flatProjection([c.lon, c.lat]);
      expect(flat?.[0]).toBeCloseTo(x, 6);
      expect(flat?.[1]).toBeCloseTo(y, 6);
    }
  });
});
