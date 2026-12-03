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

// Segment endpoints of an edge after lane offset, in map units.
export function edgeSegment(
  board: Board,
  edge: BoardEdge,
): [number, number, number, number] {
  const { nx, ny, off } = edgeOffset(board, edge);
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

export function buildTrackMarks(board: Board = BOARD): {
  circles: CircleMark[];
  rects: RectMark[];
} {
  const circles: CircleMark[] = [];
  const rects: RectMark[] = [];
  for (const edge of board.edges) {
    const road = board.railroadById[edge.railroad];
    if (!road) continue;
    const [x1, y1, x2, y2] = edgeSegment(board, edge);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    // Leave room around dots and cities, but run straight through crossings.
    const clearA = board.nodes[edge.a]?.crossing ? 0 : DOT_CLEAR;
    const clearB = board.nodes[edge.b]?.crossing ? 0 : DOT_CLEAR;
    if (len < clearA + clearB + 0.5) continue;
    const ux = dx / len;
    const uy = dy / len;
    const angle = Math.atan2(dy, dx);
    const usable = len - clearA - clearB;
    const spacing =
      road.style === "dots" ? 2.6 : road.style === "dashes" ? 3.8 : 3;
    const n = Math.max(1, Math.round(usable / spacing));
    const step = usable / n;
    for (let i = 0; i <= n; i++) {
      const t = clearA + i * step;
      const x = x1 + ux * t;
      const y = y1 + uy * t;
      const color = road.color;
      if (road.style === "dots") circles.push({ x, y, r: 0.8, color });
      else if (road.style === "squares")
        rects.push({ x, y, len: 1.5, wid: 1.5, angle, color });
      else if (road.style === "dashes") {
        if (i < n)
          rects.push({
            x: x + ux * step * 0.5,
            y: y + uy * step * 0.5,
            len: step * 0.62,
            wid: 1,
            angle,
            color,
          });
      } else if (i % 2 === 0)
        rects.push({ x, y, len: 2.2, wid: 1, angle, color });
      else circles.push({ x, y, r: 0.7, color });
    }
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
