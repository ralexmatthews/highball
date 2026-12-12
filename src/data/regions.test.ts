import { describe, expect, it } from "vitest";
import { CITIES } from "./cities.ts";
import {
  REGION_IDS,
  REGIONS,
  STATE_SPLITS,
  regionAt,
  regionOfState,
} from "./regions.ts";

describe("regions", () => {
  it("draws every city inside its own region", () => {
    const wrong = CITIES.filter(
      (c) => regionAt(c.state, c.lon, c.lat) !== c.region,
    );
    expect(wrong.map((c) => c.name)).toEqual([]);
  });

  it("puts each state in exactly one region", () => {
    const all = REGION_IDS.flatMap((r) => REGIONS[r].states);
    expect(new Set(all).size).toBe(all.length);
  });

  it("only splits a state off to a different region", () => {
    for (const s of STATE_SPLITS) {
      expect(regionOfState(s.state)).not.toBeNull();
      expect(regionOfState(s.state)).not.toBe(s.region);
    }
  });
});
