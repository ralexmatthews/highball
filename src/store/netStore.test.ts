import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import type { Action, GameState } from "../engine/index.ts";
import { newGame } from "../engine/testUtils.ts";
import { FakeEvents, FakeSocket, MemoryStorage } from "../net/fakeSocket.ts";
import {
  PROTOCOL_VERSION,
  type Role,
  type RoomView,
  type SeatView,
  type ServerMsg,
} from "../net/protocol.ts";
import { createSessionStore, SESSION_KEY } from "../net/session.ts";
import { nextAutoAction, soloSeat } from "./automation.ts";
import { useGame } from "./gameStore.ts";
import {
  ACTION_TIMEOUT_MS,
  configureNet,
  initNet,
  useNet,
} from "./netStore.ts";

const SAVE_KEY = "highball.save.v1";

function seat(
  index: number,
  connected = true,
  kind: SeatView["kind"] = "human",
): SeatView {
  return {
    index,
    playerId: `p${index}`,
    name: `P${index}`,
    color: "red",
    kind,
    connected,
    standIn: false,
  };
}

function room(
  rev: number,
  game: GameState | null,
  opts: Partial<RoomView> = {},
): RoomView {
  return {
    code: "ABCD",
    rev,
    status: game ? "playing" : "lobby",
    config: { declareAmount: 200_000, speed: "normal", mapStyle: "classic" },
    seats: [seat(0), seat(1), seat(2, true, "bot")],
    game,
    tv: true,
    hostConnected: true,
    hostRejoinCode: "123456",
    you: {
      seatIndex: 1,
      rejoinCode: "1234",
      prefs: { autoRoute: false, auctionDropout: null },
    },
    ...opts,
  };
}

function welcome(r: RoomView, role: Role = "seat"): ServerMsg {
  return {
    t: "welcome",
    proto: PROTOCOL_VERSION,
    buildId: "b1",
    role,
    room: r,
  };
}

const ROLL: Action = { type: "rollMove", player: "p1" };

let storage: MemoryStorage;
let path: string;
let win: FakeEvents;
let restore: () => void;
let fetchMock: Mock<typeof fetch>;

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.reset();
  storage = new MemoryStorage();
  vi.stubGlobal("localStorage", storage);
  path = "/";
  win = new FakeEvents();
  fetchMock = vi.fn<typeof fetch>();
  restore = configureNet({
    WebSocketImpl: FakeSocket,
    storage: () => storage,
    sessionStorage: () => new MemoryStorage(),
    history: {
      pushState: (_d, _t, url) => {
        path = String(url);
      },
      replaceState: (_d, _t, url) => {
        path = String(url);
      },
    },
    pathname: () => path,
    wsUrl: () => "ws://test/ws",
    win,
    doc: new FakeEvents(),
    fetch: fetchMock,
    buildId: "b1",
    reload: () => {},
    random: () => 0.5,
  });
});

