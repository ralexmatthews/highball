import { describe, expect, it } from "vitest";
import { chooseAction } from "../src/bots/policy.ts";
import { apply, createGame, type Action } from "../src/engine/index.ts";
import { defaultPrefs } from "./room.ts";
import {
  ROOM_DATA_VERSION,
  type RoomData,
  type SeatData,
} from "./roomTypes.ts";
import { BotScheduler } from "./scheduler.ts";
import { FakeClock } from "./testing/fakeClock.ts";

function seatOf(kind: "human" | "bot", standIn = false): SeatData {
  return {
    name: kind,
    color: "red",
    kind,
    tokenHash: kind === "human" ? "h" : null,
    rejoinCode: kind === "human" ? "1234" : null,
    standIn,
    prefs: defaultPrefs(),
    lastActionId: null,
  };
}

function playingRoom(seats: SeatData[], rev = 3): RoomData {
  const colors = ["red", "blue", "green"] as const;
  return {
    v: ROOM_DATA_VERSION,
    code: "ABCD",
    createdAt: 0,
    updatedAt: 0,
    hostTokenHash: "host",
    hostRejoinCode: "123456",
    config: { declareAmount: 200_000, speed: "normal", mapStyle: "classic" },
    seats,
    rev,
    game: createGame({
      seed: 7,
      declareAmount: 200_000,
      players: seats.map((s, i) => ({
        name: s.name,
        color: colors[i] ?? "white",
        isBot: s.kind === "bot",
      })),
    }),
    status: "playing",
  };
}

function setup(room: RoomData) {
  const clock = new FakeClock();
  const submitted: Action[] = [];
  let current: RoomData = room;
  const scheduler = new BotScheduler(clock, {
    current: () => current,
    submit: (_code, action) => submitted.push(action),
  });
  return {
    clock,
    scheduler,
    submitted,
    setCurrent: (r: RoomData) => {
      current = r;
    },
  };
}

describe("BotScheduler", () => {
  it("plays a bot's move after its delay", () => {
    const room = playingRoom([seatOf("bot"), seatOf("human")]);
    const { clock, scheduler, submitted } = setup(room);
    scheduler.arm(room);
    expect(scheduler.pending("ABCD")).toBe(3);
    clock.advance(899);
    expect(submitted).toEqual([]);
    clock.advance(1);
    const game = room.game;
    if (!game) throw new Error("no game");
    expect(submitted).toEqual([chooseAction(game, "p0")]);
    expect(scheduler.pending("ABCD")).toBeNull();
  });

  it("holds a bot's destination roll up for the TV, if there is one", () => {
    const room = playingRoom([seatOf("bot"), seatOf("human")]);
    const { game } = room;
    if (!game) throw new Error("no game");
    // The bot has just landed its home region and rolls for the city next.
    const landed = apply(game, { type: "rollHomeRegion", player: "p0" });
    if (landed.error !== undefined) throw new Error(landed.error);
    const waits = (hostTokenHash: string | null) => {
      const now = { ...room, game: landed.state, hostTokenHash };
      const { clock, scheduler, submitted } = setup(now);
      scheduler.arm(now);
      clock.advance(1_000);
      return submitted.length === 0;
    };
    expect(waits("host")).toBe(true);
    expect(waits(null)).toBe(false);
  });

  it("drops a timer armed for an older rev", () => {
    const room = playingRoom([seatOf("bot"), seatOf("human")]);
    const { clock, scheduler, submitted, setCurrent } = setup(room);
    scheduler.arm(room);
    setCurrent({ ...room, rev: 4 });
    clock.advance(5_000);
    expect(submitted).toEqual([]);
  });

  it("keeps one timer per room", () => {
    const room = playingRoom([seatOf("bot"), seatOf("human")]);
    const { clock, scheduler, submitted, setCurrent } = setup(room);
    scheduler.arm(room);
    const newer = { ...room, rev: 4 };
    setCurrent(newer);
    scheduler.arm(newer);
    expect(clock.pending()).toBe(1);
    clock.advance(5_000);
    expect(submitted).toHaveLength(1);
  });

  it("waits for humans but plays for a stand-in", () => {
    const human = playingRoom([seatOf("human"), seatOf("bot")]);
    const a = setup(human);
    a.scheduler.arm(human);
    expect(a.scheduler.pending("ABCD")).toBeNull();

    const stoodIn = playingRoom([seatOf("human", true), seatOf("bot")]);
    const b = setup(stoodIn);
    b.scheduler.arm(stoodIn);
    b.clock.advance(5_000);
    expect(b.submitted).toEqual([{ type: "rollHomeRegion", player: "p0" }]);
  });

  it("does nothing outside play or after stop", () => {
    const room = playingRoom([seatOf("bot"), seatOf("human")]);
    const { clock, scheduler, submitted } = setup(room);
    scheduler.arm({ ...room, status: "over" });
    expect(clock.pending()).toBe(0);
    scheduler.arm(room);
    scheduler.stop();
    scheduler.arm(room);
    clock.advance(5_000);
    expect(submitted).toEqual([]);
  });
});
