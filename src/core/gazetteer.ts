// Place names around a grid cell, from OpenStreetMap (Overpass) and Wikipedia, plus the coarse area names (county, state, country)
// from OpenStreetMap Nominatim. Every query carries only the cell (its box or its sample points), never the exact point.
import { Cell, samplePoints } from './geo'
import type { Admin, Place } from './caption'

/** retryAfter: seconds from a Retry-After header, when the server sent one the page may read */
export type Fetch = (url: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; retryAfter?: number; json(): Promise<any> }>

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse'

export function overpassQuery(c: Cell, margin = 0.05): string {
  const b = `${(c.south - margin).toFixed(4)},${(c.west - margin).toFixed(4)},${(c.north + margin).toFixed(4)},${(c.east + margin).toFixed(4)}`
  return `[out:json][timeout:30];(
nwr["name"]["leisure"="nature_reserve"](${b});
nwr["name"]["boundary"="protected_area"](${b});
nwr["name"]["boundary"="national_park"](${b});
nwr["name"]["leisure"="park"](${b});
nwr["name"]["natural"~"^(wetland|peak|bay|beach|cliff|spring|wood|heath|grassland|scrub|valley|ridge|saddle|cape|water|rock|cave_entrance|hill|fell|moor|bog|glacier)$"](${b});
nwr["name"]["waterway"~"^(stream|river|brook|waterfall)$"](${b});
way["name"]["highway"~"^(path|footway|track|bridleway)$"](${b});
relation["name"]["route"="hiking"](${b});
nwr["name"]["place"~"^(hamlet|village|town|city|locality|isolated_dwelling|neighbourhood|suburb|island|islet|farm)$"](${b});
nwr["name"]["tourism"~"^(viewpoint|camp_site|picnic_site|attraction|information)$"](${b});
nwr["name"]["landuse"~"^(forest|meadow|quarry)$"](${b});
);out tags bb;`
}

function osmKind(t: Record<string, string>): string {
  return t.leisure ?? t.boundary ?? t.natural ?? t.waterway ?? t.highway ?? (t.route ? 'trail' : undefined) ?? t.place ?? t.tourism ?? t.landuse ?? 'osm'
}

export function parseOverpass(j: any): Place[] {
  const out: Place[] = []
  for (const e of j?.elements ?? []) {
    const t = e.tags ?? {}
    const names = new Set<string>([t.name, t['name:en'], t.official_name, t.alt_name, t.short_name].filter(Boolean))
    const bb = e.bounds
    const lat = e.lat ?? (bb ? (bb.minlat + bb.maxlat) / 2 : undefined)
    const lon = e.lon ?? (bb ? (bb.minlon + bb.maxlon) / 2 : undefined)
    if (lat === undefined || lon === undefined) continue
    for (const n of names) for (const name of String(n).split(';')) out.push({ name: name.trim(), lat, lon, kind: osmKind(t), source: 'osm',
      bbox: bb ? [bb.minlat, bb.minlon, bb.maxlat, bb.maxlon] : undefined })
  }
  return out
}

// The public Overpass servers are often busy, so the same query goes to all of them at once and the first answer wins.
export async function fetchOsmPlaces(c: Cell, f: Fetch): Promise<Place[]> {
  const statuses: number[] = []
  const body = 'data=' + encodeURIComponent(overpassQuery(c))
  // two rounds, 15 s then 10 s: busy servers usually answer a few seconds later, and a hung connection must not hold the whole check
  for (let round = 0; round < 2; round++) {
    if (round) await new Promise(res => setTimeout(res, 2500 * round))
    try {
      return await Promise.any(OVERPASS.map(async url => {
        const r = await f(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(round ? 10000 : 15000) })
        if (!r.ok) { statuses.push(r.status); throw new Error(String(r.status)) }
        const j = await r.json()
        // a busy server can answer 200 with a "runtime error" remark and no elements: that is a failure, not an empty square
        if (j?.remark && !(j.elements ?? []).length) { statuses.push(200); throw new Error('remark') }
        return parseOverpass(j)
      }))
    } catch { /* next round */ }
  }
  throw new Error('OpenStreetMap place lookup failed (HTTP ' + (statuses.join(', ') || 0) + ')')
}

