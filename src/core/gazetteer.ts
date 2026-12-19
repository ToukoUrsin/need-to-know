// Place names around a grid cell, from OpenStreetMap (Overpass) and Wikipedia, plus the coarse area names (county, state, country)
// from OpenStreetMap Nominatim. Every query carries only the cell (its box or its sample points), never the exact point.
import { Cell, samplePoints } from './geo'
import type { Admin, Place } from './caption'

/** retryAfter: seconds from a Retry-After header, when the server sent one the page may read */
/** refused: the request never got an HTTP answer (connection refused, DNS, CORS), as opposed to one this page cancelled */
export type Fetch = (url: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; retryAfter?: number; refused?: boolean; json(): Promise<any> }>

export const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']
const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse'

export function overpassQuery(c: Cell, margin = 0.05): string {
  const b = `${(c.south - margin).toFixed(4)},${(c.west - margin).toFixed(4)},${(c.north + margin).toFixed(4)},${(c.east + margin).toFixed(4)}`
  return `[out:json][timeout:30];(
nwr["name"]["leisure"="nature_reserve"](${b});
nwr["name"]["boundary"="protected_area"](${b});
nwr["name"]["boundary"="national_park"](${b});
nwr["name"]["leisure"~"^(park|recreation_ground)$"](${b});
nwr["name"]["natural"~"^(wetland|peak|bay|beach|cliff|spring|wood|heath|grassland|scrub|valley|ridge|saddle|cape|water|rock|cave_entrance|hill|fell|moor|bog|glacier)$"](${b});
nwr["name"]["waterway"~"^(stream|river|brook|waterfall)$"](${b});
way["name"]["highway"~"^(path|footway|track|bridleway)$"](${b});
relation["name"]["route"="hiking"](${b});
nwr["name"]["place"~"^(hamlet|village|town|city|locality|isolated_dwelling|neighbourhood|suburb|island|islet|farm)$"](${b});
nwr["name"]["tourism"~"^(viewpoint|camp_site|picnic_site|attraction|information)$"](${b});
nwr["name"]["landuse"~"^(forest|meadow|quarry|recreation_ground)$"](${b});
);out tags bb;`
}

/** The same query in two parts, sent side by side. The first holds what a caption most often names (water, peaks, wetlands,
 *  reserves, settlements, viewpoints, hiking routes) and is small, so a busy server still answers it within the square's 10 s;
 *  the second holds the many small ones (paths, streams, parks, land use). Together they ask for exactly what overpassQuery asks. */
