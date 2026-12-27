// Pure room logic: every change to a RoomData goes through reduceRoom. Time, randomness and
// hashing come in through RoomCtx so this stays deterministic and testable.
import { BOARD } from "../src/data/board.ts";
import {
  apply,
  createGame,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  STATE_VERSION,
  upgradeSave,
  type Action,
  type PlayerColor,
} from "../src/engine/index.ts";
import { normalizeDigits } from "../src/net/codes.ts";
import { leaderOf } from "../src/net/leader.ts";
import {
  HOST_CODE_DIGITS,
  SEAT_CODE_DIGITS,
  STAND_IN_GRACE_MS,
  seatPlayerId,
  type ClientMsg,
  type CreateRoomRequest,
  type ErrorCode,
  type RoomConfig,
  type SeatPrefs,
} from "../src/net/protocol.ts";
import { auctionKey, reconcileSeatPrefs } from "../src/store/automation.ts";
import {
  ROOM_DATA_VERSION,
  type RoomData,
  type SeatData,
} from "./roomTypes.ts";

export const BOT_NAMES = [
  "Casey",
  "Ida",
  "Hank",
  "Mabel",
  "Otis",
  "Pearl",
  "Rufus",
  "Vera",
];
export const DEFAULT_DECLARE_AMOUNT = 200_000;

export type Caller =
  | { kind: "host" }
  | { kind: "seat"; index: number }
  | { kind: "view" }
  // The server itself: bots, stand-ins and automatic steps.
  | { kind: "system" };

export type RoomCmd =
  | Extract<
      ClientMsg,
      {
        t:
          | "join"
          | "editSeat"
          | "leaveSeat"
          | "configure"
          | "addBot"
          | "removeSeat"
          | "start"
          | "prefs"
          | "standIn"
          | "reclaimSeat"
          | "reclaimHost";
      }
    >
  | { t: "action"; id: string | null; action: Action };

export interface RoomCtx {
  now: number;
  newToken(): string;
  newRejoinCode(digits: number): string;
  newSeed(): number;
  hash(token: string): string;
  // How long the seat's owner has been disconnected, or null while connected.
  seatAwayMs(index: number): number | null;
}

export type RoomReply =
  | {
      t: "credentials";
      role: "host" | "seat";
      token: string;
      seatIndex: number | null;
      // Sockets still holding this token hash lose their role.
      revokedHash: string | null;
    }
  | { t: "ack"; id: string };

export type RoomResult =
  | { ok: true; room: RoomData; changed: boolean; reply?: RoomReply }
  | { ok: false; code: ErrorCode; message: string };

export function defaultPrefs(): SeatPrefs {
  return { autoRoute: false, auctionDropout: null };
}

export function createRoom(
  code: string,
  req: CreateRoomRequest,
  ctx: RoomCtx,
): { room: RoomData; hostToken: string | null } {
  const hostToken = req.tv === false ? null : ctx.newToken();
  const room: RoomData = {
    v: ROOM_DATA_VERSION,
    code,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    hostTokenHash: hostToken === null ? null : ctx.hash(hostToken),
    hostRejoinCode:
      hostToken === null ? null : ctx.newRejoinCode(HOST_CODE_DIGITS),
    config: {
      declareAmount: req.declareAmount ?? DEFAULT_DECLARE_AMOUNT,
      speed: req.speed ?? "normal",
      mapStyle: req.mapStyle ?? "classic",
    },
    seats: [],
    rev: 1,
    game: null,
    status: "lobby",
  };
  return { room, hostToken };
}

export function hasTv(room: RoomData): boolean {
  return room.hostTokenHash !== null;
}

// The TV runs its room; without one, whichever seat leaderOf picks does.
function runsRoom(room: RoomData, caller: Caller, ctx: RoomCtx): boolean {
  if (hasTv(room)) return caller.kind === "host";
  if (caller.kind !== "seat") return false;
  const seats = room.seats.map((s, i) => ({
    kind: s.kind,
    connected: ctx.seatAwayMs(i) === null,
  }));
  return caller.index === leaderOf(seats);
}

