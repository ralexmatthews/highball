import { describe, expect, it } from "vitest";
import { MemoryStorage } from "./fakeSocket.ts";
import {
  createSessionStore,
  SESSION_KEY,
  SESSION_MAX_AGE_MS,
} from "./session.ts";

function setup() {
  const storage = new MemoryStorage();
  let t = 1_000_000;
  const store = createSessionStore({ storage: () => storage, now: () => t });
  return { storage, store, advance: (ms: number) => (t += ms) };
}

describe("session store", () => {
  it("stores host and seat tokens per room", () => {
    const { store } = setup();
    store.set("ABCD", { role: "host", token: "h" });
    store.set("ABCD", { role: "seat", token: "s", seatIndex: 2 });
    expect(store.get("ABCD", "host")?.token).toBe("h");
    expect(store.get("ABCD", "seat")).toMatchObject({
      token: "s",
      seatIndex: 2,
    });
    store.clear("ABCD", "seat");
    expect(store.get("ABCD", "seat")).toBeNull();
    expect(store.get("ABCD", "host")?.token).toBe("h");
    store.clear("ABCD");
    expect(store.get("ABCD", "host")).toBeNull();
  });

  it("remembers the last room", () => {
    const { store } = setup();
    expect(store.lastRoom()).toBeNull();
    store.setLastRoom({ code: "ABCD", kind: "seat" });
    expect(store.lastRoom()).toMatchObject({ code: "ABCD", kind: "seat" });
    store.setLastRoom(null);
    expect(store.lastRoom()).toBeNull();
  });

  it("prunes old entries", () => {
    const { store, storage, advance } = setup();
    store.set("OLDY", { role: "seat", token: "o" });
    store.setLastRoom({ code: "OLDY", kind: "seat" });
    advance(SESSION_MAX_AGE_MS + 1);
    store.set("NEWW", { role: "seat", token: "n" });
    expect(store.get("OLDY", "seat")).toBeNull();
    expect(store.lastRoom()).toBeNull();
    expect(storage.getItem(SESSION_KEY)).not.toContain("OLDY");
  });

  it("tolerates corrupt data", () => {
    for (const raw of [
      "{nope",
      "[]",
      "null",
      '{"rooms":5}',
      '{"rooms":{"ABCD":{"seat":{"token":1}}}}',
    ]) {
      const { store, storage } = setup();
      storage.setItem(SESSION_KEY, raw);
      expect(store.get("ABCD", "seat")).toBeNull();
      expect(store.lastRoom()).toBeNull();
      store.set("ABCD", { role: "seat", token: "s" });
      expect(store.get("ABCD", "seat")?.token).toBe("s");
    }
  });

  it("works in memory when storage is missing or throws", () => {
    const missing = createSessionStore({ storage: () => null });
    missing.set("ABCD", { role: "host", token: "h" });
    expect(missing.get("ABCD", "host")?.token).toBe("h");

    const blocked = createSessionStore({
      storage: () => {
        throw new Error("SecurityError");
      },
    });
    blocked.set("ABCD", { role: "seat", token: "s" });
    blocked.setLastRoom({ code: "ABCD", kind: "seat" });
    expect(blocked.get("ABCD", "seat")?.token).toBe("s");
    expect(blocked.lastRoom()?.code).toBe("ABCD");
  });
});
