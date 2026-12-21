import { useFrame } from "@react-three/fiber";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { Color, InstancedMesh, MeshBasicMaterial, Object3D } from "three";
import { BOARD, type BoardEdge } from "../data/board.ts";
import { isShopping, myRailroads, useGame } from "../store/gameStore.ts";
import { useMapStyle } from "../store/mapStyle.ts";
import { useNet } from "../store/netStore.ts";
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

// Railroads with an owner, sorted and joined, when this device colors them by owner.
function useOwnedKey(tv: boolean): string {
  const show = useGame((s) => s.prefs.showOwners) || tv;
  const owners = useGame((s) => s.game?.owners);
  if (!show || !owners) return "";
  return Object.keys(owners)
    .filter((id) => owners[id] != null)
    .sort()
    .join(",");
}

export function Tracks() {
  const tv = useNet((s) => s.route.kind === "tv");
  const ownedKey = useOwnedKey(tv);
  const ownedIds = useMemo(
    () => (ownedKey ? ownedKey.split(",") : []),
    [ownedKey],
  );
  const marks = useMemo(
    () =>
      tv
        ? { circles: [], rects: [] }
        : buildTrackMarks(BOARD, new Set(ownedIds)),
    [tv, ownedIds],
  );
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

  // Remounted when ownership changes, since an instanced mesh's capacity is fixed.
  return (
    <group>
      <group key={`marks:${ownedKey}`}>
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
      </group>
      {tv && <BankLines key={`bank:${ownedKey}`} owned={ownedIds} />}
      {ownedKey && <Ownership key={`owned:${ownedKey}`} ids={ownedIds} />}
      <Highlight />
    </group>
  );
}

// Owned railroads: a thick solid line in the owner's color over a dark outline.
const OWNED_WIDTH = 1.8;
const OWNED_CASING = 0.5;
// The TV draws railroads still with the bank as one plain line, without their patterns.
const BANK_LINE_COLOR = "#8d948a";
const BANK_LINE_WIDTH = 0.9;

// Each edge as a straight bar with round joints, colored per railroad, optionally over a casing.
function SolidLines({
  edges,
  colorOf,
  width,
  casing,
  order = 1.5,
}: {
  edges: BoardEdge[];
  colorOf: (railroad: string) => string;
  width: number;
  casing: number | null;
  // Render order of the fill; any casing draws just under it.
  order?: number;
}) {
  const bars = useRef<InstancedMesh>(null);
  const joints = useRef<InstancedMesh>(null);
  const casingBars = useRef<InstancedMesh>(null);
  const casingJoints = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    const place = (
      barMesh: InstancedMesh | null,
      jointMesh: InstancedMesh | null,
      w: number,
      colored: boolean,
    ) => {
      if (!barMesh || !jointMesh) return;
      edges.forEach((e, i) => {
        const [x1, y1, x2, y2] = edgeSegment(BOARD, e);
        const [ax, az] = toWorld(x1, y1);
        const [bx, bz] = toWorld(x2, y2);
        dummy.position.set((ax + bx) / 2, LAYER.ownership, (az + bz) / 2);
        dummy.rotation.set(0, -Math.atan2(bz - az, bx - ax), 0);
        dummy.scale.set(Math.hypot(bx - ax, bz - az), 1, w * S);
        dummy.updateMatrix();
        barMesh.setMatrixAt(i, dummy.matrix);
        // Round caps at both ends fill the gaps where the line bends.
        [
          [ax, az],
          [bx, bz],
        ].forEach(([x, z], k) => {
          dummy.position.set(x ?? 0, LAYER.ownership, z ?? 0);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar((w / 2) * S);
          dummy.updateMatrix();
          jointMesh.setMatrixAt(i * 2 + k, dummy.matrix);
        });
        if (colored) {
          color.set(colorOf(e.railroad));
          barMesh.setColorAt(i, color);
          jointMesh.setColorAt(i * 2, color);
          jointMesh.setColorAt(i * 2 + 1, color);
        }
      });
      for (const m of [barMesh, jointMesh]) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    };
    if (casing !== null)
      place(casingBars.current, casingJoints.current, width + casing, false);
    place(bars.current, joints.current, width, true);
  }, [edges, colorOf, width, casing]);

  if (edges.length === 0) return null;
  return (
    <group>
      {casing !== null && (
        <>
          <instancedMesh
            ref={casingBars}
            args={[rectGeo, undefined, edges.length]}
            renderOrder={order - 0.5}
          >
            <meshBasicMaterial color={CASING} depthWrite={false} />
          </instancedMesh>
          <instancedMesh
            ref={casingJoints}
            args={[circleGeo, undefined, edges.length * 2]}
            renderOrder={order - 0.5}
          >
            <meshBasicMaterial color={CASING} depthWrite={false} />
          </instancedMesh>
        </>
      )}
      <instancedMesh
        ref={bars}
        args={[rectGeo, undefined, edges.length]}
        renderOrder={order}
      >
        <meshBasicMaterial depthWrite={false} />
      </instancedMesh>
      <instancedMesh
        ref={joints}
        args={[circleGeo, undefined, edges.length * 2]}
        renderOrder={order}
      >
        <meshBasicMaterial depthWrite={false} />
      </instancedMesh>
    </group>
  );
}