// A room loaded from the store: games saved by another engine or board can't be resumed.
export function reviveRoom(saved: RoomData): RoomData {
  // Rooms saved before mapStyle existed.
  const cfg: Partial<RoomConfig> = saved.config;
  const room: RoomData = cfg.mapStyle
    ? saved
    : { ...saved, config: { ...saved.config, mapStyle: "classic" } };
  if (room.v !== ROOM_DATA_VERSION) return { ...room, status: "incompatible" };
  const g = room.game;
  if (g === null) return room;
  if (g.version !== STATE_VERSION || g.board !== BOARD.signature)
    return { ...room, status: "incompatible" };
  return { ...room, game: upgradeSave(g) };
}

function fail(code: ErrorCode, message: string): RoomResult {
  return { ok: false, code, message };
}

function commit(
  room: RoomData,
  patch: Partial<RoomData>,
  ctx: RoomCtx,
  reply?: RoomReply,
): RoomResult {
  const next = { ...room, ...patch, rev: room.rev + 1, updatedAt: ctx.now };
  return reply
    ? { ok: true, room: next, changed: true, reply }
    : { ok: true, room: next, changed: true };
}

function unchanged(room: RoomData, reply?: RoomReply): RoomResult {
  return reply
    ? { ok: true, room, changed: false, reply }
    : { ok: true, room, changed: false };
}

function colorTaken(room: RoomData, color: PlayerColor, except: number) {
  return room.seats.some((s, i) => i !== except && s.color === color);
}

function replaceSeat(room: RoomData, index: number, seat: SeatData) {
  return room.seats.map((s, i) => (i === index ? seat : s));
}

function uniqueSeatCode(room: RoomData, ctx: RoomCtx): string {
  let code = ctx.newRejoinCode(SEAT_CODE_DIGITS);
  for (let i = 0; i < 50; i++) {
    if (!room.seats.some((s) => s.rejoinCode === code)) break;
    code = ctx.newRejoinCode(SEAT_CODE_DIGITS);
  }
  return code;
}

