// One resilient WebSocket to a room: reconnects with backoff, detects dead sockets that browsers
// never report (backgrounded phones, sleeping laptops), and paces game updates so moves animate.
import type { GameState } from "../engine/index.ts";
import {
  CLIENT_SILENCE_MS,
  PROTOCOL_VERSION,
  type Auth,
  type ByeReason,
  type ClientMsg,
  type ErrorCode,
  type RoomView,
  type ServerMsg,
} from "./protocol.ts";

export const BACKOFF_BASE_MS = 500;
export const BACKOFF_MAX_MS = 10_000;
export const PING_INTERVAL_MS = 10_000;
export const CONNECT_TIMEOUT_MS = 10_000;
// On return to the foreground, a socket this quiet gets probed.
export const STALE_AFTER_MS = 5_000;
export const PROBE_TIMEOUT_MS = 2_000;
export const RESTART_DELAY_MS = 300;
export const PACE_MS = 60;
export const MAX_BACKLOG = 20;
const TICK_MS = 1_000;

export const RELOAD_GUARD_KEY = "highball.reload.v1";
export const RELOAD_WINDOW_MS = 5 * 60_000;
export const MAX_RELOADS = 2;

export type SocketState =
  "idle" | "connecting" | "open" | "reconnecting" | "closed";
export type CloseReason = ByeReason | ErrorCode;

export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}
export type WebSocketCtor = new (url: string) => SocketLike;

export interface Timers {
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  setInterval(cb: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
}

export interface EventTargetLike {
  addEventListener(type: string, cb: (ev: Event) => void): void;
  removeEventListener(type: string, cb: (ev: Event) => void): void;
}

export interface RoomSocketOptions {
  url: string;
  code: string;
  getAuth: () => Auth;
  onMessage: (msg: ServerMsg) => void;
  onState: (state: SocketState, reason: CloseReason | null) => void;
  WebSocketImpl?: WebSocketCtor;
  timers?: Timers;
  now?: () => number;
  random?: () => number;
  // Window gets online/offline/pageshow; document gets visibilitychange.
  win?: EventTargetLike | null;
  doc?: (EventTargetLike & { visibilityState?: string }) | null;
  buildId?: string;
  reload?: () => void;
  // sessionStorage, for the reload loop guard.
  reloadStorage?: () => Storage | null;
  paceMs?: number;
}

const OPEN = 1;

export function clientBuildId(): string {
  return typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev";
}

export const defaultTimers: Timers = {
  setTimeout: (cb, ms) => globalThis.setTimeout(cb, ms),
  clearTimeout: (id) =>
    globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
  setInterval: (cb, ms) => globalThis.setInterval(cb, ms),
  clearInterval: (id) =>
    globalThis.clearInterval(id as ReturnType<typeof setInterval>),
};

export function backoffDelay(failures: number, random: number): number {
  const base = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** failures);
  return Math.min(BACKOFF_MAX_MS, Math.round(base * (0.75 + 0.5 * random)));
}

// Reloads at most MAX_RELOADS times per RELOAD_WINDOW_MS so a skewed deploy can't loop forever.
export function allowReload(storage: Storage | null, now: number): boolean {
  let stamps: number[] = [];
  try {
    const raw = storage?.getItem(RELOAD_GUARD_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed))
      stamps = parsed.filter(
        (t): t is number => typeof t === "number" && now - t < RELOAD_WINDOW_MS,
      );
  } catch {
    stamps = [];
  }
  if (stamps.length >= MAX_RELOADS) return false;
  try {
    storage?.setItem(RELOAD_GUARD_KEY, JSON.stringify([...stamps, now]));
  } catch {
    // Without storage we can't count reloads, so don't risk a loop.
    return false;
  }
  return storage !== null;
}

interface Queued {
  msg: ServerMsg;
  paced: boolean;
}

function globalTarget(name: "window" | "document"): EventTargetLike | null {
  const g = globalThis as unknown as Record<string, unknown>;
  const t = g[name];
  return t && typeof (t as EventTargetLike).addEventListener === "function"
    ? (t as EventTargetLike)
    : null;
}

