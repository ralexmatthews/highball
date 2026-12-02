import { describe, expect, it } from 'vitest'
import { CITIES, citiesInRegion } from './cities.ts'
import { REGION_IDS } from './regions.ts'
import {
  buildTable,
  CITY_TABLES,
  lookup,
  REGION_TABLE,
  sumProbability,
  tableProbability,
} from './tables.ts'

describe('tables', () => {
  it('sum probabilities add to 1', () => {
    let p = 0
    for (let s = 2; s <= 12; s++) p += sumProbability(s)
    expect(p).toBeCloseTo(1)
  })

  it('region table covers every roll with every region', () => {
    for (const parity of ['odd', 'even'] as const) {
      for (let s = 2; s <= 12; s++) expect(REGION_IDS).toContain(lookup(REGION_TABLE, parity, s))
    }
    for (const r of REGION_IDS) expect(tableProbability(REGION_TABLE, r)).toBeGreaterThan(0)
  })

  it('every region has 1..22 cities and its table covers every roll', () => {
    for (const r of REGION_IDS) {
      const cities = citiesInRegion(r)
      expect(cities.length).toBeGreaterThan(0)
      expect(cities.length).toBeLessThanOrEqual(22)
      const table = CITY_TABLES[r]
      for (const parity of ['odd', 'even'] as const) {
        for (let s = 2; s <= 12; s++) {
          const id = lookup(table, parity, s)
          expect(cities.map((c) => c.id)).toContain(id)
        }
      }
      for (const c of cities) expect(tableProbability(table, c.id)).toBeGreaterThan(0)
    }
  })

  it('every city can be rolled', () => {
    for (const c of CITIES) expect(tableProbability(CITY_TABLES[c.region], c.id)).toBeGreaterThan(0)
  })

  it('makes much bigger cities at least as likely as small ones in the same region', () => {
    for (const r of REGION_IDS) {
      const cities = citiesInRegion(r)
      const p = (id: string) => tableProbability(CITY_TABLES[r], id)
      for (const big of cities)
        for (const small of cities.filter((c) => c.pop * 4 <= big.pop))
          expect(p(big.id) + 1e-9, `${big.id} vs ${small.id}`).toBeGreaterThanOrEqual(p(small.id))
    }
  })

  it('keeps weight order even in a nearly full table', () => {
    const items = [
      { id: 'big', weight: 5 },
      ...Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, weight: 1 })),
    ]
    const t = buildTable(items)
    for (let i = 0; i < 20; i++)
      expect(tableProbability(t, 'big')).toBeGreaterThan(tableProbability(t, `t${i}`))
  })

  it('tracks weights roughly', () => {
    const t = buildTable([
      { id: 'a', weight: 3 },
      { id: 'b', weight: 1 },
    ])
    expect(tableProbability(t, 'a')).toBeGreaterThan(0.6)
    expect(tableProbability(t, 'b')).toBeGreaterThan(0.1)
    expect(tableProbability(t, 'a') + tableProbability(t, 'b')).toBeCloseTo(1)
  })

  it('handles a table with 22 items', () => {
    const items = Array.from({ length: 22 }, (_, i) => ({ id: `c${i}`, weight: 1 }))
    const t = buildTable(items)
    for (const i of items) expect(tableProbability(t, i.id)).toBeGreaterThan(0)
  })

  it('rejects too many items', () => {
    const items = Array.from({ length: 23 }, (_, i) => ({ id: `c${i}`, weight: 1 }))
    expect(() => buildTable(items)).toThrow(/table size/)
  })
})
