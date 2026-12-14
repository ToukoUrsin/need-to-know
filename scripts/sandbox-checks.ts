// Live checks of "Try sharing as a demo" on a real backend, through its public Data API, plus one admin step that ages the rows.
//  1. A demo (sandbox) account saves a find: the find, its point, its viewers and its invites get expires_at <= now() + 24 h.
//  2. A demo guest opens the demo invite and reads the point; a demo guest cannot open an invite to a real find.
//  3. A demo account keeps no account checks, adds no names to the shared cache, and saves at most 3 finds.
//  4. Ageing: an admin query moves the demo find's expires_at into the past (as if 24 h had gone by). The owner and the guest
//     then read nothing (the RESTRICTIVE policies), the invite no longer opens, and beat() deletes the rows.
// Usage: AWS_BIN=aws npx tsx scripts/sandbox-checks.ts <backendUrl> <publishableKey> <env>
// Prints one JSON object on stdout.
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { execFileSync } from 'node:child_process'

const [url, key, envName] = process.argv.slice(2)
if (!url || !key || !envName) { console.error('usage: sandbox-checks.ts <backendUrl> <publishableKey> <env>'); process.exit(2) }
const AWS = process.env.AWS_BIN ?? 'aws'
const sql = (s: string) => JSON.parse(execFileSync(AWS, ['amplifygen3', 'db', 'query', s, '--app', 'need-to-know', '--env', envName, '--output', 'json'], { encoding: 'utf8' }) || '[]')
const ts = Date.now()
const mk = (k: string): any => createClient(url, key, { auth: { authMode: 'token', sessionStore: 'memory', storageKey: 'sb-' + k + ts, crossTabSync: false } } as any)
async function account(tag: string, sandbox: boolean) {
  const c = mk(tag), email = sandbox ? `ntk-sandbox-${crypto.randomUUID()}@example.com` : `live-check-${tag}-${ts}@example.com`
  const password = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('')
  const r = await c.auth.signUp.email({ email, password, name: sandbox ? 'Demo' : 'live check ' + tag })
  if (r.error) throw new Error(tag + ' signup: ' + JSON.stringify(r.error))
  if (!r.data?.session) { const s = await c.auth.signIn.email({ email, password }); if (s.error) throw new Error(tag + ' signin: ' + JSON.stringify(s.error)) }
  return c
}
interface Row { n: number; who: string; what: string; expect: 'allowed' | 'refused'; pass: boolean; status: number | null; note?: string }
const rows: Row[] = []
function rec(who: string, what: string, expect: Row['expect'], ok: boolean, r?: any, note?: string) {
  rows.push({ n: rows.length + 1, who, what, expect, pass: expect === 'allowed' ? ok : !ok, status: r?.status ?? null, ...(note || r?.error?.message ? { note: (note ?? '') + (r?.error?.message ? ' ' + String(r.error.message).slice(0, 120) : '') } : {}) })
}
const got = (r: any) => !r.error && (Array.isArray(r.data) ? r.data.length > 0 : r.data != null && r.data !== false && r.data !== 0)
const cell = { cell_id: '211:-358', cell_south: 42.2, cell_west: -71.6, cell_north: 42.4, cell_east: -71.4 }
const H = 3600e3

