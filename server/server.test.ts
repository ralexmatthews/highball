import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { actor } from "../src/engine/index.ts";
import { leaderOf } from "../src/net/leader.ts";
import { STAND_IN_GRACE_MS, type RoomView } from "../src/net/protocol.ts";
import type { RunningServer } from "./index.ts";
import { MemoryRoomStore } from "./store/memory.ts";
import type { RoomStore } from "./store/types.ts";
import {
  createRoomHttp,
  driveHuman,
  SkewClock,
  SlowStore,
  startTestServer,
  TestClient,
} from "./testing/harness.ts";

const servers: RunningServer[] = [];
const clients: TestClient[] = [];

async function boot(...args: Parameters<typeof startTestServer>) {
  const srv = await startTestServer(...args);
  servers.push(srv);
  return srv;
}

async function connect(...args: Parameters<typeof TestClient.connect>) {
  const c = await TestClient.connect(...args);
  clients.push(c);
  return c;
}

afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  await Promise.all(servers.splice(0).map((s) => s.close()));
});

async function joinSeat(
  srv: RunningServer,
  code: string,
  name: string,
  color: "red" | "blue",
) {
  const c = await connect(srv, code);
  c.send({ t: "join", name, color });
  const cred = await c.next("credentials");
  const welcome = await c.next("welcome");
  expect(welcome.role).toBe("seat");
  expect(cred.seatIndex).toBe(welcome.room.you?.seatIndex);
  return c;
}

// Host + two phones (seats 0 and 1) + `bots` bots, started.
async function table(srv: RunningServer, bots: number) {
  const created = await createRoomHttp(srv, {
    declareAmount: 100_000,
    speed: "fast",
  });
  const host = await connect(srv, created.code, {
    kind: "host",
    token: created.hostToken!,
  });
  expect(host.role).toBe("host");
  const a = await joinSeat(srv, created.code, "Ann", "red");
  const b = await joinSeat(srv, created.code, "Bo", "blue");
  for (let i = 0; i < bots; i++) host.send({ t: "addBot" });
  await host.waitRoom((r) => r.seats.length === 2 + bots);
  host.send({ t: "start" });
  await host.waitRoom((r) => r.status === "playing");
  await a.waitRoom((r) => r.status === "playing");
  await b.waitRoom((r) => r.status === "playing");
  return {
    code: created.code,
    hostToken: created.hostToken!,
    hostRejoinCode: created.hostRejoinCode!,
    host,
    a,
    b,
  };
}

const playing = (r: RoomView) => r.game?.phase.kind === "homeRegion";

describe("HTTP", () => {
  it("creates rooms, reports them and serves health", async () => {
    const srv = await boot();
    expect(await (await fetch(`${srv.url}/healthz`)).text()).toBe("ok");
    const room = await createRoomHttp(srv, { speed: "fast" });
    expect(room.code).toMatch(/^[A-Z]{4}$/);
    expect(room.hostRejoinCode).toMatch(/^\d{6}$/);
    const info = await fetch(`${srv.url}/api/rooms/${room.code.toLowerCase()}`);
    expect(await info.json()).toEqual({
      code: room.code,
      status: "lobby",
      seats: 0,
    });
    expect((await fetch(`${srv.url}/api/rooms/ZZZZ`)).status).toBe(404);
    const bad = await fetch(`${srv.url}/api/rooms`, {
      method: "POST",
      body: JSON.stringify({ declareAmount: 7 }),
    });
    expect(bad.status).toBe(400);
  });

  it("serves the built client with an SPA fallback", async () => {
    const dist = await mkdtemp(join(tmpdir(), "boxcars-dist-"));
    try {
      await mkdir(join(dist, "assets"));
      await writeFile(join(dist, "index.html"), "<!doctype html><p>app</p>");
      await writeFile(join(dist, "assets", "app-123.js"), "console.log(1)");
      await writeFile(join(dist, "sw.js"), "console.log(2)");
      const srv = await boot({ distDir: dist });
      const page = await fetch(`${srv.url}/r/ABCD`);
      expect(page.status).toBe(200);
      expect(page.headers.get("cache-control")).toBe("no-cache");
      expect(await page.text()).toContain("app");
      const root = await fetch(`${srv.url}/`);
      expect(root.headers.get("cache-control")).toBe("no-cache");
      const asset = await fetch(`${srv.url}/assets/app-123.js`);
      expect(asset.headers.get("cache-control")).toContain("immutable");
      const worker = await fetch(`${srv.url}/sw.js`);
      expect(worker.status).toBe(200);
      expect(worker.headers.get("cache-control")).toBe("no-cache");
      expect((await fetch(`${srv.url}/missing.js`)).status).toBe(404);
      expect((await fetch(`${srv.url}/api/nope`)).status).toBe(404);
    } finally {
      await rm(dist, { recursive: true, force: true });
    }
  });
});

