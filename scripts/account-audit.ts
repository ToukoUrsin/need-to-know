// Owner view for a set of real public iNaturalist accounts, as the browser builds it: the account's hidden observations with notes
// (src/inat.ts), the stored names for each square through the app's Data API (as src/check.ts reads them) plus live Wikipedia,
// then scanCaption over each note. Per-note output is private: give paths outside the repo or under ops/seed/priv.
// Usage: npx tsx scripts/account-audit.ts collect <logins,comma> <randomExtra> <obs-out.json> <gaz-out.json.gz>
//        npx tsx scripts/account-audit.ts gaz <obs.json> <gaz-out.json.gz>   (names again for the same notes)
//        npx tsx scripts/account-audit.ts scan <obs.json> <gaz.json.gz> <flags-out.json>
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { getUser, hiddenWithNotes, type Obs } from '../src/inat'
import { fetchAdmin, fetchOsmPlaces, fetchWikipediaPlaces, wikiLangs } from '../src/core/gazetteer'
import { rewrite, scanCaption, type Place } from '../src/core/caption'
import type { Cell } from '../src/core/geo'

const UA = { 'User-Agent': 'need-to-know/0.1 (open-source privacy check; github.com/ToukoUrsin/need-to-know)' }
const f = (url: string, init?: RequestInit) => fetch(url, { ...init, headers: { ...(init?.headers ?? {}), ...UA } }) as any
const [mode, ...args] = process.argv.slice(2)

async function backend() {
  // the publishable key is the one the public site ships in its bundle
  const site = 'https://need-to-know.amplify.app'
  const html = await (await fetch(site)).text()
  const js = await (await fetch(site + html.match(/src="(\/assets\/[^"]+\.js)"/)![1])).text()
  const m = js.match(/"(https:\/\/[\w.-]+backend[\w.-]+)",\w+=\w+\(\w+,"(eyJ[\w.-]+)"/) ?? js.match(/`(https:\/\/[\w.-]+backend[\w.-]+)`,\w+=\w+\(\w+,`(eyJ[\w.-]+)`/)
  if (!m) throw new Error('backend key not found in the site bundle')
  return createClient(m[1], m[2])
}

let seed = 20261209; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
async function randomLogins(n: number, skip: Set<string>): Promise<string[]> {
  const top = (await (await f('https://api.inaturalist.org/v1/observations?place_id=1&iconic_taxa=Plantae&obscuration=obscured&per_page=1&order_by=id&order=desc')).json()).results[0].id
  const out: string[] = []
  for (let tries = 0; out.length < n && tries < 40; tries++) {
    const below = Math.floor(top * (0.3 + 0.7 * rnd()))
    await new Promise(r => setTimeout(r, 1200))
    const j = await (await f('https://api.inaturalist.org/v1/observations?place_id=1&iconic_taxa=Plantae&obscuration=obscured&per_page=200&order_by=id&order=desc&id_below=' + below)).json()
    const users = [...new Set((j.results ?? []).filter((o: any) => (o.description ?? '').trim().length >= 15).map((o: any) => o.user.login as string))].filter(u => !skip.has(u))
    if (!users.length) continue
    const u = users[Math.floor(rnd() * users.length)]
    skip.add(u); out.push(u)
  }
  return out
}

if (mode === 'collect' || mode === 'gaz') {
  const db = await backend()
  let accounts: { login: string; hidden: number; obs: Obs[] }[] = []
  let gazOut: string
  if (mode === 'gaz') { accounts = JSON.parse(readFileSync(args[0], 'utf8')); gazOut = args[1] } else {
  const [list, extra, obsOut, gz] = args
  gazOut = gz
  const named = list.split(',').filter(Boolean)
  const logins = [...named, ...await randomLogins(+extra, new Set(named))]
  for (const login of logins) {
    try {
      const u = await getUser(login)
      const h = await hiddenWithNotes(u.id, 40)
      accounts.push({ login: u.login, hidden: h.hidden, obs: h.obs })
      console.log(login, 'hidden', h.hidden, 'with notes', h.obs.length)
    } catch (e) { console.log(login, 'failed', (e as Error).message) }
  }
  writeFileSync(obsOut, JSON.stringify(accounts))
  }
  const cells = new Map<string, Cell>()
  for (const a of accounts) for (const o of a.obs) cells.set(o.cell.id, o.cell)
  const gaz: Record<string, { places: Place[]; admin: { names: string[] }; errors: string[]; seeded: boolean }> = {}
  for (const c of cells.values()) {
    const errors: string[] = []
    const s = (await db.from('cell_admin').select('*').eq('cell_id', c.id).maybeSingle()).data as any
    const rows: any[] = []
    for (let k = 0; k < 6; k++) {
      const p = await db.from('cell_places').select('name, lat, lon, kind, source, bbox').eq('cell_id', c.id).order('name').range(k * 1000, k * 1000 + 999)
      rows.push(...((p.data as any[]) ?? [])); if (((p.data as any[]) ?? []).length < 1000) break
    }
    let places: Place[] = rows.map(r => ({ name: r.name, lat: r.lat, lon: r.lon, kind: r.kind, source: r.source, bbox: r.bbox ?? undefined }))
    let admin = s ? { names: s.names as string[], countryCode: s.country_code as string } : { names: [] as string[], countryCode: undefined as string | undefined }
    if (!s) try { admin = await fetchAdmin(c, f) } catch (e) { errors.push((e as Error).message) }
    if (s?.osm_names == null) places = places.concat(await fetchOsmPlaces(c, f).catch(e => { errors.push(e.message); return [] }))
    if (s?.wiki_names == null) places = places.concat(await fetchWikipediaPlaces(c, f, wikiLangs(admin.countryCode)).catch(e => { errors.push(e.message); return [] }))
    const seen = new Set<string>()
    places = places.filter(p => { const k = p.source + '|' + p.name + '|' + p.lat + '|' + p.lon; if (seen.has(k)) return false; seen.add(k); return true })
    gaz[c.id] = { places, admin: { names: admin.names }, errors, seeded: s?.osm_names != null }
    console.log('cell', Object.keys(gaz).length, '/', cells.size, places.length, errors.join(' '))
  }
  writeFileSync(gazOut, gzipSync(JSON.stringify(gaz)))
} else if (mode === 'scan') {
  const [obsP, gazP, out] = args
  const accounts = JSON.parse(readFileSync(obsP, 'utf8'))
  const gaz = JSON.parse(gunzipSync(readFileSync(gazP)).toString('utf8'))
  const res: any[] = []
  for (const a of accounts) for (const o of a.obs) {
    const g = gaz[o.cell.id]
    const flags = scanCaption({ text: o.notes, lat: o.lat, lon: o.lon, places: g.places, admin: g.admin, species: [o.species, o.common].filter(Boolean) })
    res.push({ login: a.login, id: o.id, notes: o.notes, species: o.species, admin: g.admin.names, failed: g.errors.length > 0,
      flags: flags.map(x => ({ text: x.text, reason: x.reason, kind: x.kind, km: x.km, why: x.why })), clean: rewrite(o.notes, flags, g.admin) })
  }
  writeFileSync(out, JSON.stringify(res, null, 1))
  const by: Record<string, [number, number]> = {}
  for (const r of res) { by[r.login] ??= [0, 0]; by[r.login][1]++; if (r.flags.length) by[r.login][0]++ }
  console.log(JSON.stringify({ notes: res.length, flagged: res.filter(r => r.flags.length).length, flags: res.reduce((s, r) => s + r.flags.length, 0) }))
}
