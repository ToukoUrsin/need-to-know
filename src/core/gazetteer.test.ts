import { describe, expect, it } from 'vitest'
import { cellOf } from './geo'
import { deadOverpass, fetchOsmPlaces, fetchWikipediaPlaces, OVERPASS, overpassOrder, parseOverpass, resetOverpassHealth, WIKI_MAX, type Fetch } from './gazetteer'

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

const osmAnswer = (name: string) => ({ ok: true, status: 200, json: async () => ({ elements: [{ type: 'node', lat: 54.18, lon: -2.79, tags: { name, leisure: 'nature_reserve' } }] }) })
const later = (ms: number, signal?: AbortSignal | null) => new Promise<void>((res, rej) => { const t = setTimeout(res, ms); signal?.addEventListener('abort', () => { clearTimeout(t); rej(new Error('aborted')) }) })

describe('fetchOsmPlaces: Overpass servers asked two at a time, first answer wins', () => {
  const cell = cellOf(54.19, -2.8)
  it('asks two servers at once and uses the first answer; the other is cancelled', async () => {
    resetOverpassHealth()
    const asked: string[] = [], aborted: string[] = []
    const f: Fetch = async (url, init) => {
      asked.push(url)
      init?.signal?.addEventListener('abort', () => aborted.push(url))
      await later(url === OVERPASS[1] ? 30 : 300, init?.signal)
      return osmAnswer(url === OVERPASS[1] ? 'Fast' : 'Slow')
    }
    const p = await fetchOsmPlaces(cell, f, { servers: OVERPASS.slice(0, 2), hedgeMs: 5000 })
    expect(p.map(x => x.name)).toEqual(['Fast'])
    expect(asked).toEqual(OVERPASS.slice(0, 2))
    expect(aborted).toContain(OVERPASS[0])
  })
  it('a refused server starts the next one at once', async () => {
    resetOverpassHealth()
    const asked: string[] = []
    const t0 = Date.now()
    const f: Fetch = async (url) => {
      asked.push(url)
      if (url === OVERPASS[0]) throw new TypeError('Failed to fetch')
      if (url === OVERPASS[1]) { await later(2000); return osmAnswer('Late') }
      return osmAnswer('Third')
    }
    const p = await fetchOsmPlaces(cell, f, { servers: OVERPASS.slice(0, 3), hedgeMs: 5000 })
    expect(p.map(x => x.name)).toEqual(['Third'])
    expect(Date.now() - t0).toBeLessThan(500)
    expect(asked.slice(0, 3)).toEqual(OVERPASS.slice(0, 3))
  })
  it('with no answer after hedgeMs one more server is asked', async () => {
    resetOverpassHealth()
    const asked: string[] = []
    const f: Fetch = async (url, init) => { asked.push(url); await later(url === OVERPASS[2] ? 10 : 2000, init?.signal); return osmAnswer(url) }
    const p = await fetchOsmPlaces(cell, f, { servers: OVERPASS.slice(0, 3), hedgeMs: 100 })
    expect(p[0].name).toBe(OVERPASS[2])
    expect(asked.length).toBe(3)
  })
  it('a busy answer (200 with a runtime remark) counts as a failure', async () => {
    resetOverpassHealth()
    const f: Fetch = async (url) => url === OVERPASS[0] ? { ok: true, status: 200, json: async () => ({ remark: 'runtime error: timeout', elements: [] }) } : osmAnswer('Good')
    expect((await fetchOsmPlaces(cell, f, { servers: OVERPASS.slice(0, 2), parallel: 1, hedgeMs: 5000 })).map(x => x.name)).toEqual(['Good'])
  })
  it('a 200 that is not JSON (a mirror with its database gone) drops that mirror for the session', async () => {
    resetOverpassHealth()
    const f: Fetch = async (url) => { if (url === OVERPASS[0]) throw new SyntaxError('Unexpected token <'); return osmAnswer('Good') }
    expect((await fetchOsmPlaces(cell, f, { servers: OVERPASS.slice(0, 2), parallel: 1, hedgeMs: 5000 })).map(x => x.name)).toEqual(['Good'])
    expect(deadOverpass()).toEqual([OVERPASS[0]])
    resetOverpassHealth()
  })
  it('every server failing is an error that names the statuses, and a 5xx server is not asked again this session', async () => {
    resetOverpassHealth()
    let n = 0
    const f: Fetch = async () => { n++; return { ok: false, status: 504, json: async () => ({}) } }
    await expect(fetchOsmPlaces(cell, f, { servers: OVERPASS.slice(0, 2), hedgeMs: 5000 })).rejects.toThrow('HTTP 504')
    expect(n).toBe(2)
    expect(deadOverpass().sort()).toEqual(OVERPASS.slice(0, 2).sort())
    await expect(fetchOsmPlaces(cell, f, { servers: OVERPASS.slice(0, 2), hedgeMs: 5000 })).rejects.toThrow('every server refused')
    expect(n).toBe(2)
  })
  it('a server that refused the connection is dropped for the session; the next cell goes straight to the others', async () => {
    resetOverpassHealth()
    const asked: string[] = []
    const f: Fetch = async (url) => { asked.push(url); return url === OVERPASS[0] ? { ok: false, status: 0, refused: true, json: async () => ({}) } : osmAnswer('Good') }
    expect((await fetchOsmPlaces(cell, f, { servers: OVERPASS.slice(0, 2), parallel: 1, hedgeMs: 5000 })).map(x => x.name)).toEqual(['Good'])
    asked.length = 0
    expect((await fetchOsmPlaces(cell, f, { servers: OVERPASS.slice(0, 2), parallel: 1, hedgeMs: 5000 })).map(x => x.name)).toEqual(['Good'])
    expect(asked).toEqual([OVERPASS[1]])
    resetOverpassHealth()
    expect(deadOverpass()).toEqual([])
  })
  it('a server that just failed is asked last next time', async () => {
    resetOverpassHealth()
    const f: Fetch = async (url) => { if (url === OVERPASS[0]) throw new TypeError('refused'); await later(20); return osmAnswer('x') }
    await fetchOsmPlaces(cell, f, { servers: OVERPASS.slice(0, 2), hedgeMs: 5000 })
    const order = overpassOrder()
    expect(order[order.length - 1]).toBe(OVERPASS[0])
    expect(order[0]).toBe(OVERPASS[1])
  })
})

