import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useState } from "react";
import { CanvasTexture, PerspectiveCamera, SRGBColorSpace } from "three";
import statesUrl from "us-atlas/states-albers-10m.json?url";
import { BOARD } from "../data/board.ts";
import { useGame } from "../store/gameStore.ts";
import { useMapStyle } from "../store/mapStyle.ts";
import { useNet } from "../store/netStore.ts";
import { drawBaseMap, WATER, type StatesTopology } from "./baseMap.ts";
import {
  BOARD_MAX_X,
  BOARD_MAX_Y,
  BOARD_MIN_X,
  BOARD_MIN_Y,
  S,
  toMap,
  toWorld,
} from "./coords.ts";
import { legendAt } from "./legend.ts";
import { TAP_SLOP } from "./shared.ts";
import { nearestRailroad } from "./trackGeometry.ts";

const PICK_PX = 10;
const IMAGERY_URL = `${import.meta.env.BASE_URL}imagery/blue-marble.webp`;

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

// Railroad under the pointer: a legend card, or the nearest track within a few screen pixels.
function pickRailroad(
  ev: ThreeEvent<PointerEvent | MouseEvent>,
  viewH: number,
): string | null {
  const [x, y] = toMap(ev.point.x, ev.point.z);
  const card = legendAt(x, y);
  if (card) return card;
  const cam = ev.camera;
  const fov = cam instanceof PerspectiveCamera ? cam.fov : 38;
  const worldPerPx =
    (2 * ev.distance * Math.tan((fov * Math.PI) / 360)) / viewH;
  return nearestRailroad(
    BOARD,
    x,
    y,
    Math.max(1.5, (PICK_PX * worldPerPx) / S),
  );
}

export function BoardSurface() {
  const gl = useThree((s) => s.gl);
  const viewH = useThree((s) => s.size.height);
  const selectRailroad = useGame((s) => s.selectRailroad);
  const mapStyle = useMapStyle();
  // The TV is look-only: no picking railroads off the board.
  const tv = useNet((s) => s.route.kind === "tv");
  const [texture, setTexture] = useState<CanvasTexture | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetch(statesUrl).then((r) => r.json() as Promise<StatesTopology>),
      // Falls back to the classic board if the photo can't load.
      mapStyle === "realistic"
        ? loadImage(IMAGERY_URL).catch(() => undefined)
        : undefined,
    ]).then(([topo, imagery]) => {
      if (cancelled) return;
      const width = Math.min(4096, gl.capabilities.maxTextureSize);
      const tex = new CanvasTexture(drawBaseMap(topo, width, imagery));
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = gl.capabilities.getMaxAnisotropy();
      setTexture(tex);
    });
    return () => {
      cancelled = true;
    };
  }, [gl, mapStyle]);
  // Keeps the old board showing until the new one is ready, then frees it.
  useEffect(() => () => texture?.dispose(), [texture]);

  const w = (BOARD_MAX_X - BOARD_MIN_X) * S;
  const h = (BOARD_MAX_Y - BOARD_MIN_Y) * S;
  const [cx, cz] = toWorld(
    (BOARD_MIN_X + BOARD_MAX_X) / 2,
    (BOARD_MIN_Y + BOARD_MAX_Y) / 2,
  );

  return (
    <group>
      {/* Board thickness; top sits just below the printed plane so the two don't z-fight. */}
      {mapStyle === "realistic" && (
        <mesh position={[cx, -0.031, cz]} receiveShadow>
          <boxGeometry args={[w, 0.058, h]} />
          <meshStandardMaterial color="#d9cba6" roughness={0.9} />
        </mesh>
      )}
      {/* The printed board is unlit; a shadow-only layer on top catches the pieces' shadows. */}
      <mesh
        position={[cx, 0.0002, cz]}
        rotation-x={-Math.PI / 2}
        onClick={(ev) => {
          if (tv || ev.delta > TAP_SLOP) return;
          const [x, y] = toMap(ev.point.x, ev.point.z);
          const card = legendAt(x, y);
          // Cards sit at the board's edge, so frame their line; track clicks are already in view.
          if (card) selectRailroad(card, { frame: true });
          else selectRailroad(pickRailroad(ev, viewH));
        }}
        onPointerMove={(ev) => {
          if (tv || ev.buttons !== 0) return;
          document.body.style.cursor = pickRailroad(ev, viewH) ? "pointer" : "";
        }}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <planeGeometry args={[w, h]} />
        {texture ? (
          <meshBasicMaterial key="map" map={texture} />
        ) : (
          <meshBasicMaterial key="plain" color={WATER} />
        )}
      </mesh>
      <mesh
        position={[cx, 0.0026, cz]}
        rotation-x={-Math.PI / 2}
        receiveShadow
        renderOrder={6}
      >
        <planeGeometry args={[w, h]} />
        <shadowMaterial transparent opacity={0.28} depthWrite={false} />
      </mesh>
    </group>
  );
}