const owner = await account('sandbox-owner', true), guest = await account('sandbox-guest', true), real = await account('real-owner', false)
// 1. the demo owner saves a find, its point and an invite
const f = await owner.from('finds').insert({ species: 'Sarracenia purpurea', ...cell, caption: 'sandbox check find' }).select('id,expires_at').single()
if (f.error) throw new Error('find: ' + JSON.stringify(f.error))
const id = f.data.id, exp = Date.parse(f.data.expires_at)
rec('demo owner', 'save a find; it gets expires_at within 24 h', 'allowed', !!exp && exp > Date.now() + 23.9 * H && exp <= Date.now() + 24 * H + 60e3, f, 'expires_at ' + f.data.expires_at)
const s = await owner.from('find_secrets').insert({ find_id: id, lat: 42.3376, lon: -71.4243, original_caption: 'sandbox secret' }).select('expires_at').single()
rec('demo owner', 'save the exact point; it expires with the find', 'allowed', !s.error && Date.parse(s.data.expires_at) === exp, s)
const inv = await owner.from('find_invites').insert({ find_id: id, label: 'demo' }).select('token,expires_at').single()
rec('demo owner', 'make an invite link; it expires no later than the find', 'allowed', !inv.error && Date.parse(inv.data.expires_at) <= exp, inv)
const inv2 = await owner.from('find_invites').insert({ find_id: id, label: 'demo 2' }).select('token').single()
// a real account's find and invite
const rf = await real.from('finds').insert({ species: 'Sarracenia purpurea', ...cell, caption: 'real check find' }).select('id,expires_at').single()
rec('real owner', 'save a find; it gets no expiry', 'allowed', !rf.error && rf.data.expires_at === null, rf)
const rinv = await real.from('find_invites').insert({ find_id: rf.data.id, label: 'real' }).select('token').single()
// 2. the demo guest
const a = await guest.rpc('accept_invite', { invite: inv.data.token })
rec('demo guest', 'open the demo invite', 'allowed', got(a), a)
const gp = await guest.from('find_secrets').select('lat,lon').eq('find_id', id)
rec('demo guest', 'read the exact point after opening it', 'allowed', got(gp), gp)
const gv = await owner.from('find_viewers').select('expires_at').eq('find_id', id)
rec('demo owner', "the guest's viewer row expires with the find", 'allowed', !gv.error && gv.data.length === 1 && Date.parse(gv.data[0].expires_at) === exp, gv)
const ar = await guest.rpc('accept_invite', { invite: rinv.data.token })
rec('demo guest', 'open an invite to a real find', 'refused', got(ar), ar)
// 3. what a demo account cannot do
const ic = await owner.from('inat_checks').insert({ inat_login: 'sandbox_' + ts }).select('inat_login')
rec('demo owner', 'keep an account check', 'refused', got(ic), ic)
const rp = await owner.rpc('remember_places', { cell: '-200:-700', places: [{ source: 'osm', name: 'sandbox ' + ts, lat: -39.9, lon: -139.9 }] })
rec('demo owner', 'add names to the shared names cache', 'refused', got(rp), rp)
const up = await owner.from('finds').update({ expires_at: null }).eq('id', id).select('id')
rec('demo owner', 'remove the expiry from its find', 'refused', got(up), up)
for (let k = 2; k <= 3; k++) await owner.from('finds').insert({ species: 'x', ...cell, caption: 'sandbox extra ' + k })
const f4 = await owner.from('finds').insert({ species: 'x', ...cell, caption: 'sandbox extra 4' }).select('id')
rec('demo owner', 'save a 4th find', 'refused', got(f4), f4)
// 4. 24 hours later (the admin moves the clock of this one find back), then the cleanup
sql(`update public.finds set expires_at = now() - interval '1 minute' where id = '${id}'`)
sql(`update public.find_secrets set expires_at = now() - interval '1 minute' where find_id = '${id}'`)
sql(`update public.find_viewers set expires_at = now() - interval '1 minute' where find_id = '${id}'`)
const o1 = await owner.from('finds').select('id').eq('id', id)
rec('demo owner', 'read its find after 24 h', 'refused', got(o1), o1)
const o2 = await owner.from('find_secrets').select('lat').eq('find_id', id)
rec('demo owner', 'read the point after 24 h', 'refused', got(o2), o2)
const g2 = await guest.from('find_secrets').select('lat').eq('find_id', id)
rec('demo guest', 'read the point after 24 h', 'refused', got(g2), g2)
const an = await mk('anon').from('finds').select('id').eq('id', id)
rec('signed out', 'read the public half after 24 h', 'refused', got(an), an)
const o3 = await owner.from('find_invites').select('token').eq('find_id', id)
rec('demo owner', 'list its invite links after 24 h', 'refused', got(o3), o3)
const late = await account('sandbox-late', true)
const a2 = await late.rpc('accept_invite', { invite: inv2.data.token })
rec('another demo guest', 'open the unused invite after 24 h', 'refused', got(a2), a2)
sql(`update public.heartbeat set beat_at = now() - interval '11 minutes' where id = 1`)
const b = await mk('anon2').rpc('beat')
const left = sql(`select (select count(*) from public.finds where id = '${id}') finds, (select count(*) from public.find_secrets where find_id = '${id}') secrets, (select count(*) from public.find_invites where find_id = '${id}') invites, (select count(*) from public.find_viewers where find_id = '${id}') viewers`)[0]
const gone = ['finds', 'secrets', 'invites', 'viewers'].every(k => Number(left[k]) === 0)
rec('beat()', 'delete the expired find, point, invites and viewers', 'allowed', !b.error && gone, b, JSON.stringify(left))
// tidy up: the real find and the sandbox extras
await real.from('finds').delete().eq('id', rf.data.id)
await owner.from('finds').delete().neq('id', '00000000-0000-4000-8000-000000000000')
console.log(JSON.stringify({ backend: url.replace(/^https?:\/\//, ''), env: envName, at: new Date().toISOString(), checks: rows.length, passed: rows.filter(r => r.pass).length, rows }))
