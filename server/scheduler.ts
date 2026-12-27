import type { Action, PlayerId } from "../src/engine/index.ts";
import { seatPlayerId } from "../src/net/protocol.ts";
import { nextAutoAction, type SeatAuto } from "../src/store/automation.ts";
import { hasTv } from "./room.ts";
import type { RoomData } from "./roomTypes.ts";

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export interface SchedulerTarget {
  // The room as it is now, if it's still live.
  current(code: string): RoomData | undefined;
  submit(code: string, action: Action): void;
}

export interface SchedulerOptions {
  // Multiplies every automation delay; tests use 0.
  delayScale?: number;
}

export function seatAutoFor(room: RoomData, id: PlayerId): SeatAuto {
  const seat = room.seats.find((_, i) => seatPlayerId(i) === id);
  return {
    autoRoute: seat?.prefs.autoRoute ?? false,
    auctionDropout: seat?.prefs.auctionDropout ?? null,
    standIn: seat?.standIn ?? false,
  };
}

// One timer per room, tagged with the rev it was armed at. Any accepted command re-arms it, so
// a timer only fires for the state it was planned against.
export class BotScheduler {
  private readonly clock: Clock;
  private readonly target: SchedulerTarget;
  private readonly delayScale: number;
  private readonly timers = new Map<string, { handle: unknown; rev: number }>();
  private stopped = false;

  constructor(
    clock: Clock,
    target: SchedulerTarget,
    opts: SchedulerOptions = {},
  ) {
    this.clock = clock;
    this.target = target;
    this.delayScale = opts.delayScale ?? 1;
  }

  arm(room: RoomData): void {
    this.cancel(room.code);
    if (this.stopped || room.status !== "playing" || room.game === null) return;
    const next = nextAutoAction(room.game, {
      speed: room.config.speed,
      seat: (id) => seatAutoFor(room, id),
      // Phones only show their own rolls.
      revealPause: hasTv(room),
    });
    if (next === null) return;
    const { code, rev } = room;
    const handle = this.clock.setTimeout(
      () => {
        if (this.timers.get(code)?.handle !== handle) return;
        this.timers.delete(code);
        if (this.target.current(code)?.rev !== rev) return;
        this.target.submit(code, next.action);
      },
      Math.round(next.delay * this.delayScale),
    );
    this.timers.set(code, { handle, rev });
  }

  cancel(code: string): void {
    const t = this.timers.get(code);
    if (t === undefined) return;
    this.clock.clearTimeout(t.handle);
    this.timers.delete(code);
  }

  // Rev the room's pending timer was armed at, if any.
  pending(code: string): number | null {
    return this.timers.get(code)?.rev ?? null;
  }

  stop(): void {
    this.stopped = true;
    for (const code of [...this.timers.keys()]) this.cancel(code);
  }
}
