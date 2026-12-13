import { fileURLToPath } from "node:url";

export const DEFAULT_PORT = 8787;
export const DEFAULT_HOST = "0.0.0.0";
export const DEFAULT_ROOM_TTL_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

// Live rooms with no sockets are dropped from memory after this long (they stay in the store).
export const IDLE_EVICT_MS = 30 * 60 * 1000;
export const SWEEP_INTERVAL_MS = 60 * 60 * 1000;
// A socket must say hello this soon after connecting.
export const HELLO_TIMEOUT_MS = 5_000;
// Failed reclaim attempts allowed per room and IP within the window.
export const RECLAIM_FAIL_LIMIT = 5;
export const RECLAIM_WINDOW_MS = 60_000;
export const CREATE_ROOM_ATTEMPTS = 20;

export const DEFAULT_DIST_DIR = fileURLToPath(
  new URL("../dist", import.meta.url),
);

export interface ServerConfig {
  port: number;
  host: string;
  databaseUrl: string | null;
  roomTtlMs: number;
  distDir: string;
  // Behind a reverse proxy, take the client IP from X-Forwarded-For.
  trustProxy: boolean;
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
): ServerConfig {
  return {
    port: intEnv(env.PORT, DEFAULT_PORT),
    host: env.HOST || DEFAULT_HOST,
    databaseUrl: env.DATABASE_URL || null,
    roomTtlMs: intEnv(env.ROOM_TTL_DAYS, DEFAULT_ROOM_TTL_DAYS) * DAY_MS,
    distDir: env.DIST_DIR || DEFAULT_DIST_DIR,
    trustProxy: env.TRUST_PROXY === "1" || env.TRUST_PROXY === "true",
  };
}

function intEnv(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0)
    throw new Error(`Expected a non-negative integer, got "${raw}"`);
  return n;
}
