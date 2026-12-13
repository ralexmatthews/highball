// Per-room credentials so a reload, a killed tab or a locked phone lands back in the same seat.
// Kept apart from the single-player save, which online play never touches.

export const SESSION_KEY = "highball.mp.v1";
export const SESSION_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export type SessionRole = "host" | "seat";

export interface RoomSession {
  role: SessionRole;
  token: string;
  seatIndex?: number;
  savedAt: number;
}

export interface LastRoom {
  code: string;
  kind: "seat" | "tv";
  savedAt: number;
}

interface SessionData {
  // A device can hold both a host and a seat token for one room (e.g. TV plus a test tab).
  rooms: Record<string, Partial<Record<SessionRole, RoomSession>>>;
  lastRoom: LastRoom | null;
}

export interface SessionStore {
  get(code: string, role: SessionRole): RoomSession | null;
  set(code: string, session: Omit<RoomSession, "savedAt">): void;
  clear(code: string, role?: SessionRole): void;
  lastRoom(): LastRoom | null;
  setLastRoom(room: { code: string; kind: "seat" | "tv" } | null): void;
}

export interface SessionStoreOptions {
  storage?: () => Storage | null;
  now?: () => number;
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseSession(v: unknown, role: SessionRole): RoomSession | null {
  if (!isObj(v) || v.role !== role) return null;
  if (typeof v.token !== "string" || !v.token) return null;
  if (typeof v.savedAt !== "number" || !Number.isFinite(v.savedAt)) return null;
  const s: RoomSession = { role, token: v.token, savedAt: v.savedAt };
  if (typeof v.seatIndex === "number") s.seatIndex = v.seatIndex;
  return s;
}

function parseData(raw: string | null, now: number): SessionData {
  const data: SessionData = { rooms: {}, lastRoom: null };
  if (!raw) return data;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return data;
  }
  if (!isObj(json)) return data;
  const fresh = (t: number) => now - t <= SESSION_MAX_AGE_MS;
  if (isObj(json.rooms)) {
    for (const [code, entry] of Object.entries(json.rooms)) {
      if (!isObj(entry)) continue;
      const out: Partial<Record<SessionRole, RoomSession>> = {};
      for (const role of ["host", "seat"] as const) {
        const s = parseSession(entry[role], role);
        if (s && fresh(s.savedAt)) out[role] = s;
      }
      if (out.host || out.seat) data.rooms[code] = out;
    }
  }
  const lr = json.lastRoom;
  if (
    isObj(lr) &&
    typeof lr.code === "string" &&
    (lr.kind === "seat" || lr.kind === "tv") &&
    typeof lr.savedAt === "number" &&
    fresh(lr.savedAt)
  )
    data.lastRoom = { code: lr.code, kind: lr.kind, savedAt: lr.savedAt };
  return data;
}

export function createSessionStore(
  opts: SessionStoreOptions = {},
): SessionStore {
  const getStorage = opts.storage ?? defaultStorage;
  const now = opts.now ?? Date.now;
  // Fallback when storage is missing or blocked, so the current page still remembers its token.
  let memory: SessionData = { rooms: {}, lastRoom: null };

  function read(): SessionData {
    let raw: string | null = null;
    let ok = false;
    try {
      const s = getStorage();
      if (s) {
        raw = s.getItem(SESSION_KEY);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) return parseData(JSON.stringify(memory), now());
    return parseData(raw, now());
  }

  function write(data: SessionData) {
    memory = data;
    try {
      getStorage()?.setItem(SESSION_KEY, JSON.stringify(data));
    } catch {
      // Full or blocked: the in-memory copy still covers this page.
    }
  }

  return {
    get(code, role) {
      return read().rooms[code]?.[role] ?? null;
    },
    set(code, session) {
      const data = read();
      const entry = { ...data.rooms[code] };
      const s: RoomSession = {
        role: session.role,
        token: session.token,
        savedAt: now(),
      };
      if (session.seatIndex !== undefined) s.seatIndex = session.seatIndex;
      entry[session.role] = s;
      data.rooms[code] = entry;
      write(data);
    },
    clear(code, role) {
      const data = read();
      const entry = data.rooms[code];
      if (!entry) return;
      if (role) {
        const next = { ...entry };
        delete next[role];
        if (next.host || next.seat) data.rooms[code] = next;
        else delete data.rooms[code];
      } else delete data.rooms[code];
      write(data);
    },
    lastRoom() {
      return read().lastRoom;
    },
    setLastRoom(room) {
      const data = read();
      data.lastRoom = room
        ? { code: room.code, kind: room.kind, savedAt: now() }
        : null;
      write(data);
    },
  };
}
