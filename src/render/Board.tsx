import { Canvas } from "@react-three/fiber";
import { BoardSurface } from "./BoardSurface.tsx";
import { CameraRig } from "./CameraRig.tsx";
import { Dots } from "./Dots.tsx";
import { Highlights } from "./Highlights.tsx";
import { Labels } from "./Labels.tsx";
import { Pieces } from "./Pieces.tsx";
import { Table } from "./Table.tsx";
import { Tracks } from "./Tracks.tsx";
import { useMapStyle } from "../store/mapStyle.ts";
import { WATER } from "./baseMap.ts";

// Same unlit color as the map's water so the board's edge disappears.
function Water() {
  return (
    <mesh position={[0, -0.001, 0]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[60, 60]} />
      <meshBasicMaterial color={WATER} />
    </mesh>
  );
}

export function Board() {
  // Realistic sits on a wooden table; classic is just the map on open water.
  const realistic = useMapStyle() === "realistic";
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [0.3, 7.2, 4.4], fov: 38, near: 0.5, far: 60 }}
      style={{ touchAction: "none" }}
      onCreated={(st) => {
        // Dev hook so tooling can step frames while the tab is hidden.
        if (import.meta.env.DEV)
          (window as unknown as { r3fDebug: unknown }).r3fDebug = st;
      }}
    >
      <color attach="background" args={[realistic ? "#24170d" : WATER]} />
      <hemisphereLight args={["#fff8e8", "#3b2a1a", 0.9]} />
      <directionalLight
        position={[3, 9, 5]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
        shadow-bias={-0.0004}
      />
      {realistic ? <Table /> : <Water />}
      <BoardSurface />
      <Tracks />
      <Dots />
      <Labels />
      <Highlights />
      <Pieces />
      <CameraRig />
    </Canvas>
  );
}
