import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, SRGBColorSpace } from 'three'
import { BOARD, nodeOfCity } from '../data/board.ts'
import { CITIES } from '../data/cities.ts'
import { LAYER, toWorld } from './coords.ts'
import { CITY_SIZE } from './shared.ts'

type Dir = 'r' | 'l' | 'u' | 'd'

// Where to put a city's name relative to its square, when the default (right) collides.
const LABEL_DIR: Record<string, Dir> = {
  washington: 'l',
  baltimore: 'l',
  harrisburg: 'u',
  hartford: 'u',
  albany: 'u',
  syracuse: 'u',
  richmond: 'l',
  raleigh: 'd',
  charlotte: 'l',
  atlanta: 'l',
  birmingham: 'd',
  chicago: 'u',
  peoria: 'l',
  indianapolis: 'd',
  cincinnati: 'd',
  columbus: 'u',
  toledo: 'u',
  detroit: 'r',
  kansas_city: 'u',
  st_louis: 'd',
  omaha: 'r',
  lincoln: 'd',
  dallas: 'r',
  oklahoma_city: 'l',
  denver: 'r',
  cheyenne: 'r',
  salt_lake_city: 'u',
  pocatello: 'r',
  portland_or: 'r',
  seattle: 'r',
  san_francisco: 'l',
  sacramento: 'r',
  los_angeles: 'l',
  san_diego: 'd',
  fresno: 'r',
  memphis: 'l',
  nashville: 'u',
  louisville: 'u',
  knoxville: 'r',
  new_orleans: 'd',
  houston: 'd',
  jackson: 'u',
  phoenix: 'd',
  tucson: 'd',
  minneapolis: 'r',
  milwaukee: 'r',
  boston: 'r',
  new_york: 'r',
  philadelphia: 'r',
}

const FONT_PX = 44
const LABEL_H = 7 // map units

export function Labels() {
  const { geometry, texture } = useMemo(() => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    const font = `600 ${FONT_PX}px Georgia, "Times New Roman", serif`
    const pad = 6
    const rowH = FONT_PX + pad * 2
    const atlasW = 2048
    const sizes = CITIES.map((c) => {
      if (ctx) ctx.font = font
      return Math.ceil((ctx?.measureText(c.name).width ?? c.name.length * 22) + pad * 2)
    })
    let x = 0
    let y = 0
    const slots = sizes.map((w) => {
      if (x + w > atlasW) {
        x = 0
        y += rowH
      }
      const slot = { x, y, w }
      x += w
      return slot
    })
    canvas.width = atlasW
    canvas.height = 2 ** Math.ceil(Math.log2(y + rowH))
    if (ctx) {
      ctx.font = font
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      CITIES.forEach((c, i) => {
        const s = slots[i]
        if (!s) return
        ctx.lineWidth = 8
        ctx.strokeStyle = 'rgba(245,238,220,0.85)'
        ctx.strokeText(c.name, s.x + pad, s.y + rowH / 2)
        ctx.fillStyle = '#1a140e'
        ctx.fillText(c.name, s.x + pad, s.y + rowH / 2)
      })
    }
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    tex.anisotropy = 8

    const positions: number[] = []
    const uvs: number[] = []
    const index: number[] = []
    CITIES.forEach((c, i) => {
      const s = slots[i]
      const node = BOARD.nodes[nodeOfCity(c.id)]
      if (!s || !node) return
      const h = LABEL_H
      const w = (s.w / rowH) * h
      const half = CITY_SIZE[c.weight] / 2 + 0.8
      const dir = LABEL_DIR[c.id] ?? 'r'
      let x0 = node.x + half
      let y0 = node.y - h / 2
      if (dir === 'l') x0 = node.x - half - w
      if (dir === 'u') {
        x0 = node.x - w / 2
        y0 = node.y - half - h
      }
      if (dir === 'd') {
        x0 = node.x - w / 2
        y0 = node.y + half
      }
      const corners: [number, number, number, number][] = [
        [x0, y0, s.x / atlasW, 1 - s.y / canvas.height],
        [x0 + w, y0, (s.x + s.w) / atlasW, 1 - s.y / canvas.height],
        [x0 + w, y0 + h, (s.x + s.w) / atlasW, 1 - (s.y + rowH) / canvas.height],
        [x0, y0 + h, s.x / atlasW, 1 - (s.y + rowH) / canvas.height],
      ]
      const base = positions.length / 3
      for (const [mx, my, u, v] of corners) {
        const [wx, wz] = toWorld(mx, my)
        positions.push(wx, LAYER.label, wz)
        uvs.push(u, v)
      }
      index.push(base, base + 2, base + 1, base, base + 3, base + 2)
    })
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
    geo.setIndex(index)
    return { geometry: geo, texture: tex }
  }, [])

  useEffect(
    () => () => {
      geometry.dispose()
      texture.dispose()
    },
    [geometry, texture],
  )

  return (
    <mesh geometry={geometry} renderOrder={5}>
      <meshBasicMaterial map={texture} transparent depthWrite={false} side={DoubleSide} />
    </mesh>
  )
}
