// Runs the caption checker over the wild sample and scores it against the rater's labels (written before this ran).
// Prints only counts and intervals; the per-note output stays private.
// Usage: npx tsx eval/wild/score.ts <cases.json> <labels.json> <gazetteer.json.gz> <sample-meta.json> <out-numbers.json> [<private-out.json>]
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { cellOf } from '../../src/core/geo'
import { scanCaption } from '../../src/core/caption'
import { loadSpeciesNames } from '../../src/core/speciesNames'

const [casesP, labelsP, gzP, metaP, outP, privP] = process.argv.slice(2)
const cases: any[] = JSON.parse(readFileSync(casesP, 'utf8'))
const labels: any[] = JSON.parse(readFileSync(labelsP, 'utf8'))
const gz: Record<string, any> = JSON.parse(gunzipSync(readFileSync(gzP)).toString('utf8'))
const meta = JSON.parse(readFileSync(metaP, 'utf8'))
const byK = new Map(labels.map(l => [l.k, l]))
await loadSpeciesNames()

// The obvious heuristic a reviewer would try first: any capitalised name ending in a place word, any "near/at/by + Name", any coordinates.
const FEAT = /\b(?:[A-Z][\w'’.-]*\s+){1,4}(?:Trail|Trailhead|Road|Rd|Highway|Hwy|Park|Preserve|Reserve|Refuge|Sanctuary|Lake|Pond|Bog|Fen|Marsh|Swamp|Creek|Brook|River|Run|Spring|Springs|Mountain|Mtn|Peak|Hill|Ridge|Canyon|Falls|Island|Bay|Beach|Garden|Gardens|Arboretum|Campground|Ranch|Farm|Forest|Woods|Prairie|Meadow|Barrens|Area|Center|Station|Cemetery)\b|\b(?:Mount|Mt\.?|Lake)\s+[A-Z]\w+/
const NEAR = /\b(?:near|at|by|outside|behind|in)\s+[A-Z][a-z]+/
const COORD = /-?\d{1,3}\.\d{3,}\s*[,;/ ]\s*-?\d{1,3}\.\d{3,}/
const baseline = (t: string) => FEAT.test(t) || NEAR.test(t) || COORD.test(t)

const rows = cases.map((c, i) => {
  const l = byK.get(i + 1)
  const cell = cellOf(c.lat, c.lon), g = gz[cell.id]
  const flags = g ? scanCaption({ text: c.notes, lat: c.lat, lon: c.lon, places: g.places, admin: g.admin, species: [c.taxon, c.common].filter(Boolean) }) : []
  return { block: c.block, leak: !!l?.leak, ours: flags.length > 0, base: baseline(c.notes), gazErr: !g || (g.errors?.length ?? 0) > 0, kinds: flags.map(f => f.reason), flags: flags.map(f => f.text), phrases: l?.phrases ?? [] }
})

function stats(rs: typeof rows, key: 'ours' | 'base') {
  const tp = rs.filter(r => r.leak && r[key]).length, fp = rs.filter(r => !r.leak && r[key]).length
  const fn = rs.filter(r => r.leak && !r[key]).length, tn = rs.filter(r => !r.leak && !r[key]).length
  const recall = tp / Math.max(1, tp + fn), precision = tp / Math.max(1, tp + fp)
  return { tp, fp, fn, tn, recall, precision, f1: 2 * recall * precision / Math.max(1e-9, recall + precision), falseAlarm: fp / Math.max(1, fp + tn) }
}
// cluster bootstrap over the random id blocks (posts in a block often share an observer)
let seed = 20261208; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const blocks = [...new Set(rows.map(r => r.block))]
const byBlock = new Map(blocks.map(b => [b, rows.filter(r => r.block === b)]))
const metaBlocks = new Map<number, { n: number; notes: number }>()
const B = 10000, boots: Record<string, number[]> = { leak: [], recall: [], precision: [], f1: [], baseF1: [], dF1: [], baseRecall: [], basePrecision: [], falseAlarm: [], baseFalseAlarm: [] }
for (let b = 0; b < B; b++) {
  const rs: typeof rows = []
  for (let k = 0; k < blocks.length; k++) rs.push(...byBlock.get(blocks[Math.floor(rnd() * blocks.length)])!)
  const o = stats(rs, 'ours'), s = stats(rs, 'base')
  boots.leak.push(rs.filter(r => r.leak).length / rs.length); boots.recall.push(o.recall); boots.precision.push(o.precision); boots.f1.push(o.f1)
  boots.baseF1.push(s.f1); boots.dF1.push(o.f1 - s.f1); boots.baseRecall.push(s.recall); boots.basePrecision.push(s.precision)
  boots.falseAlarm.push(o.falseAlarm); boots.baseFalseAlarm.push(s.falseAlarm)
}
const ci = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return [s[Math.floor(0.025 * s.length)], s[Math.floor(0.975 * s.length)]].map(x => Math.round(x * 1000) / 10) }
const pct = (x: number) => Math.round(x * 1000) / 10
const ours = stats(rows, 'ours'), base = stats(rows, 'base')
const leaks = rows.filter(r => r.leak).length
const notesShare = meta.withNotes / meta.scanned
const estimate = Math.round(meta.populationTotal * notesShare * leaks / rows.length)
const out = {
  what: 'Notes on public iNaturalist observations of plant species iNaturalist hides, United States, research grade; random sample',
  collectedAt: meta.collectedAt, populationTotal: meta.populationTotal, scanned: meta.scanned, withNotes: meta.withNotes, withNotesPct: pct(notesShare),
  checked: rows.length, observers: new Set(cases.map(c => c.user)).size, leaks, leakPct: pct(leaks / rows.length), leakCi95: ci(boots.leak),
  estimatePosts: estimate, estimateNote: 'population x share with notes x share of notes that name the spot',
  checker: { commit: process.env.CHECKER_COMMIT ?? '', captionSha1: createHash('sha1').update(readFileSync('src/core/caption.ts')).digest('hex').slice(0, 10),
    caught: ours.tp, missed: ours.fn, falseFlags: ours.fp, recallPct: pct(ours.recall), recallCi95: ci(boots.recall), precisionPct: pct(ours.precision), precisionCi95: ci(boots.precision),
    f1Pct: pct(ours.f1), f1Ci95: ci(boots.f1), falseAlarmPct: pct(ours.falseAlarm), falseAlarmCi95: ci(boots.falseAlarm) },
  baseline: { what: 'regex: a capitalised name ending in a place word, "near/at/by/in + Name", or coordinates (no gazetteer, no size test)',
    caught: base.tp, missed: base.fn, falseFlags: base.fp, recallPct: pct(base.recall), recallCi95: ci(boots.baseRecall), precisionPct: pct(base.precision), precisionCi95: ci(boots.basePrecision),
    f1Pct: pct(base.f1), f1Ci95: ci(boots.baseF1), falseAlarmPct: pct(base.falseAlarm), falseAlarmCi95: ci(boots.baseFalseAlarm) },
  f1DiffPts: pct(ours.f1 - base.f1), f1DiffCi95: ci(boots.dF1),
  gazetteerFailures: rows.filter(r => r.gazErr).length,
  checkerWhereLookupsComplete: (() => { const rs = rows.filter(r => !r.gazErr), s = stats(rs, 'ours'); return { notes: rs.length, leaks: s.tp + s.fn, recallPct: pct(s.recall), precisionPct: pct(s.precision) } })(),
  kindsCaught: Object.entries(rows.filter(r => r.leak && r.ours).flatMap(r => r.kinds).reduce((m: any, k) => (m[k] = (m[k] ?? 0) + 1, m), {})).sort((a: any, b: any) => b[1] - a[1]).slice(0, 12),
  bootstrap: '10,000 resamples of the ' + blocks.length + ' random id blocks, seeded',
}
writeFileSync(outP, JSON.stringify(out, null, 1))
if (privP) writeFileSync(privP, JSON.stringify(rows, null, 1))
console.log(JSON.stringify(out, null, 1))
