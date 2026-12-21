import { describe, expect, it } from "vitest";
import { BOARD } from "../data/board.ts";
import { connectsToOwned, feesOwed } from "./queries.ts";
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

describe("connectsToOwned", () => {
  const owning = (ids: string[]) => {
    const g = newGame(2);
    const owners = { ...g.owners };
    for (const id of ids) owners[id] = g.players[0]!.id;
    return { ...g, owners };
  };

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
