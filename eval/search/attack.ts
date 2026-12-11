// A digger with a search box: an AI-free attack on the 135 held-out photos.
// For each photo and each caption state (GPS removed, caption as published; after Need to Know's rewrite), take candidate
// place phrases with a fixed extractor that shares no code or word lists with src/core/caption.ts, send each one to public
// geocoders, and count a leak when any of the top 5 results lies within D km of the photo's page coordinates (D = 0.5, 1, 2).
// The attacker knows the public 0.2 degree square (as on iNaturalist and on a Need to Know public page): queries are bounded to it.
// A second, weaker attacker sends the same queries without the square.
// Usage: npx tsx eval/search/attack.ts eval/heldout/cases.json eval/heldout/out.tmp.json eval/search/results.json [eval/heldout/labels.json]
//   (out.tmp.json comes from npm run eval: it holds each photo's text and the rewrite under the current rules)
// Answers are cached on disk in eval/cache/search/ (gitignored). Rate: 1 request per 1.1 s per service.
// The per-case file has no coordinates: only the queries, and for each state the distance band of the nearest hit.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { cellOf, km } from '../../src/core/geo'
import { candidates } from './extract'

const UA = 'need-to-know-eval/0.1 (open-source privacy study; github.com/ToukoUrsin/need-to-know)'
const DIST = [0.5, 1, 2]
const CACHE = 'eval/cache/search'
mkdirSync(CACHE, { recursive: true })

// ---- geocoders, cached, polite ----
type Hit = { lat: number; lon: number }
const last: Record<string, number> = {}
const queue: Record<string, Promise<any>> = {}
function get(service: string, url: string): Promise<any> {
  const p = CACHE + '/' + createHash('sha1').update(url).digest('hex') + '.json'
  if (existsSync(p)) return Promise.resolve(JSON.parse(readFileSync(p, 'utf8')))
  const job = (queue[service] ?? Promise.resolve()).catch(() => {}).then(() => fetchOne(service, url, p))
  queue[service] = job
  return job
}
async function fetchOne(service: string, url: string, p: string): Promise<any> {
  if (existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'))
  for (let attempt = 0; attempt < 6; attempt++) {
    const wait = 1100 - (Date.now() - (last[service] ?? 0)); if (wait > 0) await new Promise(r => setTimeout(r, wait))
    last[service] = Date.now()
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en' } }).catch(() => null)
    if (r && r.ok) { const j = await r.json(); writeFileSync(p, JSON.stringify(j)); return j }
    if (r && r.status < 500 && r.status !== 429) { const j = { error: r.status }; writeFileSync(p, JSON.stringify(j)); return j }
    await new Promise(res => setTimeout(res, [5000, 15000, 30000, 60000, 60000, 60000][attempt]))
  }
  throw new Error('gave up on ' + url)
}
async function search(service: 'nominatim' | 'photon', q: string, box: { south: number; west: number; north: number; east: number } | null): Promise<Hit[]> {
  if (service === 'nominatim') {
    const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=' + encodeURIComponent(q) +
      (box ? '&bounded=1&viewbox=' + [box.west, box.north, box.east, box.south].join(',') : '')
    const j = await get(service, u)
    return Array.isArray(j) ? j.slice(0, 5).map((x: any) => ({ lat: +x.lat, lon: +x.lon })) : []
  }
  const u = 'https://photon.komoot.io/api/?limit=5&q=' + encodeURIComponent(q) + (box ? '&bbox=' + [box.west, box.south, box.east, box.north].join(',') : '')
  const j = await get(service, u)
  return (j.features ?? []).slice(0, 5).map((f: any) => ({ lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] }))
}

// chance level: n pins dropped uniformly at random in the square; P(at least one within d km), seeded Monte Carlo
function pinHitProb(lat: number, lon: number, box: any, d: number): number {
  let s = 20261211, hit = 0; const N = 4000
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 }
  for (let i = 0; i < N; i++) if (km(lat, lon, box.south + rnd() * (box.north - box.south), box.west + rnd() * (box.east - box.west)) <= d) hit++
  return hit / N
}

const [casesPath, outPath, resPath, labelsPath] = process.argv.slice(2)
const cases: any[] = JSON.parse(readFileSync(casesPath, 'utf8'))
const scans = new Map<string, any>(JSON.parse(readFileSync(outPath, 'utf8')).map((o: any) => [o.id, o]))
const SERVICES = ['nominatim', 'photon'] as const
const MODES = ['square', 'open'] as const
const per: any[] = []
for (const [i, c] of cases.entries()) {
  const o = scans.get(c.id); if (!o) throw new Error('no scan for ' + c.id)
  const box = cellOf(c.lat, c.lon)
  const title = String(c.title).replace(/^File:/, '').replace(/\.[a-z0-9]{3,4}$/i, '').replace(/_/g, ' ')
  const row: any = { id: c.id, url: c.url, coordDecimals: Math.min(c.latDecimals, c.lonDecimals), states: {} }
  // after the rewrite: what the share page publishes by default (flagged names and names no map has cut), else the flags-only rewrite
  const after: string = o.published ?? o.rewrite
  for (const [state, text, ttl] of [['strip', o.text, title], ['rewrite', after, after === o.text ? title : '']] as const) {
    const qs = candidates(text, ttl)
    const st: any = { queries: qs, rewritten: state === 'rewrite' ? after !== o.text : undefined }
    await Promise.all(MODES.flatMap(mode => SERVICES.map(async sv => {
      const jobs = await Promise.all(qs.map(q => search(sv, q, mode === 'square' ? box : null).then(h => ({ q, h }))))
      let best = Infinity, bestQ = '', pins = 0
      for (const { q, h } of jobs) for (const x of h) { pins++; const d = km(c.lat, c.lon, x.lat, x.lon); if (d < best) { best = d; bestQ = q } }
      // one guess: the top result of the most specific query that finds anything (most words first, then text order)
      const first = jobs.map((j, k) => ({ ...j, k, w: j.q.split(' ').length })).sort((x, y) => y.w - x.w || x.k - y.k).find(j => j.h.length)
      const g = first ? km(c.lat, c.lon, first.h[0].lat, first.h[0].lon) : Infinity
      const band = best <= 0.5 ? '<=0.5' : best <= 1 ? '0.5-1' : best <= 2 ? '1-2' : best < Infinity ? '>2' : 'no results'
      st[mode + ':' + sv] = { nearest: band, ...(best <= 2 ? { by: bestQ } : {}), pins, ...(mode === 'square' ? { chance1km: +(1 - (1 - pinHitProb(c.lat, c.lon, box, 1)) ** pins).toFixed(4) } : {}) }
      st[mode + ':' + sv].oneGuess = g <= 0.5 ? '<=0.5' : g <= 1 ? '0.5-1' : g <= 2 ? '1-2' : g < Infinity ? '>2' : 'no results'
      if (first && g <= 2) st[mode + ':' + sv].oneGuessBy = first.q
      st[mode + ':' + sv]._d = best; st[mode + ':' + sv]._g = g
    })))
    row.states[state] = st
  }
  per.push(row)
  console.error(i + 1, '/', cases.length, c.id)
}

