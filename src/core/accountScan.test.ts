import { describe, expect, it } from 'vitest'
import { scanByCell } from './accountScan'
import { cellOf } from './geo'

const items = (n: number, k: number) => Array.from({ length: n }, (_, i) => Array.from({ length: k }, () => ({ cell: cellOf(40 + i * 0.3, -75) })))

describe('scanByCell: the account check stops at its deadline', () => {
  it('reads every square when there is time', async () => {
    const seen: number[] = []
    const left = await scanByCell(items(5, 2), async (_c, ms) => { seen.push(ms); return 1 }, () => {}, Date.now() + 20000)
    expect(left).toBe(0)
    expect(seen.length).toBe(5)
    expect(Math.max(...seen)).toBeLessThanOrEqual(10000)
  })
  it('starts no square after the deadline and counts its notes as not read', async () => {
    const t0 = Date.now()
    let groups = 0
    const left = await scanByCell(items(12, 3), async (_c, ms) => { await new Promise(r => setTimeout(r, Math.min(ms, 120))); return 1 }, () => { groups++ },
      t0 + 400, { width: 2, perSquareMs: 10000, minMs: 50 })
    const took = Date.now() - t0
    expect(took).toBeLessThan(400 + 200)
    expect(groups).toBeGreaterThan(0)
    expect(groups * 3 + left).toBe(36)
    expect(left).toBeGreaterThan(0)
  })
  it('gives a square no more than the time left', async () => {
    const asked: number[] = []
    await scanByCell(items(1, 1), async (_c, ms) => { asked.push(ms); return 1 }, () => {}, Date.now() + 3000)
    expect(asked[0]).toBeLessThanOrEqual(3000)
    expect(asked[0]).toBeGreaterThan(2500)
  })
  it('stops when told to (a newer check started)', async () => {
    let n = 0
    const left = await scanByCell(items(6, 1), async () => 1, () => { n++; return false }, Infinity, { width: 1 })
    expect(n).toBe(1)
    expect(left).toBe(0)
  })
})
