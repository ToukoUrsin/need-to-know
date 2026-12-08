// Browser fetch for the public lookups (OpenStreetMap, Wikipedia, Nominatim, iNaturalist).
// Answers are kept for the session so a re-check of the same cell is instant; Nominatim gets one request per second, as its policy asks.
import type { Fetch } from './core/gazetteer'

const mem = new Map<string, any>()
let nominatimAt = 0

export const lookupFetch: Fetch = async (url, init) => {
  const key = url + '|' + (init?.body ?? '')
  if (mem.has(key)) return { ok: true, status: 200, json: async () => mem.get(key) }
  try { const s = sessionStorage.getItem('ntk:' + key); if (s) { const j = JSON.parse(s); mem.set(key, j); return { ok: true, status: 200, json: async () => j } } } catch {}
  if (url.includes('nominatim.openstreetmap.org')) {
    const wait = nominatimAt + 1100 - Date.now(); nominatimAt = Math.max(Date.now(), nominatimAt + 1100)
    if (wait > 0) await new Promise(r => setTimeout(r, wait))
  }
  let last = 0
  // Overpass is asked on several servers at once (see fetchOsmPlaces), so each one gets a single short try.
  const overpass = url.includes('/interpreter')
  const tries = overpass ? 1 : 3, limit = overpass ? 35000 : 30000
  for (let attempt = 0; attempt < tries; attempt++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), limit)
    const r = await fetch(url, { ...init, signal: ctl.signal }).catch(() => null); clearTimeout(t)
    if (r && r.ok) {
      const j = await r.json(); mem.set(key, j)
      try { sessionStorage.setItem('ntk:' + key, JSON.stringify(j)) } catch {}
      return { ok: true, status: 200, json: async () => j }
    }
    last = r?.status ?? 0
    if (r && r.status < 500 && r.status !== 429) break
    await new Promise(res => setTimeout(res, 1500 * (attempt + 1)))
  }
  return { ok: false, status: last, json: async () => ({}) }
}