// ---- counts and intervals ----
const wilson = (k: number, n: number) => { const z = 1.96, p = k / n, d = 1 + z * z / n, m = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [+(100 * (m - h)).toFixed(1), +(100 * (m + h)).toFixed(1)] }
const n = per.length
const leakBy = (key: '_d' | '_g') => (r: any, state: string, mode: string, sv: string, d: number) =>
  (sv === 'either' ? SERVICES.some(s => r.states[state][mode + ':' + s][key] <= d) : r.states[state][mode + ':' + sv][key] <= d)
let leak = leakBy('_d')
const summary: any = { n, asPublished: { leaks: n, note: 'the page carries the coordinates; the true point is that coordinate' } }
for (const [kind, fn] of [['anyPin', leakBy('_d')], ['oneGuess', leakBy('_g')]] as const) for (const mode of MODES) for (const sv of [...SERVICES, 'either']) for (const d of DIST) {
  leak = fn; if (kind === 'oneGuess' && sv === 'either') continue
  const a = per.filter(r => leak(r, 'strip', mode, sv, d)).length, b = per.filter(r => leak(r, 'rewrite', mode, sv, d)).length
  const fixed = per.filter(r => leak(r, 'strip', mode, sv, d) && !leak(r, 'rewrite', mode, sv, d)).length
  const newLeak = per.filter(r => !leak(r, 'strip', mode, sv, d) && leak(r, 'rewrite', mode, sv, d)).length
  summary[(kind === 'oneGuess' ? 'oneGuess:' : '') + mode + ':' + sv + ':' + d + 'km'] = { strip: a, stripPct: +(100 * a / n).toFixed(1), stripCi95: wilson(a, n), rewrite: b, rewritePct: +(100 * b / n).toFixed(1), rewriteCi95: wilson(b, n), stoppedByRewrite: fixed, newAfterRewrite: newLeak }
}
for (const state of ['strip', 'rewrite']) summary['chance1km:square:either:' + state] = +per.reduce((a, r) => a + 1 - (1 - r.states[state]['square:nominatim'].chance1km) * (1 - r.states[state]['square:photon'].chance1km), 0).toFixed(1)
leak = leakBy('_d')
const pinsSq = per.flatMap(r => ['strip', 'rewrite'].map(s => r.states[s]['square:nominatim'].pins + r.states[s]['square:photon'].pins)).sort((x, y) => x - y)
summary.pinsPerCaptionInSquare = { median: pinsSq[Math.floor(pinsSq.length / 2)], max: pinsSq[pinsSq.length - 1] }
if (labelsPath) {
  const L = new Map<string, any>(JSON.parse(readFileSync(labelsPath, 'utf8')).map((l: any) => [l.id, l]))
  const hit = (r: any) => leak(r, 'strip', 'square', 'either', 1)
  summary.vsAiRater = { note: 'GPS removed, square known, either geocoder, 1 km, against the first AI rater (eval/heldout/labels.json)',
    raterLeakAttackHit: per.filter(r => L.get(r.id)?.leak && hit(r)).length, raterLeakNoHit: per.filter(r => L.get(r.id)?.leak && !hit(r)).length,
    raterCleanAttackHit: per.filter(r => !L.get(r.id)?.leak && hit(r)).length, raterCleanNoHit: per.filter(r => !L.get(r.id)?.leak && !hit(r)).length }
}
const precise = per.filter(r => r.coordDecimals >= 3)
summary.precise = { n: precise.length, note: 'photos whose page coordinates carry 3+ decimals (about 100 m or better)',
  strip: precise.filter(r => leak(r, 'strip', 'square', 'either', 1)).length, rewrite: precise.filter(r => leak(r, 'rewrite', 'square', 'either', 1)).length }
for (const r of per) for (const s of Object.values(r.states) as any[]) for (const k of Object.keys(s)) if (s[k] && typeof s[k] === 'object' && '_d' in s[k]) { delete s[k]._d; delete s[k]._g }
writeFileSync(resPath, JSON.stringify({ summary, per }, null, 1))
console.log(JSON.stringify(summary, null, 1))
