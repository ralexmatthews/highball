import { describe, expect, it } from "vitest";
import type { GameState, Player } from "../engine/index.ts";
import { newGame } from "../engine/testUtils.ts";
import { pointerTarget } from "./pointerTarget.ts";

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

function tripping(): GameState {
  let g = newGame(3);
  g = withPlayer(g, 0, {
    home: "Chicago",
    origin: "Chicago",
    destination: "Seattle",
  });
  return withPlayer(g, 1, {
    home: "Atlanta",
    origin: "Atlanta",
    destination: "Boston",
  });
}

describe("pointerTarget", () => {
  it("TV points at the current player's destination", () => {
    const t = pointerTarget(tripping(), null, true);
    expect(t?.player.id).toBe(tripping().players[0]!.id);
    expect(t?.city).toBe("Seattle");
  });

  it("a phone points at its own destination on its own turn", () => {
    const g = tripping();
    expect(pointerTarget(g, g.players[0]!.id, false)?.city).toBe("Seattle");
  });

  it("a phone shows nothing while someone else is moving", () => {
    const g = tripping();
    expect(pointerTarget(g, g.players[1]!.id, false)).toBeNull();
  });

  it("a phone with no seat shows nothing", () => {
    expect(pointerTarget(tripping(), null, false)).toBeNull();
  });

  it("points home once declared", () => {
    const g = withPlayer(tripping(), 0, { declared: true });
    expect(pointerTarget(g, null, true)?.city).toBe("Chicago");
  });

  it("has nothing for a player without a trip, a player who is out, or a finished game", () => {
    const g = tripping();
    expect(pointerTarget(newGame(3), null, true)).toBeNull();
    expect(
      pointerTarget(withPlayer(g, 0, { out: true }), g.players[0]!.id, false),
    ).toBeNull();
    expect(
      pointerTarget({ ...g, phase: { kind: "gameOver" } }, null, true),
    ).toBeNull();
  });
});
