import { BOARD, type Board, type BoardEdge } from "../data/board.ts";

export interface CircleMark {
  x: number;
  y: number;
  r: number;
  color: string;
}

export interface RectMark {
  x: number;
  y: number;
  len: number;
  wid: number;
  angle: number;
  color: string;
}

export const LANE = 2.4;
const DOT_CLEAR = 2;

// Lane offset of a railroad on a shared leg, plus the leg's unit normal.
export function edgeOffset(
  board: Board,
  edge: BoardEdge,
): { nx: number; ny: number; off: number } {
  const leg = board.legs[edge.leg];
  if (!leg) return { nx: 0, ny: 0, off: 0 };
  const a = leg.points[0];
  const b = leg.points[leg.points.length - 1];
  if (!a || !b) return { nx: 0, ny: 0, off: 0 };
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const i = leg.railroads.indexOf(edge.railroad);
  const k = leg.railroads.length;
  return { nx: -dy / len, ny: dx / len, off: (i - (k - 1) / 2) * LANE };
}

// Segment endpoints of an edge after lane offset, in map units. `lane` overrides the offset.
export function edgeSegment(
  board: Board,
  edge: BoardEdge,
  lane?: number,
): [number, number, number, number] {
  const { nx, ny, off: own } = edgeOffset(board, edge);
  const off = lane ?? own;
  return [
    edge.ax + nx * off,
    edge.ay + ny * off,
    edge.bx + nx * off,
    edge.by + ny * off,
  ];
}

export function edgeMidpoint(board: Board, edge: BoardEdge): [number, number] {
  const [x1, y1, x2, y2] = edgeSegment(board, edge);
  return [(x1 + x2) / 2, (y1 + y2) / 2];
}

const CHEVRON_SPREAD = 0.75;

// Pattern marks for one edge. `scale` grows marks and spacing alike (bold step markers use it).
export function edgeMarks(
  board: Board,
  edge: BoardEdge,
  scale = 1,
  lane?: number,
): { circles: CircleMark[]; rects: RectMark[] } {
  const circles: CircleMark[] = [];
  const rects: RectMark[] = [];
  const road = board.railroadById[edge.railroad];
  if (!road) return { circles, rects };
  const [x1, y1, x2, y2] = edgeSegment(board, edge, lane);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  // Leave room around dots and cities, but run straight through crossings.
  const clearA = board.nodes[edge.a]?.crossing ? 0 : DOT_CLEAR;
  const clearB = board.nodes[edge.b]?.crossing ? 0 : DOT_CLEAR;
  if (len < clearA + clearB + 0.5) return { circles, rects };
  const ux = dx / len;
  const uy = dy / len;
  const angle = Math.atan2(dy, dx);
  const usable = len - clearA - clearB;
  const color = road.color;
  const at = (t: number): [number, number] => [x1 + ux * t, y1 + uy * t];

  if (road.pattern === "solid") {
    const [x, y] = at(clearA + usable / 2);
    rects.push({ x, y, len: usable, wid: 1.1 * scale, angle, color });
    return { circles, rects };
  }
  const spacing =
    (road.pattern === "dots" ? 2.6 : road.pattern === "squares" ? 3 : 3.2) *
    scale;
  const n = Math.max(1, Math.round(usable / spacing));
  const step = usable / n;
  // Chevrons all point the same general way (east, or south on a due-north line).
  const flip = ux < 0 || (ux === 0 && uy < 0);
  const dir = flip ? angle + Math.PI : angle;
  for (let i = 0; i <= n; i++) {
    if (road.pattern === "chevrons" && i === n) break;
    const t =
      road.pattern === "chevrons"
        ? clearA + (i + 0.5) * step
        : clearA + i * step;
    const [x, y] = at(t);
    if (road.pattern === "dots") circles.push({ x, y, r: 0.8 * scale, color });
    else if (road.pattern === "squares")
      rects.push({ x, y, len: 1.5 * scale, wid: 1.5 * scale, angle, color });
    else {
      const arm = 1.7 * scale;
      // Tip sits ahead of the mark's center so the chevron is centered on it.
      const tipX = x + Math.cos(dir) * arm * 0.35;
      const tipY = y + Math.sin(dir) * arm * 0.35;
      for (const side of [-1, 1]) {
        const a = dir + Math.PI + side * CHEVRON_SPREAD;
        rects.push({
          x: tipX + (Math.cos(a) * arm) / 2,
          y: tipY + (Math.sin(a) * arm) / 2,
          len: arm,
          wid: 0.65 * scale,
          angle: a,
          color,
        });
      }
    }
  }
  return { circles, rects };
}

// Lane offsets that pull apart edges sharing a leg, `spacing` apart in their usual lane order.
// Edges alone on their leg are left out and keep their own lane.
export function spreadLanes(
  board: Board,
  edgeIds: readonly number[],
  spacing: number,
): Map<number, number> {
  const byLeg = new Map<number, BoardEdge[]>();
  for (const id of edgeIds) {
    const e = board.edges[id];
    if (!e) continue;
    byLeg.set(e.leg, [...(byLeg.get(e.leg) ?? []), e]);
  }
  const out = new Map<number, number>();
  for (const [legId, edges] of byLeg) {
    if (edges.length < 2) continue;
    const order = board.legs[legId]?.railroads ?? [];
    edges.sort((a, b) => order.indexOf(a.railroad) - order.indexOf(b.railroad));
    edges.forEach((e, i) =>
      out.set(e.id, (i - (edges.length - 1) / 2) * spacing),
    );
  }
  return out;
}

// Pattern marks for every edge, minus the railroads in `skip`.
export function buildTrackMarks(
  board: Board = BOARD,
  skip?: ReadonlySet<string>,
): {
  circles: CircleMark[];
  rects: RectMark[];
} {
  const circles: CircleMark[] = [];
  const rects: RectMark[] = [];
  for (const edge of board.edges) {
    if (skip?.has(edge.railroad)) continue;
    const m = edgeMarks(board, edge);
    circles.push(...m.circles);
    rects.push(...m.rects);
  }
  return { circles, rects };
}

// Railroad whose drawn track passes closest to a point, within maxDist map units.
export function nearestRailroad(
  board: Board,
  x: number,
  y: number,
  maxDist: number,
): string | null {
  let best: string | null = null;
  let bestD = maxDist;
  for (const edge of board.edges) {
    const [x1, y1, x2, y2] = edgeSegment(board, edge);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    const t =
      len2 === 0
        ? 0
        : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
    const d = Math.hypot(x - (x1 + dx * t), y - (y1 + dy * t));
    if (d < bestD) {
      bestD = d;
      best = edge.railroad;
    }
  }
  return best;
}
