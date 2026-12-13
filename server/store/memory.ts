import type { RoomData } from "../roomTypes.ts";
import type { RoomStore } from "./types.ts";

// JSON copies on the way in and out, so callers can't share references with the store
// and anything non-serializable fails here the same way it would in Postgres.
export class MemoryRoomStore implements RoomStore {
  private rooms = new Map<string, string>();

  async load(code: string): Promise<RoomData | null> {
    const raw = this.rooms.get(code);
    return raw === undefined ? null : (JSON.parse(raw) as RoomData);
  }

  async save(room: RoomData): Promise<void> {
    const prev = await this.load(room.code);
    if (prev && prev.rev >= room.rev) return;
    this.rooms.set(room.code, JSON.stringify(room));
  }

  async delete(code: string): Promise<void> {
    this.rooms.delete(code);
  }

  async sweep(before: number): Promise<number> {
    let n = 0;
    for (const [code, raw] of this.rooms) {
      if ((JSON.parse(raw) as RoomData).updatedAt < before) {
        this.rooms.delete(code);
        n++;
      }
    }
    return n;
  }

  async close(): Promise<void> {}
}