afterEach(() => {
  useNet.getState().leaveRoom();
  restore();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function sessions() {
  return createSessionStore({ storage: () => storage });
}

function openSeat(token?: string): FakeSocket {
  if (token) sessions().set("ABCD", { role: "seat", token, seatIndex: 1 });
  useNet.getState().openRoom({ kind: "seat", code: "ABCD" });
  const ws = FakeSocket.last();
  ws.open();
  return ws;
}

describe("netStore connection", () => {
  it("opens a seat route with the stored token", () => {
    const ws = openSeat("tok");
    expect(path).toBe("/r/ABCD");
    expect(ws.sentOf("hello")[0]?.auth).toEqual({ kind: "seat", token: "tok" });
    expect(useNet.getState().connection).toBe("connecting");
    expect(useNet.getState().lastRoom).toEqual({ code: "ABCD", kind: "seat" });
    expect(useGame.getState().mode).toBe("online");
    ws.deliver(welcome(room(1, null)));
    expect(useNet.getState().connection).toBe("open");
    expect(useNet.getState().role).toBe("seat");
  });

  it("connects as a viewer without a token", () => {
    const ws = openSeat();
    expect(ws.sentOf("hello")[0]?.auth).toEqual({ kind: "view" });
  });

  it("stores credentials and reconnects with them", () => {
    const ws = openSeat();
    ws.deliver(welcome(room(1, null, { you: null }), "view"));
    useNet.getState().join("Mom", "blue");
    expect(ws.sentOf("join")).toEqual([
      { t: "join", name: "Mom", color: "blue" },
    ]);
    ws.deliver({ t: "credentials", role: "seat", token: "new", seatIndex: 1 });
    expect(sessions().get("ABCD", "seat")).toMatchObject({
      token: "new",
      seatIndex: 1,
    });
    ws.fail();
    vi.advanceTimersByTime(500);
    const next = FakeSocket.last();
    next.open();
    expect(next.sentOf("hello")[0]?.auth).toEqual({
      kind: "seat",
      token: "new",
    });
  });

  it("drops a bad token and retries as a viewer", () => {
    const ws = openSeat("stale");
    ws.deliver({ t: "reject", code: "bad_token", message: "" });
    expect(sessions().get("ABCD", "seat")).toBeNull();
    vi.advanceTimersByTime(500);
    const next = FakeSocket.last();
    next.open();
    expect(next.sentOf("hello")[0]?.auth).toEqual({ kind: "view" });
  });

  it("becomes a viewer when revoked", () => {
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, null)));
    ws.deliver({ t: "bye", reason: "revoked" });
    expect(sessions().get("ABCD", "seat")).toBeNull();
    vi.advanceTimersByTime(0);
    const next = FakeSocket.last();
    next.open();
    expect(next.sentOf("hello")[0]?.auth).toEqual({ kind: "view" });
  });

  it("shows superseded and resumes on request", () => {
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, null)));
    ws.deliver({ t: "bye", reason: "superseded" });
    expect(useNet.getState().connection).toBe("closed");
    expect(useNet.getState().closedReason).toBe("superseded");
    expect(useNet.getState().room).not.toBeNull();
    useNet.getState().resume();
    expect(FakeSocket.instances).toHaveLength(2);
    expect(useNet.getState().closedReason).toBeNull();
  });

  it("forgets a room that's gone", () => {
    const ws = openSeat("tok");
    ws.deliver({ t: "reject", code: "no_room", message: "" });
    expect(useNet.getState().connection).toBe("closed");
    expect(useNet.getState().closedReason).toBe("no_room");
    expect(useNet.getState().lastRoom).toBeNull();
    expect(sessions().get("ABCD", "seat")).toBeNull();
  });

  it("tracks away seats from presence", () => {
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, null)));
    ws.deliver({
      t: "presence",
      seats: [false, true, true],
      hostConnected: false,
    });
    const t0 = useNet.getState().awaySince[0];
    expect(t0).toBeTypeOf("number");
    expect(Object.keys(useNet.getState().awaySince)).toEqual(["0"]);
    expect(useNet.getState().room?.seats[0]?.connected).toBe(false);
    expect(useNet.getState().room?.hostConnected).toBe(false);
    vi.advanceTimersByTime(3000);
    ws.deliver({
      t: "presence",
      seats: [false, true, false],
      hostConnected: true,
    });
    // Bots don't count; seat 0 keeps its original time.
    expect(useNet.getState().awaySince).toEqual({ 0: t0 });
    ws.deliver({
      t: "presence",
      seats: [true, true, true],
      hostConnected: true,
    });
    expect(useNet.getState().awaySince).toEqual({});
  });

  it("hosts a room", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "WXYZ",
          hostToken: "host-tok",
          hostRejoinCode: "654321",
        }),
      ),
    );
    await useNet.getState().hostRoom({ declareAmount: 200_000 });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/rooms",
      expect.objectContaining({ method: "POST" }),
    );
    expect(path).toBe("/tv/WXYZ");
    expect(sessions().get("WXYZ", "host")?.token).toBe("host-tok");
    const ws = FakeSocket.last();
    ws.open();
    expect(ws.sentOf("hello")[0]).toMatchObject({
      code: "WXYZ",
      auth: { kind: "host", token: "host-tok" },
    });
  });

  it("takes a seat itself in a room without a TV", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "WXYZ",
          hostToken: null,
          hostRejoinCode: null,
        }),
      ),
    );
    await useNet.getState().hostRoom({ tv: false });
    expect(JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body))).toEqual({
      tv: false,
    });
    expect(path).toBe("/r/WXYZ");
    expect(sessions().get("WXYZ", "host")).toBeNull();
    const ws = FakeSocket.last();
    ws.open();
    expect(ws.sentOf("hello")[0]?.auth).toEqual({ kind: "view" });
  });

  it("reports a failed host request", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    await useNet.getState().hostRoom();
    expect(useNet.getState().lastError?.code).toBe("unavailable");
    expect(FakeSocket.instances).toHaveLength(0);
  });

  it("leaves to the menu but keeps the session", () => {
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, newGame(3, 1))));
    useNet.getState().leaveRoom();
    expect(path).toBe("/");
    expect(ws.closed).toBe(true);
    expect(useNet.getState().connection).toBe("idle");
    expect(useNet.getState().lastRoom).toEqual({ code: "ABCD", kind: "seat" });
    expect(sessions().get("ABCD", "seat")?.token).toBe("tok");
    expect(useGame.getState().mode).toBe("local");
    expect(useGame.getState().game).toBeNull();
    expect(useGame.getState().screen).toBe("menu");
  });

  it("follows the URL on init and on back/forward", () => {
    path = "/tv/abcd";
    const stop = initNet();
    expect(useNet.getState().route).toEqual({ kind: "tv", code: "ABCD" });
    expect(FakeSocket.instances).toHaveLength(1);
    path = "/";
    win.fire("popstate");
    expect(useNet.getState().route).toEqual({ kind: "local" });
    expect(FakeSocket.instances[0]?.closed).toBe(true);
    stop();
  });
});