export class RoomSocket {
  readonly code: string;
  private readonly opts: RoomSocketOptions;
  private readonly WS: WebSocketCtor | null;
  private readonly timers: Timers;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly win: EventTargetLike | null;
  private readonly doc: (EventTargetLike & { visibilityState?: string }) | null;
  private readonly buildId: string;
  private readonly paceMs: number;

  private ws: SocketLike | null = null;
  private wsCreatedAt = 0;
  private welcomed = false;
  private everWelcomed = false;
  private state: SocketState = "idle";
  private failures = 0;
  private retryTimer: unknown = null;
  private probeTimer: unknown = null;
  private tickTimer: unknown = null;
  private lastMsgAt = 0;
  private lastPingAt = 0;
  private pingN = 0;
  private listening = false;

  private queue: Queued[] = [];
  private paceTimer: unknown = null;
  private lastPacedAt = Number.NEGATIVE_INFINITY;
  private lastGame: GameState | null = null;
  private lastGameJson = "null";

  constructor(opts: RoomSocketOptions) {
    this.opts = opts;
    this.code = opts.code;
    this.WS =
      opts.WebSocketImpl ??
      (typeof WebSocket === "undefined"
        ? null
        : (WebSocket as unknown as WebSocketCtor));
    this.timers = opts.timers ?? defaultTimers;
    this.now = opts.now ?? Date.now;
    this.random = opts.random ?? Math.random;
    this.win = opts.win === undefined ? globalTarget("window") : opts.win;
    this.doc =
      opts.doc === undefined
        ? (globalTarget("document") as
            (EventTargetLike & { visibilityState?: string }) | null)
        : opts.doc;
    this.buildId = opts.buildId ?? clientBuildId();
    this.paceMs = opts.paceMs ?? PACE_MS;
  }

  get status(): SocketState {
    return this.state;
  }

  start(): void {
    if (this.state !== "idle" && this.state !== "closed") return;
    this.listen(true);
    this.startTick();
    this.connectNow();
  }

  // Tears everything down; the socket won't reconnect.
  stop(): void {
    this.abandon();
    this.clearRetry();
    this.clearProbe();
    this.stopTick();
    this.listen(false);
    this.clearQueue();
    this.setState("idle", null);
  }

  // After superseded (or any closed state): try again on the user's say-so.
  resume(): void {
    if (this.state !== "closed") return;
    this.failures = 0;
    this.start();
  }

  // Dev fault injection: kill the socket without a goodbye, as a dead network would.
  drop(): void {
    if (!this.ws) return;
    this.abandon();
    this.scheduleReconnect();
  }

