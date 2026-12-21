import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import { isRoomCode, normalizeRoomCode } from "../src/net/codes.ts";
import {
  HEARTBEAT_MS,
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  SERVER_IDLE_MS,
  WS_PATH,
  type ByeReason,
  type ClientMsg,
  type ErrorCode,
  type ServerMsg,
} from "../src/net/protocol.ts";
import { parseClientMsg } from "../src/net/schema.ts";
import { HELLO_TIMEOUT_MS } from "./config.ts";
import type { RoomClient, RoomManager } from "./rooms.ts";
import type { Clock } from "./scheduler.ts";

// Close codes. Clients act on `bye`/`reject` messages; these just label the close.
export const CLOSE_RESTARTING = 1012;
export const CLOSE_BYE = 4000;
export const CLOSE_PROTO = 4002;
export const CLOSE_HELLO_TIMEOUT = 4008;

export interface WsOptions {
  manager: RoomManager;
  clock: Clock;
  trustProxy?: boolean;
  helloTimeoutMs?: number;
  heartbeatMs?: number;
  idleMs?: number;
}

export interface WsHandle {
  // Closes every socket (after the manager has said bye) and stops the heartbeat.
  close(): void;
  connections(): number;
}

interface Conn {
  ws: WebSocket;
  lastSeen: number;
}

function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const fwd = req.headers["x-forwarded-for"];
    const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.socket.remoteAddress ?? "unknown";
}

function rawText(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString("utf8");
  return data.toString("utf8");
}

// Best effort, so a malformed action's rejection can still name it.
function actionIdOf(raw: string): string | undefined {
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null || !("id" in v)) return undefined;
    const id = v.id;
    return typeof id === "string" && id.length <= 64 ? id : undefined;
  } catch {
    return undefined;
  }
}

function rejectUpgrade(socket: Duplex, status: string) {
  socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

export function attachWebSocket(server: Server, opts: WsOptions): WsHandle {
  const { manager, clock } = opts;
  const helloTimeoutMs = opts.helloTimeoutMs ?? HELLO_TIMEOUT_MS;
  const heartbeatMs = opts.heartbeatMs ?? HEARTBEAT_MS;
  const idleMs = opts.idleMs ?? SERVER_IDLE_MS;
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
    // Every update carries the whole game state, which compresses about 7x.
    perMessageDeflate: true,
  });
  const conns = new Set<Conn>();
  let closed = false;

  server.on("upgrade", (req, socket, head) => {
    const path = (req.url ?? "").split("?")[0];
    if (path !== WS_PATH) return rejectUpgrade(socket, "404 Not Found");
    if (closed || manager.shuttingDown)
      return rejectUpgrade(socket, "503 Service Unavailable");
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, req));
  });

  function onConnection(ws: WebSocket, req: IncomingMessage) {
    const conn: Conn = { ws, lastSeen: clock.now() };
    conns.add(conn);
    let attached = false;
    let queue = Promise.resolve();

    const send = (msg: ServerMsg) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    };
    const reject = (code: ErrorCode, message: string, id?: string) =>
      send(
        id === undefined
          ? { t: "reject", code, message }
          : { t: "reject", id, code, message },
      );
    const client: RoomClient = {
      ip: clientIp(req, opts.trustProxy ?? false),
      send,
      bye: (reason: ByeReason) => {
        attached = false;
        send({ t: "bye", reason });
        ws.close(
          reason === "restarting" ? CLOSE_RESTARTING : CLOSE_BYE,
          reason,
        );
      },
    };

    const helloTimer = clock.setTimeout(() => {
      if (!attached && ws.readyState === WebSocket.OPEN)
        ws.close(CLOSE_HELLO_TIMEOUT, "hello timeout");
    }, helloTimeoutMs);

    async function handle(raw: string | null) {
      if (raw === null) return reject("bad_message", "Send text frames");
      const parsed = parseClientMsg(raw);
      if (!parsed.ok)
        return reject("bad_message", parsed.error, actionIdOf(raw));
      const msg: ClientMsg = parsed.msg;
      switch (msg.t) {
        case "ping":
          return send({ t: "pong", n: msg.n });
        case "hello": {
          if (attached) return reject("bad_message", "Already connected");
          if (msg.proto !== PROTOCOL_VERSION) {
            reject("proto_mismatch", "Please reload to get the latest version");
            ws.close(CLOSE_PROTO, "proto_mismatch");
            return;
          }
          const code = normalizeRoomCode(msg.code);
          if (!isRoomCode(code))
            return reject("no_room", "No room with that code");
          const r = await manager.attach(code, client, msg.auth);
          if (!r.ok) return reject(r.code, r.message);
          if (ws.readyState !== WebSocket.OPEN) {
            manager.detach(client);
            return;
          }
          attached = true;
          clock.clearTimeout(helloTimer);
          return;
        }
        case "revealCodes":
          if (!attached) return reject("bad_message", "Say hello first");
          return manager.revealCodes(client);
        default:
          return manager.command(client, msg);
      }
    }

    ws.on("message", (data, isBinary) => {
      conn.lastSeen = clock.now();
      const raw = isBinary ? null : rawText(data);
      queue = queue
        .then(() => handle(raw))
        .catch((err: unknown) => {
          console.error("WebSocket message failed", err);
          reject("unavailable", "Something went wrong on the server");
        });
    });
    ws.on("pong", () => {
      conn.lastSeen = clock.now();
    });
    ws.on("close", () => {
      clock.clearTimeout(helloTimer);
      conns.delete(conn);
      manager.detach(client);
    });
    ws.on("error", (err) => {
      // Oversized frames and protocol errors land here; a close follows.
      console.warn("WebSocket error", err.message);
    });
  }

  let beat: unknown = null;
  const tick = () => {
    const now = clock.now();
    for (const c of conns) {
      if (now - c.lastSeen > idleMs) c.ws.terminate();
      else if (c.ws.readyState === WebSocket.OPEN) c.ws.ping();
    }
    beat = clock.setTimeout(tick, heartbeatMs);
  };
  beat = clock.setTimeout(tick, heartbeatMs);

  return {
    close() {
      closed = true;
      if (beat !== null) clock.clearTimeout(beat);
      beat = null;
      for (const c of conns) {
        if (c.ws.readyState === WebSocket.OPEN)
          c.ws.close(CLOSE_RESTARTING, "restarting");
        // A socket already closing may still be compressing its `bye`; ws times it out itself.
        else if (c.ws.readyState === WebSocket.CONNECTING) c.ws.terminate();
      }
      wss.close();
    },
    connections: () => conns.size,
  };
}
