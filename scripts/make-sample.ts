// Fetch and freeze the gazetteer for the demo samples (cultivated plants in public gardens), so the home page scans instantly.
// Usage: npx tsx scripts/make-sample.ts
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { cellOf } from '../src/core/geo'
import { gazetteerFor } from '../src/core/gazetteer'

const UA = { 'User-Agent': 'need-to-know-eval/0.1 (open-source privacy check; github.com/ToukoUrsin)' }
mkdirSync('eval/cache', { recursive: true })
const f = async (url: string, init: any = {}) => {
  const p = 'eval/cache/' + createHash('sha1').update(url + (init.body ?? '')).digest('hex') + '.json'
  if (existsSync(p)) { const j = JSON.parse(readFileSync(p, 'utf8')); return { ok: true, status: 200, json: async () => j } }
  for (let a = 0; a < 5; a++) {
    await new Promise(r => setTimeout(r, 1100))
    const r = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), ...UA } }).catch(() => null)
    if (r && r.ok) { const j = await r.json(); writeFileSync(p, JSON.stringify(j)); return { ok: true, status: 200, json: async () => j } }
    if (r && r.status < 500 && r.status !== 429) return { ok: false, status: r.status, json: async () => ({}) }
    await new Promise(res => setTimeout(res, [5000, 15000, 30000, 60000, 60000][a]))
  }
  return { ok: false, status: 503, json: async () => ({}) }
}
const SITES: Record<string, [number, number]> = {
  garden: [42.3376, -71.4243],
  flytrap: [35.8993, -79.0336],
  orchid: [39.7843, -75.6327],
}
mkdirSync('src/samples', { recursive: true })
for (const [id, [lat, lon]] of Object.entries(SITES)) {
  const cell = cellOf(lat, lon)
  const g = await gazetteerFor(cell, f as any)
  // keep only what the scan reads, to keep the bundle small
  const places = g.places.map(p => ({ name: p.name, lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5), kind: p.kind, source: p.source, ...(p.bbox ? { bbox: p.bbox.map(x => +x.toFixed(5)) } : {}) }))
  writeFileSync('src/samples/' + id + '.gaz.json', JSON.stringify({ cell: cell.id, admin: g.admin, countryCode: g.countryCode, places }))
  console.log(id, cell.id, 'places', places.length, 'errors', g.errors, 'admin', g.admin.names)
}
