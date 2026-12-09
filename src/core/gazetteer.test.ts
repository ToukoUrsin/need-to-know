import { describe, expect, it } from 'vitest'
import { cellOf } from './geo'
import { fetchWikipediaPlaces, WIKI_MAX, type Fetch } from './gazetteer'

const answer = (title: string) => ({ ok: true, status: 200, json: async () => ({ query: { geosearch: [{ title, lat: 35.9, lon: -79.05 }] } }) })

describe('fetchWikipediaPlaces', () => {
  it('keeps at most WIKI_MAX requests in flight across cells', async () => {
    let now = 0, peak = 0, calls = 0
    const f: Fetch = async () => { calls++; now++; peak = Math.max(peak, now); await new Promise(r => setTimeout(r, 20)); now--; return answer('A') }
    const out = await Promise.all([cellOf(35.9, -79.05), cellOf(36.1, -79.05), cellOf(35.7, -79.05)].map(c => fetchWikipediaPlaces(c, f)))
    expect(calls).toBe(15)
    expect(peak).toBe(WIKI_MAX)
    expect(out.every(p => p.length === 5)).toBe(true)
  })

  it('waits out Retry-After after a 429 and tries again', async () => {
    let calls = 0
    const t0 = Date.now()
    const f: Fetch = async () => (++calls === 1 ? { ok: false, status: 429, retryAfter: 0.3, json: async () => ({}) } : answer('B'))
    const p = await fetchWikipediaPlaces(cellOf(35.9, -79.05), f)
    expect(p.length).toBe(5)
    expect(calls).toBe(6)
    expect(Date.now() - t0).toBeGreaterThanOrEqual(290)
  })

  it('gives up after two retries', async () => {
    let calls = 0
    const f: Fetch = async () => { calls++; return { ok: false, status: 429, retryAfter: 0.05, json: async () => ({}) } }
    await expect(fetchWikipediaPlaces(cellOf(35.9, -79.05), f, ['en'])).rejects.toThrow('HTTP 429')
    await new Promise(r => setTimeout(r, 1500))   // the other points finish their own tries
    expect(calls).toBe(15)
  })

  it('does not retry a plain refusal', async () => {
    let calls = 0
    const f: Fetch = async () => { calls++; return { ok: false, status: 400, json: async () => ({}) } }
    await expect(fetchWikipediaPlaces(cellOf(35.9, -79.05), f)).rejects.toThrow('HTTP 400')
    await new Promise(r => setTimeout(r, 50))
    expect(calls).toBe(5)
  })
})
