// Live checks of the two database changes that make a resent write safe (migrations/20261213030000_retry_safe_invites.sql):
//  - a find, its point and an invite with the app's own id or token: allowed once, a second copy refused (HTTP 409), one row;
//  - invite_opened_by_me: the find id for the account that used the invite, nothing for anyone else;
//  - accept_invite unchanged: a used invite still refuses another account, and the same account's second accept is refused too.
// Usage: npx tsx scripts/retry-checks.ts <backendUrl> <publishableKey>
// Prints one JSON object on stdout.
import { createClient } from '@aws-amplifygen3/backend-client-js'

const [url, key] = process.argv.slice(2)
if (!url || !key) { console.error('usage: retry-checks.ts <backendUrl> <publishableKey>'); process.exit(2) }
const ts = Date.now()
const mk = (k: string): any => createClient(url, key, { auth: { authMode: 'token', sessionStore: 'memory', storageKey: 'rc-' + k + ts, crossTabSync: false } } as any)
async function account(tag: string) {
  const c = mk(tag), email = `live-check-${tag}-${ts}@example.com`, password = 'live-check-' + ts
  const r = await c.auth.signUp.email({ email, password, name: 'retry check ' + tag })
  if (r.error) throw new Error(tag + ' signup: ' + JSON.stringify(r.error))
  if (!r.data?.session) { const s = await c.auth.signIn.email({ email, password }); if (s.error) throw new Error(tag + ' signin: ' + JSON.stringify(s.error)) }
  return c
}
const rows: { n: number; who: string; what: string; pass: boolean; status: number | null; code: string | null; data?: unknown }[] = []
const rec = (who: string, what: string, pass: boolean, r: any) => rows.push({ n: rows.length + 1, who, what, pass, status: r?.status ?? null, code: r?.error?.code ?? null, data: r?.error ? undefined : r?.data })

const owner = await account('rc-owner'), friend = await account('rc-friend'), stranger = await account('rc-stranger')
const cell = { cell_id: '211:-358', cell_south: 42.2, cell_west: -71.6, cell_north: 42.4, cell_east: -71.4 }
const id = crypto.randomUUID()
const f = await owner.from('finds').insert({ id, species: 'Sarracenia purpurea', ...cell, caption: 'retry check find' })
rec('owner', 'save a find with the app\'s own id', !f.error, f)
const f2 = await owner.from('finds').insert({ id, species: 'Sarracenia purpurea', ...cell, caption: 'retry check find' })
// the Data API answers a duplicate key with 409 WRITE_CONFLICT; the app then reads the row back (src/actions.ts)
const dupe = (r: any) => r.status === 409 && !!r.error
rec('owner', 'the same find again: refused (409), one row there', dupe(f2) && (await owner.from('finds').select('id').eq('id', id)).data?.length === 1, f2)
const s = await owner.from('find_secrets').insert({ find_id: id, lat: 42.31, lon: -71.52, original_caption: 'retry check' })
const s2 = await owner.from('find_secrets').insert({ find_id: id, lat: 42.31, lon: -71.52, original_caption: 'retry check' })
rec('owner', 'the same point again: refused (409), one row there', !s.error && dupe(s2) && (await owner.from('find_secrets').select('find_id').eq('find_id', id)).data?.length === 1, s2)
const token = crypto.randomUUID()
const i1 = await owner.from('find_invites').insert({ find_id: id, label: 'retry', token })
rec('owner', 'make an invite with the app\'s own token', !i1.error, i1)
const i2 = await owner.from('find_invites').insert({ find_id: id, label: 'retry', token })
rec('owner', 'the same invite again: refused (409), no second link', dupe(i2), i2)
const list = await owner.from('find_invites').select('token').eq('find_id', id)
rec('owner', 'one invite link for the find', !list.error && list.data.length === 1, list)
const before = await friend.rpc('invite_opened_by_me', { invite: token })
rec('invited friend', 'invite_opened_by_me before accepting: nothing', !before.error && before.data == null, before)
const a = await friend.rpc('accept_invite', { invite: token })
rec('invited friend', 'accept the invite', !a.error && a.data === id, a)
const a2 = await friend.rpc('accept_invite', { invite: token })
rec('invited friend', 'accept it a second time: refused (one use)', !!a2.error, a2)
const after = await friend.rpc('invite_opened_by_me', { invite: token })
rec('invited friend', 'invite_opened_by_me after accepting: the find id', !after.error && after.data === id, after)
const st = await stranger.rpc('accept_invite', { invite: token })
rec('signed-in stranger', 'accept the used invite: refused', !!st.error, st)
const so = await stranger.rpc('invite_opened_by_me', { invite: token })
rec('signed-in stranger', 'invite_opened_by_me on it: nothing', !so.error && so.data == null, so)
const anon = mk('anon')
const an = await anon.rpc('invite_opened_by_me', { invite: token })
rec('signed out', 'invite_opened_by_me: refused', !!an.error, an)
const sp = await stranger.from('find_secrets').select('lat').eq('find_id', id)
rec('signed-in stranger', 'read the point: no rows', !sp.error && sp.data.length === 0, sp)
await owner.from('finds').delete().eq('id', id)
console.log(JSON.stringify({ backend: new URL(url).host, at: new Date().toISOString(), checks: rows.length, passed: rows.filter(r => r.pass).length, rows }, null, 1))