describe("netStore map style", () => {
  it("follows the room until this device picks its own, remembered per room", () => {
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, null)));
    expect(useNet.getState().mapStyleOverride).toBeNull();
    useNet.getState().setMapStyleOverride("realistic");
    expect(useNet.getState().mapStyleOverride).toBe("realistic");
    useNet.getState().leaveRoom();
    expect(useNet.getState().mapStyleOverride).toBeNull();
    openSeat("tok");
    expect(useNet.getState().mapStyleOverride).toBe("realistic");
    useNet.getState().setMapStyleOverride(null);
    useNet.getState().leaveRoom();
    openSeat("tok");
    expect(useNet.getState().mapStyleOverride).toBeNull();
  });
});

describe("netStore actions", () => {
  it("sends actions instead of applying them, until acked", () => {
    const game = newGame(3, 1);
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, game)));
    useGame.getState().dispatch(ROLL);
    expect(useGame.getState().game).toBe(useNet.getState().room?.game);
    const sent = ws.sentOf("action");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.action).toEqual(ROLL);
    const id = useNet.getState().pendingActionId;
    expect(id).toBe(sent[0]?.id);
    // A second tap while pending is ignored.
    useGame.getState().dispatch(ROLL);
    expect(ws.sentOf("action")).toHaveLength(1);
    ws.deliver({ t: "ack", id: id ?? "" });
    expect(useNet.getState().pendingActionId).toBeNull();
  });

  it("resends a pending action with the same id after reconnecting", () => {
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, newGame(3, 1))));
    useNet.getState().sendAction(ROLL);
    const id = useNet.getState().pendingActionId;
    ws.fail();
    vi.advanceTimersByTime(500);
    const next = FakeSocket.last();
    next.open();
    expect(next.sentOf("action")).toHaveLength(0);
    next.deliver(welcome(room(1, newGame(3, 1))));
    expect(next.sentOf("action")).toEqual([{ t: "action", id, action: ROLL }]);
  });

  it("holds an action made while disconnected and sends it on welcome", () => {
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, newGame(3, 1))));
    ws.fail();
    useNet.getState().sendAction(ROLL);
    expect(useNet.getState().pendingActionId).not.toBeNull();
    vi.advanceTimersByTime(ACTION_TIMEOUT_MS + 500);
    const next = FakeSocket.last();
    next.open();
    next.deliver(welcome(room(1, newGame(3, 1))));
    expect(next.sentOf("action")).toHaveLength(1);
  });

  it("clears pending on timeout, on reject and on its ack", () => {
    const game = newGame(3, 1);
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, game)));

    useNet.getState().sendAction(ROLL);
    vi.advanceTimersByTime(ACTION_TIMEOUT_MS);
    expect(useNet.getState().pendingActionId).toBeNull();

    useNet.getState().sendAction(ROLL);
    const id = useNet.getState().pendingActionId ?? "";
    ws.deliver({
      t: "reject",
      id: "someone-else",
      code: "illegal",
      message: "nope",
    });
    expect(useNet.getState().lastError).toBeNull();
    ws.deliver({ t: "reject", id, code: "illegal", message: "Not your turn" });
    expect(useNet.getState().pendingActionId).toBeNull();
    expect(useNet.getState().lastError).toEqual({
      code: "illegal",
      message: "Not your turn",
    });
    // A late reject for an action no longer pending is ignored.
    useNet.getState().clearError();
    ws.deliver({ t: "reject", id, code: "illegal", message: "again" });
    expect(useNet.getState().lastError).toBeNull();

    // Someone else's change doesn't unlock the controls; only this action's ack does.
    useNet.getState().sendAction(ROLL);
    const mine = useNet.getState().pendingActionId ?? "";
    ws.deliver({ t: "room", room: room(2, game) });
    expect(useNet.getState().pendingActionId).toBe(mine);
    ws.deliver({ t: "ack", id: mine });
    expect(useNet.getState().pendingActionId).toBeNull();
  });

  it("shows lobby rejects", () => {
    const ws = openSeat();
    ws.deliver(welcome(room(1, null, { you: null }), "view"));
    ws.deliver({ t: "reject", code: "color_taken", message: "Taken" });
    expect(useNet.getState().lastError?.code).toBe("color_taken");
  });

  it("reveals codes to the host", () => {
    sessions().set("ABCD", { role: "host", token: "h" });
    useNet.getState().openRoom({ kind: "tv", code: "ABCD" });
    const ws = FakeSocket.last();
    ws.open();
    ws.deliver(welcome(room(1, null, { you: null }), "host"));
    useNet.getState().revealCodes();
    expect(ws.sentOf("revealCodes")).toHaveLength(1);
    ws.deliver({ t: "codes", seats: [{ index: 0, rejoinCode: "1111" }] });
    expect(useNet.getState().revealedCodes).toEqual([
      { index: 0, rejoinCode: "1111" },
    ]);
  });
});

