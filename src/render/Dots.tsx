import { useLayoutEffect, useMemo, useRef } from "react";
import { InstancedMesh, Object3D } from "three";
import { BOARD } from "../data/board.ts";
import { CITIES } from "../data/cities.ts";
import { LAYER, S, toWorld } from "./coords.ts";
import { circleGeo, CITY_SIZE, rectGeo } from "./shared.ts";

const dummy = new Object3D();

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
  const dots = useRef<InstancedMesh>(null);
  const squares = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    const d = dots.current;
    if (d) {
      mileposts.forEach((n, i) => {
        const [x, z] = toWorld(n.x, n.y);
        dummy.position.set(x, LAYER.milepost, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1.45 * S);
        dummy.updateMatrix();
        d.setMatrixAt(i, dummy.matrix);
      });
      d.instanceMatrix.needsUpdate = true;
    }
    const q = squares.current;
    if (q) {
      cities.forEach((n, i) => {
        const [x, z] = toWorld(n.x, n.y);
        const size = n.size * S;
        dummy.position.set(x, LAYER.city, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(size, 1, size);
        dummy.updateMatrix();
        q.setMatrixAt(i, dummy.matrix);
      });
      q.instanceMatrix.needsUpdate = true;
    }
  }, [mileposts, cities]);

  return (
    <group>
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
