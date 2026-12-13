// The writes a user starts that change more than one row: saving a find and opening an invite. They take the database client
// as an argument so the tests can hand them one whose network fails (src/actions.test.ts).
import { isNetworkFailure } from './netError'

export const DUPLICATE_KEY = '23505'
type Res = { data?: any; error: any; status?: number }
export type FailKind = 'network' | 'server' | 'refused'
/** A failed write. raw is the server's own message, for matching known refusals; the page never shows it as it is. */
export class ActionError extends Error {
  constructor(public kind: FailKind, public raw: string, public code: string | null, public status: number | null) { super(kind) }
}
export const failOf = (r: Res) => new ActionError(isNetworkFailure(r) ? 'network' : (r.status ?? 0) >= 500 ? 'server' : 'refused',
  String(r.error?.message ?? ''), r.error?.code ?? null, r.status ?? null)
// the rows here carry an id or token the app made: a duplicate key means an earlier copy of this same insert landed
const landed = (r: Res) => !r.error || r.error.code === DUPLICATE_KEY

/** The ids of one find being saved. They are kept across a Retry, so the second try finds what the first one saved. */
export interface Pending { id: string; token: string }
export const newPending = (): Pending => ({ id: crypto.randomUUID(), token: crypto.randomUUID() })

export async function saveFind(db: any, p: Pending, find: Record<string, unknown>, secret: Record<string, unknown>, sandbox: boolean):
  Promise<{ id: string; token: string | null; expiresAt: string | null }> {
  const r = await db.from('finds').insert({ ...find, id: p.id })
  if (!landed(r)) throw failOf(r)
  const s = await db.from('find_secrets').insert({ ...secret, find_id: p.id })
  if (!landed(s)) {
    const e = failOf(s)
    // refused: take the public half back too, so no find is left without its point; after a network failure it stays for the Retry
    if (e.kind === 'refused') await db.from('finds').delete().eq('id', p.id)
    throw e
  }
  const inv = await db.from('find_invites').insert({ find_id: p.id, label: 'first link', token: p.token })
  let expiresAt: string | null = null
  if (sandbox) { const e = await db.from('finds').select('expires_at').eq('id', p.id).maybeSingle(); expiresAt = e.data?.expires_at ?? null }
  return { id: p.id, token: landed(inv) ? p.token : null, expiresAt }
}

/** One more invite link for a find. The token is made here, so a resent copy is refused as a duplicate, not a second link. */
export async function makeInvite(db: any, findId: string, token: string): Promise<string> {
  const r = await db.from('find_invites').insert({ find_id: findId, label: '', token })
  if (!landed(r)) throw failOf(r)
  return token
}

export async function acceptInvite(db: any, token: string): Promise<string> {
  const r = await db.rpc('accept_invite', { invite: token })
  if (!r.error && typeof r.data === 'string') return r.data
  if (!r.error) throw new ActionError('refused', 'no find id came back', null, r.status ?? null)
  if (!isNetworkFailure(r) && /expired or was already used/.test(String(r.error.message ?? ''))) {
    // used up: by this account (an earlier visit, or a try whose answer was lost on the way back), it is already a viewer
    const m = await db.rpc('invite_opened_by_me', { invite: token })
    if (!m.error && typeof m.data === 'string') return m.data
  }
  throw failOf(r)
}
