import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef, useState } from "react";
import {
  CanvasTexture,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
  type Group,
  type Mesh,
  type PerspectiveCamera,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { RollRecord } from "../engine/index.ts";
import {
  FACE_VALUES,
  PIPS,
  planThrow,
  poseAt,
  throwLength,
  type ThrowPlan,
} from "./diceThrow.ts";

const FOV = 30;
const TEX = 128;

type Skin = "white" | "red";
const SKINS: Record<Skin, { face: string; pip: string }> = {
  white: { face: "#fbf8f0", pip: "#1b1b1b" },
  red: { face: "#c0261c", pip: "#ffffff" },
};

function faceTexture(value: number, skin: Skin): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = TEX;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = SKINS[skin].face;
    g.fillRect(0, 0, TEX, TEX);
    g.fillStyle = SKINS[skin].pip;
    for (const [x, y] of PIPS[value] ?? []) {
      g.beginPath();
      g.arc((x * TEX) / 100, (y * TEX) / 100, TEX * 0.09, 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Built on first use and kept: every throw reuses the same few textures.
const skins = new Map<Skin, MeshStandardMaterial[]>();
function faces(skin: Skin): MeshStandardMaterial[] {
  let m = skins.get(skin);
  if (!m) {
    m = FACE_VALUES.map(
      (v) =>
        new MeshStandardMaterial({
          map: faceTexture(v, skin),
          roughness: 0.4,
        }),
    );
    skins.set(skin, m);
  }
  return m;
}

let box: RoundedBoxGeometry | null = null;
const dieGeometry = () => (box ??= new RoundedBoxGeometry(1, 1, 1, 4, 0.14));

let blob: MeshBasicMaterial | null = null;
function shadowMaterial(): MeshBasicMaterial {
  if (blob) return blob;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    grad.addColorStop(0, "rgba(0,0,0,0.85)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  blob = new MeshBasicMaterial({
    map: new CanvasTexture(c),
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  return blob;
}

interface DieSpec {
  value: number;
  skin: Skin;
}

function diceOf(roll: RollRecord): DieSpec[] {
  const out: DieSpec[] = [];
  if (roll.white)
    for (const value of roll.white) out.push({ value, skin: "white" });
  if (roll.red !== null) out.push({ value: roll.red, skin: "red" });
  return out;
}

const still =
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

function Throw({
  dice,
  slot,
  from,
}: {
  dice: DieSpec[];
  slot: HTMLElement;
  from: [number, number];
}) {
  const get = useThree((s) => s.get);
  const gl = useThree((s) => s.gl);
  // Measured once: the dice land on the slot the HUD laid out for them.
  const [setup] = useState(() => {
    const view = gl.domElement.getBoundingClientRect();
    const r = slot.getBoundingClientRect();
    const ppu = Math.max(8, r.height);
    const center = new Vector3(
      (r.left + r.width / 2 - view.left - view.width / 2) / ppu,
      -(r.top + r.height / 2 - view.top - view.height / 2) / ppu,
      0,
    );
    const plans = planThrow({
      values: dice.map((d) => d.value),
      center,
      from: new Vector3(from[0], from[1], 0),
      reach: (Math.hypot(view.width, view.height) / ppu) * 0.6,
    });
    return { ppu, height: view.height, plans, length: throwLength(plans) };
  });
  const started = useRef<number | null>(null);
  const dieRefs = useRef<(Group | null)[]>([]);
  const shadowRefs = useRef<(Mesh | null)[]>([]);

  // One world unit spans the slot's height in pixels.
  useLayoutEffect(() => {
    const camera = get().camera as PerspectiveCamera;
    const d = setup.height / (setup.ppu * 2 * Math.tan((FOV * Math.PI) / 360));
    camera.position.set(0, 0, d);
    camera.near = 0.1;
    camera.far = d * 2;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [get, setup]);

  // The canvas outlives the throw, so wipe these dice before the next one shows it again.
  useLayoutEffect(() => () => gl.clear(), [gl]);

  const place = (t: number) =>
    setup.plans.forEach((plan: ThrowPlan, i) => {
      const pose = poseAt(plan, t);
      const die = dieRefs.current[i];
      die?.position.copy(pose.position);
      die?.quaternion.copy(pose.quaternion);
      const shadow = shadowRefs.current[i];
      if (shadow) {
        shadow.position.set(pose.position.x + 0.1, pose.position.y - 0.12, 0);
        shadow.scale.setScalar(1.5 + pose.lift * 0.25);
      }
    });

  useFrame((state) => {
    started.current ??= state.clock.elapsedTime;
    place(still ? setup.length : state.clock.elapsedTime - started.current);
  });

  return (
    <>
      {dice.map((d, i) => (
        <group key={i}>
          <mesh
            ref={(m) => {
              shadowRefs.current[i] = m;
            }}
            material={shadowMaterial()}
          >
            <planeGeometry />
          </mesh>
          <group
            ref={(g) => {
              dieRefs.current[i] = g;
            }}
          >
            <mesh geometry={dieGeometry()} material={faces(d.skin)} />
          </group>
        </group>
      ))}
    </>
  );
}

// 3D dice thrown across the screen onto `slot`, in their own see-through layer over the HUD.
// `from` is the screen direction they're thrown from (x right, y up).
export function DiceLayer({
  roll,
  slot,
  from,
}: {
  roll: RollRecord | null;
  slot: HTMLElement | null;
  from: [number, number];
}) {
  const active = roll !== null && slot !== null;
  return (
    <div
      className="dice-layer"
      style={{ visibility: active ? "visible" : "hidden" }}
    >
      <Canvas
        flat
        dpr={[1, 2]}
        frameloop={active ? "always" : "never"}
        gl={{ alpha: true, antialias: true }}
        camera={{ fov: FOV, position: [0, 0, 20] }}
        style={{ pointerEvents: "none" }}
      >
        <hemisphereLight
          position={[0, 0, 1]}
          args={["#ffffff", "#7a5a3a", 1.4]}
        />
        <directionalLight position={[-3, 4, 10]} intensity={1.8} />
        {active && (
          <Throw key={roll.seq} dice={diceOf(roll)} slot={slot} from={from} />
        )}
      </Canvas>
    </div>
  );
}