  // Sends once the server has welcomed us; false means the caller should hold or retry.
  send(msg: ClientMsg): boolean {
    const ws = this.ws;
    if (!ws || !this.welcomed || ws.readyState !== OPEN) return false;
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  private setState(state: SocketState, reason: CloseReason | null) {
    this.state = state;
    this.opts.onState(state, reason);
  }

  private connectNow() {
    this.clearRetry();
    this.clearProbe();
    this.abandon();
    if (!this.WS) {
      this.setState("closed", "unavailable");
      return;
    }
    this.setState(this.everWelcomed ? "reconnecting" : "connecting", null);
    let ws: SocketLike;
    try {
      ws = new this.WS(this.opts.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    this.wsCreatedAt = this.now();
    this.welcomed = false;
    ws.onopen = () => {
      this.lastMsgAt = this.now();
      try {
        ws.send(
          JSON.stringify({
            t: "hello",
            proto: PROTOCOL_VERSION,
            buildId: this.buildId,
            code: this.code,
            auth: this.opts.getAuth(),
          } satisfies ClientMsg),
        );
      } catch {
        this.abandon();
        this.scheduleReconnect();
      }
    };
    ws.onmessage = (ev) => this.receive(ev.data);
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.abandon();
      this.scheduleReconnect();
    };
    ws.onerror = () => {
      // A close event follows.
    };
  }

  // Detaches and closes the current socket so its late events are ignored.
  private abandon() {
    const ws = this.ws;
    if (!ws) return;
    this.ws = null;
    this.welcomed = false;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.onerror = null;
    try {
      ws.close();
    } catch {
      // Already closed.
    }
  }

  private scheduleReconnect(delay?: number) {
    if (this.state === "closed" || this.state === "idle") return;
    this.clearRetry();
    this.clearProbe();
    const wait = delay ?? backoffDelay(this.failures++, this.random());
    this.setState(this.everWelcomed ? "reconnecting" : "connecting", null);
    this.retryTimer = this.timers.setTimeout(() => {
      this.retryTimer = null;
      this.connectNow();
    }, wait);
  }

  private close(reason: CloseReason) {
    this.abandon();
    this.clearRetry();
    this.clearProbe();
    this.setState("closed", reason);
  }

  private clearRetry() {
    if (this.retryTimer !== null) this.timers.clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private clearProbe() {
    if (this.probeTimer !== null) this.timers.clearTimeout(this.probeTimer);
    this.probeTimer = null;
  }

  private startTick() {
    if (this.tickTimer !== null) return;
    this.tickTimer = this.timers.setInterval(() => this.tick(), TICK_MS);
  }

  private stopTick() {
    if (this.tickTimer !== null) this.timers.clearInterval(this.tickTimer);
    this.tickTimer = null;
  }

  // Heartbeat and dead-socket detection, by wall clock so throttled timers can't hide a stall.
  private tick() {
    const ws = this.ws;
    if (!ws) return;
    const t = this.now();
    if (!this.welcomed) {
      if (t - this.wsCreatedAt >= CONNECT_TIMEOUT_MS) {
        this.abandon();
        this.scheduleReconnect();
      }
      return;
    }
    if (t - this.lastMsgAt >= CLIENT_SILENCE_MS) {
      this.abandon();
      this.scheduleReconnect();
      return;
    }
    if (t - this.lastPingAt >= PING_INTERVAL_MS) this.ping();
  }

  private ping() {
    this.lastPingAt = this.now();
    this.send({ t: "ping", n: ++this.pingN });
  }

  private listen(on: boolean) {
    if (on === this.listening) return;
    this.listening = on;
    const method = on ? "addEventListener" : "removeEventListener";
    this.win?.[method]("online", this.onWake);
    this.win?.[method]("pageshow", this.onWake);
    this.win?.[method]("offline", this.onOffline);
    this.doc?.[method]("visibilitychange", this.onVisibility);
  }

  private readonly onWake = () => this.wake(true);
  // Going offline can leave a socket that looks open; probe it so the UI shows the truth.
  private readonly onOffline = () => {
    if (this.welcomed) this.wake(true);
  };
  private readonly onVisibility = () => {
    if (this.doc?.visibilityState === "hidden") return;
    this.wake(false);
  };

  // The page woke or the network changed: skip backoff and check the socket is really alive.
  private wake(force: boolean) {
    if (this.state === "closed" || this.state === "idle") return;
    const t = this.now();
    if (!this.ws) {
      this.connectNow();
      return;
    }
    if (!this.welcomed) {
      if (t - this.wsCreatedAt > PROBE_TIMEOUT_MS) this.connectNow();
      return;
    }
    if (!force && t - this.lastMsgAt < STALE_AFTER_MS) return;
    if (this.probeTimer !== null) return;
    const sentAt = t;
    this.ping();
    this.probeTimer = this.timers.setTimeout(() => {
      this.probeTimer = null;
      if (this.lastMsgAt < sentAt || !this.ws) this.connectNow();
    }, PROBE_TIMEOUT_MS);
  }

  private receive(data: unknown) {
    this.lastMsgAt = this.now();
    this.clearProbe();
    if (typeof data !== "string") return;
    let msg: ServerMsg;
    try {
      msg = JSON.parse(data) as ServerMsg;
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object" || typeof msg.t !== "string") return;
    switch (msg.t) {
      case "pong":
        return;
      case "welcome":
        this.onWelcome(msg);
        return;
      case "bye":
        this.onBye(msg.reason, msg);
        return;
      case "reject":
        if (msg.id === undefined && this.onConnectionReject(msg)) return;
        this.enqueue(msg, false);
        return;
      case "credentials":
        // Never delayed: losing a token is worse than an out-of-order toast.
        this.emit(msg);
        return;
      case "room":
        this.enqueue(msg, this.stabilize(msg.room));
        return;
      default:
        this.enqueue(msg, false);
    }
  }

  private onWelcome(msg: Extract<ServerMsg, { t: "welcome" }>) {
    this.stabilize(msg.room);
    // Queued updates are older than the snapshot; keep the non-room ones (acks, rejects).
    const rest = this.queue.filter((q) => q.msg.t !== "room");
    this.clearQueue();
    this.welcomed = true;
    this.everWelcomed = true;
    this.failures = 0;
    this.lastPingAt = this.now();
    this.setState("open", null);
    for (const q of rest) this.emit(q.msg);
    this.emit(msg);
    const skewed =
      (msg.buildId !== this.buildId &&
        msg.buildId !== "dev" &&
        this.buildId !== "dev") ||
      msg.proto !== PROTOCOL_VERSION;
    if (skewed) this.tryReload();
  }

  private onBye(reason: ByeReason, msg: ServerMsg) {
    this.emit(msg);
    switch (reason) {
      case "restarting":
        this.abandon();
        this.failures = 0;
        this.scheduleReconnect(RESTART_DELAY_MS);
        return;
      case "revoked":
        // The store has dropped the token, so the next hello comes in as a viewer.
        this.abandon();
        this.scheduleReconnect(0);
        return;
      case "superseded":
      case "roomGone":
        this.close(reason);
        return;
    }
  }

  // Rejects of the hello itself. Returns true when handled here.
  private onConnectionReject(
    msg: Extract<ServerMsg, { t: "reject" }>,
  ): boolean {
    switch (msg.code) {
      case "no_room":
        this.emit(msg);
        this.close("no_room");
        return true;
      case "bad_token":
        // The store clears the token; retry as a viewer.
        this.emit(msg);
        this.abandon();
        this.scheduleReconnect();
        return true;
      case "proto_mismatch":
        this.emit(msg);
        this.close("proto_mismatch");
        this.tryReload();
        return true;
      default:
        return false;
    }
  }

  private tryReload() {
    let storage: Storage | null = null;
    try {
      storage = this.opts.reloadStorage
        ? this.opts.reloadStorage()
        : typeof sessionStorage === "undefined"
          ? null
          : sessionStorage;
    } catch {
      storage = null;
    }
    if (!allowReload(storage, this.now())) return;
    const reload =
      this.opts.reload ??
      (() => {
        if (typeof location !== "undefined") location.reload();
      });
    reload();
  }

  // Reuses the previous game object when nothing changed, so consumers can compare references.
  // Returns whether the game changed.
  private stabilize(room: RoomView): boolean {
    const json = JSON.stringify(room.game ?? null);
    if (json === this.lastGameJson) {
      room.game = this.lastGame;
      return false;
    }
    this.lastGameJson = json;
    this.lastGame = room.game ?? null;
    return true;
  }

  private enqueue(msg: ServerMsg, paced: boolean) {
    if (this.queue.length === 0 && !paced) {
      this.emit(msg);
      return;
    }
    this.queue.push({ msg, paced });
    if (this.queue.filter((q) => q.paced).length > MAX_BACKLOG) {
      // Too far behind to animate: jump to the latest room.
      let last = -1;
      this.queue.forEach((q, i) => {
        if (q.msg.t === "room") last = i;
      });
      this.queue = this.queue.filter(
        (q, i) => q.msg.t !== "room" || i === last,
      );
    }
    if (this.paceTimer === null) this.pump();
  }

  private pump() {
    this.paceTimer = null;
    while (this.queue.length > 0) {
      const head = this.queue[0];
      if (!head) break;
      if (head.paced) {
        const wait = this.lastPacedAt + this.paceMs - this.now();
        if (wait > 0) {
          this.paceTimer = this.timers.setTimeout(() => this.pump(), wait);
          return;
        }
        this.lastPacedAt = this.now();
      }
      this.queue.shift();
      this.emit(head.msg);
    }
  }

  private clearQueue() {
    this.queue = [];
    if (this.paceTimer !== null) this.timers.clearTimeout(this.paceTimer);
    this.paceTimer = null;
  }

  private emit(msg: ServerMsg) {
    try {
      this.opts.onMessage(msg);
    } catch (err) {
      console.error(err);
    }
  }
}