describe('parseOverpass', () => {
  it('keeps names in every language and the population', () => {
    const p = parseOverpass({ elements: [{ type: 'node', lat: 36.93, lon: 139.2, tags: { name: '尾瀬ケ原', 'name:en': 'Ozegahara', 'name:ja-Latn': 'Oze-ga-hara', 'name:ja_kana': 'おぜがはら', 'name:etymology:wikidata': 'Q1', natural: 'wetland' } },
      { type: 'node', lat: -35.28, lon: 149.13, tags: { name: 'Canberra', place: 'city', population: '395,790' } }] })
    expect(p.filter(x => x.lat > 0).map(x => x.name).sort()).toEqual(['Oze-ga-hara', 'Ozegahara', 'おぜがはら', '尾瀬ケ原'].sort())
    expect(p.find(x => x.name === 'Canberra')!.population).toBe(395790)
  })
})

describe('fetchWikipediaPlaces keeps the article type', () => {
  it('city, landmark', async () => {
    const f: Fetch = async () => ({ ok: true, status: 200, json: async () => ({ query: { geosearch: [{ title: 'Canberra', lat: -35.29, lon: 149.13, type: 'city' }] } }) })
    const p = await fetchWikipediaPlaces(cellOf(-35.27, 149.1), f, ['en'])
    expect(p[0].wtype).toBe('city')
  })
})
