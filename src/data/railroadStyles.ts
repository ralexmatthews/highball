// Each railroad gets a unique color + line pattern. Assigned by code so railroads that meet at the
// same city (or run side by side) look as different as possible.

export const LINE_PATTERNS = ["solid", "squares", "dots", "chevrons"] as const;
export type LinePattern = (typeof LINE_PATTERNS)[number];

// In hue order; neighbors in this list count as "similar".
export const LINE_COLORS = [
  { name: "red", hex: "#d62828" },
  { name: "orange", hex: "#f07800" },
  { name: "yellow", hex: "#e3b800" },
  { name: "green", hex: "#2e9a3a" },
  { name: "teal", hex: "#0e9e9e" },
  { name: "blue", hex: "#1f4fd1" },
  { name: "purple", hex: "#7d3cc4" },
  { name: "pink", hex: "#e0479e" },
] as const;

export interface LineStyle {
  color: string;
  pattern: LinePattern;
}

const SAME_COLOR = 30;
const SIMILAR_COLOR = 3;
const SAME_PATTERN = 2;

interface Slot {
  color: number;
  pattern: number;
}

const SLOTS: Slot[] = LINE_COLORS.flatMap((_c, color) =>
  LINE_PATTERNS.map((_p, pattern) => ({ color, pattern })),
);

function hueGap(a: number, b: number): number {
  const d = Math.abs(a - b);
  return Math.min(d, LINE_COLORS.length - d);
}

function pairCost(a: Slot, b: Slot): number {
  const gap = hueGap(a.color, b.color);
  let c = gap === 0 ? SAME_COLOR : gap === 1 ? SIMILAR_COLOR : 0;
  if (a.pattern === b.pattern) c += SAME_PATTERN;
  return c;
}

// How much two railroads need to look different, keyed "a|b" with a < b.
export type Conflicts = Map<string, number>;

export function conflictKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

const RESTARTS = 60;
const NS = SLOTS.length;
const PAIR = new Float64Array(NS * NS);
for (let a = 0; a < NS; a++)
  for (let b = 0; b < NS; b++) {
    const sa = SLOTS[a];
    const sb = SLOTS[b];
    if (sa && sb) PAIR[a * NS + b] = pairCost(sa, sb);
  }

// Picks a distinct slot per railroad, minimizing summed pair costs weighted by conflict. Greedy
// placement then swaps/moves until stuck, restarted from several deterministic orders; best wins.
export function assignLineStyles(
  ids: readonly string[],
  conflicts: Conflicts,
): Record<string, LineStyle> {
  const n = ids.length;
  if (n > NS) throw new Error(`Only ${NS} line styles for ${n} railroads`);
  const W = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const a = ids[i];
      const b = ids[j];
      if (i !== j && a !== undefined && b !== undefined)
        W[i * n + j] = conflicts.get(conflictKey(a, b)) ?? 0;
    }
  const total = (i: number) => {
    let t = 0;
    for (let j = 0; j < n; j++) t += W[i * n + j] ?? 0;
    return t;
  };
  const base = [...Array(n).keys()].sort(
    (a, b) => total(b) - total(a) || a - b,
  );

  let best: Int32Array | null = null;
  let bestCost = Infinity;
  let seed = 12345;
  const rand = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed / 2 ** 32;
  };
  for (let run = 0; run < RESTARTS; run++) {
    const order = [...base];
    // First run keeps the most-conflicted-first order; later runs shuffle it.
    if (run > 0)
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [order[i], order[j]] = [order[j] as number, order[i] as number];
      }
    const slot = solve(order, W, n);
    let cost = 0;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++)
        cost +=
          (W[i * n + j] ?? 0) *
          (PAIR[(slot[i] ?? 0) * NS + (slot[j] ?? 0)] ?? 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = slot;
    }
  }

  const out: Record<string, LineStyle> = {};
  ids.forEach((id, i) => {
    const s = SLOTS[best?.[i] ?? -1];
    const color = s && LINE_COLORS[s.color];
    const pattern = s && LINE_PATTERNS[s.pattern];
    if (!color || !pattern) throw new Error(`No line style for ${id}`);
    out[id] = { color: color.hex, pattern };
  });
  return out;
}

function solve(
  order: readonly number[],
  W: Float64Array,
  n: number,
): Int32Array {
  const slot = new Int32Array(n).fill(-1);
  const used = new Uint8Array(NS);
  // Cost of railroad i sitting in slot s against everyone placed, ignoring `skip`.
  const costAt = (i: number, s: number, skip = -1) => {
    let c = 0;
    for (let j = 0; j < n; j++) {
      const sj = slot[j] ?? -1;
      if (j === i || j === skip || sj < 0) continue;
      const w = W[i * n + j] ?? 0;
      if (w) c += w * (PAIR[s * NS + sj] ?? 0);
    }
    return c;
  };

  for (const i of order) {
    let pick = -1;
    let pickCost = Infinity;
    for (let s = 0; s < NS; s++) {
      if (used[s]) continue;
      const c = costAt(i, s);
      if (c < pickCost) {
        pickCost = c;
        pick = s;
      }
    }
    slot[i] = pick;
    used[pick] = 1;
  }

  for (let pass = 0; pass < 50; pass++) {
    let improved = false;
    for (const a of order) {
      const sa = slot[a] ?? 0;
      const now = costAt(a, sa);
      for (let s = 0; s < NS; s++) {
        if (used[s] || costAt(a, s) >= now) continue;
        used[sa] = 0;
        used[s] = 1;
        slot[a] = s;
        improved = true;
        break;
      }
      for (const b of order) {
        if (a === b) continue;
        const ca = slot[a] ?? 0;
        const cb = slot[b] ?? 0;
        const before = costAt(a, ca, b) + costAt(b, cb, a);
        const after = costAt(a, cb, b) + costAt(b, ca, a);
        if (after < before) {
          slot[a] = cb;
          slot[b] = ca;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return slot;
}
