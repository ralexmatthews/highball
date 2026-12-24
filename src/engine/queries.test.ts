import { describe, expect, it } from "vitest";
import { BOARD } from "../data/board.ts";
import { connectsToOwned, feesOwed, newCities } from "./queries.ts";
import { newGame } from "./testUtils.ts";

describe("feesOwed for any player", () => {
  it("reports a non-current player's unpaid fees, net of partial payment", () => {
    const g = newGame(3);
    const [p0, p1, p2] = g.players;
    const s = {
      ...g,
      players: [
        p0!,
        {
          ...p1!,
          tripOwed: { [p2!.id]: 5000, bank: 1000 },
          tripPaid: { [p2!.id]: 2000 },
        },
        p2!,
      ],
    };
    expect(feesOwed(s, p1!.id)).toEqual([
      { to: p2!.id, amount: 3000 },
      { to: "bank", amount: 1000 },
    ]);
  });

  it("skips payees who are out", () => {
    const g = newGame(3);
    const [p0, p1, p2] = g.players;
    const s = {
      ...g,
      players: [
        p0!,
        { ...p1!, tripOwed: { [p2!.id]: 5000 } },
        { ...p2!, out: true },
      ],
    };
    expect(feesOwed(s, p1!.id)).toEqual([]);
  });
});

const owning = (ids: string[]) => {
  const g = newGame(2);
  const owners = { ...g.owners };
  for (const id of ids) owners[id] = g.players[0]!.id;
  return { ...g, owners };
};

describe("connectsToOwned", () => {
  it("is false with no railroads owned", () => {
    expect(connectsToOwned(newGame(2), "p0", "prr")).toBe(false);
  });

  it("finds railroads that share a city with one you own", () => {
    const s = owning(["prr"]);
    // Both run into New York.
    expect(connectsToOwned(s, "p0", "nyc")).toBe(true);
  });

  it("ignores railroads that meet none of yours", () => {
    const s = owning(["nh"]);
    const far = BOARD.railroads.find(
      (r) => !connectsToOwned(s, "p0", r.id) && r.id !== "nh",
    );
    expect(far).toBeDefined();
  });
});

describe("newCities", () => {
  it("counts every city on a first railroad", () => {
    expect(newCities(newGame(2), "p0", "nyc").sort()).toEqual(
      [...BOARD.railroadById.nyc!.cities].sort(),
    );
  });

  it("leaves out cities you already reach", () => {
    const mine = new Set(BOARD.railroadById.prr!.cities);
    const added = newCities(owning(["prr"]), "p0", "nyc");
    expect(added).not.toContain("New York");
    expect(added.sort()).toEqual(
      BOARD.railroadById.nyc!.cities.filter((c) => !mine.has(c)).sort(),
    );
  });

  it("ignores railroads other players own", () => {
    const s = owning(["prr"]);
    expect(newCities(s, "p1", "nyc")).toContain("New York");
  });

  it("counts both twin cities, once", () => {
    const first = newCities(newGame(2), "p0", "gn");
    expect(first).toContain("Minneapolis");
    expect(first).toContain("St. Paul");
    const second = newCities(owning(["gn"]), "p0", "np");
    expect(second).not.toContain("Minneapolis");
    expect(second).not.toContain("St. Paul");
  });
});
