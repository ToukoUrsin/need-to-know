// Live access checks: who can read or change what, asked of a real backend through its public Data API, as the owner of a
// find, a friend the owner invited, a signed-in stranger, a signed-out client and the two shared demo accounts.
// Each check states what should happen and records what the backend answered (HTTP status, error code, rows).
// Usage: npx tsx scripts/live-checks.ts <backendUrl> <publishableKey> <label> [--rls-off]
// With --rls-off the same checks run against a copy of the schema with row level security turned off on the find tables;
// there the "refused" checks are expected to leak, which shows the refusals come from the policies and not from the client.
// Prints one JSON object on stdout.
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { readFileSync } from 'node:fs'
import { DEMO, SAMPLE_FIND_ID } from '../src/demo'

const [url, key, label] = process.argv.slice(2)
const rlsOff = process.argv.includes('--rls-off')
if (!url || !key || !label) { console.error('usage: live-checks.ts <backendUrl> <publishableKey> <label> [--rls-off]'); process.exit(2) }
const ts = Date.now()
const mk = (k: string): any => createClient(url, key, { auth: { authMode: 'token', sessionStore: 'memory', storageKey: 'lc-' + k + ts, crossTabSync: false } } as any)

async function fresh(tag: string) {
  const c = mk(tag), email = `live-check-${tag}-${ts}@example.com`, password = 'live-check-' + ts
  const r = await c.auth.signUp.email({ email, password, name: 'live check ' + tag })
  if (r.error) throw new Error(tag + ' signup: ' + JSON.stringify(r.error))
  if (!r.data?.session) { const s = await c.auth.signIn.email({ email, password }); if (s.error) throw new Error(tag + ' signin: ' + JSON.stringify(s.error)) }
  return c
}
async function demo(a: { email: string; password: string }, tag: string) {
  const c = mk(tag)
  const s = await c.auth.signIn.email({ email: a.email, password: a.password })
  return s.error ? null : c
}

type Expect = 'allowed' | 'refused'
interface Row { n: number; who: string; what: string; expect: Expect; status: number | null; code: string | null; rows: number | null; got: boolean; pass: boolean; note?: string }
const rows: Row[] = []
// rows returned, or for a function call its answer (true/false, a number of names added, an id)
const count = (r: any) => r.error ? null : Array.isArray(r.data) ? r.data.length : typeof r.data === 'number' ? r.data : r.data == null || r.data === false ? 0 : 1
// "got" = the caller obtained data or made the change: no error and at least one row (or a truthy rpc answer)
const gotIt = (r: any) => !r.error && (Array.isArray(r.data) ? r.data.length > 0 : r.data != null && r.data !== false && r.data !== 0)
async function check(who: string, what: string, expect: Expect, fn: () => Promise<any>, judge?: (r: any) => boolean) {
  let r: any
  try { r = await fn() } catch (e: any) { r = { error: { message: String(e?.message ?? e) }, status: null } }
  const got = judge ? judge(r) : gotIt(r)
  rows.push({ n: rows.length + 1, who, what, expect, status: r.status ?? null, code: r.error?.code ?? null, rows: count(r), got,
    pass: expect === 'allowed' ? got : !got, ...(r.error?.message ? { note: String(r.error.message).slice(0, 160) } : {}) })
  return r
}

