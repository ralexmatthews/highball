import { useEffect, useMemo } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  SRGBColorSpace,
} from "three";
import { BOARD, nodeOfCity } from "../data/board.ts";
import { CITIES } from "../data/cities.ts";
import {
  BOARD_MAX_X,
  BOARD_MAX_Y,
  BOARD_MIN_X,
  BOARD_MIN_Y,
  LAYER,
  toWorld,
} from "./coords.ts";
import { placeLabels, type LabelItem } from "./labelLayout.ts";
import { CITY_SIZE } from "./shared.ts";
import { edgeSegment } from "./trackGeometry.ts";

const FONT_PX = 44;
const LABEL_H = 7; // map units

export function Labels() {
  const { geometry, texture } = useMemo(() => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const font = `600 ${FONT_PX}px Georgia, "Times New Roman", serif`;
    const pad = 6;
    const rowH = FONT_PX + pad * 2;
    const atlasW = 2048;
    const sizes = CITIES.map((c) => {
      if (ctx) ctx.font = font;
      return Math.ceil(
        (ctx?.measureText(c.name).width ?? c.name.length * 22) + pad * 2,
      );
    });
    let x = 0;
    let y = 0;
    const slots = sizes.map((w) => {
      if (x + w > atlasW) {
        x = 0;
        y += rowH;
      }
      const slot = { x, y, w };
      x += w;
      return slot;
    });
    canvas.width = atlasW;
    canvas.height = 2 ** Math.ceil(Math.log2(y + rowH));
    if (ctx) {
      ctx.font = font;
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      CITIES.forEach((c, i) => {
        const s = slots[i];
        if (!s) return;
        ctx.lineWidth = 8;
        ctx.strokeStyle = "rgba(245,238,220,0.85)";
        ctx.strokeText(c.name, s.x + pad, s.y + rowH / 2);
        ctx.fillStyle = "#1a140e";
        ctx.fillText(c.name, s.x + pad, s.y + rowH / 2);
      });
    }
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 8;

    const items: LabelItem[] = [];
    const squares: { x: number; y: number; half: number }[] = [];
    CITIES.forEach((c, i) => {
      const s = slots[i];
      const node = BOARD.nodes[nodeOfCity(c.name)];
      if (!s || !node) return;
      const half = CITY_SIZE[c.weight] / 2;
      squares.push({ x: node.x, y: node.y, half });
      items.push({
        id: c.name,
        x: node.x,
        y: node.y,
        half: half + 0.8,
        w: (s.w / rowH) * LABEL_H,
        h: LABEL_H,
        priority: c.weight,
      });
    });
    const layout = placeLabels(items, {
      squares,
      segments: BOARD.edges.map((e) => edgeSegment(BOARD, e)),
      bounds: {
        x0: BOARD_MIN_X + 6,
        y0: BOARD_MIN_Y + 6,
        x1: BOARD_MAX_X - 6,
        y1: BOARD_MAX_Y - 6,
      },
    });

    const positions: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    CITIES.forEach((c, i) => {
      const s = slots[i];
      const r = layout.get(c.name);
      if (!s || !r) return;
      const x0 = r.x0;
      const y0 = r.y0;
      const w = r.x1 - r.x0;
      const h = r.y1 - r.y0;
      const corners: [number, number, number, number][] = [
        [x0, y0, s.x / atlasW, 1 - s.y / canvas.height],
        [x0 + w, y0, (s.x + s.w) / atlasW, 1 - s.y / canvas.height],
        [
          x0 + w,
          y0 + h,
          (s.x + s.w) / atlasW,
          1 - (s.y + rowH) / canvas.height,
        ],
        [x0, y0 + h, s.x / atlasW, 1 - (s.y + rowH) / canvas.height],
      ];
      const base = positions.length / 3;
      for (const [mx, my, u, v] of corners) {
        const [wx, wz] = toWorld(mx, my);
        positions.push(wx, LAYER.label, wz);
        uvs.push(u, v);
      }
      index.push(base, base + 2, base + 1, base, base + 3, base + 2);
    });
    const geo = new BufferGeometry();
    geo.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(positions), 3),
    );
    geo.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    geo.setIndex(index);
    return { geometry: geo, texture: tex };
  }, []);

  useEffect(
    () => () => {
      geometry.dispose();
      texture.dispose();
    },
    [geometry, texture],
  );

  return (
    <mesh geometry={geometry} renderOrder={5}>
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        side={DoubleSide}
      />
    </mesh>
  );
}
