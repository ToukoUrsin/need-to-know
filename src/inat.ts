// Already-posted observations on iNaturalist: the public API, read in the browser. Only public data is read;
// nothing is written to iNaturalist. Requests are spaced so one check stays far below iNaturalist's limit of 60 a minute.
import { cellOf, type Cell } from './core/geo'

const API = 'https://api.inaturalist.org/v2'
let lastAt = 0
async function get(url: string): Promise<any> {
  const wait = lastAt + 1100 - Date.now(); lastAt = Math.max(Date.now(), lastAt + 1100)
  if (wait > 0) await new Promise(r => setTimeout(r, wait))
  const r = await fetch(url)
  if (r.status === 404 || r.status === 422) throw new Error('not-found')
  if (!r.ok) throw new Error('inat-' + r.status)
  return r.json()
}

export interface InatUser { id: number; login: string; description: string }
export interface Obs { id: number; notes: string; lat: number; lon: number; cell: Cell; species: string; common?: string; observedOn?: string; taxonId?: number }

/** A login, a profile link, an observation link or number. */
export function parseTarget(s: string): { login: string } | { obs: number } | null {
  const t = s.trim()
  let m = t.match(/inaturalist\.[a-z.]+\/(?:people|observations)\/([A-Za-z][\w-]{0,39})(?:[/?#]|$)/i)
  if (m && !/^\d+$/.test(m[1])) return { login: m[1] }
  m = t.match(/observations\/(\d{1,12})/) ?? t.match(/^#?(\d{3,12})$/)
  if (m) return { obs: +m[1] }
  m = t.match(/^@?([A-Za-z][\w-]{0,39})$/)
  return m ? { login: m[1] } : null
}

export async function getUser(login: string, fresh = false): Promise<InatUser> {
  const j = await get(API + '/users/' + encodeURIComponent(login) + '?fields=id,login,description' + (fresh ? '&nocache=' + Date.now() : ''))
  const u = j.results?.[0]
  if (!u) throw new Error('not-found')
  return { id: u.id, login: u.login, description: u.description ?? '' }
}

const FIELDS = 'id,description,location,obscured,observed_on,user.login,taxon.id,taxon.name,taxon.preferred_common_name'
function toObs(o: any): Obs | null {
  const [lat, lon] = String(o.location ?? '').split(',').map(Number)
  if (!o.obscured || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  return { id: o.id, notes: (o.description ?? '').trim(), lat, lon, cell: cellOf(lat, lon), species: o.taxon?.name ?? 'Unknown', common: o.taxon?.preferred_common_name, observedOn: o.observed_on, taxonId: o.taxon?.id }
}

/** One observation and its observer's login. */
export async function getObservation(id: number): Promise<{ obs: Obs | null; login: string }> {
  const j = await get(API + '/observations/' + id + '?fields=' + FIELDS)
  const o = j.results?.[0]
  if (!o) throw new Error('not-found')
  return { obs: toObs(o), login: o.user?.login ?? '' }
}

/** The account's observations whose public map position is hidden, newest first, up to `max` that carry notes. */
export async function hiddenWithNotes(userId: number, max = 60, onPage?: (seen: number, total: number) => void): Promise<{ obs: Obs[]; hidden: number }> {
  const out: Obs[] = []
  let hidden = 0
  for (let page = 1; page <= 5 && out.length < max; page++) {
    const j = await get(API + '/observations?user_id=' + userId + '&obscuration=obscured&order_by=observed_on&order=desc&per_page=200&page=' + page + '&fields=' + FIELDS)
    hidden = j.total_results ?? 0
    for (const o of j.results ?? []) { const x = toObs(o); if (x && x.notes.length >= 3 && out.length < max) out.push(x) }
    onPage?.(Math.min(page * 200, hidden), hidden)
    if ((j.results ?? []).length < 200) break
  }
  return { obs: out, hidden }
}

export const editUrl = (id: number) => 'https://www.inaturalist.org/observations/' + id + '/edit'
export const viewUrl = (id: number) => 'https://www.inaturalist.org/observations/' + id
