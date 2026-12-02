import { describe, expect, it } from "vitest";
import { CITIES, CITY_BY_NAME } from "./cities.ts";
import { REGION_IDS } from "./regions.ts";
import {
  CITY_TABLES,
  lookup,
  REGION_TABLE,
  sumProbability,
  tableProbability,
} from "./tables.ts";

const PARITIES = ["odd", "even"] as const;

describe("tables", () => {
  it("sum probabilities add to 1", () => {
    let p = 0;
    for (let s = 2; s <= 12; s++) p += sumProbability(s);
    expect(p).toBeCloseTo(1);
  });

  it("region table fills all 22 slots and every region can be rolled", () => {
    for (const parity of PARITIES) {
      expect(REGION_TABLE[parity]).toHaveLength(11);
      for (let s = 2; s <= 12; s++)
        expect(REGION_IDS).toContain(lookup(REGION_TABLE, parity, s));
    }
    for (const r of REGION_IDS)
      expect(tableProbability(REGION_TABLE, r)).toBeGreaterThan(0);
  });

  it("each city table fills all 22 slots with cities from that region", () => {
    for (const r of REGION_IDS) {
      const table = CITY_TABLES[r];
      for (const parity of PARITIES) {
        expect(table[parity]).toHaveLength(11);
        for (let s = 2; s <= 12; s++) {
          const city = lookup(table, parity, s);
          expect(CITY_BY_NAME[city]?.region, `${r} ${parity} ${s}`).toBe(r);
        }
      }
    }
  });

  it("every city can be rolled", () => {
    const unrolled = CITIES.filter(
      (c) => tableProbability(CITY_TABLES[c.region], c.name) === 0,
    ).map((c) => c.name);
    expect(unrolled).toEqual([]);
  });

  it("table probabilities add to 1", () => {
    const total = (t: { odd: string[]; even: string[] }) =>
      [...new Set([...t.odd, ...t.even])].reduce(
        (s, id) => s + tableProbability(t, id),
        0,
      );
    expect(total(REGION_TABLE)).toBeCloseTo(1);
    for (const r of REGION_IDS) expect(total(CITY_TABLES[r])).toBeCloseTo(1);
  });
});
