import { MapControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type ComponentRef } from 'react'
import { PerspectiveCamera, Vector3 } from 'three'
import { BOARD } from '../data/board.ts'
import { currentPlayer } from '../engine/index.ts'
import { useGame } from '../store/gameStore.ts'
import {
  BOARD_MAX_X,
  BOARD_MAX_Y,
  BOARD_MIN_X,
  BOARD_MIN_Y,
  S,
  boardCenter,
  toWorld,
} from './coords.ts'

const [minX, minZ] = toWorld(BOARD_MIN_X, BOARD_MIN_Y)
const [maxX, maxZ] = toWorld(BOARD_MAX_X, BOARD_MAX_Y)
// Camera tilt from straight down.
const TILT = 0.5
const DIR = new Vector3(0, Math.cos(TILT), Math.sin(TILT))
const PLAY_DISTANCE = 4.2

// Fraction of the screen width covered by the action panel (matches --panel-w in CSS).
function panelFraction(width: number): number {
  const panel = Math.min(300, Math.max(200, width * 0.27)) + 12
  return Math.min(0.5, panel / width)
}

function fitBoard(cam: PerspectiveCamera, width: number, height: number) {
  const aspect = width / height
  const tanV = Math.tan((cam.fov * Math.PI) / 360)
  const tanH = tanV * aspect
  const f = 1 - panelFraction(width)
  const boardW = (BOARD_MAX_X - BOARD_MIN_X) * S
  const boardH = (BOARD_MAX_Y - BOARD_MIN_Y) * S
  const d = Math.max(boardW / (2 * f * tanH), (boardH * Math.cos(TILT)) / (2 * tanV)) * 1.12
  const [cx, cz] = boardCenter()
  const shift = (1 - f) * d * tanH
  const target = new Vector3(cx + shift, 0, cz)
  return { target, position: target.clone().addScaledVector(DIR, d), distance: d }
}

export function CameraRig() {
  const controls = useRef<ComponentRef<typeof MapControls>>(null)
  const focusSeq = useGame((s) => s.focusSeq)
  const size = useThree((s) => s.size)
  const goal = useRef<{ target: Vector3; distance: number | null } | null>(null)
  const fittedFor = useRef('')
  const maxDistance = useRef(14)

  useFrame(({ camera }, dt) => {
    const c = controls.current
    if (!c) return
    const t = c.target
    const sizeKey = `${size.width}x${size.height}`
    if (fittedFor.current !== sizeKey && camera instanceof PerspectiveCamera) {
      const fit = fitBoard(camera, size.width, size.height)
      t.copy(fit.target)
      camera.position.copy(fit.position)
      maxDistance.current = fit.distance * 1.15
      c.maxDistance = maxDistance.current
      fittedFor.current = sizeKey
    }
    const g = goal.current
    if (g) {
      const k = Math.min(1, dt * 4)
      const offset = camera.position.clone().sub(t)
      const dist = offset.length()
      const wantDist = g.distance ?? dist
      const newDist = dist + (wantDist - dist) * k
      t.x += (g.target.x - t.x) * k
      t.z += (g.target.z - t.z) * k
      camera.position.copy(t).addScaledVector(offset.normalize(), newDist)
      if (
        Math.hypot(g.target.x - t.x, g.target.z - t.z) < 0.01 &&
        Math.abs(wantDist - newDist) < 0.02
      ) {
        goal.current = null
      }
    }
    // Keep the view over the board.
    const cx = Math.min(maxX, Math.max(minX, t.x))
    const cz = Math.min(maxZ, Math.max(minZ, t.z))
    if (cx !== t.x || cz !== t.z) {
      camera.position.x += cx - t.x
      camera.position.z += cz - t.z
      t.x = cx
      t.z = cz
    }
    c.update()
  })

  useEffect(() => {
    const game = useGame.getState().game
    if (!game || focusSeq === 0) return
    const p = currentPlayer(game)
    const node = p.at === null ? null : BOARD.nodes[p.at]
    if (!node) return
    const [x, z] = toWorld(node.x, node.y)
    // Zoom in for the human's turns so the track is readable on small screens.
    goal.current = { target: new Vector3(x, 0, z), distance: p.isBot ? null : PLAY_DISTANCE }
  }, [focusSeq])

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
      onStart={() => (goal.current = null)}
    />
  )
}
