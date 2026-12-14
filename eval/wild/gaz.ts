// Builds the place-name snapshot for every cell in a case file (OpenStreetMap, Wikipedia, area names), politely:
// each host gets its own pace, and a few cells run at once. Usage: npx tsx eval/wild/gaz.ts <cases.json> <snapshot.json.gz>
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { cellOf } from '../../src/core/geo'
import { gazetteerFor, fetchOsmPlaces, fetchWikipediaPlaces, wikiLangs } from '../../src/core/gazetteer'

const [inPath, snapPath] = process.argv.slice(2)
const cases: any[] = JSON.parse(readFileSync(inPath, 'utf8'))
const UA = { 'User-Agent': 'need-to-know-study/0.1 (open-source privacy check; github.com/ToukoUrsin/need-to-know)' }
const gap: Record<string, number> = { 'nominatim.openstreetmap.org': 1100, 'en.wikipedia.org': 400 }
const next = new Map<string, number>()
async function pace(host: string) {
  const g = gap[host] ?? 2000
  const t = Math.max(Date.now(), next.get(host) ?? 0); next.set(host, t + g)
  const w = t - Date.now(); if (w > 0) await new Promise(r => setTimeout(r, w))
}
const f = async (url: string, init: any = {}) => {
  const host = new URL(url).host
  // the Overpass mirrors are asked side by side, three rounds (gazetteer.ts); one try each here, and failed cells are re-run later
  const tries = url.includes('/interpreter') ? 1 : 4
  for (let attempt = 0; attempt < tries; attempt++) {
    await pace(host)
    const r = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), ...UA }, signal: AbortSignal.timeout(45000) }).catch(() => null)
    if (r && r.ok) { const j = await r.json().catch(() => null); if (j) return { ok: true, status: 200, json: async () => j } }
    if (r && r.status < 500 && r.status !== 429) return { ok: false, status: r.status, json: async () => ({}) }
    await new Promise(res => setTimeout(res, [4000, 12000, 30000, 30000][attempt]))
  }
  return { ok: false, status: 503, json: async () => ({}) }
}
const snap: Record<string, any> = existsSync(snapPath) ? JSON.parse(gunzipSync(readFileSync(snapPath)).toString('utf8')) : {}
const cells = [...new Map(cases.map(c => { const x = cellOf(c.lat, c.lon); return [x.id, x] })).values()].filter(c => !snap[c.id] || snap[c.id].errors?.length)
console.error('cells to fetch', cells.length)
let done = 0
const save = () => writeFileSync(snapPath, gzipSync(JSON.stringify(snap), { level: 9 }))
async function worker() {
  while (cells.length) {
    const c = cells.shift()!
    const old = snap[c.id]
    let g: any
    if (old && old.errors?.length) {
      // a re-run asks again only the sources that failed last time and keeps the rest
      const errors: string[] = [], places = [...old.places]
      if (old.errors.some((e: string) => e.startsWith('OpenStreetMap'))) { places.splice(0, places.length, ...places.filter((p: any) => p.source !== 'osm')); try { places.push(...await fetchOsmPlaces(c, f as any)) } catch (e) { errors.push((e as Error).message) } }
      if (old.errors.some((e: string) => e.startsWith('Wikipedia'))) { try { places.push(...await fetchWikipediaPlaces(c, f as any, wikiLangs('us'))) } catch (e) { errors.push((e as Error).message) } }
      if (old.errors.some((e: string) => e.startsWith('Area'))) errors.push(...old.errors.filter((e: string) => e.startsWith('Area')))
      g = { admin: old.admin, errors, places }
    } else g = await gazetteerFor(c, f as any)
    snap[c.id] = { admin: g.admin, errors: g.errors, places: g.places.map((p: any) => ({ name: p.name, lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5), ...(p.bbox ? { bbox: p.bbox.map((x: number) => +x.toFixed(5)) } : {}), kind: p.kind, source: p.source, ...(p.population ? { population: p.population } : {}), ...(p.wtype ? { wtype: p.wtype } : {}) })) }
    if (++done % 10 === 0) { save(); console.error(done, 'cells', new Date().toISOString()) }
  }
}
await Promise.all([worker(), worker()])
save()
const bad = Object.values(snap).filter((g: any) => g.errors?.length).length
console.error('done', Object.keys(snap).length, 'cells;', bad, 'with a failed source')