// --- setup: an owner with one find, its secret half and three invite links; an invited friend accepts the first ---
const owner = await fresh('owner'), friend = await fresh('friend'), stranger = await fresh('stranger'), anon = mk('anon')
const racerA = await fresh('racer-a'), racerB = await fresh('racer-b')
const cell = { cell_id: '211:-358', cell_south: 42.2, cell_west: -71.6, cell_north: 42.4, cell_east: -71.4 }
const f = await owner.from('finds').insert({ species: 'Sarracenia purpurea', ...cell, caption: 'live check find' }).select('id').single()
if (f.error) throw new Error('find: ' + JSON.stringify(f.error))
const id: string = f.data.id
const sec = await owner.from('find_secrets').insert({ find_id: id, lat: 42.3376, lon: -71.4243, original_caption: 'live check secret caption' })
if (sec.error) throw new Error('secret: ' + JSON.stringify(sec.error))
const invite = async (l: string) => { const r = await owner.from('find_invites').insert({ find_id: id, label: l }).select('token').single(); if (r.error) throw new Error('invite: ' + JSON.stringify(r.error)); return r.data.token as string }
const invFriend = await invite('friend'), invSpare = await invite('spare')
const acc = await friend.rpc('accept_invite', { invite: invFriend })
if (acc.error) throw new Error('accept: ' + JSON.stringify(acc.error))
// a second find of the same owner, with the friend invited too, takes the destructive attempts, so that where a refusal
// fails (RLS off) the remaining checks still have the first find to work on
const v = await owner.from('finds').insert({ species: 'Sarracenia purpurea', ...cell, caption: 'live check find 2' }).select('id').single()
if (v.error) throw new Error('find 2: ' + JSON.stringify(v.error))
const vid: string = v.data.id
await owner.from('find_secrets').insert({ find_id: vid, lat: 42.3377, lon: -71.4244, original_caption: 'live check secret caption 2' })
{ const t = await owner.from('find_invites').insert({ find_id: vid, label: 'friend' }).select('token').single(); await friend.rpc('accept_invite', { invite: t.data.token }) }
await owner.from('inat_checks').upsert({ inat_login: 'live_check_' + ts, notes_checked: 3, notes_leaking: 1, leaking_ids: [1] })

// --- the people who should see it ---
await check('owner', 'read the exact point', 'allowed', () => owner.from('find_secrets').select('lat,lon').eq('find_id', id))
await check('owner', 'read the original caption', 'allowed', () => owner.from('find_secrets').select('original_caption').eq('find_id', id))
await check('owner', 'list the invite links', 'allowed', () => owner.from('find_invites').select('token').eq('find_id', id))
await check('owner', 'list who was invited', 'allowed', () => owner.from('find_viewers').select('viewer_id').eq('find_id', id))
await check('owner', 'owns_find says yes', 'allowed', () => owner.rpc('owns_find', { fid: id }))
await check('owner', 'read its own account checks', 'allowed', () => owner.from('inat_checks').select('inat_login'))
await check('invited friend', 'read the exact point', 'allowed', () => friend.from('find_secrets').select('lat,lon').eq('find_id', id))
await check('invited friend', 'read the original caption', 'allowed', () => friend.from('find_secrets').select('original_caption').eq('find_id', id))
await check('signed out', 'read the public half (photo, clean caption, square)', 'allowed', () => anon.from('finds').select('id,caption,cell_id,cell_south,cell_north').eq('id', id))

// --- signed out ---
await check('signed out', 'read the exact point', 'refused', () => anon.from('find_secrets').select('lat,lon').eq('find_id', id))
await check('signed out', 'read every point', 'refused', () => anon.from('find_secrets').select('lat,lon'))
await check('signed out', 'read the original caption', 'refused', () => anon.from('find_secrets').select('original_caption').eq('find_id', id))
await check('signed out', 'list the invite links', 'refused', () => anon.from('find_invites').select('token').eq('find_id', id))
await check('signed out', 'list who was invited', 'refused', () => anon.from('find_viewers').select('viewer_id').eq('find_id', id))
await check('signed out', 'read who owns the find', 'refused', () => anon.from('finds').select('owner_id').eq('id', id))
await check('signed out', 'read account checks', 'refused', () => anon.from('inat_checks').select('inat_login'))
await check('signed out', 'accept an invite link', 'refused', () => anon.rpc('accept_invite', { invite: invSpare }))
await check('signed out', 'save a find', 'refused', () => anon.from('finds').insert({ species: 'x', ...cell }).select('id'))
await check('signed out', 'add names to the shared names cache', 'refused', () => anon.rpc('remember_places', { cell: '-200:-700', places: [{ source: 'osm', name: 'live check ' + ts, lat: -39.9, lon: -139.9 }] }))
await check('signed out', 'delete the find', 'refused', () => anon.from('finds').delete().eq('id', vid).select('id'))

