// Runs the caption scan over a case file and writes the flags per case. Network answers are cached per cell in eval/cache/.
// Usage: npx tsx eval/run.ts <cases.json> <out.json>
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { cellOf } from '../src/core/geo'
import { gazetteerFor } from '../src/core/gazetteer'
import { scanCaption, rewrite } from '../src/core/caption'

const [inPath, outPath] = process.argv.slice(2)
const cases: any[] = JSON.parse(readFileSync(inPath, 'utf8'))
mkdirSync('eval/cache', { recursive: true })
const UA = { 'User-Agent': 'need-to-know-eval/0.1 (open-source privacy check; github.com/ToukoUrsin)' }
let lastNet = 0
const f = async (url: string, init: any = {}) => {
  const key = createHash('sha1').update(url + (init.body ?? '')).digest('hex')
  const p = 'eval/cache/' + key + '.json'
  if (existsSync(p)) { const j = JSON.parse(readFileSync(p, 'utf8')); return { ok: true, status: 200, json: async () => j } }
  const wait = 1100 - (Date.now() - lastNet); if (wait > 0) await new Promise(r => setTimeout(r, wait))
  lastNet = Date.now()
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), ...UA } }).catch(() => null)
    if (r && r.ok) { const j = await r.json(); writeFileSync(p, JSON.stringify(j)); return { ok: true, status: 200, json: async () => j } }
    if (r && r.status < 500 && r.status !== 429) return { ok: false, status: r.status, json: async () => ({}) }
    await new Promise(res => setTimeout(res, [5000, 15000, 30000, 60000, 60000][attempt]))
  }
  return { ok: false, status: 503, json: async () => ({}) }
}

export function caseText(c: any): string {
  const title = String(c.title ?? '').replace(/^File:/, '').replace(/\.[a-z0-9]{3,4}$/i, '').replace(/_/g, ' ')
  const desc = String(c.desc ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
  return (title + ' — ' + desc).trim()
}

const out: any[] = []
const gz = new Map<string, any>()
for (const [i, c] of cases.entries()) {
  const cell = cellOf(c.lat, c.lon)
  if (!gz.has(cell.id)) gz.set(cell.id, await gazetteerFor(cell, f as any))
  const g = gz.get(cell.id)
  const text = caseText(c)
  const flags = scanCaption({ text, lat: c.lat, lon: c.lon, places: g.places, admin: g.admin, species: [c.species, ...(c.commonNames ?? [])].filter(Boolean) })
  out.push({ id: c.id ?? c.title, text, cell: cell.id, admin: g.admin.names, gazetteerErrors: g.errors, nPlaces: g.places.length, flags, rewrite: rewrite(text, flags, g.admin) })
  if (i % 10 === 0) console.error(i, '/', cases.length, c.title)
}
writeFileSync(outPath, JSON.stringify(out, null, 1))
console.error('wrote', out.length)
