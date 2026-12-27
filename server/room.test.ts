import { describe, expect, it } from "vitest";
import { chooseAction } from "../src/bots/policy.ts";
import { actor, STATE_VERSION, type Action } from "../src/engine/index.ts";
import { STAND_IN_GRACE_MS } from "../src/net/protocol.ts";
import {
  createRoom,
  reduceRoom,
  reviveRoom,
  type Caller,
  type RoomCmd,
  type RoomCtx,
} from "./room.ts";
import type { RoomData } from "./roomTypes.ts";
import { roomViewFor } from "./roomView.ts";

const HOST: Caller = { kind: "host" };
const VIEW: Caller = { kind: "view" };
const SYSTEM: Caller = { kind: "system" };
const seat = (index: number): Caller => ({ kind: "seat", index });

let n = 0;
function makeCtx(over: Partial<RoomCtx> = {}): RoomCtx {
  return {
    now: 5_000,
    newToken: () => `tok${++n}`,
    newRejoinCode: (d) => String(++n % 10 ** d).padStart(d, "0"),
    newSeed: () => 42,
    hash: (t) => `h:${t}`,
    seatAwayMs: () => null,
    ...over,
  };
}

function ok(room: RoomData, caller: Caller, cmd: RoomCmd, ctx = makeCtx()) {
  const r = reduceRoom(room, caller, cmd, ctx);
  if (!r.ok) throw new Error(`${cmd.t} failed: ${r.code} ${r.message}`);
  return r;
}

function err(room: RoomData, caller: Caller, cmd: RoomCmd, ctx = makeCtx()) {
  const r = reduceRoom(room, caller, cmd, ctx);
  if (r.ok) throw new Error(`${cmd.t} unexpectedly succeeded`);
  return r;
}

function newRoom(): RoomData {
  return createRoom("ABCD", {}, makeCtx({ now: 1_000 })).room;
}

// Lobby with seat 0 = Ann (human, red), seat 1 = Bo (human, blue), then bots.
function lobby(bots = 0): RoomData {
  let room = newRoom();
  room = ok(room, VIEW, { t: "join", name: "Ann", color: "red" }).room;
  room = ok(room, VIEW, { t: "join", name: "Bo", color: "blue" }).room;
  for (let i = 0; i < bots; i++) room = ok(room, HOST, { t: "addBot" }).room;
  return room;
}

function started(bots = 0): RoomData {
  return ok(lobby(bots), HOST, { t: "start" }).room;
}

function act(room: RoomData, caller: Caller, action: Action, id = "a1") {
  return reduceRoom(room, caller, { t: "action", id, action }, makeCtx());
}

// Plays automatically (as the server) until `until` holds.
function playUntil(
  room: RoomData,
  until: (r: RoomData) => boolean,
  max = 5000,
) {
  let r = room;
  for (let i = 0; i < max && !until(r); i++) {
    const g = r.game;
    if (!g) throw new Error("no game");
    const who = actor(g);
    if (who === null) break;
    r = ok(r, SYSTEM, {
      t: "action",
      id: null,
      action: chooseAction(g, who),
    }).room;
  }
  if (!until(r)) throw new Error("condition never held");
  return r;
}

describe("createRoom", () => {
  it("starts an empty lobby with defaults and a hashed host token", () => {
    const { room, hostToken } = createRoom("ABCD", {}, makeCtx());
    expect(room.status).toBe("lobby");
    expect(room.seats).toEqual([]);
    expect(room.rev).toBe(1);
    expect(room.hostTokenHash).toBe(`h:${hostToken}`);
    expect(room.hostRejoinCode).toMatch(/^\d{6}$/);
    expect(room.config).toEqual({
      declareAmount: 200_000,
      speed: "normal",
      mapStyle: "classic",
    });
    const custom = createRoom(
      "ABCD",
      { declareAmount: 100_000, speed: "fast", mapStyle: "realistic" },
      makeCtx(),
    ).room;
    expect(custom.config).toEqual({
      declareAmount: 100_000,
      speed: "fast",
      mapStyle: "realistic",
    });
  });
});

