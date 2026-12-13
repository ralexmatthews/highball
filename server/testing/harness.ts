// Integration helpers: a real server on port 0 and real `ws` clients.
import { WebSocket } from "ws";
import { chooseAction } from "../../src/bots/policy.ts";
import { actor, forcedStep } from "../../src/engine/index.ts";
import {
  PROTOCOL_VERSION,
  WS_PATH,
  seatPlayerId,
  type Auth,
  type ClientMsg,
  type CreateRoomRequest,
  type CreateRoomResponse,
  type Role,
  type RoomView,
  type ServerMsg,
} from "../../src/net/protocol.ts";
import {
  startServer,
  type RunningServer,
  type StartOptions,
} from "../index.ts";
import type { RoomData } from "../roomTypes.ts";
import { realClock, type Clock } from "../scheduler.ts";
import { MemoryRoomStore } from "../store/memory.ts";
import type { RoomStore } from "../store/types.ts";

export function startTestServer(
  opts: StartOptions = {},
): Promise<RunningServer> {
  return startServer({
    port: 0,
    host: "127.0.0.1",
    distDir: null,
    delayScale: 0,
    ...opts,
  });
}

// Real timers, but tests can jump `now()` forward (e.g. past the stand-in grace period).
export class SkewClock implements Clock {
  private offset = 0;
  now(): number {
    return Date.now() + this.offset;
  }
  setTimeout(fn: () => void, ms: number): unknown {
    return realClock.setTimeout(fn, ms);
  }
  clearTimeout(handle: unknown): void {
    realClock.clearTimeout(handle);
  }
  skip(ms: number): void {
    this.offset += ms;
  }
}

// Memory store whose saves take a while, so write-behind is still busy at shutdown.
export class SlowStore implements RoomStore {
  readonly inner = new MemoryRoomStore();
  private readonly delayMs: number;
  constructor(delayMs: number) {
    this.delayMs = delayMs;
  }
  load(code: string): Promise<RoomData | null> {
    return this.inner.load(code);
  }
  async save(room: RoomData): Promise<void> {
    const snapshot = structuredClone(room);
    await new Promise((r) => setTimeout(r, this.delayMs));
    await this.inner.save(snapshot);
  }
  delete(code: string): Promise<void> {
    return this.inner.delete(code);
  }
  sweep(before: number): Promise<number> {
    return this.inner.sweep(before);
  }
  close(): Promise<void> {
    return this.inner.close();
  }
}