function botName(room: RoomData): string {
  const used = new Set(room.seats.map((s) => s.name));
  return BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${room.seats.length + 1}`;
}

export function reduceRoom(
  room: RoomData,
  caller: Caller,
  cmd: RoomCmd,
  ctx: RoomCtx,
): RoomResult {
  if (room.status === "incompatible")
    return fail(
      "incompatible",
      "This room was saved by an older version of the game",
    );
  const seatIdx = caller.kind === "seat" ? caller.index : -1;
  const mySeat = room.seats[seatIdx];
  const lobby = room.status === "lobby";

  switch (cmd.t) {
    case "join": {
      if (caller.kind !== "view")
        return fail("forbidden", "This device already has a role here");
      if (!lobby) return fail("not_lobby", "The game has already started");
      if (room.seats.length >= MAX_PLAYERS)
        return fail("room_full", "The table is full");
      if (colorTaken(room, cmd.color, -1))
        return fail("color_taken", "That color is taken");
      const token = ctx.newToken();
      const seat: SeatData = {
        name: cmd.name.trim(),
        color: cmd.color,
        kind: "human",
        tokenHash: ctx.hash(token),
        rejoinCode: uniqueSeatCode(room, ctx),
        standIn: false,
        prefs: defaultPrefs(),
        lastActionId: null,
      };
      return commit(room, { seats: [...room.seats, seat] }, ctx, {
        t: "credentials",
        role: "seat",
        token,
        seatIndex: room.seats.length,
        revokedHash: null,
      });
    }

    case "editSeat": {
      if (!mySeat) return fail("forbidden", "You don't have a seat");
      if (!lobby) return fail("not_lobby", "The game has already started");
      if (cmd.color !== undefined && colorTaken(room, cmd.color, seatIdx))
        return fail("color_taken", "That color is taken");
      const seat = {
        ...mySeat,
        name: cmd.name?.trim() ?? mySeat.name,
        color: cmd.color ?? mySeat.color,
      };
      return commit(room, { seats: replaceSeat(room, seatIdx, seat) }, ctx);
    }

    case "leaveSeat": {
      if (!mySeat) return fail("forbidden", "You don't have a seat");
      if (!lobby) return fail("not_lobby", "The game has already started");
      return commit(
        room,
        { seats: room.seats.filter((_, i) => i !== seatIdx) },
        ctx,
      );
    }

    case "configure": {
      if (!runsRoom(room, caller, ctx))
        return fail("forbidden", "Only the host can change settings");
      if (cmd.declareAmount !== undefined && !lobby)
        return fail("not_lobby", "The game has already started");
      return commit(
        room,
        {
          config: {
            declareAmount: cmd.declareAmount ?? room.config.declareAmount,
            speed: cmd.speed ?? room.config.speed,
            mapStyle: cmd.mapStyle ?? room.config.mapStyle,
          },
        },
        ctx,
      );
    }

    case "addBot": {
      if (!runsRoom(room, caller, ctx))
        return fail("forbidden", "Only the host can add bots");
      if (!lobby) return fail("not_lobby", "The game has already started");
      if (room.seats.length >= MAX_PLAYERS)
        return fail("room_full", "The table is full");
      const color = PLAYER_COLORS.find((c) => !colorTaken(room, c, -1));
      if (color === undefined) return fail("room_full", "No colors left");
      const bot: SeatData = {
        name: botName(room),
        color,
        kind: "bot",
        tokenHash: null,
        rejoinCode: null,
        standIn: false,
        prefs: defaultPrefs(),
        lastActionId: null,
      };
      return commit(room, { seats: [...room.seats, bot] }, ctx);
    }

    case "removeSeat": {
      if (!runsRoom(room, caller, ctx))
        return fail("forbidden", "Only the host can remove players");
      if (!lobby) return fail("not_lobby", "The game has already started");
      if (!room.seats[cmd.seatIndex])
        return fail("bad_message", "No such seat");
      return commit(
        room,
        { seats: room.seats.filter((_, i) => i !== cmd.seatIndex) },
        ctx,
      );
    }

    case "start": {
      if (!runsRoom(room, caller, ctx))
        return fail("forbidden", "Only the host can start the game");
      if (!lobby) return fail("not_lobby", "The game has already started");
      if (room.seats.length < MIN_PLAYERS)
        return fail("too_few_players", `Need at least ${MIN_PLAYERS} players`);
      if (!room.seats.some((s) => s.kind === "human"))
        return fail("too_few_players", "Need at least one person playing");
      const game = createGame({
        seed: ctx.newSeed(),
        declareAmount: room.config.declareAmount,
        players: room.seats.map((s) => ({
          name: s.name,
          color: s.color,
          isBot: s.kind === "bot",
        })),
      });
      const seats = room.seats.map((s) => ({
        ...s,
        standIn: false,
        prefs: defaultPrefs(),
        lastActionId: null,
      }));
      return commit(room, { game, seats, status: "playing" }, ctx);
    }

    case "action": {
      if (
        mySeat &&
        cmd.id !== null &&
        mySeat.lastActionId === cmd.id &&
        room.game !== null
      )
        return unchanged(room, { t: "ack", id: cmd.id });
      const prev = room.game;
      if (room.status !== "playing" || prev === null)
        return fail("not_playing", "The game isn't in progress");
      if (caller.kind === "seat") {
        if (!mySeat) return fail("forbidden", "You don't have a seat");
        if (cmd.action.player !== seatPlayerId(seatIdx))
          return fail("forbidden", "You can only play your own seat");
        if (mySeat.standIn)
          return fail(
            "forbidden",
            "A bot is playing for you. Take your seat back first.",
          );
      } else if (caller.kind !== "system") {
        return fail("forbidden", "Only seated players can play");
      }
      const r = apply(prev, cmd.action);
      if (r.error !== undefined) return fail("illegal", r.error);
      const next = r.state;
      const seats = room.seats.map((s, i) => {
        const prefs = reconcileSeatPrefs(prev, next, s.prefs);
        const lastActionId =
          i === seatIdx && cmd.id !== null ? cmd.id : s.lastActionId;
        return prefs === s.prefs && lastActionId === s.lastActionId
          ? s
          : { ...s, prefs, lastActionId };
      });
      const status = next.phase.kind === "gameOver" ? "over" : "playing";
      const reply: RoomReply | undefined =
        caller.kind === "seat" && cmd.id !== null
          ? { t: "ack", id: cmd.id }
          : undefined;
      return commit(room, { game: next, seats, status }, ctx, reply);
    }

    case "prefs": {
      if (!mySeat) return fail("forbidden", "You don't have a seat");
      const game = room.game;
      if (room.status !== "playing" || game === null)
        return fail("not_playing", "The game isn't in progress");
      let prefs = mySeat.prefs;
      if (cmd.autoRoute !== undefined && cmd.autoRoute !== prefs.autoRoute)
        prefs = { ...prefs, autoRoute: cmd.autoRoute };
      if (cmd.dropOutOfAuction !== undefined) {
        const key = cmd.dropOutOfAuction ? auctionKey(game) : null;
        if (cmd.dropOutOfAuction && key === null)
          return fail("illegal", "There's no auction to drop out of");
        if (key !== prefs.auctionDropout)
          prefs = { ...prefs, auctionDropout: key };
      }
      if (prefs === mySeat.prefs) return unchanged(room);
      return commit(
        room,
        { seats: replaceSeat(room, seatIdx, { ...mySeat, prefs }) },
        ctx,
      );
    }

    case "standIn": {
      if (caller.kind !== "host" && !mySeat)
        return fail("forbidden", "Only players and the host can do that");
      if (room.status !== "playing")
        return fail("not_playing", "The game isn't in progress");
      const target = room.seats[cmd.seatIndex];
      if (!target) return fail("bad_message", "No such seat");
      if (target.kind !== "human")
        return fail("forbidden", "Bots play for themselves");
      const own = seatIdx === cmd.seatIndex;
      if (target.standIn === cmd.on) return unchanged(room);
      if (cmd.on && !own) {
        const away = ctx.seatAwayMs(cmd.seatIndex);
        if (away === null)
          return fail("forbidden", `${target.name} is still connected`);
        if (away < STAND_IN_GRACE_MS)
          return fail(
            "too_soon",
            `Give ${target.name} a few seconds to reconnect`,
          );
      }
      if (!cmd.on && !own)
        return fail(
          "forbidden",
          `Only ${target.name} can take their seat back`,
        );
      return commit(
        room,
        {
          seats: replaceSeat(room, cmd.seatIndex, {
            ...target,
            standIn: cmd.on,
          }),
        },
        ctx,
      );
    }

    case "reclaimSeat": {
      if (caller.kind === "host" || caller.kind === "system")
        return fail("forbidden", "The host screen can't take a seat");
      const code = normalizeDigits(cmd.rejoinCode);
      const idx = room.seats.findIndex(
        (s) => s.kind === "human" && s.rejoinCode === code,
      );
      const seat = room.seats[idx];
      if (code.length !== SEAT_CODE_DIGITS || !seat)
        return fail("bad_code", "That code doesn't match a seat");
      const token = ctx.newToken();
      return commit(
        room,
        {
          seats: replaceSeat(room, idx, {
            ...seat,
            tokenHash: ctx.hash(token),
          }),
        },
        ctx,
        {
          t: "credentials",
          role: "seat",
          token,
          seatIndex: idx,
          revokedHash: seat.tokenHash,
        },
      );
    }

    case "reclaimHost": {
      if (caller.kind === "system")
        return fail("forbidden", "Not available to the server");
      const code = normalizeDigits(cmd.rejoinCode);
      if (code.length !== HOST_CODE_DIGITS || code !== room.hostRejoinCode)
        return fail("bad_code", "That isn't the host code");
      const token = ctx.newToken();
      return commit(room, { hostTokenHash: ctx.hash(token) }, ctx, {
        t: "credentials",
        role: "host",
        token,
        seatIndex: null,
        revokedHash: room.hostTokenHash,
      });
    }
  }
}
