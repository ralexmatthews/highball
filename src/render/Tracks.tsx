import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, MeshBasicMaterial, Object3D } from "three";
import { BOARD } from "../data/board.ts";
import { highlightedRailroads, useGame } from "../store/gameStore.ts";
import { useMapStyle } from "../store/mapStyle.ts";
import { PLAYER_HEX } from "./colors.ts";
import { LAYER, S, toWorld } from "./coords.ts";
import { legendCells } from "./legend.ts";
import { circleGeo, rectGeo } from "./shared.ts";
import { buildTrackMarks, edgeSegment } from "./trackGeometry.ts";

const dummy = new Object3D();
const color = new Color();

// Dark outline under the track so it reads on the photo map.
const CASING = "#2a2119";
const CASING_GROW = 0.35;

type Marks = ReturnType<typeof buildTrackMarks>;

function placeMarks(
  circles: InstancedMesh | null,
  rects: InstancedMesh | null,
  marks: Marks,
  grow: number,
  colored: boolean,
) {
  if (circles) {
    marks.circles.forEach((m, i) => {
      const [x, z] = toWorld(m.x, m.y);
      dummy.position.set(x, LAYER.track, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar((m.r + grow) * S);
      dummy.updateMatrix();
      circles.setMatrixAt(i, dummy.matrix);
      if (colored) circles.setColorAt(i, color.set(m.color));
    });
    circles.instanceMatrix.needsUpdate = true;
    if (circles.instanceColor) circles.instanceColor.needsUpdate = true;
  }
  if (rects) {
    marks.rects.forEach((m, i) => {
      const [x, z] = toWorld(m.x, m.y);
      dummy.position.set(x, LAYER.track, z);
      dummy.rotation.set(0, -m.angle, 0);
      dummy.scale.set((m.len + grow * 2) * S, 1, (m.wid + grow * 2) * S);
      dummy.updateMatrix();
      rects.setMatrixAt(i, dummy.matrix);
      if (colored) rects.setColorAt(i, color.set(m.color));
    });
    rects.instanceMatrix.needsUpdate = true;
    if (rects.instanceColor) rects.instanceColor.needsUpdate = true;
  }
}

export function Tracks() {
  const marks = useMemo(() => buildTrackMarks(), []);
  const realistic = useMapStyle() === "realistic";
  const circles = useRef<InstancedMesh>(null);
  const rects = useRef<InstancedMesh>(null);
  const casingCircles = useRef<InstancedMesh>(null);
  const casingRects = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    placeMarks(circles.current, rects.current, marks, 0, true);
  }, [marks]);
  useLayoutEffect(() => {
    if (!realistic) return;
    placeMarks(
      casingCircles.current,
      casingRects.current,
      marks,
      CASING_GROW,
      false,
    );
  }, [marks, realistic]);

  return (
    <group>
      {realistic && (
        <>
          <instancedMesh
            ref={casingCircles}
            args={[circleGeo, undefined, marks.circles.length]}
            renderOrder={0.5}
          >
            <meshBasicMaterial color={CASING} depthWrite={false} />
          </instancedMesh>
          <instancedMesh
            ref={casingRects}
            args={[rectGeo, undefined, marks.rects.length]}
            renderOrder={0.5}
          >
            <meshBasicMaterial color={CASING} depthWrite={false} />
          </instancedMesh>
        </>
      )}
      <instancedMesh
        ref={circles}
        args={[circleGeo, undefined, marks.circles.length]}
        renderOrder={2}
      >
        <meshBasicMaterial depthWrite={false} />
      </instancedMesh>
      <instancedMesh
        ref={rects}
        args={[rectGeo, undefined, marks.rects.length]}
        renderOrder={2}
      >
        <meshBasicMaterial depthWrite={false} />
      </instancedMesh>
      <Ownership />
      <Selection />
    </group>
  );
}

function Ownership() {
  const show = useGame((s) => s.showOwnership);
  const owners = useGame((s) => s.game?.owners);
  const players = useGame((s) => s.game?.players);
  const mesh = useRef<InstancedMesh>(null);
  const owned = useMemo(
    () => (owners ? BOARD.edges.filter((e) => owners[e.railroad] != null) : []),
    [owners],
  );

  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m || !players || !owners) return;
    owned.forEach((e, i) => {
      const [x1, y1, x2, y2] = edgeSegment(BOARD, e);
      const [ax, az] = toWorld(x1, y1);
      const [bx, bz] = toWorld(x2, y2);
      dummy.position.set((ax + bx) / 2, LAYER.ownership, (az + bz) / 2);
      dummy.rotation.set(0, -Math.atan2(bz - az, bx - ax), 0);
      dummy.scale.set(Math.hypot(bx - ax, bz - az), 1, 2.6 * S);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      const owner = players.find((p) => p.id === owners[e.railroad]);
      m.setColorAt(i, color.set(owner ? PLAYER_HEX[owner.color] : "#000"));
    });
    m.count = owned.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [owned, owners, players]);

  if (!show || owned.length === 0) return null;
  return (
    <instancedMesh
      key={owned.length}
      ref={mesh}
      args={[rectGeo, undefined, owned.length]}
      renderOrder={1}
    >
      <meshBasicMaterial transparent opacity={0.55} depthWrite={false} />
    </instancedMesh>
  );
}

