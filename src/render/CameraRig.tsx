import { MapControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useRef, type ComponentRef } from "react";
import { Camera, PerspectiveCamera, Vector2, Vector3 } from "three";
import { BOARD, cityPoint } from "../data/board.ts";
import { currentPlayer, targetCity, type GameState } from "../engine/index.ts";
import { isShopping, MAX_VIEW_ANGLE, useGame } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";
import { frameDt, tokenMotion } from "./shared.ts";
import {
  classifyTwoFinger,
  tiltAngle,
  type Pair,
  type Point,
  type TwoFingerKind,
} from "./tiltGesture.ts";
import {
  barShift,
  idleExpired,
  TV_BAR_FRACTION,
  TV_DISTANCE,
} from "./tvView.ts";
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
// Camera tilt from straight down, in radians. Exactly 0 would leave the controls without a
// heading, so top-down is a hair off vertical.
function tiltFor(viewAngle: number): number {
  const deg = Math.min(MAX_VIEW_ANGLE, Math.max(0, viewAngle));
  return Math.max(0.001, (deg * Math.PI) / 180);
}

function dirFor(tilt: number): Vector3 {
  return new Vector3(0, Math.cos(tilt), Math.sin(tilt));
}
// Starting zoom for your own turns, until you pick one yourself.
const PLAY_DISTANCE = 4.2;
// A gesture this big (fraction of camera distance, panned or zoomed) frees the camera from the
// train, which hides the move arrows.
const FREE_PAN = 0.04;
const FREE_ZOOM = 0.04;
// How far the player must pan, as a fraction of camera distance, before the camera stops
// following their train. Pinch-zooms drift a little; that shouldn't count.
const PAN_PAUSE = 0.12;
// Height of the railroad card plus toolbar, in px.
const CARD_CLEAR_PX = 210;
// Height of the purchase bar (matches .shop-bar in CSS) plus a gap, in px.
const SHOP_BAR_PX = 128;
// How snugly the shopping view fits the board; under 1 crops the outer margins a little.
const SHOP_FIT = 0.945;

// Fraction of the screen width covered by the action card (matches --panel-w in CSS), which
// only shows for decisions such as buying. The TV has no panel.
function panelFraction(width: number): number {
  if (useNet.getState().route.kind === "tv") return 0;
  const panel = Math.min(320, Math.max(260, width * 0.26)) + 20;
  return Math.min(0.5, panel / width);
}

