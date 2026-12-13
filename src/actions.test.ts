// Saving a find and opening an invite over a network that drops: the real database client, with retryFetch in front of a fake
// backend that keeps rows like the real tables do (primary keys refuse a second copy; an invite has one use).
import { describe, expect, it } from 'vitest'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { makeRetryFetch } from './retryFetch'
import { ActionError, acceptInvite, newPending, saveFind } from './actions'

const URL_ = 'https://backend.test'
type Drop = 'before' | 'after'   // the request never reached the server, or it did and the answer was lost
function fakeBackend(me: string) {
  const finds = new Map<string, any>(), secrets = new Map<string, any>(), invites = new Map<string, any>(), viewers = new Set<string>()
  const drops: { match: RegExp; how: Drop }[] = []
  const refuse = { secrets: false }   // a policy refusal: 409 like a duplicate, but no row is there
  const urls: string[] = []
  const json = (status: number, body: unknown) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  // the Data API answers a duplicate key like any refused write (checked on preview, fix-r3.md)
  const dup = () => json(409, { code: 'WRITE_CONFLICT', message: 'the write was refused: it conflicts with an existing row or a constraint, or a row-level security policy does not allow it', details: null, hint: null })
  const eq = (u: URL, k: string) => u.searchParams.get(k)?.replace('eq.', '') ?? ''
  function serve(url: string, init: RequestInit): Response {
    const u = new URL(url), method = (init.method ?? 'GET').toUpperCase(), body = init.body ? JSON.parse(String(init.body)) : null
    const row = Array.isArray(body) ? body[0] : body
    if (method === 'POST' && u.pathname === '/rest/finds') { if (finds.has(row.id)) return dup(); finds.set(row.id, { ...row, expires_at: null }); return json(201, null) }
    if (method === 'POST' && u.pathname === '/rest/find_secrets' && (refuse.secrets || !finds.has(row.find_id))) return dup()
    if (method === 'POST' && u.pathname === '/rest/find_secrets') { if (secrets.has(row.find_id)) return dup(); secrets.set(row.find_id, row); return json(201, null) }
    if (method === 'POST' && u.pathname === '/rest/find_invites') { if (invites.has(row.token)) return dup(); invites.set(row.token, { ...row, uses_left: 1 }); return json(201, null) }
    if (method === 'POST' && u.pathname === '/rest/rpc/accept_invite') {
      const inv = invites.get(body.invite)
      if (!inv || inv.uses_left < 1) return json(400, { code: 'P0001', message: 'this invite has expired or was already used', details: null, hint: null })
      viewers.add(inv.find_id + '|' + me); inv.uses_left--; return json(200, inv.find_id)
    }
    if (method === 'POST' && u.pathname === '/rest/rpc/invite_opened_by_me') {
      const inv = invites.get(body.invite)
      return json(200, inv && viewers.has(inv.find_id + '|' + me) ? inv.find_id : null)
    }
    if (method === 'GET' && u.pathname === '/rest/finds') { const f = finds.get(eq(u, 'id')); return json(200, f ? [{ id: f.id, expires_at: f.expires_at }] : []) }
    if (method === 'GET' && u.pathname === '/rest/find_secrets') { const s = secrets.get(eq(u, 'find_id')); return json(200, s ? [{ find_id: s.find_id }] : []) }
    if (method === 'GET' && u.pathname === '/rest/find_invites') { const i = invites.get(eq(u, 'token')); return json(200, i ? [{ token: i.token }] : []) }
    if (method === 'DELETE' && u.pathname === '/rest/finds') { finds.delete(u.searchParams.get('id')!.replace('eq.', '')); return json(204, null) }
    return json(404, { code: 'PGRST', message: 'not in the fake: ' + method + ' ' + u.pathname })
  }
  const base = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    urls.push(url)
    const i = drops.findIndex(d => d.match.test(url))
    if (i >= 0) {
      const d = drops.splice(i, 1)[0]
      if (d.how === 'after') serve(url, init ?? {})   // the server did it; the answer never came back
      throw new TypeError('Failed to fetch')
    }
    return serve(url, init ?? {})
  }
  const db = createClient(URL_, 'test-publishable-key', { global: { fetch: makeRetryFetch(base, async () => {}) }, db: { retry: false } } as any)
  return { db, refuse, finds, secrets, invites, viewers, drop: (match: RegExp, how: Drop, times = 1) => { for (let k = 0; k < times; k++) drops.push({ match, how }) }, calls: (match: RegExp) => urls.filter(u => match.test(u)).length }
}

