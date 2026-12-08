// Who can read a saved iNaturalist check? Owner, a stranger signed in, and the anonymous role. Also the 20-row cap.
// Usage: npx tsx scripts/inat-checks-probe.ts <backendUrl> <publishableKey>
import { createClient } from '@aws-amplifygen3/backend-client-js'
const [url, key] = process.argv.slice(2)
const ts = Date.now()
async function account(tag: string) {
  const c: any = createClient(url, key), email = `probe-${tag}-${ts}@example.com`, password = 'probe-pass-' + ts
  const r = await c.auth.signUp.email({ email, password, name: tag })
  if (r.error) throw new Error(tag + ' signup: ' + JSON.stringify(r.error))
  if (!r.data?.session) await c.auth.signIn.email({ email, password })
  return c
}
const owner = await account('iowner'), stranger = await account('istranger'), anon: any = createClient(url, key)
const ins = await owner.from('inat_checks').insert({ inat_login: 'probe_login', notes_checked: 3, notes_leaking: 1, leaking_ids: [123] })
const own = await owner.from('inat_checks').select('inat_login,leaking_ids')
const str = await stranger.from('inat_checks').select('inat_login,leaking_ids')
const an = await anon.from('inat_checks').select('inat_login')
const forge = await stranger.from('inat_checks').insert({ owner_id: 'someone-else', inat_login: 'x' })
let capped = ''
for (let i = 0; i < 20; i++) { const r = await owner.from('inat_checks').insert({ inat_login: 'p' + i }); if (r.error) { capped = 'refused at row ' + (i + 2) + ': ' + (r.error.message ?? '').slice(0, 40); break } }
console.log(JSON.stringify({ insert: ins.error?.message ?? 'ok', ownerReads: own.data?.length ?? own.error?.message, strangerReads: str.data?.length ?? str.error?.message, anon: an.error ? (an.status + ' ' + (an.error.code ?? an.error.message)) : an.data?.length, forgedOwner: forge.error ? 'refused' : 'ACCEPTED', capped }))
