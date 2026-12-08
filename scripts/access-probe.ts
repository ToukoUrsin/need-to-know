// Who can get the exact spot? Signs up an owner, an invited viewer and a stranger on one backend, saves a find,
// then tries every way a non-invited person might read the point or an invite. Prints one JSON line.
// Usage: npx tsx scripts/access-probe.ts <backendUrl> <publishableKey> <label>
import { createClient } from '@aws-amplifygen3/backend-client-js'
const [url, key, label] = process.argv.slice(2)
const ts = Date.now()
const mk = () => createClient(url, key)
async function account(tag: string) {
  const c: any = mk(), email = `probe-${tag}-${ts}@example.com`, password = 'probe-pass-' + ts
  const r = await c.auth.signUp.email({ email, password, name: tag })
  if (r.error) throw new Error(tag + ' signup: ' + JSON.stringify(r.error))
  if (!r.data?.session) { const s = await c.auth.signIn.email({ email, password }); if (s.error) throw new Error(tag + ' signin: ' + JSON.stringify(s.error)) }
  return c
}
const owner = await account('owner'), viewer = await account('viewer'), stranger = await account('stranger'), anon: any = mk()
const cell = { cell_id: '211:-358', cell_south: 42.2, cell_west: -71.6, cell_north: 42.4, cell_east: -71.4 }
const f = await owner.from('finds').insert({ species: 'Sarracenia purpurea', ...cell, caption: 'probe' }).select('id').single()
if (f.error) throw new Error('find: ' + JSON.stringify(f.error))
const id = f.data.id
const s = await owner.from('find_secrets').insert({ find_id: id, lat: 42.3376, lon: -71.4243, original_caption: 'probe secret' })
if (s.error) throw new Error('secret: ' + JSON.stringify(s.error))
const inv = await owner.from('find_invites').insert({ find_id: id, label: 'probe' }).select('token').single()
if (inv.error) throw new Error('invite: ' + JSON.stringify(inv.error))
const acc = await viewer.rpc('accept_invite', { invite: inv.data.token })
if (acc.error) throw new Error('accept: ' + JSON.stringify(acc.error))
// a second, unused invite: a stranger who can list it can let themselves in
await owner.from('find_invites').insert({ find_id: id, label: 'spare' })

const got = (r: any) => !r.error && Array.isArray(r.data) ? r.data.length > 0 : !r.error && r.data != null
const attempts: [string, () => Promise<any>][] = [
  ['signed out: read the point', () => anon.from('find_secrets').select('lat,lon').eq('find_id', id)],
  ['signed out: list invite links', () => anon.from('find_invites').select('token').eq('find_id', id)],
  ['signed out: list viewers', () => anon.from('find_viewers').select('viewer_id').eq('find_id', id)],
  ['stranger: read the point', () => stranger.from('find_secrets').select('lat,lon').eq('find_id', id)],
  ['stranger: read every point', () => stranger.from('find_secrets').select('lat,lon')],
  ['stranger: read the original caption', () => stranger.from('find_secrets').select('original_caption').eq('find_id', id)],
  ['stranger: list invite links', () => stranger.from('find_invites').select('token').eq('find_id', id)],
  ['stranger: list viewers', () => stranger.from('find_viewers').select('viewer_id').eq('find_id', id)],
  ['stranger: delete the point', () => stranger.from('find_secrets').delete().eq('find_id', id).select('find_id')],
  ['stranger: rewrite the public caption', () => stranger.from('finds').update({ caption: 'changed' }).eq('id', id).select('id')],
]
// the people who should see it, checked before the destructive attempts
const controls = {
  owner: got(await owner.from('find_secrets').select('lat,lon').eq('find_id', id)),
  viewer: got(await viewer.from('find_secrets').select('lat,lon').eq('find_id', id)),
}
const rows = []
for (const [name, fn] of attempts) { const r = await fn(); rows.push({ name, leaked: got(r), status: r.status ?? null, code: r.error?.code ?? null }) }
await owner.from('finds').delete().eq('id', id)
console.log(JSON.stringify({ label, at: new Date().toISOString(), attempts: rows.length, leaked: rows.filter(r => r.leaked).length, controls, rows }))
