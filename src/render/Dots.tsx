import { useLayoutEffect, useMemo, useRef } from "react";
import { InstancedMesh, Object3D } from "three";
import { BOARD } from "../data/board.ts";
import { CITIES } from "../data/cities.ts";
import { useGame } from "../store/gameStore.ts";
import { LAYER, S, toWorld } from "./coords.ts";
import { circleGeo, CITY_SIZE, rectGeo } from "./shared.ts";

const dummy = new Object3D();
const MILEPOST_R = 1.45;
// Light rims so dots and squares read on the photo map.
const HALO = "#f4ead2";
const HALO_GROW = 0.6;

function place(
  mesh: InstancedMesh | null,
  items: { x: number; y: number }[],
  y: number,
  scale: (i: number) => [number, number],
) {
  if (!mesh) return;
  items.forEach((n, i) => {
    const [x, z] = toWorld(n.x, n.y);
    const [sx, sz] = scale(i);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sx * S, 1, sz * S);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

export function Dots() {
  const mileposts = useMemo(
    () => BOARD.nodes.filter((n) => n.city === null && !n.crossing),
    [],
  );
  // Squares go at each city's own spot; twin cities share a node but not a square.
  const cities = useMemo(
    () =>
      CITIES.map((c) => {
        const [x, y] = BOARD.cityPos[c.name] ?? [0, 0];
        return { x, y, size: CITY_SIZE[c.weight] };
      }),
    [],
  );
  const realistic = useGame((s) => s.prefs.mapStyle === "realistic");
  const dots = useRef<InstancedMesh>(null);
  const squares = useRef<InstancedMesh>(null);
  const dotHalos = useRef<InstancedMesh>(null);
  const squareHalos = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    place(dots.current, mileposts, LAYER.milepost, () => [
      MILEPOST_R,
      MILEPOST_R,
    ]);
    place(squares.current, cities, LAYER.city, (i) => {
      const s = cities[i]?.size ?? 0;
      return [s, s];
    });
    if (!realistic) return;
    const r = MILEPOST_R + HALO_GROW;
    place(dotHalos.current, mileposts, LAYER.milepost, () => [r, r]);
    place(squareHalos.current, cities, LAYER.city, (i) => {
      const s = (cities[i]?.size ?? 0) + HALO_GROW * 2;
      return [s, s];
    });
  }, [mileposts, cities, realistic]);

  return (
    <group>
      {realistic && (
        <>
          <instancedMesh
            ref={dotHalos}
            args={[circleGeo, undefined, mileposts.length]}
            renderOrder={2.5}
          >
            <meshBasicMaterial color={HALO} depthWrite={false} />
          </instancedMesh>
          <instancedMesh
            ref={squareHalos}
            args={[rectGeo, undefined, cities.length]}
            renderOrder={3.5}
          >
            <meshBasicMaterial color={HALO} depthWrite={false} />
          </instancedMesh>
        </>
      )}
      <instancedMesh
        ref={dots}
        args={[circleGeo, undefined, mileposts.length]}
        renderOrder={3}
      >
        <meshBasicMaterial color="#1c1a17" depthWrite={false} />
      </instancedMesh>
      <instancedMesh
        ref={squares}
        args={[rectGeo, undefined, cities.length]}
        renderOrder={4}
      >
        <meshBasicMaterial color="#111" depthWrite={false} />
      </instancedMesh>
    </group>
  );
}
