import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { actor, apply, type GameState } from "../../src/engine/index.ts";
import { newGame } from "../../src/engine/testUtils.ts";
import { chooseAction } from "../../src/bots/policy.ts";
import { describeRoomStore, sampleRoom } from "./contract.ts";
import { createPgRoomStore } from "./pg.ts";
import type { RoomStore } from "./types.ts";

// Runs against a real database only when TEST_DATABASE_URL is set (see docs/DEPLOY.md).
const baseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!baseUrl)("postgres store", () => {
  // Each run gets its own schema so it never touches real rooms or a parallel run.
  const schema = `rooms_test_${process.pid}_${Date.now()}`;
  let admin: postgres.Sql;
  let url = "";

  beforeAll(async () => {
    admin = postgres(baseUrl ?? "", { max: 1, onnotice: () => {} });
    await admin`CREATE SCHEMA ${admin(schema)}`;
    const u = new URL(baseUrl ?? "");
    u.searchParams.set("search_path", schema);
    url = u.toString();
  });

  afterAll(async () => {
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`;
    await admin.end({ timeout: 5 });
  });

  async function make(): Promise<RoomStore> {
    const store = await createPgRoomStore(url, { attempts: 1 });
    await admin`TRUNCATE ${admin(schema)}.rooms`;
    return store;
  }

  describeRoomStore("postgres", make);

  describe("postgres specifics", () => {
    let store: RoomStore;
    afterEach(async () => {
      await store.close();
    });

    it("keeps the newest rev when saves race", async () => {
      store = await make();
      await Promise.all(
        [3, 5, 4].map((rev) => store.save(sampleRoom({ rev, updatedAt: rev }))),
      );
      expect((await store.load("ABCD"))?.rev).toBe(5);
      const [row] = await admin<{ rev: number }[]>`
        SELECT rev FROM ${admin(schema)}.rooms WHERE code = 'ABCD'`;
      expect(row?.rev).toBe(5);
    });

    it("round-trips a full GameState through jsonb", async () => {
      store = await make();
      // Let bots play a few dozen actions so the state carries real progress.
      let game: GameState = newGame(4, 7);
      for (let i = 0; i < 40; i++) {
        const player = actor(game);
        if (player === null) break;
        const r = apply(game, chooseAction(game, player));
        if (r.error !== undefined) throw new Error(r.error);
        game = r.state;
      }
      expect(game.players.some((p) => p.home !== null)).toBe(true);
      const room = sampleRoom({ game, status: "playing", rev: 9 });
      await store.save(room);
      expect(await store.load("ABCD")).toEqual(room);
    });

    it("sweeps by millisecond timestamps", async () => {
      store = await make();
      await store.save(
        sampleRoom({ code: "AAAA", updatedAt: 1_700_000_000_123 }),
      );
      await store.save(
        sampleRoom({ code: "BBBB", updatedAt: 1_700_000_000_125 }),
      );
      expect(await store.sweep(1_700_000_000_124)).toBe(1);
      expect(await store.load("BBBB")).not.toBeNull();
    });
  });
});
