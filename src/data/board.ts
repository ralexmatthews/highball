import {
  MILES_PER_DOT,
  PRICE_MAX,
  PRICE_BASE,
  PRICE_MIN,
  PRICE_PER_CITY_WEIGHT,
  PRICE_PER_DOT,
} from '../engine/constants.ts'
import { CITIES, getCity, type City } from './cities.ts'
import { milesBetween, project } from './geo.ts'
import { RAILROADS, type RailroadDef } from './railroads.ts'

export type NodeId = number
export type EdgeId = number

export interface BoardNode {
  id: NodeId
  x: number
  y: number
  city: string | null
}

export interface BoardEdge {
  id: EdgeId
  a: NodeId
  b: NodeId
  railroad: string
  leg: number
}

export interface Leg {
  id: number
  // Node ids from one end city to the other, inclusive.
  nodes: NodeId[]
  railroads: string[]
}

export interface Railroad extends RailroadDef {
  price: number
  dots: number
  cities: string[]
}

export interface Board {
  nodes: BoardNode[]
  edges: BoardEdge[]
  legs: Leg[]
  nodeEdges: EdgeId[][]
  cityNode: Record<string, NodeId>
  railroads: Railroad[]
  railroadById: Record<string, Railroad>
}

export function legDots(a: City, b: City): number {
  return Math.max(1, Math.round(milesBetween(a.lat, a.lon, b.lat, b.lon) / MILES_PER_DOT))
}

export function railroadPrice(dots: number, cityWeight: number): number {
  const raw = PRICE_BASE + dots * PRICE_PER_DOT + cityWeight * PRICE_PER_CITY_WEIGHT
  return Math.min(PRICE_MAX, Math.max(PRICE_MIN, Math.round(raw / 1000) * 1000))
}

export function buildBoard(cities: readonly City[], defs: readonly RailroadDef[]): Board {
  const nodes: BoardNode[] = []
  const cityNode: Record<string, NodeId> = {}
  for (const c of cities) {
    const [x, y] = project(c.lon, c.lat)
    cityNode[c.id] = nodes.length
    nodes.push({ id: nodes.length, x, y, city: c.id })
  }

  const legs: Leg[] = []
  const legByKey = new Map<string, Leg>()
  const edges: BoardEdge[] = []
  const edgeKeys = new Set<string>()

  const railroads: Railroad[] = defs.map((def) => {
    const served = new Set<string>()
    let dots = 0
    for (const route of def.routes) {
      for (let i = 0; i + 1 < route.length; i++) {
        const fromId = route[i]
        const toId = route[i + 1]
        if (fromId === undefined || toId === undefined) continue
        const from = getCity(fromId)
        const to = getCity(toId)
        served.add(from.id)
        served.add(to.id)
        const [lo, hi] = from.id < to.id ? [from, to] : [to, from]
        const key = `${lo.id}|${hi.id}`
        let leg = legByKey.get(key)
        if (!leg) {
          const count = legDots(lo, hi)
          const start = nodes[cityNode[lo.id] ?? -1]
          const end = nodes[cityNode[hi.id] ?? -1]
          if (!start || !end) throw new Error(`Missing node for leg ${key}`)
          const legNodes: NodeId[] = [start.id]
          for (let k = 1; k < count; k++) {
            const t = k / count
            const id = nodes.length
            nodes.push({
              id,
              x: start.x + (end.x - start.x) * t,
              y: start.y + (end.y - start.y) * t,
              city: null,
            })
            legNodes.push(id)
          }
          legNodes.push(end.id)
          leg = { id: legs.length, nodes: legNodes, railroads: [] }
          legs.push(leg)
          legByKey.set(key, leg)
        }
        if (leg.railroads.includes(def.id)) continue
        leg.railroads.push(def.id)
        for (let k = 0; k + 1 < leg.nodes.length; k++) {
          const a = leg.nodes[k]
          const b = leg.nodes[k + 1]
          if (a === undefined || b === undefined) continue
          const ek = `${def.id}:${Math.min(a, b)}:${Math.max(a, b)}`
          if (edgeKeys.has(ek)) continue
          edgeKeys.add(ek)
          edges.push({ id: edges.length, a, b, railroad: def.id, leg: leg.id })
          dots++
        }
      }
    }
    const cityWeight = [...served].reduce((sum, id) => sum + getCity(id).weight, 0)
    return { ...def, dots, cities: [...served], price: railroadPrice(dots, cityWeight) }
  })

  const nodeEdges: EdgeId[][] = nodes.map(() => [])
  for (const e of edges) {
    nodeEdges[e.a]?.push(e.id)
    nodeEdges[e.b]?.push(e.id)
  }

  return {
    nodes,
    edges,
    legs,
    nodeEdges,
    cityNode,
    railroads,
    railroadById: Object.fromEntries(railroads.map((r) => [r.id, r])),
  }
}

export const BOARD: Board = buildBoard(CITIES, RAILROADS)

export function otherEnd(edge: BoardEdge, node: NodeId): NodeId {
  return edge.a === node ? edge.b : edge.a
}

export function getEdge(id: EdgeId): BoardEdge {
  const e = BOARD.edges[id]
  if (!e) throw new Error(`Unknown edge ${id}`)
  return e
}

export function getRailroad(id: string): Railroad {
  const r = BOARD.railroadById[id]
  if (!r) throw new Error(`Unknown railroad ${id}`)
  return r
}

export function nodeOfCity(cityId: string): NodeId {
  const n = BOARD.cityNode[cityId]
  if (n === undefined) throw new Error(`City ${cityId} has no node`)
  return n
}

export function cityAt(node: NodeId): string | null {
  return BOARD.nodes[node]?.city ?? null
}

// Shortest dot counts from a node to every node, ignoring railroads.
export function bfsDistances(board: Board, from: NodeId): Int32Array {
  const dist = new Int32Array(board.nodes.length).fill(-1)
  dist[from] = 0
  const queue: NodeId[] = [from]
  for (let qi = 0; qi < queue.length; qi++) {
    const n = queue[qi] as NodeId
    const d = dist[n] as number
    for (const eid of board.nodeEdges[n] ?? []) {
      const e = board.edges[eid]
      if (!e) continue
      const m = otherEnd(e, n)
      if (dist[m] === -1) {
        dist[m] = d + 1
        queue.push(m)
      }
    }
  }
  return dist
}

const distCache = new Map<string, Int32Array>()

export function dotsBetween(cityA: string, cityB: string): number {
  let dist = distCache.get(cityA)
  if (!dist) {
    dist = bfsDistances(BOARD, nodeOfCity(cityA))
    distCache.set(cityA, dist)
  }
  return dist[nodeOfCity(cityB)] ?? -1
}

// The city at the far end of the leg an edge belongs to, travelling away from `from`.
export function legEndCity(edgeId: EdgeId, from: NodeId): string | null {
  const edge = getEdge(edgeId)
  const leg = BOARD.legs[edge.leg]
  if (!leg) return null
  const next = otherEnd(edge, from)
  const i = leg.nodes.indexOf(next)
  const j = leg.nodes.indexOf(from)
  const end = i > j ? leg.nodes[leg.nodes.length - 1] : leg.nodes[0]
  return end === undefined ? null : cityAt(end)
}
