// The 10 s wall for one square: every source of the square (the stored names in the database, Overpass, Wikipedia, Nominatim)
// hangs here, and the check still ends at the limit with each open source marked late.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hang = () => new Promise<never>(() => {})
// a query builder whose every await hangs, like a database that never answers
const stuck: any = new Proxy({}, { get: (_t, k) => k === 'then' ? (() => {}) : () => stuck })
vi.mock('./backend', () => ({ backend: { from: () => stuck, rpc: () => hang() } }))
vi.mock('./session', () => ({ signedIn: () => false }))
// every public lookup hangs until its abort signal fires
vi.mock('./net', () => ({ lookupFetch: (_url: string, init?: RequestInit) => new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted')))) }))

import { CHECK_LIMIT_MS, lookupCell } from './check'
import { cellOf } from './core/geo'

describe('one square is checked within its wall clock', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('ends at 10 s with everything still open marked late, whatever hangs', async () => {
    const steps: Record<string, string> = {}
    let done = false
    const run = lookupCell(cellOf(51.752, -1.258), (s, st) => { steps[s] = st }).then(g => { done = true; return g })
    await vi.advanceTimersByTimeAsync(CHECK_LIMIT_MS - 1)
    expect(done).toBe(false)
    expect(Object.values(steps)).toContain('run')
    await vi.advanceTimersByTimeAsync(2)
    expect(done).toBe(true)
    const g = await run
    expect(steps).toEqual({ areas: 'late', osm: 'late', wikipedia: 'late' })
    expect(g.errors).toHaveLength(3)
    expect(g.places).toEqual([])
  })

  it('reports nothing after the wall: a late answer cannot turn a step back to running or ok', async () => {
    const seen: string[] = []
    const run = lookupCell(cellOf(35.604, -83.798), (s, st) => { seen.push(s + ':' + st) })
    await vi.advanceTimersByTimeAsync(CHECK_LIMIT_MS + 1)
    await run
    const n = seen.length
    await vi.advanceTimersByTimeAsync(60000)
    expect(seen.length).toBe(n)
    expect(seen.slice(-3).every(x => x.endsWith(':late'))).toBe(true)
  })

  it('a shorter limit (the account check near its own cap) is a wall too', async () => {
    let done = false
    void lookupCell(cellOf(51.752, -1.258), () => {}, undefined, 1500).then(() => { done = true })
    await vi.advanceTimersByTimeAsync(1501)
    expect(done).toBe(true)
  })
})