describe("lobby", () => {
  it("joins a new human seat and returns credentials", () => {
    const r = ok(newRoom(), VIEW, { t: "join", name: " Ann ", color: "red" });
    expect(r.changed).toBe(true);
    expect(r.room.rev).toBe(2);
    expect(r.room.updatedAt).toBe(5_000);
    const s = r.room.seats[0];
    expect(s).toMatchObject({ name: "Ann", color: "red", kind: "human" });
    expect(s?.rejoinCode).toMatch(/^\d{4}$/);
    expect(r.reply).toMatchObject({
      t: "credentials",
      role: "seat",
      seatIndex: 0,
    });
    if (r.reply?.t !== "credentials") throw new Error("no credentials");
    expect(s?.tokenHash).toBe(`h:${r.reply.token}`);
  });

  it("enforces distinct colors, the seat limit and who may join", () => {
    const room = lobby();
    expect(err(room, VIEW, { t: "join", name: "Cy", color: "red" }).code).toBe(
      "color_taken",
    );
    expect(
      err(room, seat(0), { t: "join", name: "X", color: "green" }).code,
    ).toBe("forbidden");
    expect(err(room, HOST, { t: "join", name: "X", color: "green" }).code).toBe(
      "forbidden",
    );
    const full = lobby(4);
    expect(full.seats).toHaveLength(6);
    expect(err(full, VIEW, { t: "join", name: "Z", color: "white" }).code).toBe(
      "room_full",
    );
    expect(err(full, HOST, { t: "addBot" }).code).toBe("room_full");
    expect(
      err(started(), VIEW, { t: "join", name: "Late", color: "green" }).code,
    ).toBe("not_lobby");
  });

  it("edits and leaves seats", () => {
    let room = lobby();
    expect(err(room, seat(1), { t: "editSeat", color: "red" }).code).toBe(
      "color_taken",
    );
    room = ok(room, seat(1), {
      t: "editSeat",
      name: "Bob",
      color: "green",
    }).room;
    expect(room.seats[1]).toMatchObject({ name: "Bob", color: "green" });
    room = ok(room, seat(0), { t: "leaveSeat" }).room;
    expect(room.seats.map((s) => s.name)).toEqual(["Bob"]);
    expect(err(room, VIEW, { t: "leaveSeat" }).code).toBe("forbidden");
  });

  it("keeps host controls to the host", () => {
    const room = lobby();
    for (const cmd of [
      { t: "configure", speed: "fast" },
      { t: "addBot" },
      { t: "removeSeat", seatIndex: 0 },
      { t: "start" },
    ] satisfies RoomCmd[]) {
      expect(err(room, seat(0), cmd).code).toBe("forbidden");
      expect(err(room, VIEW, cmd).code).toBe("forbidden");
    }
    const conf = ok(room, HOST, {
      t: "configure",
      declareAmount: 150_000,
      speed: "fast",
    }).room;
    expect(conf.config).toEqual({
      declareAmount: 150_000,
      speed: "fast",
      mapStyle: "classic",
    });
    expect(
      ok(room, HOST, { t: "removeSeat", seatIndex: 0 }).room.seats,
    ).toHaveLength(1);
    expect(err(room, HOST, { t: "removeSeat", seatIndex: 9 }).code).toBe(
      "bad_message",
    );
  });

  it("names bots from the list and gives them the first free color", () => {
    const room = lobby(2);
    expect(room.seats.slice(2)).toMatchObject([
      {
        name: "Casey",
        color: "green",
        kind: "bot",
        tokenHash: null,
        rejoinCode: null,
      },
      { name: "Ida", color: "yellow", kind: "bot" },
    ]);
  });
});

