import postgres from "postgres";
import type { RoomData } from "../roomTypes.ts";
import type { RoomStore } from "./types.ts";

export interface PgRoomStoreOptions {
  // Initial connection attempts before giving up (Postgres may start after the app).
  attempts?: number;
  // First retry delay in ms; doubles each attempt.
  retryDelayMs?: number;
}

// SSL comes from the URL (`?sslmode=…`) or PGSSLMODE; postgres.js reads both. Railway's
// private network URL needs none.
export async function createPgRoomStore(
  url: string,
  opts: PgRoomStoreOptions = {},
): Promise<RoomStore> {
  const { attempts = 6, retryDelayMs = 500 } = opts;
  const sql = postgres(url, {
    max: 5,
    idle_timeout: 60,
    connect_timeout: 10,
    // Bound how long a save can hang when the database is unreachable.
    queue_timeout: 15,
    query_timeout: 15,
    onnotice: () => {},
  });

  for (let i = 1; ; i++) {
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS rooms (
          code text PRIMARY KEY,
          data jsonb NOT NULL,
          rev integer NOT NULL,
          updated_at timestamptz NOT NULL
        )`;
      await sql`CREATE INDEX IF NOT EXISTS rooms_updated_at_idx ON rooms (updated_at)`;
      break;
    } catch (err) {
      if (i >= attempts) {
        await sql.end({ timeout: 1 }).catch(() => {});
        throw new Error(`Postgres unavailable after ${attempts} attempts`, {
          cause: err,
        });
      }
      const delay = retryDelayMs * 2 ** (i - 1);
      console.warn(
        `[pg] connect attempt ${i} failed (${String(err)}); retrying in ${delay}ms`,
      );
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  return {
    async load(code) {
      const rows = await sql<
        { data: RoomData }[]
      >`SELECT data FROM rooms WHERE code = ${code}`;
      return rows[0]?.data ?? null;
    },

    async save(room) {
      await sql`
        INSERT INTO rooms (code, data, rev, updated_at)
        VALUES (
          ${room.code},
          ${sql.json(room as unknown as postgres.JSONValue)},
          ${room.rev},
          to_timestamp(${room.updatedAt / 1000})
        )
        ON CONFLICT (code) DO UPDATE SET
          data = EXCLUDED.data,
          rev = EXCLUDED.rev,
          updated_at = EXCLUDED.updated_at
        WHERE rooms.rev < EXCLUDED.rev`;
    },

    async delete(code) {
      await sql`DELETE FROM rooms WHERE code = ${code}`;
    },

    async sweep(before) {
      const res =
        await sql`DELETE FROM rooms WHERE updated_at < to_timestamp(${before / 1000})`;
      return res.count;
    },

    async close() {
      await sql.end({ timeout: 5 });
    },
  };
}