const FIND = { species: 'Sarracenia purpurea', caption: 'Pitcher plants.', cell_id: '178:-396' }
const SECRET = { lat: 35.6, lon: -79.2, original_caption: 'Pitcher plants by the pond.' }

describe('Create the find, when the network drops', () => {
  it('the insert fails once before it reaches the server, then goes through: saved once', async () => {
    const b = fakeBackend('owner')
    b.drop(/\/rest\/finds/, 'before')
    const p = newPending()
    const r = await saveFind(b.db, p, FIND, SECRET, false)
    expect(r).toEqual({ id: p.id, token: p.token, expiresAt: null })
    expect([b.finds.size, b.secrets.size, b.invites.size]).toEqual([1, 1, 1])
  })
  it('the point is saved but the answer is lost: the resent copy is refused as a duplicate, and that counts as saved', async () => {
    const b = fakeBackend('owner')
    b.drop(/\/rest\/find_secrets/, 'after')
    b.drop(/\/rest\/find_invites/, 'after')
    const p = newPending()
    const r = await saveFind(b.db, p, FIND, SECRET, false)
    expect(r.token).toBe(p.token)
    expect([b.finds.size, b.secrets.size, b.invites.size]).toEqual([1, 1, 1])
  })
  it('no answer three times: a network failure, nothing deleted, and Retry with the same ids finishes the same find', async () => {
    const b = fakeBackend('owner')
    b.drop(/\/rest\/find_secrets/, 'before', 3)
    const p = newPending()
    const e = await saveFind(b.db, p, FIND, SECRET, false).catch(x => x)
    expect(e).toBeInstanceOf(ActionError)
    expect(e.kind).toBe('network')
    expect(b.finds.size).toBe(1)
    const r = await saveFind(b.db, p, FIND, SECRET, false)
    expect(r.id).toBe(p.id)
    expect([b.finds.size, b.secrets.size, b.invites.size]).toEqual([1, 1, 1])
  })
})

describe('a 409 that is not our own earlier copy', () => {
  it('a refused point (409, and no row when read back) is a refusal: not saved, and the public half is taken back', async () => {
    const b = fakeBackend('owner')
    b.refuse.secrets = true
    const e = await saveFind(b.db, newPending(), FIND, SECRET, false).catch(x => x)
    expect(e).toBeInstanceOf(ActionError)
    expect(e.kind).toBe('refused')
    expect([b.finds.size, b.secrets.size, b.invites.size]).toEqual([0, 0, 0])
  })
})

describe('Open an invite, when the network drops', () => {
  it('fails once before it reaches the server, then goes through', async () => {
    const b = fakeBackend('friend')
    b.invites.set('t1', { find_id: 'f1', uses_left: 1 })
    b.drop(/accept_invite/, 'before')
    expect(await acceptInvite(b.db, 't1')).toBe('f1')
    expect(b.invites.get('t1').uses_left).toBe(0)
    expect([...b.viewers]).toEqual(['f1|friend'])
  })
  it('accepted, but the answer is lost: the resent copy is refused ("already used"), and the account, now a viewer, lands on the find', async () => {
    const b = fakeBackend('friend')
    b.invites.set('t1', { find_id: 'f1', uses_left: 1 })
    b.drop(/accept_invite/, 'after')
    expect(await acceptInvite(b.db, 't1')).toBe('f1')
    expect(b.invites.get('t1').uses_left).toBe(0)
    expect(b.viewers.size).toBe(1)
  })
  it('a used invite still refuses anyone else: one winner', async () => {
    const b = fakeBackend('stranger')
    b.invites.set('t1', { find_id: 'f1', uses_left: 0 })
    b.viewers.add('f1|friend')
    const e = await acceptInvite(b.db, 't1').catch(x => x)
    expect(e.kind).toBe('refused')
    expect(e.raw).toContain('already used')
    expect(b.viewers.has('f1|stranger')).toBe(false)
  })
  it('no answer three times: a network failure, not "expired"', async () => {
    const b = fakeBackend('friend')
    b.invites.set('t1', { find_id: 'f1', uses_left: 1 })
    b.drop(/accept_invite/, 'before', 3)
    const e = await acceptInvite(b.db, 't1').catch(x => x)
    expect(e.kind).toBe('network')
    expect(b.calls(/accept_invite/)).toBe(3)   // the first try and two retries
  })
})
