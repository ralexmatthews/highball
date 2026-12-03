import { geoPath } from "d3-geo";
import { feature, merge, mesh } from "topojson-client";
import {
  REGION_IDS,
  REGIONS,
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
import { legendCells } from "./legend.ts";

type Topology = Parameters<typeof feature>[0];
type GeometryObject = Extract<Parameters<typeof merge>[1], unknown[]>[number];

export type StatesTopology = Topology & {
  objects: {
    states: { type: "GeometryCollection"; geometries: GeometryObject[] };
  };
};

const WATER = "#b8cdd3";
const PAPER = "#efe6cf";
const REGION_BORDER = "#8b5a2b";
const INK = "#3b2a1a";

// Hand-placed region label positions (map units).
const REGION_LABELS: Record<RegionId, { x: number; y: number; rot?: number }> =
  {
    "North East": { x: 850, y: 95 },
    "South East": { x: 745, y: 380 },
    "North Central": { x: 650, y: 150 },
    "South Central": { x: 470, y: 455 },
    Plains: { x: 455, y: 200 },
    "North West": { x: 250, y: 300 },
    "South West": { x: 70, y: 260, rot: -Math.PI / 2.4 },
  };

function stateRegion(id: string | number | undefined): RegionId | null {
  const postal = FIPS_TO_POSTAL[String(id)];
  return postal ? regionOfState(postal) : null;
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // Cheap deterministic paper grain.
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  ctx.save();
  for (let i = 0; i < (w * h) / 900; i++) {
    ctx.fillStyle = `rgba(90,70,40,${0.02 + rand() * 0.04})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
  }
  ctx.restore();
}

export function drawBaseMap(
  topo: StatesTopology,
  width: number,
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

  ctx.fillStyle = WATER;
  ctx.fillRect(0, 0, width, height);
  speckle(ctx, width, height);

  ctx.setTransform(k, 0, 0, k, -BOARD_MIN_X * k, -BOARD_MIN_Y * k);
  const path = geoPath(null, ctx);
  const geoms = topo.objects.states.geometries.filter(
    (g) => stateRegion(g.id) !== null,
  );

  // Land base, then region tint per state.
  for (const g of geoms) {
    const region = stateRegion(g.id);
    if (!region) continue;
    ctx.beginPath();
    path(feature(topo, g));
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = REGIONS[region].fill;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // State lines.
  ctx.beginPath();
  path(
    mesh(
      topo,
      { type: "GeometryCollection", geometries: geoms },
      (a, b) => a !== b,
    ),
  );
  ctx.strokeStyle = "rgba(110,90,60,0.35)";
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Region borders.
  for (const r of REGION_IDS) {
    const members = geoms.filter((g) => stateRegion(g.id) === r);
    ctx.beginPath();
    path(merge(topo, members));
    ctx.strokeStyle = REGION_BORDER;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Coastline.
  ctx.beginPath();
  path(
    mesh(
      topo,
      { type: "GeometryCollection", geometries: geoms },
      (a, b) => a === b,
    ),
  );
  ctx.strokeStyle = "rgba(60,80,90,0.7)";
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Region names.
  ctx.fillStyle = "rgba(70,45,25,0.42)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const r of REGION_IDS) {
    const pos = REGION_LABELS[r];
    ctx.save();
    ctx.translate(pos.x, pos.y);
    if (pos.rot) ctx.rotate(pos.rot);
    ctx.font = 'bold 15px Georgia, "Times New Roman", serif';
    ctx.letterSpacing = "3px";
    ctx.fillText(REGIONS[r].name.toUpperCase(), 0, 0);
    ctx.restore();
  }

  drawTitle(ctx);
  drawLegend(ctx);
  // Border frame.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.strokeRect(BOARD_MIN_X + 4, BOARD_MIN_Y + 4, boardW - 8, boardH - 8);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return canvas;
}

function drawTitle(ctx: CanvasRenderingContext2D) {
  // Lower-left ocean corner, where the inset states would normally go.
  const x = 40;
  const y = 520;
  ctx.save();
  ctx.fillStyle = "rgba(239,230,207,0.9)";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - 10, y - 30, 200, 56, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#1f4e79";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = 'bold 34px Georgia, "Times New Roman", serif';
  ctx.letterSpacing = "2px";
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
