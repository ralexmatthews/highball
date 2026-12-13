// Test double for WebSocket: records instances and lets tests drive the server side.
import type { ClientMsg, ServerMsg } from "./protocol.ts";
import type { SocketLike } from "./client.ts";

export class FakeSocket implements SocketLike {
  static instances: FakeSocket[] = [];

  static reset(): void {
    FakeSocket.instances = [];
  }

  static last(): FakeSocket {
    const s = FakeSocket.instances[FakeSocket.instances.length - 1];
    if (!s) throw new Error("no socket");
    return s;
  }

  readonly url: string;
  readyState = 0;
  sent: ClientMsg[] = [];
  closed = false;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeSocket.instances.push(this);
  }

  send(data: string): void {
    if (this.readyState !== 1) throw new Error("not open");
    this.sent.push(JSON.parse(data) as ClientMsg);
  }

  close(): void {
    this.closed = true;
    this.readyState = 3;
  }

  // Server side.
  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }

  deliver(msg: ServerMsg): void {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }

  // The network died: the client hears about it via close.
  fail(): void {
    this.readyState = 3;
    this.onerror?.({});
    this.onclose?.({});
  }

  sentOf<T extends ClientMsg["t"]>(t: T): Extract<ClientMsg, { t: T }>[] {
    return this.sent.filter(
      (m): m is Extract<ClientMsg, { t: T }> => m.t === t,
    );
  }
}

export class FakeEvents {
  visibilityState = "visible";
  private listeners = new Map<string, Set<(ev: Event) => void>>();

  addEventListener(type: string, cb: (ev: Event) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(cb);
  }

  removeEventListener(type: string, cb: (ev: Event) => void): void {
    this.listeners.get(type)?.delete(cb);
  }

  fire(type: string): void {
    for (const cb of this.listeners.get(type) ?? []) cb({ type } as Event);
  }

  count(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

export class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  writes: string[] = [];

  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(i: number): string | null {
    return [...this.map.keys()][i] ?? null;
  }
  removeItem(key: string): void {
    this.writes.push(key);
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.writes.push(key);
    this.map.set(key, String(value));
  }
}