describe("a room without a TV", () => {
  function phones(): RoomData {
    let room = createRoom("ABCD", { tv: false }, makeCtx()).room;
    for (const [name, color] of [
      ["Ann", "red"],
      ["Bo", "blue"],
      ["Cy", "green"],
    ] as const)
      room = ok(room, VIEW, { t: "join", name, color }).room;
    return room;
  }
  const gone = (...seats: number[]) =>
    makeCtx({ seatAwayMs: (i) => (seats.includes(i) ? 100 : null) });
  const controls: RoomCmd[] = [
    { t: "configure", speed: "fast" },
    { t: "addBot" },
    { t: "removeSeat", seatIndex: 2 },
    { t: "start" },
  ];

  it("is run by the first person in", () => {
    const room = phones();
    for (const cmd of controls) {
      expect(err(room, seat(1), cmd).code).toBe("forbidden");
      expect(err(room, VIEW, cmd).code).toBe("forbidden");
      ok(room, seat(0), cmd);
    }
    // Bo moves up when Ann leaves.
    const left = ok(room, seat(0), { t: "leaveSeat" }).room;
    expect(left.seats[0]?.name).toBe("Bo");
    expect(ok(left, seat(0), { t: "start" }).room.status).toBe("playing");
  });

  it("is run by the next person while the first is gone", () => {
    const room = phones();
    for (const cmd of controls) {
      ok(room, seat(1), cmd, gone(0));
      expect(err(room, seat(2), cmd, gone(0)).code).toBe("forbidden");
      ok(room, seat(2), cmd, gone(0, 1));
    }
  });

  it("has no host to become", () => {
    const { room, hostToken } = createRoom("ABCD", { tv: false }, makeCtx());
    expect(hostToken).toBeNull();
    expect(room.hostTokenHash).toBeNull();
    for (const rejoinCode of ["", "null", "000000"])
      expect(err(room, VIEW, { t: "reclaimHost", rejoinCode }).code).toBe(
        "bad_code",
      );
    const presence = { seats: [], hostConnected: false };
    expect(roomViewFor(room, { kind: "view" }, presence).tv).toBe(false);
    expect(roomViewFor(newRoom(), { kind: "view" }, presence).tv).toBe(true);
  });
});

describe("start", () => {
  it("needs enough players and at least one human", () => {
    let one = newRoom();
    one = ok(one, VIEW, { t: "join", name: "Ann", color: "red" }).room;
    expect(err(one, HOST, { t: "start" }).code).toBe("too_few_players");
    let bots = newRoom();
    bots = ok(bots, HOST, { t: "addBot" }).room;
    bots = ok(bots, HOST, { t: "addBot" }).room;
    expect(err(bots, HOST, { t: "start" }).code).toBe("too_few_players");
  });

  it("builds a game whose player ids follow seat order", () => {
    const room = started(2);
    expect(room.status).toBe("playing");
    const g = room.game;
    expect(g?.seed).toBe(42);
    expect(g?.options.declareAmount).toBe(200_000);
    expect(g?.players.map((p) => [p.id, p.name, p.color, p.isBot])).toEqual([
      ["p0", "Ann", "red", false],
      ["p1", "Bo", "blue", false],
      ["p2", "Casey", "green", true],
      ["p3", "Ida", "yellow", true],
    ]);
    expect(err(room, HOST, { t: "start" }).code).toBe("not_lobby");
    expect(
      err(room, HOST, { t: "configure", declareAmount: 100_000 }).code,
    ).toBe("not_lobby");
    expect(
      ok(room, HOST, { t: "configure", speed: "fast" }).room.config.speed,
    ).toBe("fast");
    expect(
      ok(room, HOST, { t: "configure", mapStyle: "realistic" }).room.config
        .mapStyle,
    ).toBe("realistic");
  });
});

