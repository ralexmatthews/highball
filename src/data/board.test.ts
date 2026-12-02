import { describe, expect, it } from 'vitest'
import { PRICE_MAX, PRICE_MIN } from '../engine/constants.ts'
import { BOARD, bfsDistances, dotsBetween, nodeOfCity, otherEnd } from './board.ts'
import { CITIES } from './cities.ts'
import { MAP_HEIGHT, MAP_WIDTH } from './geo.ts'
import { RAILROADS } from './railroads.ts'

// Codes and names from the historical roster of the classic game; ours must not reuse them.
const BLOCKED_CODES = [
  'B&M',
  'NYNH&H',
  'NYC',
  'PA',
  'PRR',
  'B&O',
  'C&O',
  'N&W',
  'RF&P',
  'ACL',
  'SAL',
  'SOU',
  'L&N',
  'IC',
  'GM&O',
  'CB&Q',
  'CMSTP&P',
  'C&NW',
  'CRI&P',
  'MP',
  'SLSF',
  'T&P',
  'AT&SF',
  'D&RGW',
  'UP',
  'SP',
  'WP',
  'GN',
  'NP',
  'SP&S',
]

describe('board', () => {
  it('has one node per city, inside the map', () => {
    for (const c of CITIES) {
      const n = BOARD.nodes[nodeOfCity(c.id)]
      expect(n?.city).toBe(c.id)
      expect(n!.x).toBeGreaterThan(0)
      expect(n!.x).toBeLessThan(MAP_WIDTH)
      expect(n!.y).toBeGreaterThan(0)
      expect(n!.y).toBeLessThan(MAP_HEIGHT)
    }
  })

  it('has unique city and railroad ids and codes', () => {
    expect(new Set(CITIES.map((c) => c.id)).size).toBe(CITIES.length)
    expect(new Set(RAILROADS.map((r) => r.id)).size).toBe(RAILROADS.length)
    expect(new Set(RAILROADS.map((r) => r.code)).size).toBe(RAILROADS.length)
  })

  it('does not reuse the classic roster codes', () => {
    for (const r of RAILROADS) expect(BLOCKED_CODES).not.toContain(r.code.toUpperCase())
  })

  it('is fully connected', () => {
    const dist = bfsDistances(BOARD, 0)
    expect([...dist].every((d) => d >= 0)).toBe(true)
  })

  it('serves every city with at least one railroad', () => {
    for (const c of CITIES) {
      expect(BOARD.nodeEdges[nodeOfCity(c.id)]!.length).toBeGreaterThan(0)
    }
  })

  it('makes each railroad one connected piece of track', () => {
    for (const r of BOARD.railroads) {
      const edges = BOARD.edges.filter((e) => e.railroad === r.id)
      expect(edges.length).toBe(r.dots)
      const start = edges[0]!.a
      const seen = new Set([start])
      const queue = [start]
      while (queue.length) {
        const n = queue.pop()!
        for (const e of edges) {
          if (e.a !== n && e.b !== n) continue
          const m = otherEnd(e, n)
          if (!seen.has(m)) {
            seen.add(m)
            queue.push(m)
          }
        }
      }
      const touched = new Set(edges.flatMap((e) => [e.a, e.b]))
      expect(seen.size).toBe(touched.size)
    }
  })

  it('has no duplicate edges for a railroad and no self loops', () => {
    const keys = new Set<string>()
    for (const e of BOARD.edges) {
      expect(e.a).not.toBe(e.b)
      const k = `${e.railroad}:${Math.min(e.a, e.b)}:${Math.max(e.a, e.b)}`
      expect(keys.has(k)).toBe(false)
      keys.add(k)
    }
  })

  it('prices every railroad within range', () => {
    for (const r of BOARD.railroads) {
      expect(r.price).toBeGreaterThanOrEqual(PRICE_MIN)
      expect(r.price).toBeLessThanOrEqual(PRICE_MAX)
      expect(r.price % 1000).toBe(0)
    }
  })

  it('has a sane coast-to-coast distance', () => {
    const d = dotsBetween('new_york', 'los_angeles')
    expect(d).toBeGreaterThanOrEqual(40)
    expect(d).toBeLessThanOrEqual(75)
  })

  it('distance is symmetric', () => {
    expect(dotsBetween('boston', 'seattle')).toBe(dotsBetween('seattle', 'boston'))
    expect(dotsBetween('chicago', 'chicago')).toBe(0)
  })
})

describe('legEndCity', () => {
  it('names the city a step is heading toward', async () => {
    const { legEndCity } = await import('./board.ts')
    const leg = BOARD.legs.find((l) => l.nodes.length >= 3)!
    const start = leg.nodes[0]!
    const edge = BOARD.edges.find((e) => e.leg === leg.id && (e.a === start || e.b === start))!
    expect(legEndCity(edge.id, start)).toBe(BOARD.nodes[leg.nodes[leg.nodes.length - 1]!]!.city)
    const end = leg.nodes[leg.nodes.length - 1]!
    const back = BOARD.edges.find((e) => e.leg === leg.id && (e.a === end || e.b === end))!
    expect(legEndCity(back.id, end)).toBe(BOARD.nodes[start]!.city)
  })
})
