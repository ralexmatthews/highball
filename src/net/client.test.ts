import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import { newGame } from "../engine/testUtils.ts";
import type { GameState } from "../engine/index.ts";
import {
  BACKOFF_MAX_MS,
  MAX_BACKLOG,
  RELOAD_GUARD_KEY,
  RoomSocket,
  backoffDelay,
  type RoomSocketOptions,
  type SocketState,
} from "./client.ts";
import { FakeEvents, FakeSocket, MemoryStorage } from "./fakeSocket.ts";
import {
  CLIENT_SILENCE_MS,
  PROTOCOL_VERSION,
  type Auth,
  type RoomView,
  type ServerMsg,
} from "./protocol.ts";

function room(rev: number, game: GameState | null = null): RoomView {
  return {
    code: "ABCD",
    rev,
    status: game ? "playing" : "lobby",
    config: { declareAmount: 200_000, speed: "normal", mapStyle: "classic" },
    seats: [],
    game,
    tv: true,
    hostConnected: true,
    hostRejoinCode: null,
    you: null,
  };
}

function welcome(
  rev = 1,
  buildId = "b1",
  game: GameState | null = null,
): ServerMsg {
  return {
    t: "welcome",
    proto: PROTOCOL_VERSION,
    buildId,
    role: "view",
    room: room(rev, game),
  };
}

// A game whose first player sits at a different node each step.
function step(base: GameState, i: number): GameState {
  const players = base.players.map((p, j) =>
    j === 0 ? { ...p, at: ((p.at ?? 0) + i) % 50 } : p,
  );
  return { ...base, players };
}

interface Setup {
  sock: RoomSocket;
  msgs: ServerMsg[];
  states: [SocketState, string | null][];
  win: FakeEvents;
  doc: FakeEvents;
  reload: Mock<() => void>;
  reloadStorage: MemoryStorage;
  auth: { value: Auth };
}

function setup(extra: Partial<RoomSocketOptions> = {}): Setup {
  const msgs: ServerMsg[] = [];
  const states: [SocketState, string | null][] = [];
  const win = new FakeEvents();
  const doc = new FakeEvents();
  const reload = vi.fn<() => void>();
  const reloadStorage = new MemoryStorage();
  const auth = { value: { kind: "seat", token: "tok" } as Auth };
  const sock = new RoomSocket({
    url: "ws://test/ws",
    code: "ABCD",
    getAuth: () => auth.value,
    onMessage: (m) => msgs.push(m),
    onState: (s, r) => states.push([s, r]),
    WebSocketImpl: FakeSocket,
    random: () => 0.5,
    win,
    doc,
    buildId: "b1",
    reload,
    reloadStorage: () => reloadStorage,
    ...extra,
  });
  return { sock, msgs, states, win, doc, reload, reloadStorage, auth };
}