function edgesOf(ids: string[], keep: boolean): BoardEdge[] {
  const want = new Set(ids);
  return BOARD.edges.filter((e) => want.has(e.railroad) === keep);
}

function Ownership({ ids }: { ids: string[] }) {
  const owners = useGame((s) => s.game?.owners);
  const players = useGame((s) => s.game?.players);
  const edges = useMemo(() => edgesOf(ids, true), [ids]);
  const colorOf = useCallback(
    (railroad: string) => {
      const owner = players?.find((p) => p.id === owners?.[railroad]);
      return owner ? PLAYER_HEX[owner.color] : "#000";
    },
    [owners, players],
  );
  return (
    <SolidLines
      edges={edges}
      colorOf={colorOf}
      width={OWNED_WIDTH}
      casing={OWNED_CASING}
    />
  );
}

const bankColor = () => BANK_LINE_COLOR;

function BankLines({ owned }: { owned: string[] }) {
  const edges = useMemo(() => edgesOf(owned, false), [owned]);
  return (
    <SolidLines
      edges={edges}
      colorOf={bankColor}
      width={BANK_LINE_WIDTH}
      casing={null}
      order={0.8}
    />
  );
}

const GLOW_A = new Color("#ffd60a");
const GLOW_B = new Color("#ffef7a");
const RING_A = new Color("#b88a00");
const RING_B = new Color("#ffcc1a");
const GLOW_WIDTH = 5.5;
// While shopping the whole board is up, so the picked railroad's band is drawn wider.
const SHOP_GLOW_WIDTH = 11;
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

// The local player's network (steady) and the selected railroad (pulsing).
function Highlight() {
  const selected = useGame((s) => s.selectedRailroad);
  const shopping = useGame(isShopping);
  const highlightMine = useGame((s) => s.prefs.highlightMine);
  const game = useGame((s) => s.game);
  const localPlayerId = useGame((s) => s.localPlayerId);
  const mine =
    highlightMine && game
      ? myRailroads(game, localPlayerId).sort().join(",")
      : "";
  return (
    <>
      {mine && <Glow key={`mine:${mine}`} ids={mine} pulse={false} />}
      {selected && (
        <Glow
          key={`sel:${selected}`}
          ids={selected}
          pulse
          width={shopping ? SHOP_GLOW_WIDTH : GLOW_WIDTH}
        />
      )}
    </>
  );
}

// Highlighter band under railroads' track, and a ring around each one's legend card.
function Glow({
  ids: key,
  pulse,
  width = GLOW_WIDTH,
}: {
  ids: string;
  pulse: boolean;
  width?: number;
}) {
  const bars = useRef<InstancedMesh>(null);
  const joints = useRef<InstancedMesh>(null);
  const ringBars = useRef<InstancedMesh>(null);
  const glow = useMemo(
    () =>
      new MeshBasicMaterial({
        depthWrite: false,
        toneMapped: false,
        color: GLOW_A,
      }),
    [],
  );
  const ringMat = useMemo(
    () =>
      new MeshBasicMaterial({
        depthWrite: false,
        toneMapped: false,
        color: RING_A,
      }),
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
    placeBars(bars.current, shape.track, width);
    placeBars(ringBars.current, shape.ring, RING_WIDTH);
    // Round joints fill the gaps where the track bends.
    const jm = joints.current;
    if (!jm) return;
    shape.track.forEach(([x1, y1], i) => {
      const [wx, wz] = toWorld(x1, y1);
      dummy.position.set(wx, LAYER.selection, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar((width / 2) * S);
      dummy.updateMatrix();
      jm.setMatrixAt(i, dummy.matrix);
    });
    jm.instanceMatrix.needsUpdate = true;
  }, [shape, width]);

  useFrame(({ invalidate }) => {
    if (!pulse) return;
    invalidate();
    const t = 0.5 + Math.sin(performance.now() / 260) * 0.5;
    glow.color.lerpColors(GLOW_A, GLOW_B, t);
    ringMat.color.lerpColors(RING_A, RING_B, t);
  });

  if (shape.track.length === 0) return null;
  return (
    <group>
      <instancedMesh
        ref={bars}
        args={[rectGeo, glow, shape.track.length]}
        renderOrder={0.8}
      />
      <instancedMesh
        ref={joints}
        args={[circleGeo, glow, shape.track.length]}
        renderOrder={0.8}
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
