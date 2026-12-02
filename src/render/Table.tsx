import { useMemo } from "react";
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

function woodTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#5a3a22";
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 2) {
      const v = Math.sin(y * 0.09) * 0.5 + Math.sin(y * 0.023 + 1.3) * 0.5;
      ctx.fillStyle = `rgba(${v > 0 ? "30,18,8" : "120,80,45"},${Math.abs(v) * 0.25})`;
      ctx.fillRect(0, y, 512, 2);
    }
  }
  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

export function Table() {
  const tex = useMemo(() => woodTexture(), []);
  return (
    <mesh position={[0, -0.061, 0]} rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[40, 40]} />
      <meshStandardMaterial map={tex} roughness={0.8} />
    </mesh>
  );
}