function connectAndWelcome(s: Setup, rev = 1): FakeSocket {
  s.sock.start();
  const ws = FakeSocket.last();
  ws.open();
  ws.deliver(welcome(rev));
  return ws;
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.reset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("RoomSocket connection", () => {
  it("sends hello on open and goes open on welcome", () => {
    const s = setup();
    s.sock.start();
    expect(s.sock.status).toBe("connecting");
    const ws = FakeSocket.last();
    expect(ws.url).toBe("ws://test/ws");
    ws.open();
    expect(ws.sent).toEqual([
      {
        t: "hello",
        proto: PROTOCOL_VERSION,
        buildId: "b1",
        code: "ABCD",
        auth: { kind: "seat", token: "tok" },
      },
    ]);
    expect(s.sock.send({ t: "addBot" })).toBe(false);
    ws.deliver(welcome());
    expect(s.sock.status).toBe("open");
    expect(s.msgs.map((m) => m.t)).toEqual(["welcome"]);
    expect(s.sock.send({ t: "addBot" })).toBe(true);
  });

  it("backs off 0.5s, 1s, 2s, 4s... capped at 10s", () => {
    const s = setup();
    connectAndWelcome(s);
    const delays: number[] = [];
    for (let i = 0; i < 7; i++) {
      const before = FakeSocket.instances.length;
      FakeSocket.last().fail();
      expect(s.sock.status).toBe("reconnecting");
      let waited = 0;
      while (FakeSocket.instances.length === before) {
        vi.advanceTimersByTime(50);
        waited += 50;
      }
      delays.push(waited);
    }
    expect(delays).toEqual([500, 1000, 2000, 4000, 8000, 10000, 10000]);
  });

  it("adds jitter but never exceeds the cap", () => {
    expect(backoffDelay(0, 0)).toBe(375);
    expect(backoffDelay(0, 1)).toBe(625);
    expect(backoffDelay(20, 1)).toBe(BACKOFF_MAX_MS);
  });

  it("resets backoff after a welcome", () => {
    const s = setup();
    connectAndWelcome(s);
    FakeSocket.last().fail();
    vi.advanceTimersByTime(500);
    FakeSocket.last().fail();
    vi.advanceTimersByTime(1000);
    const ws = FakeSocket.last();
    ws.open();
    ws.deliver(welcome());
    const n = FakeSocket.instances.length;
    ws.fail();
    vi.advanceTimersByTime(499);
    expect(FakeSocket.instances.length).toBe(n);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.instances.length).toBe(n + 1);
  });

  it("pings while open and reconnects after silence", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    vi.advanceTimersByTime(10_000);
    expect(ws.sentOf("ping").length).toBe(1);
    ws.deliver({ t: "pong", n: 1 });
    expect(s.msgs.map((m) => m.t)).toEqual(["welcome"]);
    vi.advanceTimersByTime(CLIENT_SILENCE_MS + 1000);
    expect(ws.closed).toBe(true);
    expect(s.sock.status).toBe("reconnecting");
    vi.advanceTimersByTime(500);
    expect(FakeSocket.instances.length).toBe(2);
  });

  it("gives up on a socket that never gets welcomed", () => {
    const s = setup();
    s.sock.start();
    const ws = FakeSocket.last();
    vi.advanceTimersByTime(10_000);
    expect(ws.closed).toBe(true);
    expect(s.sock.status).toBe("connecting");
  });

  it("retries immediately when the network comes back", () => {
    const s = setup();
    connectAndWelcome(s);
    FakeSocket.last().fail();
    FakeSocket.last();
    expect(FakeSocket.instances.length).toBe(1);
    s.win.fire("online");
    expect(FakeSocket.instances.length).toBe(2);
  });

  it("retries immediately when the page becomes visible", () => {
    const s = setup();
    connectAndWelcome(s);
    FakeSocket.last().fail();
    s.doc.visibilityState = "hidden";
    s.doc.fire("visibilitychange");
    expect(FakeSocket.instances.length).toBe(1);
    s.doc.visibilityState = "visible";
    s.doc.fire("visibilitychange");
    expect(FakeSocket.instances.length).toBe(2);
  });

  it("probes a stale socket on return and replaces it if it stays silent", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    // Background timers are throttled; simulate the clock jumping without ticks firing.
    vi.setSystemTime(Date.now() + 6000);
    s.doc.fire("visibilitychange");
    expect(ws.sentOf("ping").length).toBe(1);
    vi.advanceTimersByTime(1999);
    expect(FakeSocket.instances.length).toBe(1);
    vi.advanceTimersByTime(1);
    expect(ws.closed).toBe(true);
    expect(FakeSocket.instances.length).toBe(2);
  });

  it("keeps a probed socket that answers", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    vi.setSystemTime(Date.now() + 6000);
    s.win.fire("pageshow");
    ws.deliver({ t: "pong", n: 1 });
    vi.advanceTimersByTime(3000);
    expect(ws.closed).toBe(false);
    expect(FakeSocket.instances.length).toBe(1);
  });

  it("doesn't probe a fresh socket on visibility", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    s.doc.fire("visibilitychange");
    expect(ws.sentOf("ping").length).toBe(0);
  });

  it("stop removes listeners and never reconnects", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    s.sock.stop();
    expect(ws.closed).toBe(true);
    expect(s.win.count("online")).toBe(0);
    expect(s.doc.count("visibilitychange")).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.instances.length).toBe(1);
    expect(s.sock.status).toBe("idle");
  });

  it("drop() kills the socket and reconnects", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    s.sock.drop();
    expect(ws.closed).toBe(true);
    vi.advanceTimersByTime(500);
    expect(FakeSocket.instances.length).toBe(2);
  });
});

