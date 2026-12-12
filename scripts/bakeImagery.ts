// Reprojects NASA Blue Marble (equirectangular) onto the board's Albers map.
// Usage: pnpm bake:imagery <world.topo.bathy.200407.3x21600x10800.jpg>
import sharp from "sharp";
import { flatProjection } from "../src/data/geo.ts";
import {
  BOARD_MAX_X,
  BOARD_MAX_Y,
  BOARD_MIN_X,
  BOARD_MIN_Y,
} from "../src/render/coords.ts";

const OUT = "public/imagery/blue-marble.webp";
const WIDTH = 4096;

const src = process.argv[2];
if (!src) throw new Error("Pass the Blue Marble JPEG path");

const meta = await sharp(src, { limitInputPixels: false }).metadata();
const srcW = meta.width;
const srcH = meta.height;
const pxPerDeg = srcW / 360;

const boardW = BOARD_MAX_X - BOARD_MIN_X;
const boardH = BOARD_MAX_Y - BOARD_MIN_Y;
const k = WIDTH / boardW;
const height = Math.round(boardH * k);

function lonLatAt(px: number, py: number): [number, number] {
  const ll = flatProjection.invert?.([
    BOARD_MIN_X + (px + 0.5) / k,
    BOARD_MIN_Y + (py + 0.5) / k,
  ]);
  if (!ll) throw new Error(`No inverse at ${px},${py}`);
  return ll;
}

// Crop the source to the board's footprint (plus a margin) before decoding it to raw pixels.
let minLon = Infinity;
let maxLon = -Infinity;
let minLat = Infinity;
let maxLat = -Infinity;
for (let i = 0; i <= 64; i++) {
  const t = i / 64;
  for (const [px, py] of [
    [t * WIDTH, 0],
    [t * WIDTH, height],
    [0, t * height],
    [WIDTH, t * height],
  ] as const) {
    const [lon, lat] = lonLatAt(px, py);
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
}
const left = Math.max(0, Math.floor((minLon - 2 + 180) * pxPerDeg));
const top = Math.max(0, Math.floor((90 - maxLat - 2) * pxPerDeg));
const right = Math.min(srcW, Math.ceil((maxLon + 2 + 180) * pxPerDeg));
const bottom = Math.min(srcH, Math.ceil((90 - minLat + 2) * pxPerDeg));
const cropW = right - left;
const cropH = bottom - top;

const raw = await sharp(src, { limitInputPixels: false })
  .extract({ left, top, width: cropW, height: cropH })
  .removeAlpha()
  .raw()
  .toBuffer();

const out = Buffer.alloc(WIDTH * height * 3);
for (let py = 0; py < height; py++) {
  for (let px = 0; px < WIDTH; px++) {
    const [lon, lat] = lonLatAt(px, py);
    // Bilinear sample; source pixel centers sit at half-pixel offsets.
    const sx = Math.min(
      cropW - 1.001,
      Math.max(0, (lon + 180) * pxPerDeg - left - 0.5),
    );
    const sy = Math.min(
      cropH - 1.001,
      Math.max(0, (90 - lat) * pxPerDeg - top - 0.5),
    );
    const x0 = Math.floor(sx);
    const y0 = Math.floor(sy);
    const fx = sx - x0;
    const fy = sy - y0;
    const i00 = (y0 * cropW + x0) * 3;
    const i10 = i00 + 3;
    const i01 = i00 + cropW * 3;
    const i11 = i01 + 3;
    const o = (py * WIDTH + px) * 3;
    for (let c = 0; c < 3; c++) {
      const upper = (raw[i00 + c] ?? 0) * (1 - fx) + (raw[i10 + c] ?? 0) * fx;
      const lower = (raw[i01 + c] ?? 0) * (1 - fx) + (raw[i11 + c] ?? 0) * fx;
      out[o + c] = Math.round(upper * (1 - fy) + lower * fy);
    }
  }
}

await sharp(out, { raw: { width: WIDTH, height, channels: 3 } })
  .webp({ quality: 82 })
  .toFile(OUT);
console.log(`Wrote ${OUT} (${WIDTH}×${height})`);
