import { describe, expect, it } from "vitest";
import type { GameState, RollRecord } from "../engine/index.ts";
import { midGame, newGame } from "../engine/testUtils.ts";
import { revealOf, revealPending, rollButton } from "./rollStage.ts";

const roll = (patch: Partial<RollRecord>): RollRecord => ({
  player: "p0",
  kind: "region",
  white: [3, 4],
  red: 1,
  seq: 1,
  ...patch,
});

const inPhase = (g: GameState, phase: GameState["phase"]): GameState => ({
  ...g,
  phase,
});

describe("rollButton", () => {
  it("names the roll for each rolling phase", () => {
    const g = midGame(["Chicago", "Boston"]);
    const p = g.players[0]!;
    expect(rollButton(g, p)?.label).toBe("Roll destination");
    expect(
      rollButton(inPhase(g, { kind: "destCity", region: "Plains" }), p)?.action,
    ).toEqual({
      type: "rollCity",
      player: "p0",
    });
    expect(rollButton(inPhase(g, { kind: "move" }), p)?.label).toBe(
      "Roll to move",
    );
    expect(rollButton(inPhase(g, { kind: "bonus" }), p)?.red).toBe(true);
    expect(
      rollButton(inPhase(g, { kind: "chooseRegion", rolled: "Plains" }), p),
    ).toBeNull();
  });

  it("asks a declared player for their alternate destination", () => {
    const g = midGame(["Chicago", "Boston"]);
    const p = { ...g.players[0]!, declared: true };
    expect(rollButton(g, p)?.label).toBe("Roll alternate destination");
  });
});

describe("revealOf", () => {
  const g = midGame(["Chicago", "Boston"]);

  it("shows the region, then the city with its region beneath", () => {
    expect(revealOf(g, roll({ region: "Plains" }), "p0")).toEqual({
      lead: "You are going to",
      title: "Plains",
      sub: null,
      pick: false,
    });
    expect(
      revealOf(
        g,
        roll({ kind: "city", region: "North Central", city: "Chicago" }),
        "p0",
      ),
    ).toEqual({
      lead: "You are going to",
      title: "Chicago",
      sub: "North Central",
      pick: false,
    });
  });

  it("follows the region picked after rolling your own", () => {
    const own = roll({ region: "North Central" });
    const choosing = inPhase(g, {
      kind: "chooseRegion",
      rolled: "North Central",
    });
    expect(revealOf(choosing, own, "p0")).toEqual({
      lead: "You rolled",
      title: "North Central",
      sub: "Your own region: pick any",
      pick: true,
    });
    const picked = inPhase(g, { kind: "destCity", region: "North East" });
    expect(revealOf(picked, own, "p0")).toEqual({
      lead: "You are going to",
      title: "North East",
      sub: "Your pick",
      pick: true,
    });
    const name = g.players[0]!.name;
    expect(revealOf(choosing, own, "p1")).toMatchObject({
      lead: `${name} rolled`,
      sub: "Their own region: picking…",
    });
    expect(revealOf(picked, own, "p1")).toMatchObject({
      lead: `${name} is going to`,
      title: "North East",
    });
  });

  it("names the player for everyone else", () => {
    const r = revealOf(g, roll({ region: "Plains" }), "p1");
    expect(r?.lead).toBe(`${g.players[0]!.name} is going to`);
  });

  it("explains rolls that didn't stick", () => {
    expect(
      revealOf(
        g,
        roll({
          kind: "city",
          region: "North Central",
          city: "Chicago",
          void: true,
        }),
        "p0",
      )?.sub,
    ).toBe("Already there. Turn lost.");
    expect(
      revealOf(
        g,
        roll({
          kind: "homeCity",
          region: "North Central",
          city: "Chicago",
          void: true,
        }),
        "p0",
      ),
    ).toMatchObject({
      lead: "Your home is in",
      sub: "Already someone’s home. Roll again.",
    });
  });

  it("has nothing to reveal for move rolls or old saves", () => {
    expect(revealOf(g, roll({ kind: "move" }), "p0")).toBeNull();
  });
});

describe("revealPending", () => {
  it("holds a region roll while its player still has the city to roll", () => {
    const g = newGame(2);
    const r = roll({ region: "Plains" });
    expect(
      revealPending(inPhase(g, { kind: "destCity", region: "Plains" }), r),
    ).toBe(true);
    expect(revealPending(inPhase(g, { kind: "move" }), r)).toBe(false);
    expect(
      revealPending(
        inPhase(g, { kind: "destCity", region: "Plains" }),
        roll({ player: "p1" }),
      ),
    ).toBe(false);
  });
});