describe("gameStore online mode", () => {
  it("receives the game without saving it", () => {
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, null)));
    expect(useGame.getState().screen).toBe("menu");
    ws.deliver({ t: "room", room: room(2, newGame(3, 1)) });
    const g = useGame.getState();
    expect(g.screen).toBe("game");
    expect(g.localPlayerId).toBe("p1");
    expect(g.game?.players).toHaveLength(3);
    vi.advanceTimersByTime(10_000);
    expect(storage.writes).not.toContain(SAVE_KEY);
    expect(storage.getItem(SESSION_KEY)).not.toBeNull();
  });

  it("gives a spectator no local player", () => {
    useNet.getState().openRoom({ kind: "tv", code: "ABCD" });
    const ws = FakeSocket.last();
    ws.open();
    ws.deliver(welcome(room(1, newGame(3, 1), { you: null }), "view"));
    expect(useGame.getState().localPlayerId).toBeNull();
    expect(useGame.getState().screen).toBe("game");
  });

  it("never runs bots locally", () => {
    const ws = openSeat("tok");
    const bots = newGame(3, 1);
    const g0 = {
      ...bots,
      players: bots.players.map((p) => ({ ...p, isBot: true })),
    };
    // Locally this game would be played by bots straight away.
    expect(
      nextAutoAction(g0, { speed: "fast", seat: soloSeat(false) }),
    ).not.toBeNull();
    ws.deliver(welcome(room(1, g0)));
    const game = useGame.getState().game;
    vi.advanceTimersByTime(30_000);
    expect(useGame.getState().game).toBe(game);
    expect(FakeSocket.last().sentOf("action")).toHaveLength(0);
  });

  it("sends prefs and mirrors the server's", () => {
    const game = newGame(3, 1);
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, game)));
    useGame.getState().setAutoRoute("own");
    expect(ws.sentOf("prefs")).toEqual([{ t: "prefs", autoRoute: "own" }]);
    ws.deliver({
      t: "room",
      room: room(2, game, {
        you: {
          seatIndex: 1,
          rejoinCode: "1234",
          prefs: { autoRoute: "own", auctionDropout: null },
        },
      }),
    });
    expect(useGame.getState().autoRoute).toBe("own");
    ws.deliver({ t: "room", room: room(3, game) });
    expect(useGame.getState().autoRoute).toBe(false);
    useGame.getState().dropOutOfAuction();
    expect(ws.sentOf("prefs").at(-1)).toEqual({
      t: "prefs",
      dropOutOfAuction: true,
    });
  });

  it("quitToMenu leaves the room", () => {
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, newGame(3, 1))));
    useGame.getState().quitToMenu();
    expect(useNet.getState().route).toEqual({ kind: "local" });
    expect(useGame.getState().mode).toBe("local");
    expect(path).toBe("/");
  });

  it("a new local game switches back to local mode and saves", () => {
    const ws = openSeat("tok");
    ws.deliver(welcome(room(1, newGame(3, 1))));
    useNet.getState().leaveRoom();
    useGame.getState().newGame({
      name: "Me",
      color: "red",
      opponents: 2,
      declareAmount: 200_000,
      seed: 3,
    });
    expect(useGame.getState().mode).toBe("local");
    expect(useGame.getState().localPlayerId).toBe("p0");
    expect(storage.getItem(SAVE_KEY)).not.toBeNull();
    const before = useGame.getState().game;
    const actor = before?.players[before.current]?.id ?? "p0";
    useGame.getState().dispatch({ type: "rollHomeRegion", player: actor });
    expect(useGame.getState().game).not.toBe(before);
    expect(FakeSocket.instances.every((s) => s.closed)).toBe(true);
    useGame.getState().quitToMenu();
  });
});
