import { describe, expect, it } from "vitest";
import { newGame } from "../engine/testUtils.ts";
import {
  isRoomCode,
  normalizeDigits,
  normalizeRoomCode,
  randomDigits,
  randomRoomCode,
} from "./codes.ts";
import { redactState } from "./redact.ts";
import { parseClientMsg } from "./schema.ts";

describe("redactState", () => {
  it("removes every source of upcoming rolls", () => {
    const s = newGame(3, 1234);
    const r = redactState(s);
    expect(r.rng).toBe(0);
    expect(r.seed).toBe(0);
    expect(r.options.seed).toBe(0);
    expect(JSON.stringify(r)).not.toContain(String(s.rng));
    expect(s.options.seed).toBe(1234);
  });

  it("hides the bots' strategies", () => {
    const s = newGame(4, 1234);
    expect(s.players[1]?.strategy).not.toBeNull();
    expect(redactState(s).players.map((p) => p.strategy)).toEqual(
      Array(4).fill(null),
    );
  });
});

describe("codes", () => {
  it("normalizes typed room codes", () => {
    expect(normalizeRoomCode(" ab-cd ")).toBe("ABCD");
    expect(isRoomCode("ABCD")).toBe(true);
    expect(isRoomCode("ABIO")).toBe(false);
    expect(isRoomCode("ABC")).toBe(false);
    expect(normalizeDigits("12 34")).toBe("1234");
  });

  it("generates codes from the alphabet", () => {
    let i = 0;
    const rand = () => ((i++ * 0.37) % 1) as number;
    expect(isRoomCode(randomRoomCode(rand))).toBe(true);
    expect(randomDigits(6, () => 0.999)).toBe("999999");
  });
});

describe("parseClientMsg", () => {
  it("accepts valid messages", () => {
    const r = parseClientMsg(
      JSON.stringify({
        t: "action",
        id: "a1",
        action: { type: "step", player: "p0", edge: 12 },
      }),
    );
    expect(r.ok).toBe(true);
  });

  it("trims names", () => {
    const r = parseClientMsg(
      JSON.stringify({ t: "join", name: "  Mom ", color: "red" }),
    );
    expect(r.ok && r.msg).toEqual({ t: "join", name: "Mom", color: "red" });
  });

  it("rejects malformed messages", () => {
    const bad = [
      "not json",
      JSON.stringify({ t: "nope" }),
      JSON.stringify({ t: "join", name: "", color: "red" }),
      JSON.stringify({ t: "join", name: "x", color: "purple" }),
      JSON.stringify({
        t: "action",
        id: "a",
        action: { type: "step", player: "p0", edge: -1 },
      }),
      JSON.stringify({
        t: "action",
        id: "a",
        action: { type: "rollMove", player: "p0", extra: 1 },
      }),
      JSON.stringify({
        t: "action",
        id: "a",
        action: { type: "pickRegion", player: "p0", region: "Narnia" },
      }),
      JSON.stringify({ t: "configure", declareAmount: 123 }),
    ];
    for (const raw of bad) expect(parseClientMsg(raw).ok).toBe(false);
  });
});
