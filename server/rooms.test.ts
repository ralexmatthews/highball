import { describe, expect, it } from "vitest";
import type { ByeReason, ServerMsg } from "../src/net/protocol.ts";
import { SWEEP_INTERVAL_MS } from "./config.ts";
import { RoomManager, type RoomClient } from "./rooms.ts";
import type { RoomData } from "./roomTypes.ts";
import { MemoryRoomStore } from "./store/memory.ts";
import type { RoomStore } from "./store/types.ts";
import { FakeClock } from "./testing/fakeClock.ts";

function fakeClient(ip = "10.0.0.1") {
  const msgs: ServerMsg[] = [];
  const byes: ByeReason[] = [];
  const client: RoomClient = {
    ip,
    send: (m) => msgs.push(m),
    bye: (r) => byes.push(r),
  };
  return { client, msgs, byes };
}

// Saves wait until the test releases them.
class GatedStore implements RoomStore {
  readonly inner = new MemoryRoomStore();
  readonly gates: (() => void)[] = [];
  saved: number[] = [];
  inFlight = 0;
  maxInFlight = 0;
  load(code: string) {
    return this.inner.load(code);
  }
  async save(room: RoomData) {
    this.inFlight++;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    await new Promise<void>((r) => this.gates.push(r));
    await this.inner.save(room);
    this.saved.push(room.rev);
    this.inFlight--;
  }
  delete(code: string) {
    return this.inner.delete(code);
  }
  sweep(before: number) {
    return this.inner.sweep(before);
  }
  async close() {}
  async release() {
    this.gates.shift()?.();
    await tick();
  }
}

const tick = () => new Promise((r) => setImmediate(r));

describe("RoomManager", () => {
  it("coalesces saves: one in flight, then the latest rev", async () => {
    const store = new GatedStore();
    const manager = new RoomManager({ store, clock: new FakeClock() });
    const creating = manager.create({});
    await tick();
    await store.release();
    const { code, hostToken } = await creating;
    const host = fakeClient();
    await manager.attach(code, host.client, {
      kind: "host",
      token: hostToken!,
    });
    for (let i = 0; i < 3; i++) manager.command(host.client, { t: "addBot" });
    expect(store.inFlight).toBe(1);
    await store.release();
    expect(store.inFlight).toBe(1);
    const flushed = manager.flush();
    await store.release();
    await flushed;
    expect(store.maxInFlight).toBe(1);
    expect(store.saved).toEqual([1, 2, 4]);
    expect((await store.inner.load(code))?.seats).toHaveLength(3);
  });

  it("evicts idle rooms and reloads them on demand", async () => {
    const clock = new FakeClock();
    const store = new MemoryRoomStore();
    const manager = new RoomManager({ store, clock });
    manager.startSweeping();
    const idle = await manager.create({});
    const busy = await manager.create({});
    const tv = fakeClient();
    await manager.attach(busy.code, tv.client, { kind: "view" });
    clock.advance(SWEEP_INTERVAL_MS);
    await tick();
    expect(manager.liveCodes()).toEqual([busy.code]);
    expect(await store.load(idle.code)).not.toBeNull();
    const back = fakeClient();
    const r = await manager.attach(idle.code, back.client, {
      kind: "host",
      token: idle.hostToken!,
    });
    expect(r.ok).toBe(true);
    expect(back.msgs[0]).toMatchObject({ t: "welcome", role: "host" });
    manager.halt();
  });

  it("sweeps rooms older than the TTL from the store", async () => {
    const clock = new FakeClock();
    const store = new MemoryRoomStore();
    const manager = new RoomManager({ store, clock, roomTtlMs: 1_000 });
    const { code } = await manager.create({});
    clock.advance(2_000);
    await manager.sweep();
    expect(await store.load(code)).toBeNull();
  });

  it("tracks presence and how long a seat has been away", async () => {
    const clock = new FakeClock();
    const manager = new RoomManager({ store: new MemoryRoomStore(), clock });
    const { code, hostToken } = await manager.create({});
    const host = fakeClient();
    await manager.attach(code, host.client, {
      kind: "host",
      token: hostToken!,
    });
    const phone = fakeClient();
    await manager.attach(code, phone.client, { kind: "view" });
    manager.command(phone.client, { t: "join", name: "Ann", color: "red" });
    expect(phone.msgs.map((m) => m.t)).toEqual([
      "welcome",
      "credentials",
      "welcome",
    ]);
    manager.command(host.client, { t: "addBot" });
    manager.command(host.client, { t: "start" });
    manager.detach(phone.client);
    expect(host.msgs.at(-1)).toEqual({
      t: "presence",
      seats: [false, true],
      hostConnected: true,
    });
    manager.command(host.client, { t: "standIn", seatIndex: 0, on: true });
    expect(host.msgs.at(-1)).toMatchObject({ t: "reject", code: "too_soon" });
    clock.advance(5_000);
    manager.command(host.client, { t: "standIn", seatIndex: 0, on: true });
    expect(host.msgs.at(-1)).toMatchObject({ t: "room" });
    manager.halt();
  });
});
