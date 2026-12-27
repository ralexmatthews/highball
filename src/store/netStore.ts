// Multiplayer client state: the room this device is in, its role, and the connection.
import { create } from "zustand";
import type { Action, PlayerColor, PlayerId } from "../engine/index.ts";
import {
  defaultTimers,
  RoomSocket,
  type CloseReason,
  type EventTargetLike,
  type SocketState,
  type Timers,
  type WebSocketCtor,
} from "../net/client.ts";
import { isRoomCode, normalizeDigits } from "../net/codes.ts";
import {
  WS_PATH,
  type Auth,
  type ByeReason,
  type ClientMsg,
  type CreateRoomRequest,
  type CreateRoomResponse,
  type DeclareAmount,
  type ErrorCode,
  type MapStyle,
  type Role,
  type RoomView,
  type ServerMsg,
} from "../net/protocol.ts";
import {
  navigate,
  parseRoute,
  sameRoute,
  type HistoryLike,
  type NetRoute,
} from "../net/route.ts";
import {
  createSessionStore,
  type SessionRole,
  type SessionStore,
} from "../net/session.ts";
import type { AutoRoute, BotSpeed } from "./automation.ts";
import { useGame } from "./gameStore.ts";

export type { NetRoute } from "../net/route.ts";

export type ConnectionState =
  // Not in a room.
  | "idle"
  // First connection attempt.
  | "connecting"
  | "open"
  // Lost the socket; retrying with backoff. The last room view stays on screen.
  | "reconnecting"
  // Gave up for a reason that retrying won't fix (see closedReason).
  | "closed";

// How long a sent action may stay unacknowledged before the controls unlock again.
export const ACTION_TIMEOUT_MS = 3_000;

export interface NetStore {
  route: NetRoute;
  connection: ConnectionState;
  // Why the connection is closed, e.g. superseded by another tab or the room is gone.
  closedReason: ByeReason | ErrorCode | null;
  role: Role | null;
  room: RoomView | null;
  // Client-clock time each seat was last seen disconnected (by seat index), for the
  // stand-in grace period. Absent when connected.
  awaySince: Record<number, number>;
  // An action sent and not yet acknowledged; seat controls are disabled meanwhile.
  pendingActionId: string | null;
  // Most recent rejection, shown as a toast.
  lastError: { code: ErrorCode; message: string } | null;
  // Seat rejoin codes, once this device asks to see them.
  revealedCodes: { index: number; rejoinCode: string }[] | null;
  // The room this device was last in, so the menu can offer to rejoin it.
  lastRoom: { code: string; kind: "seat" | "tv" } | null;
  // This device's own map style for the room; null follows the host's.
  mapStyleOverride: MapStyle | null;

  // Navigation and connection.
  hostRoom: (req?: CreateRoomRequest) => Promise<void>;
  openRoom: (route: NetRoute) => void;
  leaveRoom: () => void;
  // Reconnect after a closed state, e.g. to take a superseded seat back.
  resume: () => void;
  // Drops lastRoom if the server no longer has it.
  refreshLastRoom: () => Promise<void>;
  forgetLastRoom: () => void;

  // Lobby (players).
  join: (name: string, color: PlayerColor) => void;
  editSeat: (patch: { name?: string; color?: PlayerColor }) => void;
  leaveSeat: () => void;
  // Recovery from another device.
  reclaimSeat: (rejoinCode: string) => void;
  reclaimHost: (rejoinCode: string) => void;

  // Lobby (host).
  configure: (patch: {
    declareAmount?: DeclareAmount;
    speed?: BotSpeed;
    mapStyle?: MapStyle;
  }) => void;
  addBot: () => void;
  removeSeat: (seatIndex: number) => void;
  start: () => void;
  revealCodes: () => void;

  // Play.
  sendAction: (action: Action) => void;
  setPrefs: (patch: {
    autoRoute?: AutoRoute;
    dropOutOfAuction?: boolean;
  }) => void;
  setStandIn: (seatIndex: number, on: boolean) => void;
  setMapStyleOverride: (style: MapStyle | null) => void;
  clearError: () => void;
}

// Engine player id for this device's seat, once the game has started.
export function mySeatPlayerId(room: RoomView | null): PlayerId | null {
  if (!room?.you) return null;
  return room.seats[room.you.seatIndex]?.playerId ?? null;
}

