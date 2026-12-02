import { useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
import statesUrl from 'us-atlas/states-albers-10m.json?url'
import { drawBaseMap, type StatesTopology } from './baseMap.ts'
import { BOARD_MAX_X, BOARD_MAX_Y, BOARD_MIN_X, BOARD_MIN_Y, S, toWorld } from './coords.ts'

export function BoardSurface() {
  const gl = useThree((s) => s.gl)
  const [texture, setTexture] = useState<CanvasTexture | null>(null)

  useEffect(() => {
    let cancelled = false
    let tex: CanvasTexture | null = null
    void fetch(statesUrl)
      .then((r) => r.json() as Promise<StatesTopology>)
      .then((topo) => {
        if (cancelled) return
        const width = Math.min(4096, gl.capabilities.maxTextureSize)
        tex = new CanvasTexture(drawBaseMap(topo, width))
        tex.colorSpace = SRGBColorSpace
        tex.anisotropy = gl.capabilities.getMaxAnisotropy()
        setTexture(tex)
      })
    return () => {
      cancelled = true
      tex?.dispose()
    }
  }, [gl])

  const w = (BOARD_MAX_X - BOARD_MIN_X) * S
  const h = (BOARD_MAX_Y - BOARD_MIN_Y) * S
  const [cx, cz] = toWorld((BOARD_MIN_X + BOARD_MAX_X) / 2, (BOARD_MIN_Y + BOARD_MAX_Y) / 2)

  return (
    <group>
      {/* Board thickness */}
      <mesh position={[cx, -0.03, cz]} receiveShadow>
        <boxGeometry args={[w, 0.06, h]} />
        <meshStandardMaterial color="#d9cba6" roughness={0.9} />
      </mesh>
      {/* The printed board is unlit; a shadow-only layer on top catches the pieces' shadows. */}
      <mesh position={[cx, 0.0002, cz]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[w, h]} />
        {texture ? (
          <meshBasicMaterial key="map" map={texture} />
        ) : (
          <meshBasicMaterial key="plain" color="#efe6cf" />
        )}
      </mesh>
      <mesh position={[cx, 0.0026, cz]} rotation-x={-Math.PI / 2} receiveShadow renderOrder={6}>
        <planeGeometry args={[w, h]} />
        <shadowMaterial transparent opacity={0.28} depthWrite={false} />
      </mesh>
    </group>
  )
}
