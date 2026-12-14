// Already-posted observations on iNaturalist: the public API, read in the browser. Only public data is read;
// nothing is written to iNaturalist. Requests are spaced so one check stays far below iNaturalist's limit of 60 a minute.
import { cellOf, type Cell } from './core/geo'

const API = 'https://api.inaturalist.org/v2'
let lastAt = 0
async function get(url: string, deadline = Infinity): Promise<any> {
  const wait = lastAt + 1100 - Date.now(); lastAt = Math.max(Date.now(), lastAt + 1100)
  if (wait > 0) await new Promise(r => setTimeout(r, wait))
  // a busy or rate-limited API gets two more tries, 4 s and 12 s later (not past the caller's deadline)
  for (let tries = 0; ; tries++) {
    let r: Response | null = null
    const left = deadline - Date.now()
    try { r = await fetch(url, Number.isFinite(left) ? { signal: AbortSignal.timeout(Math.max(1000, left)) } : undefined) } catch { r = null }
    if (r && (r.status === 404 || r.status === 422)) throw new Error('not-found')
    if (r && r.ok) return r.json()
    const pause = tries ? 12000 : 4000
    if (tries >= 2 || Date.now() + pause > deadline) throw new Error(r ? 'inat-' + r.status : 'no-answer')
    await new Promise(res => setTimeout(res, pause))
    lastAt = Date.now()
  }
}

export interface InatUser { id: number; login: string; description: string }
export interface Obs { id: number; notes: string; lat: number; lon: number; cell: Cell; species: string; common?: string; observedOn?: string; taxonId?: number }

/** A login, a profile link (by name or number), an observation link, number or share link. */
export function parseTarget(s: string): { login: string } | { obs: number | string } | null {
  const t = s.trim()
  let m = t.match(/observations\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i) ?? t.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)
  if (m) return { obs: m[1].toLowerCase() }
  m = t.match(/inaturalist\.[a-z.]+\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?people\/(\d{1,10})(?:[/?#]|$)/i)
  if (m) return { login: m[1] }
  m = t.match(/inaturalist\.[a-z.]+\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:people|observations)\/([A-Za-z][\w-]{0,39})(?:[/?#]|$)/i)
  if (m) return { login: m[1] }
  // an observations search for one person: inaturalist.org/observations?user_id=login (or ?user_id=123)
  m = t.match(/inaturalist\.[a-z.]+\/.*[?&]user_id=([A-Za-z][\w-]{0,39}|\d{1,10})(?:[&#]|$)/i)
  if (m) return { login: m[1] }
  m = t.match(/observations\/(\d{1,12})/) ?? t.match(/^#?(\d{3,12})$/)
  if (m) return { obs: +m[1] }
  m = t.match(/^@?([A-Za-z][\w-]{0,39})$/)
  return m ? { login: m[1] } : null
}

export async function getUser(login: string, fresh = false, deadline = Infinity): Promise<InatUser> {
  const j = await get(API + '/users/' + encodeURIComponent(login) + '?fields=id,login,description' + (fresh ? '&nocache=' + Date.now() : ''), deadline)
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
export async function getObservation(id: number | string, deadline = Infinity): Promise<{ obs: Obs | null; login: string }> {
  // v2 takes a number only as a filter (?id=), and a share link's uuid as the path
  const j = await get(API + '/observations' + (typeof id === 'number' ? '?id=' + id + '&' : '/' + id + '?') + 'fields=' + FIELDS, deadline)
  const o = j.results?.[0]
  if (!o) throw new Error('not-found')
  return { obs: toObs(o), login: o.user?.login ?? '' }
}

/** The account's observations whose public map position is hidden, newest posted first, up to `max` that carry notes.
 * Reads at most 1,000 observations a call; `below` continues from where the last call stopped. `read` is how many hidden
 * observations this call looked at, and `next` is the cursor for the rest (null when the account has no more). */
export async function hiddenWithNotes(userId: number, max = 60, onPage?: (seen: number, total: number) => void, below?: number, deadline = Infinity): Promise<{ obs: Obs[]; hidden: number; read: number; next: number | null }> {
  const out: Obs[] = []
  let hidden = 0, read = 0, last = below ?? 0, more = true
  for (let page = 0; page < 5 && out.length < max && more; page++) {
    // past half the time, the notes already read are checked instead of reading more
    if (page > 0 && Date.now() > deadline - 10000) break
    const j = await get(API + '/observations?user_id=' + userId + '&obscuration=obscured&order_by=id&order=desc&per_page=200' + (last ? '&id_below=' + last : '') + '&fields=' + FIELDS, deadline)
    if (page === 0) hidden = j.total_results ?? 0
    const res = j.results ?? []
    let used = 0
    for (const o of res) { if (out.length >= max) break; used++; read++; last = o.id; const x = toObs(o); if (x && x.notes.length >= 3) out.push(x) }
    more = res.length === 200 || used < res.length
    onPage?.(read, hidden)
  }
  return { obs: out, hidden, read, next: more ? last : null }
}

export const editUrl = (id: number) => 'https://www.inaturalist.org/observations/' + id + '/edit'
export const viewUrl = (id: number) => 'https://www.inaturalist.org/observations/' + id
