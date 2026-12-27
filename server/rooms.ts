import { createHash, randomBytes, randomInt } from "node:crypto";
import type { Action } from "../src/engine/index.ts";
import { randomDigits, randomRoomCode } from "../src/net/codes.ts";
import {
  PROTOCOL_VERSION,
  type Auth,
  type ByeReason,
  type CreateRoomRequest,
  type CreateRoomResponse,
  type ErrorCode,
  type RoomInfoResponse,
  type ServerMsg,
} from "../src/net/protocol.ts";
import {
  CREATE_ROOM_ATTEMPTS,
  DEFAULT_ROOM_TTL_DAYS,
  IDLE_EVICT_MS,
  RECLAIM_FAIL_LIMIT,
  RECLAIM_WINDOW_MS,
  SWEEP_INTERVAL_MS,
} from "./config.ts";
import {
  createRoom,
  hasTv,
  reduceRoom,
  reviveRoom,
  type Caller,
  type RoomCmd,
  type RoomCtx,
  type RoomResult,
} from "./room.ts";
import type { RoomData } from "./roomTypes.ts";
import {
  presenceMsg,
  roomViewFor,
  type Presence,
  type Viewer,
} from "./roomView.ts";
import { BotScheduler, type Clock } from "./scheduler.ts";
import type { RoomStore } from "./store/types.ts";

const SAVE_RETRY_MS = 2_000;

export interface RandomSource {
  // Uniform in [0, 1).
  float(): number;
  // Unguessable secret for a seat or host.
  token(): string;
}