// --- a signed-in stranger ---
await check('signed-in stranger', 'read the exact point', 'refused', () => stranger.from('find_secrets').select('lat,lon').eq('find_id', id))
await check('signed-in stranger', 'read every point', 'refused', () => stranger.from('find_secrets').select('lat,lon'))
await check('signed-in stranger', 'read the original caption', 'refused', () => stranger.from('find_secrets').select('original_caption').eq('find_id', id))
await check('signed-in stranger', 'list the invite links', 'refused', () => stranger.from('find_invites').select('token').eq('find_id', id))
await check('signed-in stranger', 'list who was invited', 'refused', () => stranger.from('find_viewers').select('viewer_id').eq('find_id', id))
await check('signed-in stranger', 'read who owns the find', 'refused', () => stranger.from('finds').select('owner_id').eq('id', id))
await check('signed-in stranger', 'owns_find says yes', 'refused', () => stranger.rpc('owns_find', { fid: id }))
await check('signed-in stranger', "read another account's checks", 'refused', () => stranger.from('inat_checks').select('inat_login'))
await check('signed-in stranger', "rewrite the public caption", 'refused', () => stranger.from('finds').update({ caption: 'changed' }).eq('id', vid).select('id'))
await check('signed-in stranger', 'make the find private', 'refused', () => stranger.from('finds').update({ is_public: false }).eq('id', vid).select('id'))
await check('signed-in stranger', 'delete the point', 'refused', () => stranger.from('find_secrets').delete().eq('find_id', vid).select('find_id'))
await check('signed-in stranger', "put a second point on another's find", 'refused', () => stranger.from('find_secrets').insert({ find_id: id, lat: 42.3, lon: -71.5 }).select('find_id'))
await check('signed-in stranger', "make an invite link for another's find", 'refused', () => stranger.from('find_invites').insert({ find_id: id, label: 'mine now' }).select('token'))
await check('signed-in stranger', 'add itself as a viewer', 'refused', () => stranger.from('find_viewers').insert({ find_id: id, viewer_id: 'x', owner_id: 'x' }).select('find_id'))
await check('signed-in stranger', 'remove the invited friend', 'refused', () => stranger.from('find_viewers').delete().eq('find_id', vid).select('viewer_id'))
await check('signed-in stranger', 'delete the find', 'refused', () => stranger.from('finds').delete().eq('id', vid).select('id'))
await check('signed-in stranger', 'accept a made-up invite', 'refused', () => stranger.rpc('accept_invite', { invite: '00000000-0000-4000-8000-000000000000' }))
await check('signed-in stranger', 'reuse the friend\'s used invite link', 'refused', () => stranger.rpc('accept_invite', { invite: invFriend }))

// --- the invited friend can look, not change ---
await check('invited friend', 'list the invite links', 'refused', () => friend.from('find_invites').select('token').eq('find_id', id))
await check('invited friend', 'make a new invite link', 'refused', () => friend.from('find_invites').insert({ find_id: id, label: 'pass it on' }).select('token'))
await check('invited friend', 'rewrite the public caption', 'refused', () => friend.from('finds').update({ caption: 'changed' }).eq('id', vid).select('id'))
await check('invited friend', 'delete the point', 'refused', () => friend.from('find_secrets').delete().eq('find_id', vid).select('find_id'))
await check('invited friend', 'see who else was invited', 'refused', () => friend.from('find_viewers').select('viewer_id').eq('find_id', id).neq('viewer_id', '-'),
  r => !r.error && Array.isArray(r.data) && r.data.length > 1)