// Everything the store touches outside itself, swappable in tests.
export interface NetDeps {
  WebSocketImpl?: WebSocketCtor;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  storage: () => Storage | null;
  sessionStorage: () => Storage | null;
  history: HistoryLike | null;
  pathname: () => string;
  wsUrl: () => string;
  win: EventTargetLike | null;
  doc: (EventTargetLike & { visibilityState?: string }) | null;
  timers: Timers;
  now: () => number;
  random: () => number;
  reload?: () => void;
  buildId?: string;
  paceMs?: number;
}

function safe<T>(get: () => T): T | null {
  try {
    return get();
  } catch {
    return null;
  }
}

function defaultDeps(): NetDeps {
  const hasWindow = typeof window !== "undefined";
  return {
    fetch: (url, init) => globalThis.fetch(url, init),
    storage: () =>
      safe(() => (typeof localStorage === "undefined" ? null : localStorage)),
    sessionStorage: () =>
      safe(() =>
        typeof sessionStorage === "undefined" ? null : sessionStorage,
      ),
    history: hasWindow ? window.history : null,
    pathname: () => (typeof location === "undefined" ? "/" : location.pathname),
    wsUrl: () => {
      if (typeof location === "undefined") return `ws://localhost${WS_PATH}`;
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      return `${proto}//${location.host}${WS_PATH}`;
    },
    win: hasWindow ? window : null,
    doc: typeof document === "undefined" ? null : document,
    timers: defaultTimers,
    now: Date.now,
    random: Math.random,
  };
}

let deps: NetDeps = defaultDeps();
let sessions: SessionStore = createSessionStore({
  storage: () => deps.storage(),
  now: () => deps.now(),
});
let socket: RoomSocket | null = null;
// Cleared only by its own ack/reject or the timeout: other players' changes also bump rev.
let pending: { id: string; action: Action; sent: boolean } | null = null;
let pendingTimer: unknown = null;
// An auto-route choice the server hasn't echoed yet, so older room updates don't undo it.
let wantedAutoRoute: { mode: AutoRoute; until: number } | null = null;
// Tokens by room code, in case storage is blocked or full.
const creds: Record<string, Partial<Record<SessionRole, string>>> = {};

// Tests swap in fakes; returns a restore function.
export function configureNet(patch: Partial<NetDeps>): () => void {
  const prev = deps;
  deps = { ...deps, ...patch };
  sessions = createSessionStore({
    storage: () => deps.storage(),
    now: () => deps.now(),
  });
  return () => {
    deps = prev;
    sessions = createSessionStore({
      storage: () => deps.storage(),
      now: () => deps.now(),
    });
  };
}

function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `${deps.now().toString(36)}-${Math.floor(deps.random() * 2 ** 48).toString(36)}`;
}

function roleFor(route: NetRoute): SessionRole | null {
  return route.kind === "tv" ? "host" : route.kind === "seat" ? "seat" : null;
}

function currentAuth(): Auth {
  const { route } = useNet.getState();
  const role = roleFor(route);
  if (!role || route.kind === "local") return { kind: "view" };
  const token =
    creds[route.code]?.[role] ?? sessions.get(route.code, role)?.token;
  return token ? { kind: role, token } : { kind: "view" };
}

function dropCreds(role: SessionRole | null) {
  const { route } = useNet.getState();
  if (!role || route.kind === "local") return;
  delete creds[route.code]?.[role];
  sessions.clear(route.code, role);
}

function saveCreds(
  code: string,
  role: SessionRole,
  token: string,
  seatIndex?: number,
) {
  creds[code] = { ...creds[code], [role]: token };
  sessions.set(code, {
    role,
    token,
    ...(seatIndex === undefined ? {} : { seatIndex }),
  });
}

const MAP_STYLE_KEY = "highball.mapStyle.v1";

