import { DEST_POP_EXPONENT } from '../engine/constants.ts'
import { CITIES, citiesInRegion, type City } from './cities.ts'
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
  const got = new Map<T, number>(items.map((i) => [i.id, 0]))
  const covered = new Set<T>()
  const table: Table<T> = { odd: [], even: [] }
  const slots = allSlots()
  slots.forEach((slot, idx) => {
    // Once the slots left only just cover the items without one, those items take them.
    const uncovered = items.filter((i) => !covered.has(i.id))
    const pool = slots.length - idx <= uncovered.length ? uncovered : items
    let best = pool[0]!
    let bestDeficit = -Infinity
    for (const item of pool) {
      const deficit = item.weight / total - (got.get(item.id) ?? 0)
      const better =
        deficit > bestDeficit + 1e-12 ||
        (Math.abs(deficit - bestDeficit) <= 1e-12 && item.weight > best.weight)
      if (better) {
        best = item
        bestDeficit = deficit
      }
    }
    got.set(best.id, (got.get(best.id) ?? 0) + slot.p)
    covered.add(best.id)
    table[slot.parity][slot.sum - 2] = best.id
  })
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

export function destinationWeight(c: City): number {
  return c.pop ** DEST_POP_EXPONENT
}

export const REGION_TABLE: Table<RegionId> = buildTable(
  REGION_IDS.map((id) => ({
    id,
    weight: CITIES.filter((c) => c.region === id).reduce((s, c) => s + destinationWeight(c), 0),
  })),
)

export const CITY_TABLES: Record<RegionId, Table<string>> = Object.fromEntries(
  REGION_IDS.map((r) => [
    r,
    buildTable(citiesInRegion(r).map((c) => ({ id: c.id, weight: destinationWeight(c) }))),
  ]),
) as Record<RegionId, Table<string>>