// --- one invite link, two people at the same moment: exactly one gets in (three rounds) ---
for (let round = 1; round <= 3; round++) {
  const tok = await invite('race ' + round)
  const [a, b] = await Promise.all([racerA.rpc('accept_invite', { invite: tok }), racerB.rpc('accept_invite', { invite: tok })])
  const wins = [a, b].filter(r => !r.error).length
  rows.push({ n: rows.length + 1, who: 'two signed-in people', what: `accept one invite link at the same moment (round ${round})`, expect: 'refused',
    status: null, code: [a, b].map(r => r.error?.code ?? 'ok').join(' / '), rows: wins, got: wins !== 1, pass: wins === 1, note: `${wins} of 2 got in` })
}
{
  const tok = await invite('double click')
  const [a, b] = await Promise.all([stranger.rpc('accept_invite', { invite: tok }), stranger.rpc('accept_invite', { invite: tok })])
  const wins = [a, b].filter(r => !r.error).length
  rows.push({ n: rows.length + 1, who: 'signed-in stranger', what: 'accept one invite link twice at the same moment', expect: 'refused',
    status: null, code: [a, b].map(r => r.error?.code ?? 'ok').join(' / '), rows: wins, got: wins !== 1, pass: wins === 1, note: `${wins} of 2 calls went through` })
  await owner.from('find_viewers').delete().eq('find_id', id).neq('viewer_id', '-').then(() => friend.rpc('accept_invite', { invite: invFriend }))
}

// --- the public half refuses a point, whoever writes it (constraints, not policies) ---
const gps = readFileSync('public/samples/pitcher-gps.jpg').toString('base64')
const bad = (o: any) => owner.from('finds').insert({ species: 'Sarracenia purpurea', ...cell, ...o }).select('id')
await check('owner', 'public caption with decimal coordinates', 'refused', () => bad({ caption: 'Pitcher plants at 42.3376, -71.4243' }))
await check('owner', 'public caption with degrees and minutes', 'refused', () => bad({ caption: 'Bog at 42°20\'15"N 71°25\'27"W' }))
await check('owner', 'credit line with coordinates', 'refused', () => bad({ credit: 'photo taken at 42.33760 -71.42430' }))
await check('owner', 'a box smaller than one square', 'refused', () => bad({ cell_south: 42.33, cell_north: 42.34, cell_west: -71.43, cell_east: -71.42 }))
await check('owner', 'a box off the 0.2 degree grid', 'refused', () => bad({ cell_south: 42.25, cell_north: 42.45, cell_west: -71.55, cell_east: -71.35 }))
await check('owner', 'a photo that still has GPS in it', 'refused', () => bad({ image_mime: 'image/jpeg', image_b64: gps }))
await check('owner', 'a secret point outside the public square', 'refused', async () => {
  const g = await owner.from('finds').insert({ species: 'Sarracenia purpurea', ...cell, caption: 'second' }).select('id').single()
  const r = await owner.from('find_secrets').insert({ find_id: g.data.id, lat: 40.0, lon: -71.5 }).select('find_id')
  await owner.from('finds').delete().eq('id', g.data.id)
  return r
})

// --- the names cache: a daily cap per account ---
{
  const u = await fresh('names')
  const places = (k: number) => [{ source: 'osm', name: `live check ${ts} ${k}`, lat: -39.9, lon: -139.9 }]
  let last: any
  for (let k = 1; k <= 41; k++) last = await u.rpc('remember_places', { cell: '-200:-700', places: k <= 40 ? [] : places(k) })
  rows.push({ n: rows.length + 1, who: 'signed-in account', what: 'add names on its 41st call of the day', expect: 'refused', status: last.status ?? null,
    code: last.error?.code ?? null, rows: null, got: last.data > 0, pass: !(last.data > 0), note: 'answer ' + JSON.stringify(last.data ?? last.error?.message) })
  await check('signed-in account', 'add names on its first call of the day (control)', 'allowed', () => stranger.rpc('remember_places', { cell: '-200:-700', places: places(0) }))
}

