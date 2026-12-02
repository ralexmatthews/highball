import { CITIES, citiesInRegion } from './cities.ts'
import { REGION_IDS, type RegionId } from './regions.ts'

export type Parity = 'odd' | 'even'

// 22 slots: odd/even colored die × white-dice sum 2..12.
export interface Table<T extends string> {
  odd: T[] // index 0 = sum 2
  even: T[]
}

export function sumProbability(sum: number): number {
  return (6 - Math.abs(sum - 7)) / 36
}

interface Slot {
  parity: Parity
  sum: number
  p: number
}

function allSlots(): Slot[] {
  const slots: Slot[] = []
  for (const parity of ['odd', 'even'] as const) {
    for (let sum = 2; sum <= 12; sum++) slots.push({ parity, sum, p: sumProbability(sum) / 2 })
  }
  // Most likely first; ties broken by a fixed spread so neighbors don't cluster.
  return slots.sort((a, b) => b.p - a.p || a.sum - b.sum || (a.parity < b.parity ? -1 : 1))
}

// Assign slots to items so each item's total probability tracks its weight share. Every item gets
// at least one slot (requires items.length <= 22).
export function buildTable<T extends string>(items: { id: T; weight: number }[]): Table<T> {
  if (items.length === 0 || items.length > 22) throw new Error(`Bad table size ${items.length}`)
  const total = items.reduce((s, i) => s + i.weight, 0)
  const assigned = new Map<T, Slot[]>(items.map((i) => [i.id, []]))
  const got = new Map<T, number>(items.map((i) => [i.id, 0]))
  const slots = allSlots()
  // Reserve the least likely slots for guaranteeing coverage.
  const reserve = slots.slice(slots.length - items.length)
  const open = slots.slice(0, slots.length - items.length)
  for (const slot of open) {
    let best = items[0]!
    let bestDeficit = -Infinity
    for (const item of items) {
      const deficit = item.weight / total - (got.get(item.id) ?? 0)
      if (deficit > bestDeficit + 1e-12) {
        best = item
        bestDeficit = deficit
      }
    }
    assigned.get(best.id)?.push(slot)
    got.set(best.id, (got.get(best.id) ?? 0) + slot.p)
  }
  // Each item gets one reserve slot: smallest-share items take reserve slots first.
  const byShare = [...items].sort(
    (a, b) => (got.get(a.id) ?? 0) - (got.get(b.id) ?? 0) || (a.id < b.id ? -1 : 1),
  )
  reserve.forEach((slot, i) => {
    const item = byShare[i]
    if (item) assigned.get(item.id)?.push(slot)
  })
  const table: Table<T> = { odd: [], even: [] }
  for (const [id, list] of assigned) {
    for (const s of list) table[s.parity][s.sum - 2] = id
  }
  return table
}

export function lookup<T extends string>(table: Table<T>, parity: Parity, sum: number): T {
  const v = table[parity][sum - 2]
  if (v === undefined) throw new Error(`Table has no entry for ${parity} ${sum}`)
  return v
}

export function tableProbability<T extends string>(table: Table<T>, id: T): number {
  let p = 0
  for (const parity of ['odd', 'even'] as const) {
    table[parity].forEach((v, i) => {
      if (v === id) p += sumProbability(i + 2) / 2
    })
  }
  return p
}

export const REGION_TABLE: Table<RegionId> = buildTable(
  REGION_IDS.map((id) => ({
    id,
    weight: CITIES.filter((c) => c.region === id).reduce((s, c) => s + c.weight, 0),
  })),
)

export const CITY_TABLES: Record<RegionId, Table<string>> = Object.fromEntries(
  REGION_IDS.map((r) => [
    r,
    buildTable(citiesInRegion(r).map((c) => ({ id: c.id, weight: c.weight }))),
  ]),
) as Record<RegionId, Table<string>>
