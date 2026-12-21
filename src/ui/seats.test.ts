import { describe, expect, it } from "vitest";
import type { SeatView } from "../net/protocol.ts";
import { seatCode } from "./seats.ts";

describe("seatCode", () => {
  const seats: SeatView[] = [
    {
      index: 0,
      playerId: "p0",
      name: "Ann",
      color: "red",
      kind: "human",
      connected: true,
      standIn: false,
    },
    {
      index: 1,
      playerId: "p1",
      name: "Bot",
      color: "blue",
      kind: "bot",
      connected: true,
      standIn: false,
    },
  ];
  const codes = [{ index: 0, rejoinCode: "4821" }];

  it("returns a human seat's code once revealed", () => {
    expect(seatCode(seats, codes, "p0")).toEqual({
      seatIndex: 0,
      code: "4821",
    });
  });
  it("returns a null code before codes arrive", () => {
    expect(seatCode(seats, null, "p0")).toEqual({ seatIndex: 0, code: null });
  });
  it("returns null for bots and unknown players", () => {
    expect(seatCode(seats, codes, "p1")).toBeNull();
    expect(seatCode(seats, codes, "p7")).toBeNull();
  });
});
