import { geoPath, type GeoPath } from "d3-geo";
import { feature, mesh, neighbors } from "topojson-client";
import {
  REGION_IDS,
  REGIONS,
  projectedSplits,
  regionOfState,
  type RegionId,
} from "../data/regions.ts";
import {
  BOARD_MAX_X,
  BOARD_MAX_Y,
  BOARD_MIN_X,
  BOARD_MIN_Y,
} from "./coords.ts";
import { BOARD } from "../data/board.ts";
import type { LinePattern } from "../data/railroadStyles.ts";
import { FIPS_TO_POSTAL } from "./fips.ts";
import { project } from "../data/geo.ts";
import { legendCells } from "./legend.ts";

type Topology = Parameters<typeof feature>[0];
type GeometryObject = Parameters<typeof neighbors>[0][number];

export type StatesTopology = Topology & {
  objects: {
    states: { type: "GeometryCollection"; geometries: GeometryObject[] };
  };
};

// Neither style has a board edge: the map runs on into the scene background. Classic's is its
// water; realistic's is the muted photo's average edge color, with the photo faded into it.
export const WATER = "#b8cdd3";
export const DEEP = "#121619";
const EDGE_FADE = 40;
const PAPER = "#efe6cf";
const INK = "#3b2a1a";

// How the shared layers (tint, lines, labels) look on each base.
const CLASSIC = {
  tints: [{ blend: "source-over", alpha: 0.82 }],
  stateLine: "rgba(110,90,60,0.35)",
  borders: [{ color: "#8b5a2b", width: 1.6 }],
  coast: "rgba(60,80,90,0.7)",
  labelFill: "rgba(70,45,25,0.42)",
  labelShadow: null,
} as const;

const REALISTIC = {
  // Soft light keeps the terrain; a light color pass makes regions tell apart.
  tints: [
    { blend: "soft-light", alpha: 0.35 },
    { blend: "color", alpha: 0.12 },
  ],
  stateLine: "rgba(255,248,230,0.3)",
  borders: [
    { color: "rgba(20,15,10,0.55)", width: 2.6 },
    { color: "#f4e6c4", width: 1.3 },
  ],
  coast: null,
  labelFill: "rgba(255,246,225,0.8)",
  labelShadow: "rgba(0,0,0,0.75)",
} as const;

// Hand-placed region label centers (lon/lat). Stacked labels put each word on its own line.
const REGION_LABELS: Record<
  RegionId,
  { lon: number; lat: number; stack?: boolean }
> = {
  "North East": { lon: -74.5, lat: 44.6 },
  "South East": { lon: -83.2, lat: 31.9, stack: true },
  "North Central": { lon: -88.7, lat: 45.7, stack: true },
  "South Central": { lon: -99.8, lat: 31.2, stack: true },
  Plains: { lon: -98.4, lat: 38.6 },
  "North West": { lon: -109.6, lat: 47.6 },
  "South West": { lon: -116.1, lat: 38.1, stack: true },
};

function stateRegion(id: string | number | undefined): RegionId | null {
  const postal = FIPS_TO_POSTAL[String(id)];
  return postal ? regionOfState(postal) : null;
}

// The part of a state in one region: inside all `inside` rings and outside all `outside` rings.
type Piece = { region: RegionId; inside: Path2D[]; outside: Path2D[] };

function ringPath(ring: [number, number][]): Path2D {
  const p = new Path2D();
  ring.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}

function statePieces(g: GeometryObject): Piece[] {
  const region = stateRegion(g.id);
  if (!region) return [];
  const postal = FIPS_TO_POSTAL[String(g.id)] ?? "";
  const splits = projectedSplits(postal).map((s) => ({
    region: s.region,
    path: ringPath(s.ring),
  }));
  return [
    { region, inside: [], outside: splits.map((s) => s.path) },
    ...splits.map((s) => ({ region: s.region, inside: [s.path], outside: [] })),
  ];
}

function clipTo(ctx: CanvasRenderingContext2D, piece: Piece) {
  for (const p of piece.inside) ctx.clip(p);
  for (const p of piece.outside) {
    const inverse = new Path2D();
    inverse.rect(
      BOARD_MIN_X,
      BOARD_MIN_Y,
      BOARD_MAX_X - BOARD_MIN_X,
      BOARD_MAX_Y - BOARD_MIN_Y,
    );
    inverse.addPath(p);
    ctx.clip(inverse, "evenodd");
  }
}