function loadMapStyleOverride(code: string): MapStyle | null {
  try {
    const raw = deps.storage()?.getItem(MAP_STYLE_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (typeof v !== "object" || v === null) return null;
    const s = (v as Record<string, unknown>)[code];
    return s === "classic" || s === "realistic" ? s : null;
  } catch {
    return null;
  }
}

// Only the current room is kept.
function saveMapStyleOverride(code: string, style: MapStyle | null) {
  try {
    const st = deps.storage();
    if (!st) return;
    if (style === null) st.removeItem(MAP_STYLE_KEY);
    else st.setItem(MAP_STYLE_KEY, JSON.stringify({ [code]: style }));
  } catch {
    // Storage blocked or full: it still applies until reload.
  }
}

function forgetRoom(code: string) {
  delete creds[code];
  sessions.clear(code);
  if (sessions.lastRoom()?.code === code) sessions.setLastRoom(null);
  if (useNet.getState().lastRoom?.code === code)
    useNet.setState({ lastRoom: null });
}

function clearPending() {
  if (pendingTimer !== null) deps.timers.clearTimeout(pendingTimer);
  pendingTimer = null;
  pending = null;
  if (useNet.getState().pendingActionId !== null)
    useNet.setState({ pendingActionId: null });
}

function transmitPending() {
  if (!pending || !socket) return;
  const ok = socket.send({
    t: "action",
    id: pending.id,
    action: pending.action,
  });
  if (!ok) return;
  pending.sent = true;
  if (pendingTimer !== null) deps.timers.clearTimeout(pendingTimer);
  const id = pending.id;
  pendingTimer = deps.timers.setTimeout(() => {
    pendingTimer = null;
    if (pending?.id === id) clearPending();
  }, ACTION_TIMEOUT_MS);
}

function send(msg: ClientMsg) {
  if (socket?.send(msg)) return;
  useNet.setState({
    lastError: {
      code: "unavailable",
      message: "Not connected. Try again in a moment.",
    },
  });
}

function nextAway(
  prev: Record<number, number>,
  room: RoomView,
): Record<number, number> {
  const out: Record<number, number> = {};
  for (const seat of room.seats) {
    if (seat.kind !== "human" || seat.connected) continue;
    out[seat.index] = prev[seat.index] ?? deps.now();
  }
  return out;
}

// Pushes the room's game and this seat's prefs into the game store.
function syncGame(room: RoomView | null, prev: RoomView | null) {
  const g = useGame.getState();
  const pid = mySeatPlayerId(room);
  const game = room?.game ?? null;
  if (
    g.mode !== "online" ||
    game !== (prev?.game ?? null) ||
    pid !== g.localPlayerId
  )
    g.receiveGame(game, pid);
  const prefs = room?.you?.prefs ?? null;
  const want = wantedAutoRoute;
  if (
    want &&
    prefs &&
    prefs.autoRoute !== want.mode &&
    deps.now() < want.until
  ) {
    useGame.getState().receivePrefs({ ...prefs, autoRoute: want.mode });
    return;
  }
  wantedAutoRoute = null;
  useGame.getState().receivePrefs(prefs);
}

function applyRoom(room: RoomView, role?: Role) {
  const st = useNet.getState();
  const prev = st.room;
  const patch: Partial<NetStore> = {
    room,
    awaySince: nextAway(st.awaySince, room),
  };
  if (role !== undefined) {
    patch.role = role;
    if (role !== st.role) patch.revealedCodes = null;
  }
  useNet.setState(patch);
  syncGame(room, prev);
}

function onMessage(msg: ServerMsg) {
  const st = useNet.getState();
  switch (msg.t) {
    case "welcome":
      applyRoom(msg.room, msg.role);
      // Same id, so the server drops it if the first copy got through.
      if (pending) transmitPending();
      return;
    case "room": {
      const cur = st.room;
      if (cur && (msg.room.code !== cur.code || msg.room.rev < cur.rev)) return;
      applyRoom(msg.room);
      return;
    }
    case "credentials": {
      const route = st.route;
      if (route.kind === "local") return;
      saveCreds(route.code, msg.role, msg.token, msg.seatIndex ?? undefined);
      // Keep the URL in step with the role so a reload reconnects with the right token.
      const want: NetRoute =
        msg.role === "host"
          ? { kind: "tv", code: route.code }
          : { kind: "seat", code: route.code };
      if (!sameRoute(want, route)) {
        useNet.setState({ route: want });
        navigate(want, {
          history: deps.history,
          pathname: deps.pathname(),
          replace: true,
        });
        sessions.setLastRoom(want);
        useNet.setState({ lastRoom: { code: want.code, kind: want.kind } });
      }
      return;
    }
    case "presence": {
      const room = st.room;
      if (!room) return;
      const seats = room.seats.map((s) => {
        const c = msg.seats[s.index];
        return c === undefined || c === s.connected
          ? s
          : { ...s, connected: c };
      });
      const next = { ...room, seats, hostConnected: msg.hostConnected };
      useNet.setState({ room: next, awaySince: nextAway(st.awaySince, next) });
      return;
    }
    case "ack":
      if (pending?.id === msg.id) clearPending();
      return;
    case "reject":
      if (msg.id !== undefined) {
        if (pending?.id !== msg.id) return;
        clearPending();
        useNet.setState({
          lastError: { code: msg.code, message: msg.message },
        });
        return;
      }
      switch (msg.code) {
        case "bad_token":
          dropCreds(roleFor(st.route));
          return;
        case "no_room":
          if (st.route.kind !== "local") forgetRoom(st.route.code);
          return;
        case "proto_mismatch":
          return;
        default:
          useNet.setState({
            lastError: { code: msg.code, message: msg.message },
          });
      }
      return;
    case "codes":
      useNet.setState({ revealedCodes: msg.seats });
      return;
    case "bye":
      if (msg.reason === "revoked") {
        dropCreds(
          st.role === "host"
            ? "host"
            : st.role === "seat"
              ? "seat"
              : roleFor(st.route),
        );
        clearPending();
      } else if (msg.reason === "roomGone" && st.route.kind !== "local") {
        forgetRoom(st.route.code);
        clearPending();
      }
      return;
    case "pong":
      return;
  }
}

function onState(state: SocketState, reason: CloseReason | null) {
  useNet.setState({
    connection: state,
    closedReason: state === "closed" ? reason : null,
  });
}

function disconnect() {
  const s = socket;
  socket = null;
  s?.stop();
  clearPending();
}

function connect(route: Extract<NetRoute, { code: string }>) {
  const s: RoomSocket = new RoomSocket({
    url: deps.wsUrl(),
    code: route.code,
    getAuth: currentAuth,
    onMessage,
    onState: (state, reason) => {
      if (socket === s) onState(state, reason);
    },
    WebSocketImpl: deps.WebSocketImpl,
    timers: deps.timers,
    now: () => deps.now(),
    random: () => deps.random(),
    win: deps.win,
    doc: deps.doc,
    buildId: deps.buildId,
    reload: deps.reload,
    reloadStorage: () => deps.sessionStorage(),
    paceMs: deps.paceMs,
  });
  socket = s;
  s.start();
}

const idle = {
  connection: "idle" as const,
  closedReason: null,
  role: null,
  room: null,
  awaySince: {},
  pendingActionId: null,
  lastError: null,
  revealedCodes: null,
  mapStyleOverride: null,
};

export const useNet = create<NetStore>((set, get) => ({
  route: { kind: "local" },
  ...idle,
  lastRoom: (() => {
    const lr = sessions.lastRoom();
    return lr ? { code: lr.code, kind: lr.kind } : null;
  })(),

  async hostRoom(req = {}) {
    set({ lastError: null });
    let body: CreateRoomResponse;
    try {
      const res = await deps.fetch("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(req),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      body = (await res.json()) as CreateRoomResponse;
      if (
        !isRoomCode(body.code) ||
        (body.hostToken !== null && typeof body.hostToken !== "string")
      )
        throw new Error("bad response");
    } catch {
      set({
        lastError: {
          code: "unavailable",
          message:
            "Couldn't create a room. Check your connection and try again.",
        },
      });
      return;
    }
    // Without a TV this device takes a seat like everyone else.
    if (body.hostToken === null) {
      get().openRoom({ kind: "seat", code: body.code });
      return;
    }
    saveCreds(body.code, "host", body.hostToken);
    get().openRoom({ kind: "tv", code: body.code });
  },

  openRoom(route) {
    const cur = get();
    if (route.kind === "local") {
      disconnect();
      set({ route, ...idle });
      useGame.getState().leaveOnline();
      return;
    }
    navigate(route, { history: deps.history, pathname: deps.pathname() });
    if (sameRoute(route, cur.route) && socket && cur.connection !== "closed")
      return;
    disconnect();
    // Retrying the same room keeps the last view on screen until the new welcome.
    const keep = sameRoute(route, cur.route) && cur.room?.code === route.code;
    set({
      route,
      ...idle,
      connection: "connecting",
      ...(keep
        ? { room: cur.room, role: cur.role, awaySince: cur.awaySince }
        : {}),
      lastRoom: { code: route.code, kind: route.kind },
      mapStyleOverride: loadMapStyleOverride(route.code),
    });
    sessions.setLastRoom(route);
    if (!keep) useGame.getState().receiveGame(null, null);
    connect(route);
  },

  leaveRoom() {
    disconnect();
    set({ route: { kind: "local" }, ...idle });
    navigate(
      { kind: "local" },
      { history: deps.history, pathname: deps.pathname() },
    );
    useGame.getState().leaveOnline();
  },

  resume() {
    const { route, connection } = get();
    if (route.kind === "local") return;
    if (socket && connection === "closed") {
      set({ closedReason: null });
      socket.resume();
    } else if (!socket) get().openRoom(route);
  },

  async refreshLastRoom() {
    const lr = get().lastRoom;
    if (!lr) return;
    try {
      const res = await deps.fetch(`/api/rooms/${lr.code}`);
      if (res.status === 404) forgetRoom(lr.code);
    } catch {
      // Offline: keep offering it.
    }
  },

  forgetLastRoom() {
    sessions.setLastRoom(null);
    set({ lastRoom: null });
  },

  join(name, color) {
    send({ t: "join", name, color });
  },
  editSeat(patch) {
    send({ t: "editSeat", ...patch });
  },
  leaveSeat() {
    send({ t: "leaveSeat" });
  },
  reclaimSeat(rejoinCode) {
    send({ t: "reclaimSeat", rejoinCode: normalizeDigits(rejoinCode) });
  },
  reclaimHost(rejoinCode) {
    send({ t: "reclaimHost", rejoinCode: normalizeDigits(rejoinCode) });
  },
  configure(patch) {
    send({ t: "configure", ...patch });
  },
  addBot() {
    send({ t: "addBot" });
  },
  removeSeat(seatIndex) {
    send({ t: "removeSeat", seatIndex });
  },
  start() {
    send({ t: "start" });
  },
  revealCodes() {
    send({ t: "revealCodes" });
  },

  sendAction(action) {
    if (pending || !socket) return;
    const id = newId();
    pending = { id, action, sent: false };
    set({ pendingActionId: id });
    // While disconnected the action waits and goes out on the next welcome.
    transmitPending();
  },
  setPrefs(patch) {
    send({ t: "prefs", ...patch });
    if (patch.autoRoute !== undefined)
      wantedAutoRoute = {
        mode: patch.autoRoute,
        until: deps.now() + ACTION_TIMEOUT_MS,
      };
  },
  setStandIn(seatIndex, on) {
    send({ t: "standIn", seatIndex, on });
  },
  setMapStyleOverride(style) {
    const { route } = get();
    if (route.kind === "local") return;
    saveMapStyleOverride(route.code, style);
    set({ mapStyleOverride: style });
  },
  clearError() {
    set({ lastError: null });
  },
}));

let initialized: (() => void) | null = null;

// Call once at startup: connects to the room in the URL and follows back/forward navigation.
export function initNet(): () => void {
  if (initialized) return initialized;
  const route = parseRoute(deps.pathname());
  if (route.kind !== "local") useNet.getState().openRoom(route);
  else void useNet.getState().refreshLastRoom();
  const onPop = () => {
    const next = parseRoute(deps.pathname());
    if (!sameRoute(next, useNet.getState().route))
      useNet.getState().openRoom(next);
  };
  deps.win?.addEventListener("popstate", onPop);
  if (import.meta.env.DEV && typeof window !== "undefined") {
    // Fault injection for browser tests.
    // oxlint-disable-next-line no-underscore-dangle
    (window as unknown as { __net?: unknown }).__net = {
      drop: () => socket?.drop(),
      state: () => {
        const s = useNet.getState();
        return {
          connection: s.connection,
          closedReason: s.closedReason,
          role: s.role,
          code: s.room?.code ?? null,
          rev: s.room?.rev ?? null,
          pendingActionId: s.pendingActionId,
        };
      },
    };
  }
  initialized = () => {
    deps.win?.removeEventListener("popstate", onPop);
    initialized = null;
  };
  return initialized;
}