describe("actions", () => {
  const roll: Action = { type: "rollHomeRegion", player: "p0" };

  it("lets a seat act only for its own player", () => {
    const room = started();
    const asOther = act(room, seat(1), roll);
    expect(asOther).toMatchObject({ ok: false, code: "forbidden" });
    const outOfTurn = act(room, seat(1), {
      type: "rollHomeRegion",
      player: "p1",
    });
    expect(outOfTurn).toMatchObject({
      ok: false,
      code: "illegal",
      message: "Not your turn",
    });
    expect(act(room, HOST, roll)).toMatchObject({
      ok: false,
      code: "forbidden",
    });
    expect(act(room, VIEW, roll)).toMatchObject({
      ok: false,
      code: "forbidden",
    });
    const r = act(room, seat(0), roll);
    expect(r).toMatchObject({
      ok: true,
      changed: true,
      reply: { t: "ack", id: "a1" },
    });
    if (!r.ok) return;
    expect(r.room.rev).toBe(room.rev + 1);
    expect(r.room.game?.lastRoll?.kind).toBe("homeRegion");
    expect(r.room.seats[0]?.lastActionId).toBe("a1");
  });

  it("acknowledges a resent action id without applying it again", () => {
    const room = started();
    const first = act(room, seat(0), roll, "x");
    if (!first.ok) throw new Error("first failed");
    const again = act(first.room, seat(0), roll, "x");
    expect(again).toMatchObject({
      ok: true,
      changed: false,
      reply: { t: "ack", id: "x" },
    });
    if (!again.ok) return;
    expect(again.room).toBe(first.room);
  });

  it("refuses play while a stand-in has the seat", () => {
    let room = started();
    room = ok(room, seat(0), { t: "standIn", seatIndex: 0, on: true }).room;
    expect(act(room, seat(0), roll)).toMatchObject({
      ok: false,
      code: "forbidden",
    });
    expect(act(room, SYSTEM, roll).ok).toBe(true);
  });

  it("refuses actions outside play", () => {
    expect(act(lobby(), seat(0), roll)).toMatchObject({
      ok: false,
      code: "not_playing",
    });
  });

  it("resets auto-route when the turn passes and validates auction dropout", () => {
    let room = playUntil(
      started(),
      (r) => r.game?.phase.kind === "moving" && r.game.current === 0,
    );
    room = ok(room, seat(0), { t: "prefs", autoRoute: "own" }).room;
    expect(room.seats[0]?.prefs.autoRoute).toBe("own");
    expect(
      err(room, seat(0), { t: "prefs", dropOutOfAuction: true }).code,
    ).toBe("illegal");
    room = playUntil(room, (r) => r.game?.current !== 0);
    expect(room.seats[0]?.prefs.autoRoute).toBe(false);
  });

  it("finishes the game", () => {
    let room = ok(lobby(), HOST, {
      t: "configure",
      declareAmount: 100_000,
    }).room;
    room = ok(room, HOST, { t: "start" }).room;
    room = playUntil(room, (r) => r.status !== "playing", 20_000);
    expect(room.status).toBe("over");
    expect(room.game?.phase.kind).toBe("gameOver");
    expect(act(room, SYSTEM, roll)).toMatchObject({
      ok: false,
      code: "not_playing",
    });
  });
});

describe("stand-ins", () => {
  it("waits out the grace period and only the owner turns it off", () => {
    const room = started(1);
    const on: RoomCmd = { t: "standIn", seatIndex: 1, on: true };
    expect(
      err(room, seat(0), on, makeCtx({ seatAwayMs: () => null })).code,
    ).toBe("forbidden");
    expect(err(room, HOST, on, makeCtx({ seatAwayMs: () => 1_000 })).code).toBe(
      "too_soon",
    );
    const away = makeCtx({ seatAwayMs: () => STAND_IN_GRACE_MS });
    expect(err(room, VIEW, on, away).code).toBe("forbidden");
    expect(
      err(room, HOST, { t: "standIn", seatIndex: 2, on: true }, away).code,
    ).toBe("forbidden");
    const r = ok(room, seat(0), on, away).room;
    expect(r.seats[1]?.standIn).toBe(true);
    expect(ok(room, HOST, on, away).room.seats[1]?.standIn).toBe(true);
    const off: RoomCmd = { t: "standIn", seatIndex: 1, on: false };
    expect(err(r, seat(0), off).code).toBe("forbidden");
    expect(err(r, HOST, off).code).toBe("forbidden");
    expect(ok(r, seat(1), off).room.seats[1]?.standIn).toBe(false);
  });

  it("lets owners hand themselves to a bot without waiting", () => {
    const r = ok(started(), seat(0), { t: "standIn", seatIndex: 0, on: true });
    expect(r.room.seats[0]?.standIn).toBe(true);
  });
});