describe("multiplayer server", () => {
  it("plays a full game with two phones and two bots", async () => {
    const srv = await boot();
    const { host, a, b, code } = await table(srv, 2);
    expect(a.room?.you?.seatIndex).toBe(0);
    expect(host.room?.hostRejoinCode).toMatch(/^\d{6}$/);
    expect(host.room?.game?.rng).toBe(0);
    const stops = [driveHuman(a, "a"), driveHuman(b, "b")];
    const over = await host.waitRoom((r) => r.status === "over", 60_000);
    stops.forEach((s) => s());
    expect(over.game?.winner).not.toBeNull();
    const info = await fetch(`${srv.url}/api/rooms/${code}`);
    expect(((await info.json()) as { status: string }).status).toBe("over");
  }, 90_000);

  it("plays a full game with nothing but two phones", async () => {
    const srv = await boot();
    const { code, hostToken } = await createRoomHttp(srv, {
      tv: false,
      declareAmount: 100_000,
    });
    expect(hostToken).toBeNull();
    const a = await joinSeat(srv, code, "Ann", "red");
    const b = await joinSeat(srv, code, "Bo", "blue");
    b.send({ t: "start" });
    expect((await b.next("reject")).code).toBe("forbidden");
    b.send({ t: "revealCodes" });
    const codes = await b.next("codes");
    expect(codes.seats.map((s) => s.rejoinCode)).toEqual([
      a.room?.you?.rejoinCode,
      b.room?.you?.rejoinCode,
    ]);
    const guest = await connect(srv, code);
    guest.send({ t: "revealCodes" });
    expect((await guest.next("reject")).code).toBe("forbidden");

    // Bo can start alone while Ann's phone is gone.
    const token = a.token ?? "";
    await a.close();
    await b.waitRoom((r) => leaderOf(r.seats) === 1);
    b.send({ t: "start" });
    await b.waitRoom((r) => r.status === "playing");
    const back = await connect(srv, code, { kind: "seat", token });
    const stops = [driveHuman(back, "a"), driveHuman(b, "b")];
    const over = await b.waitRoom((r) => r.status === "over", 60_000);
    stops.forEach((s) => s());
    expect(over).toMatchObject({ tv: false, hostRejoinCode: null });
  }, 70_000);

  it("compresses socket messages", async () => {
    const srv = await boot();
    const c = await TestClient.open(srv);
    clients.push(c);
    expect(c.ws.extensions).toContain("permessage-deflate");
  });

  it("rejects malformed messages and bad hellos", async () => {
    const srv = await boot();
    const { code, a } = await table(srv, 0);
    a.sendRaw("{nope");
    expect((await a.next("reject")).code).toBe("bad_message");
    a.sendRaw(
      JSON.stringify({ t: "action", id: "bad1", action: { type: "fly" } }),
    );
    expect(await a.next("reject")).toMatchObject({
      id: "bad1",
      code: "bad_message",
    });
    a.send({ t: "ping", n: 7 });
    expect((await a.next("pong")).n).toBe(7);

    const early = await TestClient.open(srv);
    clients.push(early);
    early.send({ t: "addBot" });
    expect((await early.next("reject")).code).toBe("bad_message");
    expect(await early.hello("ZZZZ", { kind: "view" })).toMatchObject({
      t: "reject",
      code: "no_room",
    });
    expect(
      await early.hello(code, { kind: "seat", token: "stolen" }),
    ).toMatchObject({ t: "reject", code: "bad_token" });
    expect(await early.hello(code, { kind: "view" }, 999)).toMatchObject({
      t: "reject",
      code: "proto_mismatch",
    });
    await early.closed;
  });

  it("acknowledges a duplicate action id once and applies it once", async () => {
    const srv = await boot();
    const { a, host } = await table(srv, 0);
    const rev = a.room?.rev ?? 0;
    const msg = {
      t: "action",
      id: "dup",
      action: { type: "rollHomeRegion", player: "p0" },
    } as const;
    a.send(msg);
    a.send(msg);
    await a.next("ack", (m) => m.id === "dup");
    await a.next("ack", (m) => m.id === "dup");
    expect(a.room?.rev).toBe(rev + 1);
    const room = await host.waitRoom((r) => r.rev === rev + 1);
    expect(room.game?.log.filter((l) => l.kind === "roll")).toHaveLength(1);
  });

  it("resumes a closed tab and supersedes a second tab", async () => {
    const srv = await boot();
    const { code, a, host } = await table(srv, 0);
    const before = a.room;
    const token = a.token ?? "";
    await a.close();
    await host.waitRoom((r) => r.seats[0]?.connected === false);
    const again = await connect(srv, code, { kind: "seat", token });
    expect(again.role).toBe("seat");
    expect(again.room?.you?.seatIndex).toBe(0);
    expect(again.room?.rev).toBe(before?.rev);
    expect(again.room?.game).toEqual(before?.game);
    await host.waitRoom((r) => r.seats[0]?.connected === true);

    const tab2 = await connect(srv, code, { kind: "seat", token });
    expect((await again.next("bye")).reason).toBe("superseded");
    await again.closed;
    expect(tab2.role).toBe("seat");
  });

  it("moves a seat to a new device with the rejoin code", async () => {
    const srv = await boot();
    const { code, a } = await table(srv, 0);
    const oldToken = a.token ?? "";
    const rejoin = a.room?.you?.rejoinCode ?? "";
    const phone = await connect(srv, code);
    phone.send({
      t: "reclaimSeat",
      rejoinCode: "0000" === rejoin ? "1111" : "0000",
    });
    expect((await phone.next("reject")).code).toBe("bad_code");
    phone.send({ t: "reclaimSeat", rejoinCode: rejoin });
    const cred = await phone.next("credentials");
    expect(cred).toMatchObject({ role: "seat", seatIndex: 0 });
    const welcome = await phone.next("welcome");
    expect(welcome.role).toBe("seat");
    expect(welcome.room.you?.seatIndex).toBe(0);
    expect((await a.next("bye")).reason).toBe("revoked");
    await a.closed;

    const stale = await TestClient.open(srv);
    clients.push(stale);
    expect(
      await stale.hello(code, { kind: "seat", token: oldToken }),
    ).toMatchObject({ code: "bad_token" });
    const fresh = await connect(srv, code, {
      kind: "seat",
      token: cred.token,
    });
    expect(fresh.room?.you?.seatIndex).toBe(0);
  });

  it("rate limits wrong reclaim codes", async () => {
    const srv = await boot();
    const { code, hostRejoinCode } = await table(srv, 0);
    const guesser = await connect(srv, code);
    const wrong = hostRejoinCode === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      guesser.send({ t: "reclaimHost", rejoinCode: wrong });
      expect((await guesser.next("reject")).code).toBe("bad_code");
    }
    guesser.send({ t: "reclaimHost", rejoinCode: hostRejoinCode });
    expect((await guesser.next("reject")).code).toBe("rate_limited");
  });

  it("lets any device take the host role back with the host code", async () => {
    const srv = await boot();
    const { code, host, hostRejoinCode, a } = await table(srv, 0);
    expect(a.room?.hostRejoinCode).toBe(hostRejoinCode);
    const tv = await connect(srv, code);
    expect(tv.room?.hostRejoinCode).toBeNull();
    tv.send({ t: "reclaimHost", rejoinCode: hostRejoinCode });
    expect(await tv.next("credentials")).toMatchObject({ role: "host" });
    expect((await tv.next("welcome")).role).toBe("host");
    expect((await host.next("bye")).reason).toBe("revoked");
    tv.send({ t: "revealCodes" });
    const codes = await tv.next("codes");
    expect(codes.seats.map((s) => s.index)).toEqual([0, 1]);
    a.send({ t: "revealCodes" });
    expect((await a.next("reject")).code).toBe("forbidden");
  });

  it("hands an absent player's turn to a stand-in until they take it back", async () => {
    const clock = new SkewClock();
    const srv = await boot({ clock });
    const { code, a, b, host } = await table(srv, 0);
    expect(a.room && playing(a.room)).toBe(true);
    const token = a.token ?? "";
    await a.close();
    await host.waitRoom((r) => r.seats[0]?.connected === false);

    b.send({ t: "standIn", seatIndex: 0, on: true });
    expect((await b.next("reject")).code).toBe("too_soon");
    clock.skip(STAND_IN_GRACE_MS);
    b.send({ t: "standIn", seatIndex: 0, on: true });
    // The stand-in plays p0 until it's Bo's turn.
    const handed = await host.waitRoom(
      (r) =>
        r.seats[0]?.standIn === true &&
        r.game !== null &&
        actor(r.game) === "p1",
    );
    expect(handed.game?.players[0]?.home).not.toBeNull();

    const back = await connect(srv, code, { kind: "seat", token });
    expect(back.room?.seats[0]?.standIn).toBe(true);
    b.send({ t: "standIn", seatIndex: 0, on: false });
    expect((await b.next("reject")).code).toBe("forbidden");
    back.send({ t: "standIn", seatIndex: 0, on: false });
    await host.waitRoom((r) => r.seats[0]?.standIn === false);
  });

  it("survives a restart: saves on shutdown and resumes from the store", async () => {
    const store = new SlowStore(15);
    const srvA = await boot({ store });
    const { code, host, a, b, hostToken } = await table(srvA, 2);
    const tokenA = a.token ?? "";
    const tokenB = b.token ?? "";
    const stopA = [driveHuman(a, "a"), driveHuman(b, "b")];
    await host.waitRoom((r) => (r.game?.turnNumber ?? 0) >= 6, 30_000);
    stopA.forEach((s) => s());
    await srvA.shutdown();
    expect((await host.next("bye")).reason).toBe("restarting");
    expect((await host.closed).code).toBe(1012);
    const lastRev = host.room?.rev;
    // Everything every client saw is in the store.
    expect((await store.load(code))?.rev).toBe(lastRev);

    const srvB = await boot({ store });
    const host2 = await connect(srvB, code, { kind: "host", token: hostToken });
    const a2 = await connect(srvB, code, { kind: "seat", token: tokenA });
    const b2 = await connect(srvB, code, { kind: "seat", token: tokenB });
    expect(a2.room?.you?.seatIndex).toBe(0);
    expect(b2.room?.you?.seatIndex).toBe(1);
    expect(host2.room?.rev).toBeGreaterThanOrEqual(lastRev ?? 0);
    const stopB = [driveHuman(a2, "a2"), driveHuman(b2, "b2")];
    const over = await host2.waitRoom((r) => r.status === "over", 60_000);
    stopB.forEach((s) => s());
    expect(over.game?.winner).not.toBeNull();
  }, 90_000);

  it("refuses work while shutting down", async () => {
    const store: RoomStore = new MemoryRoomStore();
    const srv = await boot({ store });
    const { a } = await table(srv, 0);
    const done = srv.shutdown();
    a.send({
      t: "action",
      id: "late",
      action: { type: "rollHomeRegion", player: "p0" },
    });
    const reply = await a.next(["reject", "bye"]);
    // Either the command is refused or the bye beats it there.
    expect(reply.t === "reject" ? reply.code : reply.reason).toMatch(
      /^(unavailable|restarting)$/,
    );
    await done;
    const res = await fetch(`${srv.url}/api/rooms`, { method: "POST" }).catch(
      () => null,
    );
    expect(res === null || res.status === 503).toBe(true);
  });
});
