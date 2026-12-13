import type { RoomData } from "../roomTypes.ts";

export interface RoomStore {
  load(code: string): Promise<RoomData | null>;
  // Upsert. A save whose rev is not newer than the stored one is ignored.
  save(room: RoomData): Promise<void>;
  delete(code: string): Promise<void>;
  // Deletes rooms last updated before `before` (epoch ms); returns how many.
  sweep(before: number): Promise<number>;
  close(): Promise<void>;
}
