import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { getRequestListener } from "@hono/node-server";
import { createApp } from "./app.ts";
import { readBuildId } from "./buildId.ts";
import { DEFAULT_HOST, DEFAULT_PORT, loadConfig } from "./config.ts";
import { RoomManager, type RandomSource } from "./rooms.ts";
import { realClock, type Clock } from "./scheduler.ts";
import { MemoryRoomStore } from "./store/memory.ts";
import { createPgRoomStore } from "./store/pg.ts";
import type { RoomStore } from "./store/types.ts";
import { attachWebSocket } from "./ws.ts";

const FORCE_CLOSE_MS = 3_000;

export interface StartOptions {
  port?: number;
  host?: string;
  store?: RoomStore;
  // Close the store on shutdown. Defaults to true only when the server made the store.
  closeStore?: boolean;
  clock?: Clock;
  random?: RandomSource;
  distDir?: string | null;
  buildId?: string;
  roomTtlMs?: number;
  delayScale?: number;
  trustProxy?: boolean;
  heartbeatMs?: number;
  idleMs?: number;
  helloTimeoutMs?: number;
}

export interface RunningServer {
  port: number;
  url: string;
  manager: RoomManager;
  // Graceful: refuse commands, flush saves, tell clients to reconnect, close.
  shutdown(): Promise<void>;
  // Abrupt: like a crash, nothing is flushed.
  close(): Promise<void>;
}

function closeHttp(server: Server): Promise<void> {
  return new Promise((resolve) => {
    const force = setTimeout(
      () => server.closeAllConnections(),
      FORCE_CLOSE_MS,
    );
    server.close(() => {
      clearTimeout(force);
      resolve();
    });
    server.closeIdleConnections();
  });
}

export async function startServer(
  opts: StartOptions = {},
): Promise<RunningServer> {
  const store = opts.store ?? new MemoryRoomStore();
  const closeStore = opts.closeStore ?? opts.store === undefined;
  const clock = opts.clock ?? realClock;
  const manager = new RoomManager({
    store,
    clock,
    random: opts.random,
    buildId: opts.buildId ?? "dev",
    roomTtlMs: opts.roomTtlMs,
    delayScale: opts.delayScale,
  });
  const app = createApp({ manager, distDir: opts.distDir ?? null });
  const server = createServer(getRequestListener(app.fetch));
  const ws = attachWebSocket(server, {
    manager,
    clock,
    trustProxy: opts.trustProxy,
    heartbeatMs: opts.heartbeatMs,
    idleMs: opts.idleMs,
    helloTimeoutMs: opts.helloTimeoutMs,
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port ?? DEFAULT_PORT, opts.host ?? DEFAULT_HOST, () => {
      server.off("error", reject);
      resolve();
    });
  });
  manager.startSweeping();
  const port = (server.address() as AddressInfo).port;

  let stopping: Promise<void> | null = null;
  const stop = (graceful: boolean) =>
    (stopping ??= (async () => {
      if (graceful) await manager.shutdown();
      else manager.halt();
      ws.close();
      await closeHttp(server);
      if (closeStore) await store.close();
    })());

  return {
    port,
    url: `http://${opts.host === "0.0.0.0" || opts.host === undefined ? "localhost" : opts.host}:${port}`,
    manager,
    shutdown: () => stop(true),
    close: () => stop(false),
  };
}

async function main() {
  const config = loadConfig();
  let store: RoomStore;
  if (config.databaseUrl) {
    store = await createPgRoomStore(config.databaseUrl);
  } else {
    console.log(
      "DATABASE_URL is not set: rooms live in memory and are lost on restart.",
    );
    store = new MemoryRoomStore();
  }
  const buildId = readBuildId(config.distDir);
  const srv = await startServer({
    port: config.port,
    host: config.host,
    store,
    closeStore: true,
    distDir: config.distDir,
    buildId,
    roomTtlMs: config.roomTtlMs,
    trustProxy: config.trustProxy,
  });
  console.log(`Boxcars server on ${srv.url} (build ${buildId})`);

  const onSignal = (signal: string) => {
    console.log(`${signal}: saving rooms and shutting down`);
    srv.shutdown().then(
      () => process.exit(0),
      (err: unknown) => {
        console.error("Shutdown failed", err);
        process.exit(1);
      },
    );
  };
  process.once("SIGTERM", () => onSignal("SIGTERM"));
  process.once("SIGINT", () => onSignal("SIGINT"));
}

if (import.meta.main) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
