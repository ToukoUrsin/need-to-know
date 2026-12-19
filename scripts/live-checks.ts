// Live access checks: who can read or change what, asked of a real backend through its public Data API, as the owner of a
// find, a friend the owner invited, a signed-in stranger, a signed-out client and the two shared demo accounts.
// Each check states what should happen and records what the backend answered (HTTP status, error code, rows).
// Usage: npx tsx scripts/live-checks.ts <backendUrl> <publishableKey> <label> [--rls-off]
// With --rls-off the same checks run against a copy of the schema with row level security turned off on the find tables and
// the journal tables (ops/rls-off/run.sh);
// there the "refused" checks are expected to leak, which shows the refusals come from the policies and not from the client.
// The field-journal checks (one invite for a whole journal) are reported apart, under "journal".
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

// ===== field journals (migrations/20261218220000_journals.sql): one invite opens every point of one journal =====
// Reported apart from the checks above (as "journal"), so the totals of the checks above stay comparable with earlier runs.
const coreN = rows.length
let journalSkip = ''
try {
  const jo = await fresh('j-owner'), jm = await fresh('j-member'), jm2 = await fresh('j-member2'), js = await fresh('j-stranger'), jother = await fresh('j-other')
  const jra = await fresh('j-racer-a'), jrb = await fresh('j-racer-b')
  const jcell = cell
  const mkFind = async (who: any, cap: string, lat: number, lon: number) => {
    const r = await who.from('finds').insert({ species: 'Cypripedium acaule', ...jcell, caption: cap }).select('id').single()
    if (r.error) throw new Error('journal find: ' + JSON.stringify(r.error))
    const s = await who.from('find_secrets').insert({ find_id: r.data.id, lat, lon, original_caption: 'journal check secret ' + cap })
    if (s.error) throw new Error('journal secret: ' + JSON.stringify(s.error))
    return r.data.id as string
  }
  const j1 = await mkFind(jo, 'journal check 1', 42.31, -71.45), j2 = await mkFind(jo, 'journal check 2', 42.32, -71.46)
  const other = await mkFind(jother, 'journal check other', 42.33, -71.47)
  const my = await jo.rpc('my_journal')
  if (my.error || typeof my.data !== 'string') throw new Error('my_journal: ' + JSON.stringify(my.error))
  const jid: string = my.data
  const jinvite = async (l: string) => { const r = await jo.from('journal_invites').insert({ journal_id: jid, label: l }).select('token').single(); if (r.error) throw new Error('journal invite: ' + JSON.stringify(r.error)); return r.data.token as string }
  const jiMember = await jinvite('member'), jiMember2 = await jinvite('member 2'), jiSpare = await jinvite('spare')
  for (const [c, t] of [[jm, jiMember], [jm2, jiMember2]] as const) { const a = await c.rpc('accept_journal_invite', { invite: t }); if (a.error) throw new Error('accept journal: ' + JSON.stringify(a.error)) }
  const ids = [j1, j2]
  const pts = (c: any, list = ids) => c.from('find_secrets').select('find_id,lat,lon').in('find_id', list)

  // allowed
  // a journal is private until its keeper says otherwise (migration 20261219100000_journal_visibility)
  const fids = (r: any) => Array.isArray(r.data) ? r.data.map((x: any) => x.find_id) : []
  const handle = 'lc-' + ts
  await check('journal owner', 'its finds are in its journal (journal_find_ids)', 'allowed', () => jo.rpc('journal_find_ids', { jid }), r => !r.error && ids.every(x => fids(r).includes(x)))
  await check('journal owner', 'open its private journal by its id', 'allowed', () => jo.rpc('open_journal', { key: jid }), r => !r.error && r.data?.length === 1 && r.data[0].visibility === 'private')
  await check('journal member', 'open the private journal', 'allowed', () => jm.rpc('open_journal', { key: jid }), r => !r.error && r.data?.length === 1)
  await check('journal member', 'list the private journal\'s finds', 'allowed', () => jm.rpc('journal_find_ids', { jid }), r => !r.error && ids.every(x => fids(r).includes(x)))
  await check('signed out', 'open a private journal by its id', 'refused', () => anon.rpc('open_journal', { key: jid }))
  await check('signed out', 'list a private journal\'s finds', 'refused', () => anon.rpc('journal_find_ids', { jid }))
  await check('signed out', 'read a private journal from the table', 'refused', () => anon.from('journals').select('id,title').eq('id', jid))
  await check('signed out', 'tie finds together by finds.journal_id', 'refused', () => anon.from('finds').select('id,journal_id').in('id', ids))
  await check('signed out', 'filter finds by journal_id', 'refused', () => anon.from('finds').select('id').eq('journal_id', jid))
  await check('signed out', 'see a private journal from its find (find_journal)', 'refused', () => anon.rpc('find_journal', { fid: j1 }))
  await check('signed-in stranger', 'open a private journal by its id', 'refused', () => js.rpc('open_journal', { key: jid }))
  await check('signed-in stranger', 'list a private journal\'s finds', 'refused', () => js.rpc('journal_find_ids', { jid }))
  await check('signed-in stranger', 'read a private journal from the table', 'refused', () => js.from('journals').select('id,title').eq('id', jid))
  await check('signed-in stranger', 'tie finds together by finds.journal_id', 'refused', () => js.from('finds').select('id,journal_id').in('id', ids))
  await check('signed-in stranger', 'make another\'s journal public', 'refused', () => js.from('journals').update({ visibility: 'public' } as any).eq('id', jid).select('id'))
  await check('journal member', 'make the journal public', 'refused', () => jm.from('journals').update({ visibility: 'public' } as any).eq('id', jid).select('id'))
  await check('journal owner', 'give its journal an address and make it unlisted', 'allowed', () => jo.from('journals').update({ handle, visibility: 'unlisted' } as any).eq('id', jid).select('id'))
  await check('signed out', 'open an unlisted journal by its link (its id)', 'allowed', () => anon.rpc('open_journal', { key: jid }), r => !r.error && r.data?.length === 1)
  await check('signed out', 'list an unlisted journal\'s finds by its link', 'allowed', () => anon.rpc('journal_find_ids', { jid }), r => !r.error && ids.every(x => fids(r).includes(x)))
  await check('signed out', 'open an unlisted journal by its address', 'refused', () => anon.rpc('open_journal', { key: handle }))
  await check('signed out', 'list unlisted journals from the table', 'refused', () => anon.from('journals').select('id').eq('visibility', 'unlisted'))
  await check('signed out', 'see an unlisted journal from its find (find_journal)', 'refused', () => anon.rpc('find_journal', { fid: j1 }))
  await check('signed-in stranger', 'list unlisted journals from the table', 'refused', () => js.from('journals').select('id').eq('visibility', 'unlisted'))
  await check('journal owner', 'make its journal public', 'allowed', () => jo.from('journals').update({ visibility: 'public' } as any).eq('id', jid).select('id'))
  await check('signed out', 'open a public journal by its address', 'allowed', () => anon.rpc('open_journal', { key: handle }), r => !r.error && r.data?.length === 1)
  await check('signed out', 'read the public journal page (finds\' public half)', 'allowed', async () => {
    const l = await anon.rpc('journal_find_ids', { jid })
    return l.error ? l : anon.from('finds').select('id,caption,cell_id').in('id', fids(l))
  }, r => !r.error && r.data?.length === 2)
  await check('signed out', 'see a public journal from its find (find_journal)', 'allowed', () => anon.rpc('find_journal', { fid: j1 }), r => !r.error && r.data?.length === 1)
  await jo.from('journals').update({ visibility: 'private' } as any).eq('id', jid)
  await check('journal owner', 'owns_journal says yes', 'allowed', () => jo.rpc('owns_journal', { jid }))
  await check('journal owner', 'list the journal invite links', 'allowed', () => jo.from('journal_invites').select('token').eq('journal_id', jid))
  await check('journal owner', 'list the journal members', 'allowed', () => jo.from('journal_members').select('viewer_id').eq('journal_id', jid))
  await check('journal owner', 'rename its journal', 'allowed', () => jo.from('journals').update({ title: 'Live check journal ' + ts }).eq('id', jid).select('id'))
  await check('journal member', 'read the exact points of every find in the journal (never invited to a find)', 'allowed', () => pts(jm), r => !r.error && r.data?.length === 2)
  await check('journal member', 'read the original captions', 'allowed', () => jm.from('find_secrets').select('original_caption').in('find_id', ids), r => !r.error && r.data?.length === 2)
  const j3 = await mkFind(jo, 'journal check 3, added after the invite', 42.34, -71.48)
  await check('journal member', 'read the point of a find added after it joined', 'allowed', () => pts(jm, [j3]), r => !r.error && r.data?.length === 1)

  // refused
  await check('signed out', "read the journal's points", 'refused', () => pts(anon))
  await check('signed out', 'list the journal members', 'refused', () => anon.from('journal_members').select('viewer_id').eq('journal_id', jid))
  await check('signed out', 'list the journal invite links', 'refused', () => anon.from('journal_invites').select('token').eq('journal_id', jid))
  await check('signed out', 'read who keeps the journal', 'refused', () => anon.from('journals').select('owner_id').eq('id', jid))
  await check('signed out', 'accept a journal invite', 'refused', () => anon.rpc('accept_journal_invite', { invite: jiSpare }))
  await check('signed out', 'open my_journal', 'refused', () => anon.rpc('my_journal'))
  await check('signed-in stranger', "read the journal's points", 'refused', () => pts(js))
  await check('signed-in stranger', 'list the journal members', 'refused', () => js.from('journal_members').select('viewer_id').eq('journal_id', jid))
  await check('signed-in stranger', 'list the journal invite links', 'refused', () => js.from('journal_invites').select('token').eq('journal_id', jid))
  await check('signed-in stranger', 'read who keeps the journal', 'refused', () => js.from('journals').select('owner_id').eq('id', jid))
  await check('signed-in stranger', 'owns_journal says yes', 'refused', () => js.rpc('owns_journal', { jid }))
  await check('signed-in stranger', "make an invite link to another's journal", 'refused', () => js.from('journal_invites').insert({ journal_id: jid, label: 'mine now' }).select('token'))
  await check('signed-in stranger', 'add itself as a member', 'refused', () => js.from('journal_members').insert({ journal_id: jid, viewer_id: 'x', owner_id: 'x' }).select('journal_id'))
  await check('signed-in stranger', "rename another's journal", 'refused', () => js.from('journals').update({ title: 'taken over' }).eq('id', jid).select('id'))
  await check('signed-in stranger', 'move its find into the journal', 'refused', () => jother.from('finds').update({ journal_id: jid } as any).eq('id', other).select('id'))
  await check('signed-in stranger', 'remove a member', 'refused', () => js.from('journal_members').delete().eq('journal_id', jid).select('viewer_id'))
  await check('signed-in stranger', 'accept a made-up journal invite', 'refused', () => js.rpc('accept_journal_invite', { invite: '00000000-0000-4000-8000-000000000000' }))
  await check('signed-in stranger', "reuse the member's used journal invite", 'refused', () => js.rpc('accept_journal_invite', { invite: jiMember }))
  await check('signed-in stranger', 'use a find invite as a journal invite', 'refused', () => js.rpc('accept_journal_invite', { invite: invSpare }))
  await check('journal member', 'read a point outside the journal', 'refused', () => pts(jm, [other]))
  await check('journal member', 'make a new journal invite (pass it on)', 'refused', () => jm.from('journal_invites').insert({ journal_id: jid, label: 'pass it on' }).select('token'))
  await check('journal member', 'list the journal invite links', 'refused', () => jm.from('journal_invites').select('token').eq('journal_id', jid))
  await check('journal member', 'see who else is a member', 'refused', () => jm.from('journal_members').select('viewer_id').eq('journal_id', jid), r => !r.error && Array.isArray(r.data) && r.data.length > 1)
  await check('journal member', 'remove the other member', 'refused', () => jm.from('journal_members').delete().eq('journal_id', jid).neq('viewer_id', '-').select('viewer_id'), r => !r.error && Array.isArray(r.data) && r.data.length > 0)
  await check('journal member', 'rename the journal', 'refused', () => jm.from('journals').update({ title: 'renamed by a member' }).eq('id', jid).select('id'))
  await check('journal member', 'rewrite the public caption of a journal find', 'refused', () => jm.from('finds').update({ caption: 'changed' }).eq('id', j1).select('id'))
  await check('journal member', 'delete a point of the journal', 'refused', () => jm.from('find_secrets').delete().eq('find_id', j1).select('find_id'))
  await check('journal member', 'make an invite link to one find of the journal', 'refused', () => jm.from('find_invites').insert({ find_id: j1, label: 'pass it on' }).select('token'))
  await check('owner', 'a journal title with coordinates', 'refused', () => jo.from('journals').update({ title: 'Bog at 42.3376, -71.4243' }).eq('id', jid).select('id'))
  // one journal invite, two people at the same moment: exactly one gets in (three rounds)
  for (let round = 1; round <= 3; round++) {
    const tok = await jinvite('race ' + round)
    const [a, b] = await Promise.all([jra.rpc('accept_journal_invite', { invite: tok }), jrb.rpc('accept_journal_invite', { invite: tok })])
    const wins = [a, b].filter(r => !r.error).length
    rows.push({ n: rows.length + 1, who: 'two signed-in people', what: `accept one journal invite at the same moment (round ${round})`, expect: 'refused',
      status: null, code: [a, b].map(r => r.error?.code ?? 'ok').join(' / '), rows: wins, got: wins !== 1, pass: wins === 1, note: `${wins} of 2 got in` })
    await jo.from('journal_members').delete().eq('journal_id', jid).in('viewer_id', [(await jra.auth.getSession()).data?.session?.user?.id ?? '-', (await jrb.auth.getSession()).data?.session?.user?.id ?? '-'])
  }
  // the keeper removes a member: the points go at once; the keeper deletes a find: its point goes for members too
  const m2id = (await jm2.auth.getSession()).data?.session?.user?.id
  await jo.from('journal_members').delete().eq('journal_id', jid).eq('viewer_id', m2id ?? '-')
  await check('removed member', "read the journal's points after the keeper removed it", 'refused', () => pts(jm2))
  await jo.from('finds').delete().eq('id', j3)
  await check('journal member', 'read the point of a find the keeper deleted', 'refused', () => pts(jm, [j3]))
  await check('journal member', 'read the remaining points (control)', 'allowed', () => pts(jm), r => !r.error && r.data?.length === 2)

  // the sample journal and its shared demo member
  const sj = await anon.from('journals').select('id').eq('handle', 'sample').maybeSingle()
  const demoMember = await demo(DEMO.member, 'demo-member')
  if (sj.data?.id && demoMember && demoStranger && demoFriend) {
    const sids = fids(await anon.rpc('journal_find_ids', { jid: sj.data.id }))
    await check('signed out', "read the sample journal's points", 'refused', () => pts(anon, sids))
    await check('shared stranger account', "read the sample journal's points", 'refused', () => pts(demoStranger, sids))
    await check('demo journal member', "read every point of the sample journal", 'allowed', () => pts(demoMember, sids), r => !r.error && r.data?.length === sids.length && sids.length >= 3)
    await check('demo journal member', 'read any other point', 'refused', () => demoMember.from('find_secrets').select('lat,lon').not('find_id', 'in', '(' + sids.join(',') + ')'))
    await check('demo invited friend', "read the sample journal's other points", 'refused', () => pts(demoFriend, sids.filter((x: string) => x !== SAMPLE_FIND_ID)))
    await check('demo journal member', 'accept a journal invite', 'refused', () => demoMember.rpc('accept_journal_invite', { invite: jiSpare }))
    await check('demo journal member', 'save a find', 'refused', () => demoMember.from('finds').insert({ species: 'x', ...cell }).select('id'))
    await check('demo journal member', 'make a journal invite to the sample journal', 'refused', () => demoMember.from('journal_invites').insert({ journal_id: sj.data.id, label: 'x' }).select('token'))
    await check('demo journal member', 'open a journal of its own (my_journal)', 'refused', () => demoMember.rpc('my_journal'))
  } else journalSkip = !sj.data?.id ? 'no sample journal on this backend' : 'demo accounts missing on this backend'
  await jo.from('finds').delete().in('id', [j1, j2]); await jother.from('finds').delete().eq('id', other)
} catch (e: any) {
  rows.push({ n: rows.length + 1, who: 'setup', what: 'journal checks could not run', expect: 'allowed', status: null, code: null, rows: null, got: false, pass: false, note: String(e?.message ?? e).slice(0, 300) })
}
const jrows = rows.splice(coreN)
const sum = (rs: Row[]) => {
  const ref = rs.filter(r => r.expect === 'refused'), al = rs.filter(r => r.expect === 'allowed')
  return { checks: rs.length, passed: rs.filter(r => r.pass).length, refusals: ref.length, refusedAsExpected: ref.filter(r => r.pass).length, leaked: ref.filter(r => !r.pass).length,
    allowedChecks: al.length, allowedWorked: al.filter(r => r.pass).length }
}

console.log(JSON.stringify({
  label, backend: url.replace(/^https?:\/\//, ''), rlsOff, at: new Date().toISOString(),
  ...sum(rows),
  demoChecks: demoSkip || 'ran', rows,
  journal: { ...sum(jrows), demoChecks: journalSkip || 'ran', rows: jrows },
}))
