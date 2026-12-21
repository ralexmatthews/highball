import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import { Vector3 } from "three";
import { cityPoint } from "../data/board.ts";
import { toWorld } from "./coords.ts";
import {
  destPointer,
  dodge,
  pointerPlacement,
  type Box,
  type Inset,
} from "./destPointer.ts";

const GAP = 10;
// Visible rect that nothing is inside, to place the pill for a city hidden under a card.
const NOWHERE: Inset = { top: 1e6, left: 1e6, right: 1e6, bottom: 1e6 };

function boxIn(el: Element, origin: DOMRect): Box {
  const r = el.getBoundingClientRect();
  return {
    top: r.top - origin.top,
    left: r.left - origin.left,
    right: r.right - origin.left,
    bottom: r.bottom - origin.top,
  };
}

function insetOf(b: Box, width: number, height: number): Inset {
  return {
    top: b.top,
    left: b.left,
    right: width - b.right,
    bottom: height - b.bottom,
  };
}

// Moves the destination pill to the edge of its area, toward the destination, while that city
// is off screen or under a HUD card. The HUD's CSS sizes the area and the view for each screen.
export function DestProjector() {
  const v = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    const { el, area, view, city } = destPointer;
    if (!el) return;
    // The pill has no offsetParent while hidden; the area box is always laid out.
    const hud = area?.offsetParent;
    if (!area || !view || !city || !hud) {
      el.style.display = "none";
      return;
    }
    const origin = hud.getBoundingClientRect();
    const { width, height } = size;
    // Measure the pill while it's laid out; a hidden one has no size.
    el.style.display = "flex";
    const half = { w: el.offsetWidth / 2, h: el.offsetHeight / 2 };
    camera.updateMatrixWorld();
    const [x, z] = toWorld(...cityPoint(city));
    const behind = v.set(x, 0, z).applyMatrix4(camera.matrixWorldInverse).z > 0;
    v.set(x, 0, z).project(camera);
    let px = ((v.x + 1) / 2) * width;
    let py = ((1 - v.y) / 2) * height;
    if (behind) {
      px = width - px;
      py = height - py;
    }
    const cards = [...hud.querySelectorAll("[data-pointer-avoid]")]
      .map((c) => boxIn(c, origin))
      .filter((b) => b.bottom > b.top && b.right > b.left);
    const covered = cards.some(
      (b) => px >= b.left && px <= b.right && py >= b.top && py <= b.bottom,
    );
    const bounds = boxIn(area, origin);
    const edge = insetOf(bounds, width, height);
    const spot = pointerPlacement(
      v.x,
      v.y,
      behind,
      width,
      height,
      {
        top: edge.top + half.h,
        right: edge.right + half.w,
        bottom: edge.bottom + half.h,
        left: edge.left + half.w,
      },
      covered ? NOWHERE : insetOf(boxIn(view, origin), width, height),
    );
    if (!spot) {
      el.style.display = "none";
      return;
    }
    const at = dodge(spot, half, cards, bounds, GAP);
    const angle =
      at.x === spot.x && at.y === spot.y
        ? spot.angle
        : Math.atan2(py - at.y, px - at.x);
    el.style.transform = `translate(${at.x - half.w}px, ${at.y - half.h}px)`;
    el.style.setProperty("--angle", `${angle}rad`);
  });
  return null;
}