export async function createRoomHttp(
  srv: RunningServer,
  req: CreateRoomRequest = {},
): Promise<CreateRoomResponse> {
  const res = await fetch(`${srv.url}/api/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(req),
  });
  if (!res.ok) throw new Error(`create room: ${res.status}`);
  return (await res.json()) as CreateRoomResponse;
}

type MsgOf<T extends ServerMsg["t"]> = Extract<ServerMsg, { t: T }>;

interface Waiter {
  test: () => boolean;
  done: () => void;
}

export class TestClient {
  readonly ws: WebSocket;
  readonly closed: Promise<{ code: number; reason: string }>;
  room: RoomView | null = null;
  role: Role | null = null;
  token: string | null = null;
  // Everything but room/presence, oldest first; next() consumes from it.
  private inbox: ServerMsg[] = [];
  private waiters = new Set<Waiter>();
  private listeners = new Set<(msg: ServerMsg) => void>();

  private constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on("message", (data) => this.receive(String(data)));
    this.closed = new Promise((resolve) =>
      this.ws.on("close", (code, reason) =>
        resolve({ code, reason: String(reason) }),
      ),
    );
  }

  static async open(srv: RunningServer): Promise<TestClient> {
    const c = new TestClient(srv.url.replace(/^http/, "ws") + WS_PATH);
    await new Promise<void>((resolve, reject) => {
      c.ws.once("open", () => resolve());
      c.ws.once("error", reject);
    });
    return c;
  }

  // Opens a socket and says hello; resolves with the welcome.
  static async connect(
    srv: RunningServer,
    code: string,
    auth: Auth = { kind: "view" },
  ): Promise<TestClient> {
    const c = await TestClient.open(srv);
    const reply = await c.hello(code, auth);
    if (reply.t !== "welcome")
      throw new Error(`hello rejected: ${JSON.stringify(reply)}`);
    return c;
  }

  hello(code: string, auth: Auth, proto = PROTOCOL_VERSION) {
    this.send({ t: "hello", proto, buildId: "test", code, auth });
    return this.next(["welcome", "reject"]);
  }

  private receive(raw: string) {
    const msg = JSON.parse(raw) as ServerMsg;
    if (msg.t === "welcome") {
      this.room = msg.room;
      this.role = msg.role;
      this.inbox.push(msg);
    } else if (msg.t === "room") {
      if (!this.room || msg.room.rev >= this.room.rev) this.room = msg.room;
    } else if (msg.t === "presence") {
      if (this.room) {
        this.room = {
          ...this.room,
          hostConnected: msg.hostConnected,
          seats: this.room.seats.map((s, i) => ({
            ...s,
            connected: msg.seats[i] ?? s.connected,
          })),
        };
      }
    } else {
      if (msg.t === "credentials") this.token = msg.token;
      this.inbox.push(msg);
    }
    for (const w of [...this.waiters]) if (w.test()) w.done();
    for (const l of this.listeners) l(msg);
  }

  onMessage(fn: (msg: ServerMsg) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  send(msg: ClientMsg): void {
    this.ws.send(JSON.stringify(msg));
  }

  sendRaw(raw: string): void {
    this.ws.send(raw);
  }

  private wait(test: () => boolean, what: string, timeoutMs: number) {
    return new Promise<void>((resolve, reject) => {
      if (test()) return resolve();
      const w: Waiter = {
        test,
        done: () => {
          clearTimeout(timer);
          this.waiters.delete(w);
          resolve();
        },
      };
      const timer = setTimeout(() => {
        this.waiters.delete(w);
        reject(new Error(`Timed out waiting for ${what}`));
      }, timeoutMs);
      this.waiters.add(w);
    });
  }

  // Next unconsumed message of one of these types (and matching `pred`).
  async next<T extends ServerMsg["t"]>(
    types: T | T[],
    pred: (m: MsgOf<T>) => boolean = () => true,
    timeoutMs = 5_000,
  ): Promise<MsgOf<T>> {
    const list: string[] = Array.isArray(types) ? types : [types];
    const find = () =>
      this.inbox.findIndex((m) => list.includes(m.t) && pred(m as MsgOf<T>));
    await this.wait(() => find() >= 0, list.join("|"), timeoutMs);
    const [msg] = this.inbox.splice(find(), 1);
    return msg as MsgOf<T>;
  }

  async waitRoom(
    pred: (room: RoomView) => boolean,
    timeoutMs = 5_000,
  ): Promise<RoomView> {
    await this.wait(
      () => this.room !== null && pred(this.room),
      "room state",
      timeoutMs,
    );
    if (!this.room) throw new Error("no room");
    return this.room;
  }

  async close(): Promise<void> {
    if (this.ws.readyState !== WebSocket.CLOSED) this.ws.close();
    await this.closed;
  }
}

// Plays a human seat with the bot policy, one action in flight at a time, leaving forced steps
// to the server. Returns a stop function.
export function driveHuman(client: TestClient, tag: string): () => void {
  let pending: string | null = null;
  let sentRev = -1;
  let blockedRev = -1;
  let seq = 0;
  const step = () => {
    const room = client.room;
    const game = room?.game;
    const me = room?.you;
    if (pending || !room || !game || !me || room.status !== "playing") return;
    if (room.rev === blockedRev || room.seats[me.seatIndex]?.standIn) return;
    const pid = seatPlayerId(me.seatIndex);
    if (actor(game) !== pid) return;
    if (game.phase.kind === "moving" && forcedStep(game) !== null) return;
    pending = `${tag}-${++seq}`;
    sentRev = room.rev;
    client.send({ t: "action", id: pending, action: chooseAction(game, pid) });
  };
  const off = client.onMessage((msg) => {
    if ((msg.t === "ack" || msg.t === "reject") && msg.id === pending) {
      pending = null;
      if (msg.t === "reject" && client.room?.rev === sentRev)
        blockedRev = sentRev;
    }
    step();
  });
  step();
  return off;
}