export function overpassQueryParts(c: Cell, margin = 0.05): [string, string] {
  const full = overpassQuery(c, margin).split('\n')
  const head = full[0], tail = full[full.length - 1], body = full.slice(1, -1)
  const detail = (l: string) => /"leisure"~"\^\(park|waterway"~"\^\(stream|"highway"|"landuse"/.test(l)
  const core = body.map(l => l.replace('"waterway"~"^(stream|river|brook|waterfall)$"', '"waterway"~"^(river|waterfall)$"'))
    .filter(l => !/"leisure"~"\^\(park|"highway"|"landuse"/.test(l))
  const rest = body.filter(detail).map(l => l.replace('"waterway"~"^(stream|river|brook|waterfall)$"', '"waterway"~"^(stream|brook)$"'))
  return [[head.replace('[timeout:30]', '[timeout:10]'), ...core, tail].join('\n'), [head, ...rest, tail].join('\n')]
}

/** The kind of a mapped place, from the tag that says what it is: a leisure or protected-area tag before the land it is on, a
 *  park or a recreation ground before a settlement node that shares the element ("Atsion Recreation Area" is
 *  landuse=recreation_ground, not the hamlet of Atsion), an administrative boundary never. */
export function osmKind(t: Record<string, string>): string {
  const boundary = t.boundary === 'protected_area' || t.boundary === 'national_park' ? t.boundary : undefined
  return t.leisure ?? boundary ?? t.natural ?? t.waterway ?? t.highway ?? (t.route ? 'trail' : undefined) ?? (t.landuse === 'recreation_ground' ? t.landuse : undefined) ?? t.place ?? t.tourism ?? t.landuse ?? t.boundary ?? 'osm'
}

export function parseOverpass(j: any): Place[] {
  const out: Place[] = []
  for (const e of j?.elements ?? []) {
    const t = e.tags ?? {}
    // every name the map gives: local, English and other languages (name:ja, name:ja-Latn, name:fi...), official, old and short forms
    const names = new Set<string>([t.name, t['name:en'], t.official_name, t.alt_name, t.short_name, t.loc_name,
      ...Object.keys(t).filter(k => /^(?:name|official_name|alt_name|short_name):[a-z]{2,3}(?:[-_][A-Za-z]{2,4})?$/.test(k) && !/pronunciation|etymology/.test(k)).map(k => t[k])].filter(Boolean))
    const pop = Number(String(t.population ?? '').replace(/[ ,.]/g, ''))
    const bb = e.bounds
    const lat = e.lat ?? (bb ? (bb.minlat + bb.maxlat) / 2 : undefined)
    const lon = e.lon ?? (bb ? (bb.minlon + bb.maxlon) / 2 : undefined)
    if (lat === undefined || lon === undefined) continue
    for (const n of names) for (const name of String(n).split(';')) out.push({ name: name.trim(), lat, lon, kind: osmKind(t), source: 'osm',
      bbox: bb ? [bb.minlat, bb.minlon, bb.maxlat, bb.maxlon] : undefined, ...(pop > 0 && Number.isFinite(pop) ? { population: pop } : {}) })
  }
  return out
}

// The public Overpass servers are often busy, and one may refuse a network outright. The query goes to two servers at once; a server
// that fails starts the next one at once, and every HEDGE_MS without an answer adds one more. The first full answer wins and the
// rest are cancelled. Servers that answered lately are asked first (remembered in the browser), servers that just failed last.
export const HEDGE_MS = 2500
const OVERPASS_EACH_MS = 20000
type Health = Record<string, { ok?: number; ms?: number; fail?: number }>
let health: Health = {}
try { health = JSON.parse(globalThis.localStorage?.getItem('ntk:overpass') ?? '{}') ?? {} } catch { health = {} }
function noteHealth(url: string, ok: boolean, ms: number) {
  const h = health[url] ?? (health[url] = {})
  if (ok) { h.ok = Date.now(); h.ms = ms; delete h.fail } else h.fail = Date.now()
  try { globalThis.localStorage?.setItem('ntk:overpass', JSON.stringify(health)) } catch {}
}
/** The servers in the order to ask them: recent failures last, then the fastest recent answer first, else the listed order. */
export function overpassOrder(now = Date.now()): string[] {
  const score = (u: string) => { const h = health[u] ?? {}; return (h.fail && now - h.fail < 10 * 60000 ? 1e9 : 0) + (h.ok && now - h.ok < 60 * 60000 ? h.ms ?? 0 : 1e6) }
  return OVERPASS.map((u, i) => [u, score(u) + i] as const).sort((a, b) => a[1] - b[1]).map(x => x[0])
}
// A server that refused the connection or answered 5xx (or 200 with its database down) is not asked again for the rest of the
// session: one refused mirror otherwise fills the console with ERR_CONNECTION_REFUSED on every square.
const dead = new Set<string>()
/** The Overpass servers this session has given up on. */
export const deadOverpass = (): string[] => [...dead]
/** For tests: forget what the servers did. */
export function resetOverpassHealth() { health = {}; dead.clear() }

function anySignal(signals: AbortSignal[]): AbortSignal {
  if ('any' in AbortSignal) return (AbortSignal as any).any(signals)
  const ctl = new AbortController()
  for (const s of signals) { if (s.aborted) { ctl.abort(); break } s.addEventListener('abort', () => ctl.abort(), { once: true }) }
  return ctl.signal
}

export async function fetchOsmPlaces(c: Cell, f: Fetch, opts: { parallel?: number; hedgeMs?: number; servers?: string[]; query?: string } = {}): Promise<Place[]> {
  const body = 'data=' + encodeURIComponent(opts.query ?? overpassQuery(c))
  const parallel = opts.parallel ?? 2, hedgeMs = opts.hedgeMs ?? HEDGE_MS
  // each server once, then a second pass over the ones that failed fast (a 429 or 504 often clears a second later)
  const first = (opts.servers ?? overpassOrder()).filter(u => !dead.has(u))
  if (!first.length) throw new Error('OpenStreetMap place lookup failed (every server refused this session)')
  const queue = [...first, ...first]
  const statuses: number[] = []
  const ctls: AbortController[] = []
  let started = 0
  return await new Promise<Place[]>((resolve, reject) => {
    let open = 0, done = false
    let timer: ReturnType<typeof setInterval> | undefined
    const finish = (err?: Error, p?: Place[]) => {
      if (done) return
      done = true; if (timer) clearInterval(timer)
      for (const x of ctls) x.abort()
      if (err) reject(err); else resolve(p!)
    }
    const start = () => {
      if (done) return
      while (started < queue.length && dead.has(queue[started])) started++
      if (started >= queue.length) { if (!open) finish(new Error('OpenStreetMap place lookup failed (HTTP ' + (statuses.join(', ') || 0) + ')')); return }
      const url = queue[started++], t0 = Date.now(), second = started > first.length
      const ctl = new AbortController(); ctls.push(ctl)
      open++
      const go = async () => {
        // the second pass waits a moment, so a server that answered 429 is not asked again straight away
        if (second) await new Promise(r => setTimeout(r, 1000))
        if (done) throw new Error('done')
        const r = await f(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: anySignal([ctl.signal, AbortSignal.timeout(OVERPASS_EACH_MS)]) })
        if (!r.ok) { statuses.push(r.status); if (r.refused || r.status >= 500) dead.add(url); throw new Error(String(r.status)) }
        const j = await r.json()
        // a busy server can answer 200 with a "runtime error" remark and no elements: that is a failure, not an empty square
        if (j?.remark && !(j.elements ?? []).length) { statuses.push(200); dead.add(url); throw new Error('remark') }
        return parseOverpass(j)
      }
      go().then(p => { noteHealth(url, true, Date.now() - t0); finish(undefined, p) },
        (e: any) => {
          open--; if (done) return
          // a fetch that threw without being cancelled here never reached the server: the mirror is down for this session
          if (e instanceof TypeError && !ctl.signal.aborted) { statuses.push(0); dead.add(url) }
          // an answer that is not JSON at all (a mirror whose database is gone answers 200 with an HTML error page): down too
          if (e instanceof SyntaxError) { statuses.push(200); dead.add(url) }
          noteHealth(url, false, Date.now() - t0); start()
        })
    }
    for (let i = 0; i < parallel; i++) start()
    // no answer yet: one more server every hedgeMs (only first-pass servers; the second pass starts only after failures)
    timer = setInterval(() => { if (!done && started < first.length) start() }, hedgeMs)
  })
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

// type: the article's coordinate type (city, landmark, river...), so a city article can be told from a trail's
const wikiPlaces = (gs: any[]): Place[] => gs.map((g: any) => ({ name: g.title, lat: g.lat, lon: g.lon, kind: 'wikipedia', source: 'wikipedia', ...(g.type ? { wtype: String(g.type) } : {}) }))

/** onPage gets each answer as it arrives, so a square whose time runs out still uses the pages that came (and says it is partly checked). */
export async function fetchWikipediaPlaces(c: Cell, f: Fetch, langs: string[] = ['en'], onPage?: (p: Place[]) => void): Promise<Place[]> {
  // all sample points at once (the page-wide limit above keeps the burst down)
  const pages = await Promise.all(langs.flatMap(lang => samplePoints(c).map(([la, lo]) =>
    wikiGet(`https://${lang}.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${la.toFixed(4)}%7C${lo.toFixed(4)}&gsradius=10000&gslimit=100&gsprop=type&format=json&origin=*`, f)
      .then(g => { onPage?.(wikiPlaces(g)); return g }))))
  return wikiPlaces(pages.flat())
}

/** The town or city at the square's centre, with its outline and population when OpenStreetMap has them (Nominatim, zoom 10).
 *  Only the square's centre is sent. Outside the US there is no Census list, so this is how "Espoo" (326,280 people, an
 *  outline larger than the square) is known to be a city as large as the square even when the Overpass servers do not answer. */
export async function fetchCentreTown(c: Cell, f: Fetch): Promise<Place[]> {
  const r = await f(`${NOMINATIM}?lat=${c.centerLat}&lon=${c.centerLon}&format=jsonv2&zoom=10&extratags=1&namedetails=1&accept-language=en`)
  if (!r.ok) throw new Error('Town lookup failed (HTTP ' + r.status + ')')
  const j = await r.json()
  const type = String(j?.addresstype ?? '')
  if (!j?.name || !/^(?:city|town|village|municipality)$/.test(type)) return []
  const bb = (j.boundingbox ?? []).map(Number)
  const pop = Number(String(j.extratags?.population ?? '').replace(/[ ,.]/g, ''))
  const names = new Set<string>([j.name, j.namedetails?.name, j.namedetails?.['name:en']].filter((x: unknown): x is string => typeof x === 'string' && !!x.trim()))
  return [...names].map(name => ({ name, lat: Number(j.lat), lon: Number(j.lon), kind: type === 'municipality' ? 'city' : type, source: 'osm' as const,
    ...(bb.length === 4 && bb.every(Number.isFinite) ? { bbox: [bb[0], bb[2], bb[1], bb[3]] as [number, number, number, number] } : {}),
    ...(pop > 0 && Number.isFinite(pop) ? { population: pop } : {}) }))
}

export async function fetchAdmin(c: Cell, f: Fetch): Promise<Admin & { countryCode?: string }> {
  const names: string[] = []
  let countryCode: string | undefined
  // zoom 8 (county level) carries the state and country too; zoom 5 is asked only when it does not (Nominatim allows one request a
  // second, so one request per square instead of two halves the wait when many squares are checked)
  for (const zoom of [8, 5]) {
    if (zoom === 5 && names.length >= 2 && countryCode) break
    const r = await f(`${NOMINATIM}?lat=${c.centerLat}&lon=${c.centerLon}&format=jsonv2&zoom=${zoom}&accept-language=en&addressdetails=1`)
    if (!r.ok) throw new Error('Area name lookup failed (HTTP ' + r.status + ')')
    const a = (await r.json())?.address ?? {}
    countryCode = countryCode ?? a.country_code
    for (const k of ['county', 'state_district', 'state', 'province', 'region', 'country']) if (a[k] && !names.includes(a[k])) names.push(a[k])
  }
  return { names, countryCode }
}

const LANG: Record<string, string> = { de: 'de', at: 'de', ch: 'de', fr: 'fr', be: 'fr', cz: 'cs', sk: 'sk', pl: 'pl', it: 'it', es: 'es', nl: 'nl', se: 'sv', no: 'no', fi: 'fi', dk: 'da', hu: 'hu', si: 'sl', gr: 'el', mx: 'es', cl: 'es', jp: 'ja',
  pt: 'pt', br: 'pt', ar: 'es', co: 'es', pe: 'es', ec: 'es', cr: 'es', pa: 'es', gt: 'es', bo: 'es', ve: 'es', uy: 'es', py: 'es', hn: 'es', ni: 'es', sv: 'es', do: 'es', cu: 'es',
  kr: 'ko', cn: 'zh', tw: 'zh', hk: 'zh', th: 'th', vn: 'vi', ru: 'ru', ua: 'uk', ro: 'ro', hr: 'hr', rs: 'sr', bg: 'bg', lt: 'lt', lv: 'lv', ee: 'et', is: 'is', tr: 'tr', il: 'he', id: 'id' }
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
