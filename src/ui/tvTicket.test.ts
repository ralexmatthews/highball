import { describe, expect, it } from "vitest";
import { payout, type GameState, type Player } from "../engine/index.ts";
import { newGame } from "../engine/testUtils.ts";
import { headlineFloor, tvTickets } from "./tvTicket.ts";

function withPlayer(
  g: GameState,
  i: number,
  patch: Partial<Player>,
): GameState {
  return {
    ...g,
    players: g.players.map((p, j) => (j === i ? { ...p, ...patch } : p)),
  };
}

describe("tvTickets", () => {
  it("starts everyone choosing a home, with only the current player active", () => {
    const t = tvTickets(newGame(3));
    expect(t).toHaveLength(3);
    expect(t[0]!.headline).toBe("Choosing home");
    expect(t[0]!.line).toBeNull();
    expect(t[0]!.cash).toBeNull();
    expect(t[0]!.railroads).toEqual([]);
    expect(t.map((x) => x.active)).toEqual([true, false, false]);
  });

  it("shows the trip and its payout", () => {
    const g = withPlayer(newGame(3), 1, {
      home: "Chicago",
      origin: "Chicago",
      destination: "Seattle",
    });
    const t = tvTickets(g)[1]!;
    expect(t.headline).toBe("Chicago → Seattle");
    expect(t.line).toEqual({
      kind: "pays",
      amount: payout("Chicago", "Seattle"),
    });
    expect(t.home).toBe("Chicago");
  });

  it("shows a declared player heading home from where they declared", () => {
    const g = withPlayer(newGame(3), 1, {
      home: "Boston",
      origin: "Atlanta",
      destination: "Seattle",
      declared: true,
      declaredFrom: "Miami",
    });
    const t = tvTickets(g)[1]!;
    expect(t.headline).toBe("Miami → Boston");
    expect(t.line).toEqual({ kind: "declared" });
  });

  it("shows cash only at or above the public threshold", () => {
    const g = newGame(3, 1, 200_000);
    expect(tvTickets(withPlayer(g, 1, { cash: 150_000 }))[1]!.cash).toBe(
      150_000,
    );
    expect(tvTickets(withPlayer(g, 1, { cash: 149_999 }))[1]!.cash).toBeNull();
  });

  it("lists fees owed on arrival, naming players and the bank", () => {
    const g = newGame(3);
    const p2 = g.players[2]!;
    const t = tvTickets(
      withPlayer(g, 1, { tripOwed: { [p2.id]: 5000, bank: 1000 } }),
    )[1]!;
    expect(t.owes).toEqual([
      { name: p2.name, color: p2.color, amount: 5000 },
      { name: "Bank", color: null, amount: 1000 },
    ]);
  });

  it("marks players who are out", () => {
    const t = tvTickets(withPlayer(newGame(3), 2, { out: true }))[2]!;
    expect(t.out).toBe(true);
    expect(t.headline).toBe("Out");
  });

  it("lists owned railroads with code and price", () => {
    const g = newGame(3);
    const s = { ...g, owners: { ...g.owners, prr: g.players[0]!.id } };
    expect(tvTickets(s)[0]!.railroads).toEqual([{ code: "PA", price: 30_000 }]);
  });

  it("has no active player once the game is over", () => {
    const g: GameState = { ...newGame(3), phase: { kind: "gameOver" } };
    expect(tvTickets(g).some((t) => t.active)).toBe(false);
  });
});

describe("headlineFloor", () => {
  it("lets six-player headlines shrink further than four-player ones", () => {
    expect(headlineFloor(4)).toBe(0.55);
    expect(headlineFloor(6)).toBeLessThanOrEqual(0.45);
  });
});