describe("reclaiming", () => {
  it("rotates a seat's token for the right code", () => {
    const room = started();
    const before = room.seats[1];
    expect(err(room, VIEW, { t: "reclaimSeat", rejoinCode: "0000" }).code).toBe(
      "bad_code",
    );
    const r = ok(room, VIEW, {
      t: "reclaimSeat",
      rejoinCode: before?.rejoinCode ?? "",
    });
    expect(r.reply).toMatchObject({
      t: "credentials",
      role: "seat",
      seatIndex: 1,
      revokedHash: before?.tokenHash,
    });
    if (r.reply?.t !== "credentials") throw new Error("no credentials");
    const after = r.room.seats[1];
    expect(after?.tokenHash).toBe(`h:${r.reply.token}`);
    expect(r.room.seats.some((s) => s.tokenHash === before?.tokenHash)).toBe(
      false,
    );
    expect(after?.rejoinCode).toBe(before?.rejoinCode);
    expect(r.room.rev).toBe(room.rev + 1);
  });

  it("rotates the host token for the host code", () => {
    const room = lobby();
    expect(err(room, VIEW, { t: "reclaimHost", rejoinCode: "123" }).code).toBe(
      "bad_code",
    );
    const r = ok(room, VIEW, {
      t: "reclaimHost",
      rejoinCode: ` ${room.hostRejoinCode} `,
    });
    expect(r.reply).toMatchObject({
      t: "credentials",
      role: "host",
      revokedHash: room.hostTokenHash,
    });
    if (r.reply?.t !== "credentials") throw new Error("no credentials");
    expect(r.room.hostTokenHash).toBe(`h:${r.reply.token}`);
  });
});

describe("revisions", () => {
  it("bumps rev only for accepted changes", () => {
    const room = lobby();
    expect(reduceRoom(room, VIEW, { t: "addBot" }, makeCtx()).ok).toBe(false);
    const r = ok(room, HOST, { t: "addBot" });
    expect(r.room.rev).toBe(room.rev + 1);
    const p = ok(started(), seat(0), { t: "prefs", autoRoute: false });
    expect(p.changed).toBe(false);
  });
});

describe("reviveRoom", () => {
  it("gives rooms saved before map styles the classic map", () => {
    const lob = lobby();
    const old = {
      ...lob,
      config: { declareAmount: 200_000, speed: "normal" },
    } as unknown as typeof lob;
    expect(reviveRoom(old).config.mapStyle).toBe("classic");
  });

  it("keeps lobbies and current games, and flags stale ones", () => {
    const lob = lobby();
    expect(reviveRoom(lob)).toBe(lob);
    const play = started();
    expect(reviveRoom(play).status).toBe("playing");
    const g = play.game;
    if (!g) throw new Error("no game");
    const oldVersion = { ...play, game: { ...g, version: STATE_VERSION - 1 } };
    expect(reviveRoom(oldVersion).status).toBe("incompatible");
    const otherBoard = { ...play, game: { ...g, board: "nope" } };
    const stale = reviveRoom(otherBoard);
    expect(stale.status).toBe("incompatible");
    expect(err(stale, HOST, { t: "configure", speed: "fast" }).code).toBe(
      "incompatible",
    );
  });
});