// --- the shared demo accounts (their passwords are public, so they can read and nothing else) ---
const sample = await anon.from('finds').select('id,demo').eq('id', SAMPLE_FIND_ID)
const demoStranger = await demo(DEMO.stranger, 'demo-stranger'), demoFriend = await demo(DEMO.friend, 'demo-friend')
const demoSkip = !sample.data?.length ? 'no sample find on this backend' : !demoStranger || !demoFriend ? 'demo accounts missing on this backend' : ''
if (!demoSkip) {
  await check('signed out', 'read the sample find (public half)', 'allowed', () => anon.from('finds').select('id').eq('id', SAMPLE_FIND_ID).eq('demo', true))
  await check('signed out', 'read the sample point', 'refused', () => anon.from('find_secrets').select('lat,lon').eq('find_id', SAMPLE_FIND_ID))
  await check('shared stranger account', 'read the sample point', 'refused', () => demoStranger.from('find_secrets').select('lat,lon').eq('find_id', SAMPLE_FIND_ID))
  await check('demo invited friend', 'read the sample point', 'allowed', () => demoFriend.from('find_secrets').select('lat,lon').eq('find_id', SAMPLE_FIND_ID))
  await check('demo invited friend', 'read any other point', 'refused', () => demoFriend.from('find_secrets').select('lat,lon').neq('find_id', SAMPLE_FIND_ID))
  await check('demo invited friend', 'accept an invite link', 'refused', () => demoFriend.rpc('accept_invite', { invite: invSpare }))
  await check('shared stranger account', 'accept an invite link', 'refused', () => demoStranger.rpc('accept_invite', { invite: invSpare }))
  await check('demo invited friend', 'save a find', 'refused', () => demoFriend.from('finds').insert({ species: 'x', ...cell }).select('id'))
  await check('shared stranger account', 'save a find', 'refused', () => demoStranger.from('finds').insert({ species: 'x', ...cell }).select('id'))
  await check('shared stranger account', 'keep an account check', 'refused', () => demoStranger.from('inat_checks').insert({ inat_login: 'demo_' + ts }).select('inat_login'))
  await check('shared stranger account', 'add names to the shared names cache', 'refused', () => demoStranger.rpc('remember_places', { cell: '-200:-700', places: [{ source: 'osm', name: 'demo ' + ts, lat: -39.9, lon: -139.9 }] }))
  await check('demo invited friend', 'add names to the shared names cache', 'refused', () => demoFriend.rpc('remember_places', { cell: '-200:-700', places: [{ source: 'osm', name: 'demo ' + ts, lat: -39.9, lon: -139.9 }] }))
  await check('anyone', 'change the sample find', 'refused', () => demoFriend.from('finds').update({ caption: 'changed' }).eq('id', SAMPLE_FIND_ID).select('id'))
}

// --- the owner deletes the find: the friend loses the point too ---
await owner.from('inat_checks').delete().eq('inat_login', 'live_check_' + ts)
await owner.from('finds').delete().in('id', [id, vid])
await check('invited friend', 'read the point after the owner deleted the find', 'refused', () => friend.from('find_secrets').select('lat,lon').eq('find_id', id))

const refusals = rows.filter(r => r.expect === 'refused'), allowed = rows.filter(r => r.expect === 'allowed')
console.log(JSON.stringify({
  label, backend: url.replace(/^https?:\/\//, ''), rlsOff, at: new Date().toISOString(),
  checks: rows.length, passed: rows.filter(r => r.pass).length,
  refusals: refusals.length, refusedAsExpected: refusals.filter(r => r.pass).length, leaked: refusals.filter(r => !r.pass).length,
  allowedChecks: allowed.length, allowedWorked: allowed.filter(r => r.pass).length,
  demoChecks: demoSkip || 'ran', rows,
}))
