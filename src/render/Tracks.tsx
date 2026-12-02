import { useLayoutEffect, useMemo, useRef } from 'react'
import { Color, InstancedMesh, Object3D } from 'three'
import { BOARD } from '../data/board.ts'
import { useGame } from '../store/gameStore.ts'
import { PLAYER_HEX } from './colors.ts'
import { LAYER, S, toWorld } from './coords.ts'
import { circleGeo, rectGeo } from './shared.ts'
import { buildTrackMarks, edgeSegment } from './trackGeometry.ts'

const dummy = new Object3D()
const color = new Color()

export function Tracks() {
  const marks = useMemo(() => buildTrackMarks(), [])
  const circles = useRef<InstancedMesh>(null)
  const rects = useRef<InstancedMesh>(null)

  useLayoutEffect(() => {
    const cm = circles.current
    if (cm) {
      marks.circles.forEach((m, i) => {
        const [x, z] = toWorld(m.x, m.y)
        dummy.position.set(x, LAYER.track, z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.setScalar(m.r * S)
        dummy.updateMatrix()
        cm.setMatrixAt(i, dummy.matrix)
        cm.setColorAt(i, color.set(m.color))
      })
      cm.instanceMatrix.needsUpdate = true
      if (cm.instanceColor) cm.instanceColor.needsUpdate = true
    }
    const rm = rects.current
    if (rm) {
      marks.rects.forEach((m, i) => {
        const [x, z] = toWorld(m.x, m.y)
        dummy.position.set(x, LAYER.track, z)
        dummy.rotation.set(0, -m.angle, 0)
        dummy.scale.set(m.len * S, 1, m.wid * S)
        dummy.updateMatrix()
        rm.setMatrixAt(i, dummy.matrix)
        rm.setColorAt(i, color.set(m.color))
      })
      rm.instanceMatrix.needsUpdate = true
      if (rm.instanceColor) rm.instanceColor.needsUpdate = true
    }
  }, [marks])

  return (
    <group>
      <instancedMesh
        ref={circles}
        args={[circleGeo, undefined, marks.circles.length]}
        renderOrder={2}
      >
        <meshBasicMaterial depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={rects} args={[rectGeo, undefined, marks.rects.length]} renderOrder={2}>
        <meshBasicMaterial depthWrite={false} />
      </instancedMesh>
      <Ownership />
    </group>
  )
}

function Ownership() {
  const show = useGame((s) => s.showOwnership)
  const owners = useGame((s) => s.game?.owners)
  const players = useGame((s) => s.game?.players)
  const mesh = useRef<InstancedMesh>(null)
  const owned = useMemo(
    () => (owners ? BOARD.edges.filter((e) => owners[e.railroad] != null) : []),
    [owners],
  )

  useLayoutEffect(() => {
    const m = mesh.current
    if (!m || !players || !owners) return
    owned.forEach((e, i) => {
      const [x1, y1, x2, y2] = edgeSegment(BOARD, e)
      const [ax, az] = toWorld(x1, y1)
      const [bx, bz] = toWorld(x2, y2)
      dummy.position.set((ax + bx) / 2, LAYER.ownership, (az + bz) / 2)
      dummy.rotation.set(0, -Math.atan2(bz - az, bx - ax), 0)
      dummy.scale.set(Math.hypot(bx - ax, bz - az), 1, 2.6 * S)
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
      const owner = players.find((p) => p.id === owners[e.railroad])
      m.setColorAt(i, color.set(owner ? PLAYER_HEX[owner.color] : '#000'))
    })
    m.count = owned.length
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [owned, owners, players])

  if (!show || owned.length === 0) return null
  return (
    <instancedMesh
      key={owned.length}
      ref={mesh}
      args={[rectGeo, undefined, owned.length]}
      renderOrder={1}
    >
      <meshBasicMaterial transparent opacity={0.55} depthWrite={false} />
    </instancedMesh>
  )
}
