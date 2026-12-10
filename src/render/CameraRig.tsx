import { MapControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useRef, type ComponentRef } from "react";
import { PerspectiveCamera, Vector3 } from "three";
import { BOARD } from "../data/board.ts";
import { currentPlayer } from "../engine/index.ts";
import { highlightedRailroads, useGame } from "../store/gameStore.ts";
import { tokenMotion } from "./shared.ts";
import {
  BOARD_MAX_X,
  BOARD_MAX_Y,
  BOARD_MIN_X,
  BOARD_MIN_Y,
  S,
  toWorld,
} from "./coords.ts";

const [minX, minZ] = toWorld(BOARD_MIN_X, BOARD_MIN_Y);
const [maxX, maxZ] = toWorld(BOARD_MAX_X, BOARD_MAX_Y);
// Camera tilt from straight down.
const TILT = 0.5;
const DIR = new Vector3(0, Math.cos(TILT), Math.sin(TILT));
const PLAY_DISTANCE = 4.2;
// Height of the railroad card plus toolbar, in px.
const CARD_CLEAR_PX = 210;

// Fraction of the screen width covered by the action panel (matches --panel-w in CSS).
function panelFraction(width: number): number {
  const panel = Math.min(300, Math.max(200, width * 0.27)) + 12;
  return Math.min(0.5, panel / width);
}

// Camera that shows a map-unit rectangle in the part of the screen the action panel leaves free.
function fitRect(
  cam: PerspectiveCamera,
  width: number,
  height: number,
  rect: { x0: number; y0: number; x1: number; y1: number },
  pad: number,
  // Fraction of the screen height kept clear at the bottom (e.g. under the railroad card).
  bottom = 0,
) {
  const aspect = width / height;
  const tanV = Math.tan((cam.fov * Math.PI) / 360);
  const tanH = tanV * aspect;
  const f = 1 - panelFraction(width);
  const w = (rect.x1 - rect.x0) * S;
  const h = (rect.y1 - rect.y0) * S;
  const v = 1 - bottom;
  const d =
    Math.max(w / (2 * f * tanH), (h * Math.cos(TILT)) / (2 * v * tanV)) * pad;
  const [cx, cz] = toWorld((rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2);
  const shift = (1 - f) * d * tanH;
  const target = new Vector3(
    cx + shift,
    0,
    cz + (bottom * d * tanV) / Math.cos(TILT),
  );
  return {
    target,
    position: target.clone().addScaledVector(DIR, d),
    distance: d,
  };
}

const BOARD_RECT = {
  x0: BOARD_MIN_X,
  y0: BOARD_MIN_Y,
  x1: BOARD_MAX_X,
  y1: BOARD_MAX_Y,
};

function railroadsRect(ids: readonly string[]) {
  const want = new Set(ids);
  const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const e of BOARD.edges) {
    if (!want.has(e.railroad)) continue;
    for (const n of [BOARD.nodes[e.a], BOARD.nodes[e.b]]) {
      if (!n) continue;
      r.x0 = Math.min(r.x0, n.x);
      r.y0 = Math.min(r.y0, n.y);
      r.x1 = Math.max(r.x1, n.x);
      r.y1 = Math.max(r.y1, n.y);
    }
  }
  return Number.isFinite(r.x0) ? r : null;
}

export function CameraRig() {
  const controls = useRef<ComponentRef<typeof MapControls>>(null);
  const focusSeq = useGame((s) => s.focusSeq);
  const frameSeq = useGame((s) => s.frameSeq);
  const getThree = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  const goal = useRef<{ target: Vector3; distance: number | null } | null>(
    null,
  );
  const fittedFor = useRef("");
  const maxDistance = useRef(14);
  // Must be stable: drei reconnects the controls whenever this changes, and doing that
  // mid-gesture drops the pointerup listener and leaves the controls stuck (no zoom).
  // Set when the player pans or zooms; stops following their train until the next focus.
  const followPaused = useRef(false);
  const onStart = useCallback(() => {
    goal.current = null;
    followPaused.current = true;
  }, []);

  useFrame(({ camera }, dt) => {
    const c = controls.current;
    if (!c) return;
    const t = c.target;
    const sizeKey = `${size.width}x${size.height}`;
    if (fittedFor.current !== sizeKey && camera instanceof PerspectiveCamera) {
      const fit = fitRect(camera, size.width, size.height, BOARD_RECT, 1.12);
      t.copy(fit.target);
      camera.position.copy(fit.position);
      maxDistance.current = fit.distance * 1.15;
      c.maxDistance = maxDistance.current;
      fittedFor.current = sizeKey;
    }
    follow();
    const g = goal.current;
    if (g) {
      const k = Math.min(1, dt * 4);
      const offset = camera.position.clone().sub(t);
      const dist = offset.length();
      const wantDist = g.distance ?? dist;
      const newDist = dist + (wantDist - dist) * k;
      t.x += (g.target.x - t.x) * k;
      t.z += (g.target.z - t.z) * k;
      camera.position.copy(t).addScaledVector(offset.normalize(), newDist);
      if (
        Math.hypot(g.target.x - t.x, g.target.z - t.z) < 0.01 &&
        Math.abs(wantDist - newDist) < 0.02
      ) {
        goal.current = null;
      }
    }
    // Keep the view over the board.
    const cx = Math.min(maxX, Math.max(minX, t.x));
    const cz = Math.min(maxZ, Math.max(minZ, t.z));
    if (cx !== t.x || cz !== t.z) {
      camera.position.x += cx - t.x;
      camera.position.z += cz - t.z;
      t.x = cx;
      t.z = cz;
    }
    c.update();
  });

  // Keep the human's train in view while it moves.
  function follow() {
    if (followPaused.current) return;
    const me = useGame.getState().game?.players.find((p) => !p.isBot);
    const m = me && tokenMotion.get(me.id);
    if (!m?.moving) return;
    if (goal.current) goal.current.target.set(m.x, 0, m.z);
    else goal.current = { target: new Vector3(m.x, 0, m.z), distance: null };
  }

  useEffect(() => {
    followPaused.current = false;
    const game = useGame.getState().game;
    if (!game || focusSeq === 0) return;
    const p = currentPlayer(game);
    const node = p.at === null ? null : BOARD.nodes[p.at];
    if (!node) return;
    const [x, z] = toWorld(node.x, node.y);
    // Zoom in for the human's turns so the track is readable on small screens.
    goal.current = {
      target: new Vector3(x, 0, z),
      distance: p.isBot ? null : PLAY_DISTANCE,
    };
  }, [focusSeq]);

  useEffect(() => {
    // A just-picked railroad gets framed on its own; otherwise the whole network.
    const st = useGame.getState();
    const ids = st.selectedRailroad
      ? [st.selectedRailroad]
      : highlightedRailroads(st);
    const rect = ids.length && frameSeq > 0 ? railroadsRect(ids) : null;
    const { camera, size: view } = getThree();
    if (!rect || !(camera instanceof PerspectiveCamera)) return;
    const clear = Math.min(0.45, CARD_CLEAR_PX / view.height);
    const fit = fitRect(camera, view.width, view.height, rect, 1.2, clear);
    goal.current = {
      target: fit.target,
      distance: Math.min(fit.distance, maxDistance.current),
    };
  }, [frameSeq, getThree]);

  return (
    <MapControls
      ref={controls}
      makeDefault
      enableRotate={false}
      enableDamping
      dampingFactor={0.12}
      screenSpacePanning={false}
      minDistance={1.2}
      maxDistance={14}
      zoomSpeed={1.2}
      onStart={onStart}
    />
  );
}