// Wikipedia answers a burst of geosearch requests from one page with 429, so across the whole page at most WIKI_MAX are in
// flight; after a 429 every request waits out its Retry-After (or a short back-off when the page cannot read the header).
export const WIKI_MAX = 3, WIKI_RETRIES = 2
let wikiActive = 0, wikiPauseUntil = 0
const wikiQueue: Array<() => void> = []
const sleep = (ms: number) => new Promise(res => setTimeout(res, ms))
async function wikiSlot(): Promise<() => void> {
  if (wikiActive < WIKI_MAX) wikiActive++
  else await new Promise<void>(res => wikiQueue.push(res))   // a finished request hands its slot over
  for (let w = wikiPauseUntil - Date.now(); w > 0; w = wikiPauseUntil - Date.now()) await sleep(w)
  let done = false
  return () => { if (done) return; done = true; const next = wikiQueue.shift(); if (next) next(); else wikiActive-- }
}
/** For tests: how many Wikipedia requests are in flight now. */
export const wikiInFlight = () => wikiActive

async function wikiGet(u: string, f: Fetch): Promise<any[]> {
  let status = 0
  for (let attempt = 0; attempt <= WIKI_RETRIES; attempt++) {
    const release = await wikiSlot()
    try {
      const r = await f(u, { signal: AbortSignal.timeout(10000) })
      if (r.ok) return (await r.json())?.query?.geosearch ?? []
      status = r.status
      // 429, a server error, or no answer (a 429 without CORS headers reaches the page as status 0): wait and try again
      if (status !== 429 && status !== 0 && status < 500) break
      const wait = r.retryAfter != null && r.retryAfter >= 0 ? Math.min(r.retryAfter, 10) * 1000 : 2000 * (attempt + 1)
      if (status === 429 || r.retryAfter != null) wikiPauseUntil = Math.max(wikiPauseUntil, Date.now() + wait)
      release()
      if (attempt < WIKI_RETRIES) await sleep(wait)
    } finally { release() }
  }
  throw new Error('Wikipedia place lookup failed (HTTP ' + status + ')')
}

export async function fetchWikipediaPlaces(c: Cell, f: Fetch, langs: string[] = ['en']): Promise<Place[]> {
  // all sample points at once (the page-wide limit above keeps the burst down)
  const pages = await Promise.all(langs.flatMap(lang => samplePoints(c).map(([la, lo]) =>
    wikiGet(`https://${lang}.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${la.toFixed(4)}%7C${lo.toFixed(4)}&gsradius=10000&gslimit=100&format=json&origin=*`, f))))
  return pages.flat().map((g: any) => ({ name: g.title, lat: g.lat, lon: g.lon, kind: 'wikipedia', source: 'wikipedia' }))
}

export async function fetchAdmin(c: Cell, f: Fetch): Promise<Admin & { countryCode?: string }> {
  const names: string[] = []
  let countryCode: string | undefined
  for (const zoom of [8, 5]) {
    const r = await f(`${NOMINATIM}?lat=${c.centerLat}&lon=${c.centerLon}&format=jsonv2&zoom=${zoom}&accept-language=en&addressdetails=1`)
    if (!r.ok) throw new Error('Area name lookup failed (HTTP ' + r.status + ')')
    const a = (await r.json())?.address ?? {}
    countryCode = countryCode ?? a.country_code
    for (const k of ['county', 'state_district', 'state', 'province', 'region', 'country']) if (a[k] && !names.includes(a[k])) names.push(a[k])
  }
  return { names, countryCode }
}

const LANG: Record<string, string> = { de: 'de', at: 'de', ch: 'de', fr: 'fr', be: 'fr', cz: 'cs', sk: 'sk', pl: 'pl', it: 'it', es: 'es', nl: 'nl', se: 'sv', no: 'no', fi: 'fi', dk: 'da', hu: 'hu', si: 'sl', gr: 'el', mx: 'es', cl: 'es', jp: 'ja' }
export function wikiLangs(countryCode?: string): string[] {
  const l = countryCode ? LANG[countryCode.toLowerCase()] : undefined
  return l ? ['en', l] : ['en']
}

export interface Gazetteer { places: Place[]; admin: Admin; countryCode?: string; errors: string[] }

/** Look up everything for a cell. A failed source is reported, not hidden: the caller decides to warn or block. */
export async function gazetteerFor(c: Cell, f: Fetch): Promise<Gazetteer> {
  const errors: string[] = []
  let admin: Admin & { countryCode?: string } = { names: [] }
  try { admin = await fetchAdmin(c, f) } catch (e) { errors.push(String((e as Error).message)) }
  const [osm, wiki] = await Promise.all([
    fetchOsmPlaces(c, f).catch(e => { errors.push(String(e.message)); return [] as Place[] }),
    fetchWikipediaPlaces(c, f, wikiLangs(admin.countryCode)).catch(e => { errors.push(String(e.message)); return [] as Place[] }),
  ])
  return { places: [...osm, ...wiki], admin: { names: admin.names }, countryCode: admin.countryCode, errors }
}