// Blends the photo into DEEP along all four edges of the board.
function fadeEdges(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const x0 = BOARD_MIN_X;
  const y0 = BOARD_MIN_Y;
  const sides: [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ][] = [
    [x0, y0, x0 + EDGE_FADE, y0, x0, y0, EDGE_FADE, h],
    [x0 + w, y0, x0 + w - EDGE_FADE, y0, x0 + w - EDGE_FADE, y0, EDGE_FADE, h],
    [x0, y0, x0, y0 + EDGE_FADE, x0, y0, w, EDGE_FADE],
    [x0, y0 + h, x0, y0 + h - EDGE_FADE, x0, y0 + h - EDGE_FADE, w, EDGE_FADE],
  ];
  ctx.save();
  for (const [ax, ay, bx, by, rx, ry, rw, rh] of sides) {
    const g = ctx.createLinearGradient(ax, ay, bx, by);
    g.addColorStop(0, DEEP);
    g.addColorStop(1, "rgba(18,22,25,0)");
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
  }
  ctx.restore();
}

// Draws the printed board. With `imagery` (the baked Blue Marble), it's the realistic style.
export function drawBaseMap(
  topo: StatesTopology,
  width: number,
  imagery?: CanvasImageSource,
): HTMLCanvasElement {
  const boardW = BOARD_MAX_X - BOARD_MIN_X;
  const boardH = BOARD_MAX_Y - BOARD_MIN_Y;
  const k = width / boardW;
  const height = Math.round(boardH * k);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const look = imagery ? REALISTIC : CLASSIC;
  if (!imagery) {
    ctx.fillStyle = WATER;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.setTransform(k, 0, 0, k, -BOARD_MIN_X * k, -BOARD_MIN_Y * k);
  const path = geoPath(null, ctx);
  const geoms = topo.objects.states.geometries.filter(
    (g) => stateRegion(g.id) !== null,
  );
  const pieces = geoms.map(statePieces);

  if (imagery) {
    // Photo everywhere, then mute everything outside the board's states.
    ctx.save();
    ctx.filter = "brightness(1.25)";
    ctx.drawImage(imagery, BOARD_MIN_X, BOARD_MIN_Y, boardW, boardH);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(BOARD_MIN_X, BOARD_MIN_Y, boardW, boardH);
    for (const g of geoms) path(feature(topo, g));
    ctx.clip("evenodd");
    ctx.filter = "saturate(0.35) brightness(0.6)";
    ctx.drawImage(imagery, BOARD_MIN_X, BOARD_MIN_Y, boardW, boardH);
    ctx.restore();
    fadeEdges(ctx, boardW, boardH);
  }

  // Land base, then region tint per state piece.
  geoms.forEach((g, i) => {
    ctx.beginPath();
    path(feature(topo, g));
    if (!imagery) {
      ctx.fillStyle = PAPER;
      ctx.fill();
    }
    for (const piece of pieces[i] ?? []) {
      ctx.save();
      clipTo(ctx, piece);
      ctx.fillStyle = REGIONS[piece.region].fill;
      for (const tint of look.tints) {
        ctx.globalCompositeOperation = tint.blend;
        ctx.globalAlpha = tint.alpha;
        ctx.fill();
      }
      ctx.restore();
    }
  });

  // State lines.
  ctx.beginPath();
  path(
    mesh(
      topo,
      { type: "GeometryCollection", geometries: geoms },
      (a, b) => a !== b,
    ),
  );
  ctx.strokeStyle = look.stateLine;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Region borders: state lines between pieces of different regions, then split lines.
  for (const border of look.borders) {
    ctx.strokeStyle = border.color;
    ctx.lineWidth = border.width;
    strokeRegionBorders(ctx, topo, path, geoms, pieces);
  }

  if (look.coast) {
    ctx.beginPath();
    path(
      mesh(
        topo,
        { type: "GeometryCollection", geometries: geoms },
        (a, b) => a === b,
      ),
    );
    ctx.strokeStyle = look.coast;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  // Region names.
  ctx.save();
  ctx.fillStyle = look.labelFill;
  if (look.labelShadow) {
    ctx.shadowColor = look.labelShadow;
    ctx.shadowBlur = 4 * k;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = 'bold 15px Georgia, "Times New Roman", serif';
  ctx.letterSpacing = "3px";
  for (const r of REGION_IDS) {
    const { lon, lat, stack } = REGION_LABELS[r];
    const [x, y] = project(lon, lat);
    const name = REGIONS[r].name.toUpperCase();
    const lines = stack ? name.split(" ") : [name];
    lines.forEach((line, i) =>
      ctx.fillText(line, x, y + (i - (lines.length - 1) / 2) * 17),
    );
  }
  ctx.restore();

  drawTitle(ctx);
  drawLegend(ctx);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return canvas;
}

function strokeRegionBorders(
  ctx: CanvasRenderingContext2D,
  topo: StatesTopology,
  path: GeoPath,
  geoms: GeometryObject[],
  pieces: Piece[][],
) {
  neighbors(geoms).forEach((adj, i) => {
    const a = geoms[i];
    for (const j of adj) {
      const b = geoms[j];
      if (j <= i || !a || !b) continue;
      for (const pa of pieces[i] ?? []) {
        for (const pb of pieces[j] ?? []) {
          if (pa.region === pb.region) continue;
          ctx.save();
          clipTo(ctx, pa);
          clipTo(ctx, pb);
          ctx.beginPath();
          path(
            mesh(
              topo,
              { type: "GeometryCollection", geometries: [a, b] },
              (x, y) => x !== y,
            ),
          );
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  });
  geoms.forEach((g, i) => {
    const splits = (pieces[i] ?? []).flatMap((p) => p.inside);
    if (!splits.length) return;
    ctx.save();
    ctx.beginPath();
    path(feature(topo, g));
    ctx.clip();
    for (const p of splits) ctx.stroke(p);
    ctx.restore();
  });
}

function drawTitle(ctx: CanvasRenderingContext2D) {
  // Lower-left ocean corner, where the inset states would normally go.
  const x = 40;
  const y = 520;
  ctx.save();
  ctx.font = 'bold 34px Georgia, "Times New Roman", serif';
  ctx.letterSpacing = "2px";
  const boxW = Math.max(200, ctx.measureText("HIGHBALL").width + 20);
  ctx.fillStyle = "rgba(239,230,207,0.9)";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - 10, y - 30, boxW, 56, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#1f4e79";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("HIGHBALL", x, y - 4);
  ctx.font = "italic 9px Georgia, serif";
  ctx.letterSpacing = "1px";
  ctx.fillStyle = INK;
  ctx.fillText("A railroad game of fortune", x + 2, y + 18);
  ctx.restore();
}

export function strokeStyleSample(
  ctx: CanvasRenderingContext2D,
  pattern: LinePattern,
  color: string,
  x: number,
  y: number,
  len: number,
) {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  if (pattern === "solid") {
    ctx.fillRect(x, y - 0.55, len, 1.1);
  } else if (pattern === "dots") {
    for (let i = 0; i <= len; i += 2.6) {
      ctx.beginPath();
      ctx.arc(x + i, y, 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === "squares") {
    for (let i = 0; i <= len; i += 3)
      ctx.fillRect(x + i - 0.75, y - 0.75, 1.5, 1.5);
  } else {
    ctx.lineWidth = 0.65;
    for (let i = 1.6; i <= len; i += 3.2) {
      ctx.beginPath();
      ctx.moveTo(x + i - 1.2, y - 1.1);
      ctx.lineTo(x + i, y);
      ctx.lineTo(x + i - 1.2, y + 1.1);
      ctx.stroke();
    }
  }
}

function drawLegend(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const c of legendCells()) {
    const r = BOARD.railroadById[c.railroad];
    if (!r) continue;
    ctx.fillStyle = "rgba(239,230,207,0.85)";
    ctx.fillRect(c.x, c.y, c.w, c.h);
    strokeStyleSample(ctx, r.pattern, r.color, c.x + 3, c.y + 6, c.w - 6);
    ctx.fillStyle = INK;
    ctx.font = "bold 6.5px Georgia, serif";
    ctx.fillText(r.code, c.x + 3, c.y + 13);
  }
  ctx.restore();
}
