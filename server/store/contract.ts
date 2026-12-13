import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ROOM_DATA_VERSION, type RoomData } from "../roomTypes.ts";
import type { RoomStore } from "./types.ts";

export function sampleRoom(over: Partial<RoomData> = {}): RoomData {
  return {
    v: ROOM_DATA_VERSION,
    code: "ABCD",
    createdAt: 1_000,
    updatedAt: 1_000,
    hostTokenHash: "h",
    hostRejoinCode: "123456",
    config: { declareAmount: 200_000, speed: "normal", mapStyle: "classic" },
    seats: [
      {
        name: "Mom",
        color: "red",
        kind: "human",
        tokenHash: "t",
        rejoinCode: "1234",
        standIn: false,
        prefs: { autoRoute: false, auctionDropout: null },
        lastActionId: null,
      },
    ],
    rev: 1,
    game: null,
    status: "lobby",
    ...over,
  };
}

// Behaviour every RoomStore must share. Each implementation's test calls this.
export function describeRoomStore(
  name: string,
  make: () => Promise<RoomStore>,
): void {
  describe(`RoomStore: ${name}`, () => {
    let store: RoomStore;
    beforeEach(async () => {
      store = await make();
    });
    afterEach(async () => {
      await store.close();
    });

    it("round-trips a room", async () => {
      const room = sampleRoom();
      await store.save(room);
      expect(await store.load("ABCD")).toEqual(room);
      expect(await store.load("ZZZZ")).toBeNull();
    });

    it("never overwrites a newer rev", async () => {
      await store.save(sampleRoom({ rev: 5, status: "playing" }));
      await store.save(sampleRoom({ rev: 4, status: "lobby" }));
      await store.save(sampleRoom({ rev: 5, status: "over" }));
      expect((await store.load("ABCD"))?.status).toBe("playing");
      await store.save(sampleRoom({ rev: 6, status: "over" }));
      expect((await store.load("ABCD"))?.status).toBe("over");
    });

    it("deletes", async () => {
      await store.save(sampleRoom());
      await store.delete("ABCD");
      expect(await store.load("ABCD")).toBeNull();
    });

    it("sweeps rooms idle since before the cutoff", async () => {
      await store.save(sampleRoom({ code: "OLDD", updatedAt: 100 }));
      await store.save(sampleRoom({ code: "NEWW", updatedAt: 900 }));
      expect(await store.sweep(500)).toBe(1);
      expect(await store.load("OLDD")).toBeNull();
      expect(await store.load("NEWW")).not.toBeNull();
    });
  });
}