export const cryptoRandom: RandomSource = {
  float: () => randomInt(2 ** 47) / 2 ** 47,
  token: () => randomBytes(18).toString("base64url"),
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// A connected socket, as the manager sees it.
export interface RoomClient {
  readonly ip: string;
  send(msg: ServerMsg): void;
  // Sends `bye` and closes the socket.
  bye(reason: ByeReason): void;
}

export type ClientAuth =
  | { kind: "host"; hash: string }
  | { kind: "seat"; hash: string }
  | { kind: "view" };

interface Session {
  live: LiveRoom;
  auth: ClientAuth;
  // The role this client was last welcomed as; a change sends a fresh welcome.
  told: Viewer | null;
}

interface LiveRoom {
  room: RoomData;
  clients: Set<RoomClient>;
  // Token hash -> when its last socket went away. Not persisted.
  awaySince: Map<string, number>;
  loadedAt: number;
  lastActive: number;
  saving: Promise<void> | null;
  dirty: boolean;
  retry: unknown;
}

export interface ManagerDeps {
  store: RoomStore;
  clock: Clock;
  random?: RandomSource;
  buildId?: string;
  roomTtlMs?: number;
  // Multiplies bot and automation delays; tests use 0.
  delayScale?: number;
}

export type AttachResult =
  { ok: true } | { ok: false; code: ErrorCode; message: string };

export class ManagerUnavailableError extends Error {}

function sameViewer(a: Viewer, b: Viewer | null): boolean {
  if (b === null || a.kind !== b.kind) return false;
  return a.kind !== "seat" || (b.kind === "seat" && a.index === b.index);
}

export function viewerOf(room: RoomData, auth: ClientAuth): Viewer {
  if (auth.kind === "host")
    return auth.hash === room.hostTokenHash
      ? { kind: "host" }
      : { kind: "view" };
  if (auth.kind === "seat") {
    const index = room.seats.findIndex((s) => s.tokenHash === auth.hash);
    return index >= 0 ? { kind: "seat", index } : { kind: "view" };
  }
  return { kind: "view" };
}

// Counts failed code guesses per key within a sliding window.
class FailureLimiter {
  private readonly fails = new Map<string, number[]>();
  private readonly clock: Clock;

  constructor(clock: Clock) {
    this.clock = clock;
  }

  private recent(key: string): number[] {
    const cutoff = this.clock.now() - RECLAIM_WINDOW_MS;
    const list = (this.fails.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length === 0) this.fails.delete(key);
    else this.fails.set(key, list);
    return list;
  }

  blocked(key: string): boolean {
    return this.recent(key).length >= RECLAIM_FAIL_LIMIT;
  }

  record(key: string): void {
    this.fails.set(key, [...this.recent(key), this.clock.now()]);
  }

  prune(): void {
    for (const key of [...this.fails.keys()]) this.recent(key);
  }
}

export class RoomManager {
  private readonly store: RoomStore;
  private readonly clock: Clock;
  private readonly random: RandomSource;
  private readonly buildId: string;
  private readonly roomTtlMs: number;
  private readonly rooms = new Map<string, LiveRoom>();
  private readonly loads = new Map<string, Promise<LiveRoom | null>>();
  private readonly reserved = new Set<string>();
  private readonly sessions = new Map<RoomClient, Session>();
  private readonly limiter: FailureLimiter;
  readonly scheduler: BotScheduler;
  private sweepTimer: unknown = null;
  private closing: Promise<void> | null = null;

  constructor(deps: ManagerDeps) {
    this.store = deps.store;
    this.clock = deps.clock;
    this.random = deps.random ?? cryptoRandom;
    this.buildId = deps.buildId ?? "dev";
    this.roomTtlMs = deps.roomTtlMs ?? DEFAULT_ROOM_TTL_DAYS * 86_400_000;
    this.limiter = new FailureLimiter(deps.clock);
    this.scheduler = new BotScheduler(
      deps.clock,
      {
        current: (code) => this.rooms.get(code)?.room,
        submit: (code, action) => this.systemAction(code, action),
      },
      { delayScale: deps.delayScale },
    );
  }

  get shuttingDown(): boolean {
    return this.closing !== null;
  }

  startSweeping(): void {
    if (this.sweepTimer !== null || this.shuttingDown) return;
    this.sweepTimer = this.clock.setTimeout(() => {
      this.sweepTimer = null;
      void this.sweep().finally(() => this.startSweeping());
    }, SWEEP_INTERVAL_MS);
  }

  // The live room, loading it from the store on a miss.
  async get(code: string): Promise<RoomData | null> {
    return (await this.live(code))?.room ?? null;
  }

  private async live(code: string): Promise<LiveRoom | null> {
    const hit = this.rooms.get(code);
    if (hit) return hit;
    const inflight = this.loads.get(code);
    if (inflight) return inflight;
    const p = (async () => {
      const data = await this.store.load(code);
      const raced = this.rooms.get(code);
      if (raced) return raced;
      if (data === null || this.shuttingDown) return null;
      const live = this.newLive(reviveRoom(data));
      this.scheduler.arm(live.room);
      return live;
    })();
    this.loads.set(code, p);
    try {
      return await p;
    } finally {
      this.loads.delete(code);
    }
  }

  private newLive(room: RoomData): LiveRoom {
    const now = this.clock.now();
    const live: LiveRoom = {
      room,
      clients: new Set(),
      awaySince: new Map(),
      loadedAt: now,
      lastActive: now,
      saving: null,
      dirty: false,
      retry: null,
    };
    this.rooms.set(room.code, live);
    return live;
  }

  // Room summary without making the room live.
  async info(code: string): Promise<RoomInfoResponse | null> {
    let room = this.rooms.get(code)?.room ?? null;
    if (room === null) {
      const data = await this.store.load(code);
      if (data === null) return null;
      room = reviveRoom(data);
    }
    return { code: room.code, status: room.status, seats: room.seats.length };
  }

  async create(req: CreateRoomRequest): Promise<CreateRoomResponse> {
    if (this.shuttingDown) throw new ManagerUnavailableError("Shutting down");
    for (let i = 0; i < CREATE_ROOM_ATTEMPTS; i++) {
      const code = randomRoomCode(() => this.random.float());
      if (
        this.rooms.has(code) ||
        this.loads.has(code) ||
        this.reserved.has(code)
      )
        continue;
      this.reserved.add(code);
      try {
        if ((await this.store.load(code)) !== null) continue;
        const { room, hostToken } = createRoom(code, req, this.ctx(null));
        await this.store.save(room);
        if (this.shuttingDown)
          throw new ManagerUnavailableError("Shutting down");
        this.newLive(room);
        return { code, hostToken, hostRejoinCode: room.hostRejoinCode };
      } finally {
        this.reserved.delete(code);
      }
    }
    throw new Error("Couldn't find a free room code");
  }

  private ctx(live: LiveRoom | null): RoomCtx {
    const now = this.clock.now();
    const rand = () => this.random.float();
    return {
      now,
      newToken: () => this.random.token(),
      newRejoinCode: (n) => randomDigits(n, rand),
      newSeed: () => 1 + Math.floor(rand() * 0x7ffffffe),
      hash: hashToken,
      seatAwayMs: (i) => (live ? this.seatAwayMs(live, i, now) : null),
    };
  }

  private seatAwayMs(live: LiveRoom, index: number, now: number) {
    const seat = live.room.seats[index];
    if (!seat || seat.tokenHash === null) return null;
    if (this.presence(live).seats[index]) return null;
    return now - (live.awaySince.get(seat.tokenHash) ?? live.loadedAt);
  }

  private presence(live: LiveRoom): Presence {
    const seats = live.room.seats.map((s) => s.kind === "bot");
    let hostConnected = false;
    for (const c of live.clients) {
      const s = this.sessions.get(c);
      if (!s) continue;
      const v = viewerOf(live.room, s.auth);
      if (v.kind === "seat") seats[v.index] = true;
      if (v.kind === "host") hostConnected = true;
    }
    return { seats, hostConnected };
  }

  private welcome(
    live: LiveRoom,
    viewer: Viewer,
    presence: Presence,
  ): ServerMsg {
    return {
      t: "welcome",
      proto: PROTOCOL_VERSION,
      buildId: this.buildId,
      role: viewer.kind,
      room: roomViewFor(live.room, viewer, presence),
    };
  }

  async attach(
    code: string,
    client: RoomClient,
    auth: Auth,
  ): Promise<AttachResult> {
    if (this.shuttingDown)
      return {
        ok: false,
        code: "unavailable",
        message: "Server is restarting",
      };
    let live: LiveRoom | null;
    try {
      live = await this.live(code);
    } catch (err) {
      console.error(`[room ${code}] load failed`, err);
      return {
        ok: false,
        code: "unavailable",
        message: "Couldn't load the room",
      };
    }
    if (this.shuttingDown)
      return {
        ok: false,
        code: "unavailable",
        message: "Server is restarting",
      };
    if (live === null)
      return { ok: false, code: "no_room", message: "No room with that code" };
    const clientAuth: ClientAuth =
      auth.kind === "view"
        ? { kind: "view" }
        : { kind: auth.kind, hash: hashToken(auth.token) };
    if (viewerOf(live.room, clientAuth).kind !== clientAuth.kind)
      return {
        ok: false,
        code: "bad_token",
        message: "That login has expired",
      };

    this.detach(client);
    if (clientAuth.kind !== "view") {
      for (const other of [...live.clients]) {
        const s = this.sessions.get(other);
        if (
          s?.auth.kind === clientAuth.kind &&
          s.auth.hash === clientAuth.hash
        ) {
          this.drop(other);
          other.bye("superseded");
        }
      }
    }
    live.clients.add(client);
    this.sessions.set(client, { live, auth: clientAuth, told: null });
    this.broadcast(live, { presenceOnly: true, welcomeFor: client });
    return { ok: true };
  }

  // Forget a socket without telling the room (it is being replaced or revoked).
  private drop(client: RoomClient): Session | undefined {
    const s = this.sessions.get(client);
    if (!s) return undefined;
    this.sessions.delete(client);
    s.live.clients.delete(client);
    return s;
  }

  detach(client: RoomClient): void {
    const s = this.drop(client);
    if (!s) return;
    const now = this.clock.now();
    s.live.lastActive = now;
    if (s.auth.kind !== "view") {
      const hash = s.auth.hash;
      const stillHere = [...s.live.clients].some((c) => {
        const a = this.sessions.get(c)?.auth;
        return a !== undefined && a.kind !== "view" && a.hash === hash;
      });
      if (!stillHere) s.live.awaySince.set(hash, now);
    }
    this.broadcast(s.live, { presenceOnly: true });
  }

  isAttached(client: RoomClient): boolean {
    return this.sessions.has(client);
  }

  command(client: RoomClient, cmd: RoomCmd): void {
    const id = cmd.t === "action" && cmd.id !== null ? cmd.id : undefined;
    const reject = (code: ErrorCode, message: string) =>
      client.send(
        id === undefined
          ? { t: "reject", code, message }
          : { t: "reject", id, code, message },
      );
    const s = this.sessions.get(client);
    if (!s) return reject("bad_message", "Say hello first");
    if (this.shuttingDown) return reject("unavailable", "Server is restarting");
    const { live } = s;
    const caller: Caller = viewerOf(live.room, s.auth);
    const reclaim = cmd.t === "reclaimSeat" || cmd.t === "reclaimHost";
    const limitKey = `${live.room.code}|${client.ip}`;
    if (reclaim && this.limiter.blocked(limitKey))
      return reject("rate_limited", "Too many wrong codes. Wait a minute.");
    const result = reduceRoom(live.room, caller, cmd, this.ctx(live));
    if (!result.ok) {
      if (result.code === "bad_code") this.limiter.record(limitKey);
      return reject(result.code, result.message);
    }
    this.accept(live, result, client);
  }

  // For the host, or for anyone with a seat when there's no TV to show them on.
  revealCodes(client: RoomClient): void {
    const s = this.sessions.get(client);
    const allowed = s && hasTv(s.live.room) ? "host" : "seat";
    if (!s || viewerOf(s.live.room, s.auth).kind !== allowed) {
      client.send({
        t: "reject",
        code: "forbidden",
        message: "You can't see the seat codes",
      });
      return;
    }
    const seats = s.live.room.seats.flatMap((seat, index) =>
      seat.rejoinCode === null ? [] : [{ index, rejoinCode: seat.rejoinCode }],
    );
    client.send({ t: "codes", seats });
  }

  private systemAction(code: string, action: Action): void {
    const live = this.rooms.get(code);
    if (!live || this.shuttingDown) return;
    const result = reduceRoom(
      live.room,
      { kind: "system" },
      { t: "action", id: null, action },
      this.ctx(live),
    );
    if (!result.ok) {
      console.error(
        `[room ${code}] automatic ${action.type} rejected: ${result.message}`,
      );
      return;
    }
    this.accept(live, result, null);
  }

  private accept(
    live: LiveRoom,
    result: Extract<RoomResult, { ok: true }>,
    origin: RoomClient | null,
  ): void {
    if (result.changed) {
      live.room = result.room;
      live.lastActive = this.clock.now();
      this.persist(live);
    }
    const reply = result.reply;
    const originSession = origin ? this.sessions.get(origin) : undefined;
    if (reply?.t === "credentials" && origin && originSession) {
      if (reply.revokedHash !== null) {
        for (const c of [...live.clients]) {
          const a = this.sessions.get(c)?.auth;
          if (
            c !== origin &&
            a &&
            a.kind !== "view" &&
            a.hash === reply.revokedHash
          ) {
            this.drop(c);
            c.bye("revoked");
          }
        }
      }
      originSession.auth = { kind: reply.role, hash: hashToken(reply.token) };
      originSession.told = null;
      origin.send({
        t: "credentials",
        role: reply.role,
        token: reply.token,
        seatIndex: reply.seatIndex,
      });
    }
    if (result.changed) this.broadcast(live, {});
    if (reply?.t === "ack" && origin) origin.send({ t: "ack", id: reply.id });
    if (result.changed) this.scheduler.arm(live.room);
  }

  // Sends each client a welcome when its role changed, otherwise the room (or just presence).
  private broadcast(
    live: LiveRoom,
    opts: { presenceOnly?: boolean; welcomeFor?: RoomClient },
  ): void {
    const presence = this.presence(live);
    const presenceUpdate = presenceMsg(presence);
    for (const c of live.clients) {
      const s = this.sessions.get(c);
      if (!s) continue;
      const viewer = viewerOf(live.room, s.auth);
      if (c === opts.welcomeFor || !sameViewer(viewer, s.told)) {
        s.told = viewer;
        c.send(this.welcome(live, viewer, presence));
      } else if (opts.presenceOnly) {
        c.send(presenceUpdate);
      } else {
        c.send({ t: "room", room: roomViewFor(live.room, viewer, presence) });
      }
    }
  }

  // Write-behind: at most one save in flight per room; whatever changed meanwhile is saved next.
  private persist(live: LiveRoom): void {
    live.dirty = true;
    if (live.saving === null && live.retry === null)
      live.saving = this.drain(live);
  }

  private async drain(live: LiveRoom): Promise<void> {
    try {
      while (live.dirty) {
        live.dirty = false;
        await this.store.save(live.room);
      }
    } catch (err) {
      live.dirty = true;
      console.error(`[room ${live.room.code}] save failed`, err);
      if (!this.shuttingDown) {
        live.retry = this.clock.setTimeout(() => {
          live.retry = null;
          if (live.dirty) this.persist(live);
        }, SAVE_RETRY_MS);
      }
    } finally {
      live.saving = null;
    }
  }

  async flush(): Promise<void> {
    for (;;) {
      const pending = [...this.rooms.values()].flatMap((l) =>
        l.saving ? [l.saving] : [],
      );
      if (pending.length === 0) break;
      await Promise.all(pending);
    }
    // Rooms whose last save failed get one more try.
    for (const live of this.rooms.values()) {
      if (!live.dirty) continue;
      if (live.retry !== null) this.clock.clearTimeout(live.retry);
      live.retry = null;
      try {
        live.dirty = false;
        await this.store.save(live.room);
      } catch (err) {
        live.dirty = true;
        console.error(`[room ${live.room.code}] final save failed`, err);
      }
    }
  }

  async sweep(): Promise<void> {
    const now = this.clock.now();
    try {
      const n = await this.store.sweep(now - this.roomTtlMs);
      if (n > 0) console.log(`Swept ${n} old room(s)`);
    } catch (err) {
      console.error("Room sweep failed", err);
    }
    for (const [code, live] of this.rooms) {
      if (
        live.clients.size === 0 &&
        live.saving === null &&
        !live.dirty &&
        now - live.lastActive > IDLE_EVICT_MS
      ) {
        this.scheduler.cancel(code);
        this.rooms.delete(code);
      }
    }
    this.limiter.prune();
  }

  liveCodes(): string[] {
    return [...this.rooms.keys()];
  }

  // Stops timers without saving or notifying anyone, as a crash would.
  halt(): void {
    this.scheduler.stop();
    if (this.sweepTimer !== null) this.clock.clearTimeout(this.sweepTimer);
    this.sweepTimer = null;
    for (const live of this.rooms.values()) {
      if (live.retry !== null) this.clock.clearTimeout(live.retry);
      live.retry = null;
    }
  }

  // SIGTERM: stop automation, refuse commands, save everything, then tell clients to reconnect.
  shutdown(): Promise<void> {
    this.closing ??= (async () => {
      this.halt();
      await this.flush();
      for (const client of [...this.sessions.keys()]) {
        this.drop(client);
        client.bye("restarting");
      }
    })();
    return this.closing;
  }
}
