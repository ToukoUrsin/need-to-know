// Builds public/species-names.json.gz: the common and scientific names the caption check treats as living things, not places.
// Usage: npx tsx scripts/species-names.ts
// Source: the public iNaturalist API (api.inaturalist.org/v1/observations/species_counts, locale=en), one request per 1.1 s,
// pages cached in eval/cache/inat-species/ so a rerun sends nothing. See scripts/species-names.md.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'

const API = 'https://api.inaturalist.org/v1/observations/species_counts'
const UA = { 'User-Agent': 'need-to-know-species-list/0.1 (open-source privacy check; one-off build of a name list)' }
const CACHE = 'eval/cache/inat-species/'
mkdirSync(CACHE, { recursive: true })
let last = 0
async function get(url: string): Promise<any> {
  const p = CACHE + createHash('sha1').update(url).digest('hex') + '.json'
  if (existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'))
  for (let attempt = 0; attempt < 6; attempt++) {
    const wait = 1100 - (Date.now() - last); if (wait > 0) await new Promise(r => setTimeout(r, wait))
    last = Date.now()
    const r = await fetch(url, { headers: UA }).catch(() => null)
    if (r && r.ok) { const j = await r.json(); writeFileSync(p, JSON.stringify({ total_results: j.total_results, results: j.results.map((x: any) => { const t = x.taxon ?? x; return { count: x.count ?? x.observations_count, taxon: { id: t.id, name: t.name, rank: t.rank, iconic: t.iconic_taxon_name, common: t.preferred_common_name ?? null } } }) })); return JSON.parse(readFileSync(p, 'utf8')) }
    await new Promise(r => setTimeout(r, [5000, 15000, 30000, 60000, 60000, 60000][attempt]))
  }
  throw new Error('no answer: ' + url)
}
async function pages(query: string, max: number) {
  const out: any[] = []
  const [api, q] = query.startsWith('taxa:') ? ['https://api.inaturalist.org/v1/taxa', query.slice(5)] : [API, query]
  for (let page = 1; out.length < max; page++) {
    const j = await get(`${api}?${q}&per_page=500&page=${page}&locale=en`)
    out.push(...j.results)
    console.error(query, page, out.length, '/', Math.min(max, j.total_results))
    if (!j.results.length || out.length >= j.total_results) break
  }
  return out.slice(0, max)
}

// 1. every taxon iNaturalist hides by itself (taxon geoprivacy obscured or private), with any observations
// 2. the most observed species of each group, worldwide
// 3. the names of the most observed genera and families ("North American pitcher plants", "oaks"), whose last words people use alone
const SETS: Array<[string, string, number]> = [
  ['hidden by iNaturalist', 'taxon_geoprivacy=obscured_private', Infinity],
  ['plants', 'iconic_taxa=Plantae&rank=species', 15000],
  ['birds', 'iconic_taxa=Aves&rank=species', 6000],
  ['reptiles', 'iconic_taxa=Reptilia&rank=species', 3000],
  ['amphibians', 'iconic_taxa=Amphibia&rank=species', 2000],
  ['mammals', 'iconic_taxa=Mammalia&rank=species', 800],
  ['insects', 'iconic_taxa=Insecta&rank=species', 500],
  ['genera', 'taxa:rank=genus&order_by=observations_count&order=desc', 3000],
  ['families', 'taxa:rank=family&order_by=observations_count&order=desc', 1000],
]
const taxa = new Map<number, any>()
const perSet: Record<string, number> = {}
for (const [label, q, max] of SETS) {
  const rows = await pages(q, max)
  perSet[label] = rows.length
  for (const r of rows) taxa.set(r.taxon.id, r.taxon)
}
// The list stores, to stay small: every genus (a genus followed by a lower-case word, "Sarracenia alata", is read as a scientific
// name), and the common names grouped by their last word ("lady's slipper" under "slipper"), lower case, hyphens as spaces.
const genera = new Set<string>()
const byLast = new Map<string, Set<string>>()
for (const t of taxa.values()) {
  const g = String(t.name).split(' ')[0]
  if (/^[A-Z][a-z-]+$/.test(g) && t.rank !== 'family') genera.add(g)
  if (!t.common) continue
  addCommon(String(t.common))
  // a group's name ("North American pitcher plants"): its last two words alone too ("pitcher plants"); not "… and allies" lists
  const words = String(t.common).split(/\s+/)
  if ((t.rank === 'genus' || t.rank === 'family') && words.length >= 3 && !/,|\band\b|\ballies\b|\bfamily\b/i.test(t.common)) addCommon(words.slice(-2).join(' '))
}
function addCommon(name: string) {
  const c = name.toLowerCase().replace(/[’‘]/g, "'").replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  const i = c.lastIndexOf(' ')
  const last = i < 0 ? c : c.slice(i + 1), pre = i < 0 ? '' : c.slice(0, i)
  if (!byLast.has(last)) byLast.set(last, new Set())
  byLast.get(last)!.add(pre)
}
const out = {
  about: 'Names of living things for the caption check: common names (English, iNaturalist preferred names) grouped by their last word, and every genus. Built by scripts/species-names.ts from the public iNaturalist API; see scripts/species-names.md.',
  built: new Date().toISOString().slice(0, 10),
  sets: perSet,
  taxa: taxa.size,
  genera: [...genera].sort().join(' '),
  common: Object.fromEntries([...byLast].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([l, ps]) => [l, [...ps].sort().join('|')])),
}
const json = JSON.stringify(out)
// served as it is (the host sends files uncompressed) and unpacked in the browser; `gunzip -c public/species-names.json.gz` to read it
writeFileSync('public/species-names.json.gz', gzipSync(json, { level: 9 }))
const names = [...byLast.values()].reduce((n, s) => n + s.size, 0)
console.error('taxa', taxa.size, 'genera', genera.size, 'common', names, 'raw KB', (json.length / 1024).toFixed(0), 'gzip KB', (gzipSync(json, { level: 9 }).length / 1024).toFixed(0))
