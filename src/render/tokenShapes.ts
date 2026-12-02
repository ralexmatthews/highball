import { ExtrudeGeometry, Shape } from "three";
import type { TrainKind } from "../engine/index.ts";

// Side profiles in token units (length ~1 along +x = front, height along +y).
const PROFILES: Record<TrainKind, [number, number][]> = {
  freight: [
    [0, 0],
    [1, 0],
    [1, 0.18],
    [0.92, 0.3],
    [0.86, 0.3],
    [0.86, 0.46],
    [0.76, 0.46],
    [0.76, 0.34],
    [0.38, 0.34],
    [0.38, 0.56],
    [0.04, 0.56],
    [0.04, 0.5],
    [0, 0.5],
  ],
  express: [
    [0, 0],
    [1.3, 0],
    [1.3, 0.18],
    [1.22, 0.3],
    [1.16, 0.3],
    [1.16, 0.46],
    [1.06, 0.46],
    [1.06, 0.34],
    [0.68, 0.34],
    [0.68, 0.56],
    [0.36, 0.56],
    [0.36, 0.38],
    [0, 0.38],
  ],
  superchief: [
    [0, 0],
    [1.3, 0],
    [1.36, 0.08],
    [1.34, 0.22],
    [1.22, 0.4],
    [1.08, 0.5],
    [0.08, 0.5],
    [0, 0.44],
  ],
};

const cache = new Map<TrainKind, ExtrudeGeometry>();

export function tokenGeometry(kind: TrainKind): ExtrudeGeometry {
  const hit = cache.get(kind);
  if (hit) return hit;
  const pts = PROFILES[kind];
  const shape = new Shape();
  pts.forEach(([x, y], i) =>
    i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y),
  );
  shape.closePath();
  const geo = new ExtrudeGeometry(shape, {
    depth: 0.32,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (bb)
    geo.translate(
      -(bb.max.x + bb.min.x) / 2,
      -bb.min.y,
      -(bb.max.z + bb.min.z) / 2,
    );
  cache.set(kind, geo);
  return geo;
}
