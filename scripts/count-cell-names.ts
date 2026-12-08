// How many named places one public 0.2 degree square holds: the same lookup the app runs (src/core/gazetteer.ts),
// OpenStreetMap (Overpass) plus Wikipedia, for one square around a public place. Counts distinct names inside the square.
// Usage: npx tsx scripts/count-cell-names.ts LAT LON LABEL [places-out.json]
// Writes "filmCell" into src/numbers.json (and into each extra numbers.json listed in NUMBERS_EXTRA, colon-separated).
import { readFileSync, writeFileSync } from 'node:fs'
import { cellOf, cellSizeKm } from '../src/core/geo'
import { fetchOsmPlaces, fetchWikipediaPlaces } from '../src/core/gazetteer'

const [lat, lon] = [Number(process.argv[2]), Number(process.argv[3])]
const label = process.argv[4] ?? ''
const placesOut = process.argv[5]
const c = cellOf(lat, lon)
const UA = { 'User-Agent': 'need-to-know/0.1 (open-source privacy check; github.com/ToukoUrsin/need-to-know)' }
const f = (url: string, init?: RequestInit) => fetch(url, { ...init, headers: { ...(init?.headers ?? {}), ...UA } })
const fetchedAt = new Date().toISOString()
const [osm, wiki] = await Promise.all([fetchOsmPlaces(c, f as any), fetchWikipediaPlaces(c, f as any)])
const inside = (p: { lat: number; lon: number }) => p.lat >= c.south && p.lat < c.north && p.lon >= c.west && p.lon < c.east
const seen = new Map<string, { name: string; lat: number; lon: number; kind: string; source: string }>()
for (const p of [...osm, ...wiki]) {
  if (!inside(p) || !p.name) continue
  const k = p.name.toLowerCase()
  if (!seen.has(k)) seen.set(k, { name: p.name, lat: p.lat, lon: p.lon, kind: p.kind, source: p.source })
}
const all = [...seen.values()]
const size = cellSizeKm(c)
const filmCell = {
  what: 'distinct place names OpenStreetMap and Wikipedia hold inside one public 0.2 degree square (the app\'s own lookup, src/core/gazetteer.ts)',
  label, cellId: c.id, south: c.south, west: c.west, north: c.north, east: c.east,
  sizeKm: { ns: Math.round(size.ns * 10) / 10, ew: Math.round(size.ew * 10) / 10 }, approxKm: 20,
  names: all.length, osmNames: all.filter(p => p.source === 'osm').length, wikipediaNames: all.filter(p => p.source === 'wikipedia').length,
  sources: ['OpenStreetMap via Overpass (© OpenStreetMap contributors)', 'Wikipedia geosearch (en)'],
  fetchedAt, script: 'scripts/count-cell-names.ts',
}
const targets = ['src/numbers.json', ...(process.env.NUMBERS_EXTRA ?? '').split(':').filter(Boolean)]
for (const t of targets) {
  const j = JSON.parse(readFileSync(t, 'utf8')); j.filmCell = filmCell
  writeFileSync(t, JSON.stringify(j, null, 1) + '\n')
}
if (placesOut) writeFileSync(placesOut, JSON.stringify({ ...filmCell, places: all }, null, 0))
console.log(JSON.stringify(filmCell, null, 1))