describe("RoomSocket bye and rejects", () => {
  it("restarting reconnects quickly", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    ws.deliver({ t: "bye", reason: "restarting" });
    expect(ws.closed).toBe(true);
    vi.advanceTimersByTime(299);
    expect(FakeSocket.instances.length).toBe(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.instances.length).toBe(2);
  });

  it("superseded closes without retrying until resumed", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    ws.deliver({ t: "bye", reason: "superseded" });
    expect(s.sock.status).toBe("closed");
    expect(s.states.at(-1)).toEqual(["closed", "superseded"]);
    s.win.fire("online");
    s.doc.fire("visibilitychange");
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.instances.length).toBe(1);
    s.sock.resume();
    expect(FakeSocket.instances.length).toBe(2);
  });

  it("roomGone closes", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    ws.deliver({ t: "bye", reason: "roomGone" });
    expect(s.states.at(-1)).toEqual(["closed", "roomGone"]);
    expect(s.msgs.at(-1)).toEqual({ t: "bye", reason: "roomGone" });
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.instances.length).toBe(1);
  });

  it("revoked reconnects with whatever auth the store now gives", () => {
    const s = setup({
      onMessage: (m) => {
        if (m.t === "bye" && m.reason === "revoked")
          s.auth.value = { kind: "view" };
      },
    });
    const ws = connectAndWelcome(s);
    ws.deliver({ t: "bye", reason: "revoked" });
    vi.advanceTimersByTime(0);
    const next = FakeSocket.last();
    expect(next).not.toBe(ws);
    next.open();
    expect(next.sentOf("hello")[0]?.auth).toEqual({ kind: "view" });
  });

  it("bad_token retries; no_room closes", () => {
    const s = setup();
    s.sock.start();
    let ws = FakeSocket.last();
    ws.open();
    ws.deliver({ t: "reject", code: "bad_token", message: "" });
    expect(ws.closed).toBe(true);
    vi.advanceTimersByTime(500);
    ws = FakeSocket.last();
    expect(FakeSocket.instances.length).toBe(2);
    ws.open();
    ws.deliver({ t: "reject", code: "no_room", message: "" });
    expect(s.states.at(-1)).toEqual(["closed", "no_room"]);
    expect(s.msgs.map((m) => m.t)).toEqual(["reject", "reject"]);
  });
});

describe("RoomSocket version skew", () => {
  it("reloads on a different build, at most twice per window", () => {
    const s = setup();
    connectAndWelcome(s);
    expect(s.reload).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i++) {
      FakeSocket.last().deliver(welcome(1, "b2"));
    }
    expect(s.reload).toHaveBeenCalledTimes(2);
    expect(
      JSON.parse(s.reloadStorage.getItem(RELOAD_GUARD_KEY) ?? "[]"),
    ).toHaveLength(2);
    vi.setSystemTime(Date.now() + 5 * 60_000);
    FakeSocket.last().deliver(welcome(1, "b2"));
    expect(s.reload).toHaveBeenCalledTimes(3);
  });

  it("ignores dev builds", () => {
    const a = setup({ buildId: "dev" });
    connectAndWelcome(a);
    FakeSocket.last().deliver(welcome(1, "b2"));
    const b = setup();
    connectAndWelcome(b);
    FakeSocket.last().deliver(welcome(1, "dev"));
    expect(a.reload).not.toHaveBeenCalled();
    expect(b.reload).not.toHaveBeenCalled();
  });
});

describe("RoomSocket pacing", () => {
  const base = newGame(3, 7);

  it("spaces out game changes and keeps other messages in order", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    ws.deliver({ t: "room", room: room(2, step(base, 1)) });
    ws.deliver({ t: "room", room: room(3, step(base, 2)) });
    ws.deliver({ t: "ack", id: "a" });
    ws.deliver({ t: "room", room: room(4, step(base, 3)) });
    expect(s.msgs.map((m) => m.t)).toEqual(["welcome", "room"]);
    vi.advanceTimersByTime(60);
    expect(s.msgs.map((m) => m.t)).toEqual(["welcome", "room", "room", "ack"]);
    vi.advanceTimersByTime(60);
    expect(s.msgs.map((m) => (m.t === "room" ? m.room.rev : m.t))).toEqual([
      "welcome",
      2,
      3,
      "ack",
      4,
    ]);
  });

  it("delivers rooms without game changes immediately and reuses the game object", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    ws.deliver({ t: "room", room: room(2, base) });
    ws.deliver({ t: "room", room: room(3, base) });
    expect(s.msgs).toHaveLength(3);
    const [, a, b] = s.msgs;
    expect(
      a?.t === "room" && b?.t === "room" && a.room.game === b.room.game,
    ).toBe(true);
  });

  it("collapses a big backlog to the latest room", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    for (let i = 1; i <= MAX_BACKLOG + 5; i++)
      ws.deliver({ t: "room", room: room(1 + i, step(base, i)) });
    vi.advanceTimersByTime(1000);
    const revs = s.msgs.flatMap((m) => (m.t === "room" ? [m.room.rev] : []));
    expect(revs.length).toBeLessThan(MAX_BACKLOG);
    expect(revs.at(-1)).toBe(MAX_BACKLOG + 6);
  });

  it("welcome flushes queued rooms and applies at once", () => {
    const s = setup();
    const ws = connectAndWelcome(s);
    ws.deliver({ t: "room", room: room(2, step(base, 1)) });
    ws.deliver({ t: "room", room: room(3, step(base, 2)) });
    ws.deliver({ t: "ack", id: "a" });
    ws.deliver(welcome(9));
    expect(s.msgs.map((m) => (m.t === "room" ? m.room.rev : m.t))).toEqual([
      "welcome",
      2,
      "ack",
      "welcome",
    ]);
    vi.advanceTimersByTime(1000);
    expect(s.msgs).toHaveLength(4);
  });
});