// Camera that shows a map-unit rectangle on screen, left of the action card when `panel`.
function fitRect(
  cam: PerspectiveCamera,
  width: number,
  height: number,
  rect: { x0: number; y0: number; x1: number; y1: number },
  pad: number,
  tilt: number,
  // Fraction of the screen height kept clear at the bottom (e.g. under the railroad card).
  bottom = 0,
  panel = false,
) {
  const aspect = width / height;
  const tanV = Math.tan((cam.fov * Math.PI) / 360);
  const tanH = tanV * aspect;
  const f = 1 - (panel ? panelFraction(width) : 0);
  const w = (rect.x1 - rect.x0) * S;
  const h = (rect.y1 - rect.y0) * S;
  const v = 1 - bottom;
  const d =
    Math.max(w / (2 * f * tanH), (h * Math.cos(tilt)) / (2 * v * tanV)) * pad;
  const [cx, cz] = toWorld((rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2);
  const shift = (1 - f) * d * tanH;
  const target = new Vector3(
    cx + shift,
    0,
    cz + (bottom * d * tanV) / Math.cos(tilt),
  );
  return {
    target,
    position: target.clone().addScaledVector(dirFor(tilt), d),
    distance: d,
  };
}

function tvDistance(): number | null {
  return useNet.getState().route.kind === "tv" ? TV_DISTANCE : null;
}

// On the TV, aim below the train so it sits above the player bar.
function tvShift(camera: Camera): number {
  if (useNet.getState().route.kind !== "tv") return 0;
  if (!(camera instanceof PerspectiveCamera)) return 0;
  const tilt = tiltFor(useGame.getState().prefs.viewAngle);
  return barShift(TV_DISTANCE, camera.fov, tilt, TV_BAR_FRACTION);
}

// Clamps v so [v - half, v + half] stays inside [lo, hi], or centers it when it can't fit.
function clampSpan(v: number, lo: number, hi: number, half: number): number {
  if (hi - lo <= 2 * half) return (lo + hi) / 2;
  return Math.min(hi - half, Math.max(lo + half, v));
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

// Smallest map-unit span the overview frames, so a short trip doesn't zoom in too far.
const OVERVIEW_MIN_SPAN = 140;

// The local player's train and destination, padded out to a minimum size.
function overviewRect(game: GameState, me: string | null) {
  const p = game.players.find((x) => x.id === me);
  const dest = p && targetCity(p);
  const node = p?.at == null ? null : BOARD.nodes[p.at];
  if (!dest || !node) return null;
  const [dx, dy] = cityPoint(dest);
  const grow = (a: number, b: number) => {
    const pad = Math.max(0, OVERVIEW_MIN_SPAN - Math.abs(a - b)) / 2;
    return [Math.min(a, b) - pad, Math.max(a, b) + pad] as const;
  };
  const [x0, x1] = grow(node.x, dx);
  const [y0, y1] = grow(node.y, dy);
  return { x0, y0, x1, y1 };
}

export function CameraRig() {
  const controls = useRef<ComponentRef<typeof MapControls>>(null);
  const focusSeq = useGame((s) => s.focusSeq);
  const frameSeq = useGame((s) => s.frameSeq);
  const overview = useGame((s) => s.overview);
  const shopping = useGame(isShopping);
  const getThree = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  const tv = useNet((s) => s.route.kind === "tv");
  const tilt = tiltFor(useGame((s) => s.prefs.viewAngle));
  const appliedTilt = useRef(tilt);
  const goal = useRef<{ target: Vector3; distance: number | null } | null>(
    null,
  );
  const fittedFor = useRef("");
  const maxDistance = useRef(14);
  const boardDistance = useRef(10);
  // Set when the player pans; stops following their train until the next focus.
  // Zooming alone keeps following.
  const followPaused = useRef(false);
  const panned = useRef(0);
  const lastTarget = useRef<Vector2 | null>(null);
  // Camera distance when the current gesture began; null between gestures.
  const gestureDist = useRef<number | null>(null);
  // Zoom (as |log ratio|) added up over gestures since the camera last centered on the train.
  // A wheel tick is a whole gesture on its own, so it has to add up across them.
  const zoomDrift = useRef(0);
  const driftSeq = useRef(-1);
  // The zoom the player last settled on, reused when their turn comes back around.
  const userDistance = useRef<number | null>(null);
  // When the map was last touched, for the TV's return to the train.
  const lastActive = useRef(0);
  // The current two-finger gesture: "pending" until it's clearly a tilt or a pinch.
  const twoFinger = useRef<TwoFingerKind | "pending" | null>(null);
  // Set once this gesture has tilted the board, so its zoom isn't counted.
  const tilted = useRef(false);
  // Must be stable: drei reconnects the controls whenever this changes, and doing that
  // mid-gesture drops the pointerup listener and leaves the controls stuck (no zoom).
  const onStart = useCallback(() => {
    // Each gesture is judged on its own, so pinch drift doesn't add up.
    panned.current = 0;
    tilted.current = false;
    lastActive.current = getThree().clock.elapsedTime * 1000;
    // The player's zoom wins over any zoom the camera was easing toward.
    if (goal.current) goal.current.distance = null;
    const c = controls.current;
    gestureDist.current = c ? c.object.position.distanceTo(c.target) : null;
    const seq = useGame.getState().focusSeq;
    if (driftSeq.current !== seq) {
      driftSeq.current = seq;
      zoomDrift.current = 0;
    }
  }, [getThree]);
  const onEnd = useCallback(() => {
    const c = controls.current;
    const start = gestureDist.current;
    gestureDist.current = null;
    lastActive.current = getThree().clock.elapsedTime * 1000;
    if (!c || start === null || tilted.current) return;
    const dist = c.object.position.distanceTo(c.target);
    const zoomed = Math.abs(Math.log(dist / start));
    zoomDrift.current += zoomed;
    if (zoomed > 0.005) userDistance.current = dist;
    if (zoomDrift.current > FREE_ZOOM) useGame.setState({ cameraFree: true });
  }, [getThree]);

  useFrame(({ camera, clock, invalidate }, delta) => {
    const c = controls.current;
    if (!c) return;
    const dt = frameDt(delta);
    const t = c.target;
    // Between our frames only the controls move the target, so this is the player's pan.
    const last = lastTarget.current;
    const moved = last ? Math.hypot(t.x - last.x, t.z - last.y) : 0;
    const start = gestureDist.current;
    const tilting =
      twoFinger.current === "pending" || twoFinger.current === "tilt";
    if (start !== null && !tilting && !useGame.getState().cameraFree) {
      const dist = camera.position.distanceTo(t);
      if (
        panned.current + moved > FREE_PAN * dist ||
        zoomDrift.current + Math.abs(Math.log(dist / start)) > FREE_ZOOM
      )
        useGame.setState({ cameraFree: true });
    }
    if (moved > 0 && !followPaused.current) {
      panned.current += moved;
      if (panned.current > PAN_PAUSE * camera.position.distanceTo(t)) {
        followPaused.current = true;
        goal.current = null;
      }
    }
    const sizeKey = `${size.width}x${size.height}${tv ? "tv" : ""}`;
    if (fittedFor.current !== sizeKey && camera instanceof PerspectiveCamera) {
      const fit = fitRect(
        camera,
        size.width,
        size.height,
        BOARD_RECT,
        1.12,
        tilt,
      );
      t.copy(fit.target);
      camera.position.copy(fit.position);
      boardDistance.current = fit.distance;
      maxDistance.current = fit.distance * 1.15;
      c.maxDistance = maxDistance.current;
      fittedFor.current = sizeKey;
      appliedTilt.current = tilt;
      // The refit shows the whole board; the TV goes straight back to the active train.
      if (tv) aimAtCurrent(camera);
    } else if (
      appliedTilt.current !== tilt &&
      camera instanceof PerspectiveCamera
    ) {
      // Swing the camera around the point it's looking at; a full-board view stays full-board.
      const fit = fitRect(
        camera,
        size.width,
        size.height,
        BOARD_RECT,
        1.12,
        tilt,
      );
      let dist = camera.position.distanceTo(t);
      if (Math.abs(dist - boardDistance.current) < boardDistance.current * 0.03)
        dist = fit.distance;
      boardDistance.current = fit.distance;
      maxDistance.current = fit.distance * 1.15;
      c.maxDistance = maxDistance.current;
      camera.position.copy(t).addScaledVector(dirFor(tilt), dist);
      appliedTilt.current = tilt;
    }
    const st = useGame.getState();
    if (
      tv &&
      st.cameraFree &&
      idleExpired(clock.elapsedTime * 1000, lastActive.current, start !== null)
    )
      st.requestFocus();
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
    // Keep the view over the board. The TV keeps the whole screen on the map, not just its center.
    let hx = 0;
    let hz = 0;
    if (tv && camera instanceof PerspectiveCamera) {
      const d = camera.position.distanceTo(t);
      const tanV = Math.tan((camera.fov * Math.PI) / 360);
      hx = d * tanV * camera.aspect;
      hz = (d * tanV) / Math.cos(tilt);
    }
    const cx = clampSpan(t.x, minX, maxX, hx);
    const cz = clampSpan(t.z, minZ, maxZ, hz);
    if (cx !== t.x || cz !== t.z) {
      camera.position.x += cx - t.x;
      camera.position.z += cz - t.z;
      t.x = cx;
      t.z = cz;
    }
    c.update();
    // Keep rendering while easing, and while the TV waits to swing back to the train.
    if (goal.current || (tv && useGame.getState().cameraFree)) invalidate();
    if (lastTarget.current) lastTarget.current.set(t.x, t.z);
    else lastTarget.current = new Vector2(t.x, t.z);
  });

  // Two fingers sliding up or down together tilt the board; MapControls handles everything else.
  useEffect(() => {
    const { gl } = getThree();
    const el = gl.domElement;
    const doc = el.ownerDocument;
    const points = new Map<number, Point>();
    let start: Pair | null = null;
    let startAngle = 0;
    let startDist = 0;
    const pair = (): Pair | null => {
      const [a, b] = [...points.values()];
      return points.size === 2 && a && b ? { a: { ...a }, b: { ...b } } : null;
    };
    const begin = () => {
      start = pair();
      twoFinger.current = "pending";
      startAngle = useGame.getState().prefs.viewAngle;
      const c = controls.current;
      startDist = c ? c.object.position.distanceTo(c.target) : 0;
    };
    const finish = () => {
      if (twoFinger.current === "tilt") {
        const c = controls.current;
        if (c) c.enableZoom = true;
        const st = useGame.getState();
        st.setPrefs({ viewAngle: st.prefs.viewAngle });
      }
      start = null;
      twoFinger.current = null;
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (start) finish();
      if (points.size === 2) begin();
    };
    const onMove = (e: PointerEvent) => {
      const p = points.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX;
      p.y = e.clientY;
      const now = start && pair();
      if (!start || !now) return;
      if (twoFinger.current === "pending") {
        const kind = classifyTwoFinger(start, now);
        if (kind) twoFinger.current = kind;
        const c = controls.current;
        if (kind === "tilt" && c) {
          // Undo any pinch zoom picked up before the gesture was recognized.
          c.enableZoom = false;
          const dir = c.object.position.clone().sub(c.target).normalize();
          c.object.position.copy(c.target).addScaledVector(dir, startDist);
          tilted.current = true;
        }
      }
      if (twoFinger.current !== "tilt") return;
      const viewAngle = tiltAngle(
        startAngle,
        start,
        now,
        el.clientHeight,
        MAX_VIEW_ANGLE,
      );
      // Saved once the fingers lift; setPrefs on every move would also stall the bots' timer.
      useGame.setState((s) => ({ prefs: { ...s.prefs, viewAngle } }));
    };
    const onUp = (e: PointerEvent) => {
      if (!points.delete(e.pointerId)) return;
      if (start) finish();
      if (points.size === 2) begin();
    };
    el.addEventListener("pointerdown", onDown, { capture: true });
    doc.addEventListener("pointermove", onMove, { capture: true });
    doc.addEventListener("pointerup", onUp, { capture: true });
    doc.addEventListener("pointercancel", onUp, { capture: true });
    return () => {
      el.removeEventListener("pointerdown", onDown, { capture: true });
      doc.removeEventListener("pointermove", onMove, { capture: true });
      doc.removeEventListener("pointerup", onUp, { capture: true });
      doc.removeEventListener("pointercancel", onUp, { capture: true });
      finish();
    };
  }, [getThree]);

  // TV: center the current player's train above the player bar at the follow distance.
  function aimAtCurrent(camera: Camera) {
    const game = useGame.getState().game;
    if (!game) return;
    const p = currentPlayer(game);
    const node = p.at === null ? null : BOARD.nodes[p.at];
    if (!node) return;
    const [x, z] = toWorld(node.x, node.y);
    goal.current = {
      target: new Vector3(x, 0, z + tvShift(camera)),
      distance: TV_DISTANCE,
    };
  }

  // Keep the current player's train in view while it moves.
  function follow() {
    if (followPaused.current || useGame.getState().overview) return;
    const game = useGame.getState().game;
    const m = game && tokenMotion.get(currentPlayer(game).id);
    if (!m?.moving) return;
    const z = m.z + tvShift(getThree().camera);
    if (goal.current) goal.current.target.set(m.x, 0, z);
    else
      goal.current = {
        target: new Vector3(m.x, 0, z),
        distance: tvDistance(),
      };
  }

  useEffect(() => {
    followPaused.current = false;
    panned.current = 0;
    const game = useGame.getState().game;
    if (!game || focusSeq === 0 || useGame.getState().overview) return;
    const p = currentPlayer(game);
    const node = p.at === null ? null : BOARD.nodes[p.at];
    const { camera, size: view } = getThree();
    if (!node) {
      // TV with no train out yet: back to the whole board.
      if (tvDistance() === null || !(camera instanceof PerspectiveCamera))
        return;
      const fit = fitRect(
        camera,
        view.width,
        view.height,
        BOARD_RECT,
        1.12,
        appliedTilt.current,
      );
      goal.current = { target: fit.target, distance: fit.distance };
      return;
    }
    const [x, z] = toWorld(node.x, node.y);
    // Zoom in for this device's own turns so the track is readable on small screens.
    goal.current = {
      target: new Vector3(x, 0, z + tvShift(camera)),
      distance:
        tvDistance() ??
        (p.id === useGame.getState().localPlayerId
          ? (userDistance.current ?? PLAY_DISTANCE)
          : null),
    };
  }, [focusSeq, getThree]);

  // Shopping shows the whole board above the purchase bar, so every railroad is in view.
  useEffect(() => {
    const { camera, size: view } = getThree();
    if (!shopping || !(camera instanceof PerspectiveCamera)) return;
    followPaused.current = true;
    const fit = fitRect(
      camera,
      view.width,
      view.height,
      BOARD_RECT,
      SHOP_FIT,
      appliedTilt.current,
      Math.min(0.45, SHOP_BAR_PX / view.height),
    );
    // Room above the bar is short on a phone, so the board may sit further out than usual.
    const c = controls.current;
    if (c) c.maxDistance = Math.max(maxDistance.current, fit.distance * 1.05);
    goal.current = { target: fit.target, distance: fit.distance };
    const usual = maxDistance;
    return () => {
      if (c) c.maxDistance = usual.current;
    };
  }, [shopping, getThree]);

  useEffect(() => {
    const st = useGame.getState();
    const rect =
      overview && st.game ? overviewRect(st.game, st.localPlayerId) : null;
    const { camera, size: view } = getThree();
    if (!rect || !(camera instanceof PerspectiveCamera)) return;
    followPaused.current = false;
    const fit = fitRect(
      camera,
      view.width,
      view.height,
      rect,
      1.35,
      appliedTilt.current,
    );
    goal.current = {
      target: fit.target,
      distance: Math.min(fit.distance, maxDistance.current),
    };
  }, [overview, getThree]);

  useEffect(() => {
    const id = useGame.getState().selectedRailroad;
    const rect = id && frameSeq > 0 ? railroadsRect([id]) : null;
    const { camera, size: view } = getThree();
    if (!rect || !(camera instanceof PerspectiveCamera)) return;
    const clear = Math.min(0.45, CARD_CLEAR_PX / view.height);
    const fit = fitRect(
      camera,
      view.width,
      view.height,
      rect,
      1.2,
      appliedTilt.current,
      clear,
      true,
    );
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
      onEnd={onEnd}
    />
  );
}
