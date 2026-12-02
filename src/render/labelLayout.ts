// Greedy placement of city name labels beside their squares, in map units.

export type Dir = "r" | "l" | "u" | "d";

export interface LabelItem {
  id: string;
  x: number;
  y: number;
  // Half the city square's size plus a small gap.
  half: number;
  w: number;
  h: number;
  // Bigger cities are placed first and get first pick.
  priority: number;
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface LayoutObstacles {
  squares: { x: number; y: number; half: number }[];
  segments: [number, number, number, number][];
  bounds: Rect;
}

const DIRS: Dir[] = ["r", "l", "u", "d"];
const DIR_COST: Record<Dir, number> = { r: 0, l: 1, u: 2, d: 2 };
const OVERLAP_COST = 1000;
const OUTSIDE_COST = 100_000;
const CROSSING_COST = 3;

export function labelRect(item: LabelItem, dir: Dir): Rect {
  const { x, y, half, w, h } = item;
  if (dir === "r")
    return { x0: x + half, y0: y - h / 2, x1: x + half + w, y1: y + h / 2 };
  if (dir === "l")
    return { x0: x - half - w, y0: y - h / 2, x1: x - half, y1: y + h / 2 };
  if (dir === "u")
    return { x0: x - w / 2, y0: y - half - h, x1: x + w / 2, y1: y - half };
  return { x0: x - w / 2, y0: y + half, x1: x + w / 2, y1: y + half + h };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

function segmentHitsRect(
  [x1, y1, x2, y2]: [number, number, number, number],
  r: Rect,
): boolean {
  // Liang–Barsky clip.
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const edges: [number, number][] = [
    [-dx, x1 - r.x0],
    [dx, r.x1 - x1],
    [-dy, y1 - r.y0],
    [dy, r.y1 - y1],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

export function placeLabels(
  items: LabelItem[],
  obstacles: LayoutObstacles,
): Map<string, Rect> {
  const placed = new Map<string, Rect>();
  const squares = obstacles.squares.map((s) => ({
    x0: s.x - s.half,
    y0: s.y - s.half,
    x1: s.x + s.half,
    y1: s.y + s.half,
  }));
  const order = [...items].sort(
    (a, b) => b.priority - a.priority || (a.id < b.id ? -1 : 1),
  );
  for (const item of order) {
    let best: Rect | null = null;
    let bestCost = Infinity;
    for (const dir of DIRS) {
      const r = labelRect(item, dir);
      let cost = DIR_COST[dir];
      const b = obstacles.bounds;
      if (r.x0 < b.x0 || r.y0 < b.y0 || r.x1 > b.x1 || r.y1 > b.y1)
        cost += OUTSIDE_COST;
      for (const other of placed.values())
        if (rectsOverlap(r, other)) cost += OVERLAP_COST;
      for (const sq of squares) if (rectsOverlap(r, sq)) cost += OVERLAP_COST;
      for (const seg of obstacles.segments)
        if (segmentHitsRect(seg, r)) cost += CROSSING_COST;
      if (cost < bestCost) {
        bestCost = cost;
        best = r;
      }
    }
    if (best) placed.set(item.id, best);
  }
  return placed;
}