const GLOW_A = new Color("#ffd60a");
const GLOW_B = new Color("#ffef7a");
const RING_A = new Color("#b88a00");
const RING_B = new Color("#ffcc1a");
const GLOW_WIDTH = 5.5;
const RING_WIDTH = 2.2;

type Seg = [number, number, number, number];

function placeBars(mesh: InstancedMesh | null, segs: Seg[], width: number) {
  if (!mesh) return;
  segs.forEach(([x1, y1, x2, y2], i) => {
    const [ax, az] = toWorld(x1, y1);
    const [bx, bz] = toWorld(x2, y2);
    dummy.position.set((ax + bx) / 2, LAYER.selection, (az + bz) / 2);
    dummy.rotation.set(0, -Math.atan2(bz - az, bx - ax), 0);
    dummy.scale.set(Math.hypot(bx - ax, bz - az), 1, width * S);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

// Highlighter band under the selected railroad's track (or the human's whole network), and a ring
// around each one's legend card.
function Selection() {
  const selected = useGame((s) => s.selectedRailroad);
  const showMyNetwork = useGame((s) => s.showMyNetwork);
  const game = useGame((s) => s.game);
  const localPlayerId = useGame((s) => s.localPlayerId);
  const key = game
    ? highlightedRailroads({
        game,
        selectedRailroad: selected,
        showMyNetwork,
        localPlayerId,
      })
        .sort()
        .join(",")
    : "";
  const bars = useRef<InstancedMesh>(null);
  const joints = useRef<InstancedMesh>(null);
  const ringBars = useRef<InstancedMesh>(null);
  const glow = useMemo(
    () => new MeshBasicMaterial({ depthWrite: false, toneMapped: false }),
    [],
  );
  const ringMat = useMemo(
    () => new MeshBasicMaterial({ depthWrite: false, toneMapped: false }),
    [],
  );
  useEffect(
    () => () => {
      glow.dispose();
      ringMat.dispose();
    },
    [glow, ringMat],
  );

  const shape = useMemo(() => {
    if (!key) return null;
    const ids = new Set(key.split(","));
    const track: Seg[] = BOARD.edges
      .filter((e) => ids.has(e.railroad))
      .map((e) => edgeSegment(BOARD, e));
    const ring: Seg[] = [];
    for (const card of legendCells()) {
      if (!ids.has(card.railroad)) continue;
      const r = RING_WIDTH;
      const { x, y, w, h } = card;
      ring.push(
        [x - r, y - r / 2, x + w + r, y - r / 2],
        [x - r, y + h + r / 2, x + w + r, y + h + r / 2],
        [x - r / 2, y - r, x - r / 2, y + h + r],
        [x + w + r / 2, y - r, x + w + r / 2, y + h + r],
      );
    }
    return { track, ring };
  }, [key]);

  useLayoutEffect(() => {
    if (!shape) return;
    placeBars(bars.current, shape.track, GLOW_WIDTH);
    placeBars(ringBars.current, shape.ring, RING_WIDTH);
    // Round joints fill the gaps where the track bends.
    const jm = joints.current;
    if (!jm) return;
    shape.track.forEach(([x1, y1], i) => {
      const [wx, wz] = toWorld(x1, y1);
      dummy.position.set(wx, LAYER.selection, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar((GLOW_WIDTH / 2) * S);
      dummy.updateMatrix();
      jm.setMatrixAt(i, dummy.matrix);
    });
    jm.instanceMatrix.needsUpdate = true;
  }, [shape]);

  useFrame(() => {
    if (!key) return;
    const t = 0.5 + Math.sin(performance.now() / 260) * 0.5;
    glow.color.lerpColors(GLOW_A, GLOW_B, t);
    ringMat.color.lerpColors(RING_A, RING_B, t);
  });

  if (!shape || shape.track.length === 0) return null;
  return (
    <group key={key}>
      <instancedMesh
        ref={bars}
        args={[rectGeo, glow, shape.track.length]}
        renderOrder={1}
      />
      <instancedMesh
        ref={joints}
        args={[circleGeo, glow, shape.track.length]}
        renderOrder={1}
      />
      {shape.ring.length > 0 && (
        <instancedMesh
          ref={ringBars}
          args={[rectGeo, ringMat, shape.ring.length]}
          renderOrder={6}
        />
      )}
    </group>
  );
}
