import { useEffect, useState } from 'preact/hooks'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { backend, BACKEND_URL } from '../backend'
import { useSession } from '../session'
import { SignIn } from '../ui/SignIn'
import { CellMap } from '../ui/CellMap'
import { go } from '../router'
import * as I from '../ui/icons'

interface Find { id: string; created_at: string; species: string; common_name: string | null; cell_id: string; cell_south: number; cell_west: number; cell_north: number; cell_east: number;
  caption: string; credit: string; image_mime: string | null; image_b64: string | null; sensitive: boolean; sensitivity_basis: string | null }
interface Secret { lat: number; lon: number; original_caption: string; taken_at: string | null; accuracy_m: number | null }

const SHARED_STRANGER = { email: 'shared-stranger@example.com', password: 'a-stranger-with-no-invites' }

const FIND_COLS = 'id, created_at, species, common_name, cell_id, cell_south, cell_west, cell_north, cell_east, caption, credit, image_mime, image_b64, sensitive, sensitivity_basis'

export function FindPage(p: { id: string }) {
  const { user, ready } = useSession()
  const [find, setFind] = useState<Find | null | undefined>(undefined)
  const [secret, setSecret] = useState<Secret | null | undefined>(undefined)
  const [proof, setProof] = useState<string>('')
  const [mine, setMine] = useState(false)
  useEffect(() => {
    if (!ready) return
    // not a find id at all: answer at once instead of sending a query the database will reject
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.id)) { setFind(null); setSecret(null); return }
    backend.from('finds').select(FIND_COLS).eq('id', p.id).maybeSingle().then(({ data }) => setFind(data as any))
    // owner_id is not readable through the API; the database answers "is it mine?" instead
    if (user) backend.rpc('owns_find', { fid: p.id }).then(({ data }: any) => setMine(data === true)); else setMine(false)
    if (user) backend.from('find_secrets').select('lat, lon, original_caption, taken_at, accuracy_m').eq('find_id', p.id).maybeSingle().then(({ data }) => setSecret(data as any))
    else setSecret(null)
  }, [p.id, user?.id, ready])

  async function stranger() {
    setProof('asking as a signed-out stranger…')
    const url = `${BACKEND_URL}/rest/find_secrets?find_id=eq.${p.id}&select=lat,lon`
    const r = await fetch(url, { headers: { apikey: import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string } })
    const body = await r.text()
    let said = body
    try { const j = JSON.parse(body); said = Array.isArray(j) ? (j.length ? JSON.stringify(j) : '[]  (no rows)') : [j.code && 'code ' + j.code, j.message].filter(Boolean).join(' · ') } catch {}
    if (said.length > 160) said = said.slice(0, said.lastIndexOf(' ', 160)) + ' …'
    setProof(`GET /rest/find_secrets?find_id=eq.${p.id.slice(0, 8)}…&select=lat,lon\nas: anyone with the public key, not signed in\n\n→ HTTP ${r.status}\n${said}\n(the signed-out role has no grant on the table at all)`)
  }

  // A real signed-in account that the owner never invited. Its session lives only in memory, so your own sign-in is untouched.
  // Everyone shares one such account; its password is public on purpose, because it holds nothing and was invited nowhere.
  // If someone has changed that password, a throwaway account is made once for this browser instead.
  async function signedInStranger() {
    setProof('asking as a signed-in stranger…')
    try {
      const c = createClient(BACKEND_URL, import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string, { auth: { authMode: 'token', sessionStore: 'memory', storageKey: 'ntk-stranger', crossTabSync: false } })
      let cred = JSON.parse(localStorage.getItem('ntk-stranger') || 'null') as { email: string; password: string } | null ?? SHARED_STRANGER
      if ((await c.auth.signIn.email(cred)).error && (cred !== SHARED_STRANGER || (await c.auth.signUp.email({ ...cred, name: 'A stranger' }) as any).error || (await c.auth.signIn.email(cred)).error)) {
        cred = { email: `stranger-${crypto.randomUUID().slice(0, 13)}@example.com`, password: crypto.randomUUID() }
        const r: any = await c.auth.signUp.email({ ...cred, name: 'A stranger' })
        if (r.error) throw new Error(r.error.message)
        if (!r.data?.session) { const s: any = await c.auth.signIn.email(cred); if (s.error) throw new Error(s.error.message) }
        localStorage.setItem('ntk-stranger', JSON.stringify(cred))
      }
      const { data, error, status } = await c.from('find_secrets').select('lat,lon').eq('find_id', p.id) as any
      const said = error ? [error.code && 'code ' + error.code, error.message].filter(Boolean).join(' · ') : data?.length ? JSON.stringify(data) + '\n(this account was invited)' : '[]  (no rows)\n(row level security filtered the row out: this account was never invited)'
      setProof(`GET /rest/find_secrets?find_id=eq.${p.id.slice(0, 8)}…&select=lat,lon\nas: ${cred.email.replace(/^(stranger-.{4}).*@/, '$1…@').replace(/^shared-stranger@.*/, 'the shared stranger account')}, signed in, not invited\n\n→ HTTP ${status ?? (error ? 'error' : 200)}\n${said}`)
    } catch (e) { setProof('Could not ask as a signed-in stranger: ' + (e as Error).message) }
  }

  if (find === undefined) return <section class="wrap find"><p class="fine">Loading…</p></section>
  if (find === null) return <section class="wrap sect"><h2>No find here</h2><p>This link points to a find that was deleted, or that its owner made private.</p><a class="btn plain" href="/">Check a photo</a></section>
  const cell = { id: find.cell_id, south: find.cell_south, west: find.cell_west, north: find.cell_north, east: find.cell_east, centerLat: (find.cell_south + find.cell_north) / 2, centerLon: (find.cell_west + find.cell_east) / 2 }
  return (
    <section class="wrap find">
      <div class="col">
      <figure>
        {find.image_b64 && <img src={`data:${find.image_mime};base64,${find.image_b64}`} alt={`${find.common_name ?? find.species}, photo`} />}
        <figcaption>{find.credit ? 'Photo: ' + find.credit : 'Photo credit not given'} · shared {new Date(find.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</figcaption>
      </figure>
      <div class="public">
        <p class="clean">{find.caption || 'No caption.'}</p>
        <CellMap cell={cell} flags={[]} places={[]} picked={null} note="Everyone sees this square. The point inside it is on the tag." />
      </div>
      </div>
      <div class="col">
        <div class="f-head">
          <h1>{find.common_name ?? find.species}</h1>
          <p class="sci" style={{ marginBottom: 0 }}>{find.species}</p>
        </div>
        <div class="f-secret">
        <div class="locked-wrap"><div class="locked" aria-live="polite">
          {secret ? (
            <>
              <h2>Exact spot</h2>
              <p class="stamp num" style={{ margin: '0.2rem 0' }}>{secret.lat.toFixed(5)}, {secret.lon.toFixed(5)}</p>
              {secret.original_caption && secret.original_caption !== find.caption && <p class="fine" style={{ margin: '0.3rem 0 0' }}>Original caption: {secret.original_caption}</p>}
              <p class="fine" style={{ margin: '0.5rem 0 0' }}>{mine ? 'You see this because it is your find.' : 'You see this because the owner invited you.'}</p>
            </>
          ) : (
            <>
              <h2><I.Lock /> The exact spot is on a private tag</h2>
              <p class="fine" style={{ margin: 0 }}>{user ? 'Only the owner and the people they invited can read it. You are signed in, and the database returned nothing for you.' : 'Only the owner and the people they invited can read it, after signing in.'}</p>
            </>
          )}
          <div class="row-btns" style={{ marginTop: '0.9rem' }}>
            <button class="btn ghost" onClick={stranger}>Ask as a signed-out stranger</button>
            <button class="btn ghost" onClick={signedInStranger}>Ask as a signed-in stranger</button>
          </div>
          {proof && <pre class="proof">{proof}</pre>}
        </div></div>
        {mine && <Invites id={find.id} />}
        {!user && ready && <div style={{ marginTop: '1.2rem' }}><SignIn why="Invited to see the spot? Sign in with the account you used to open the invite." /></div>}
        </div>
        {mine && <button class="btn ghost f-del" style={{ justifySelf: 'start' }} onClick={async () => { if (confirm('Delete this find and its exact spot? This cannot be undone.')) { await backend.from('finds').delete().eq('id', find.id); go('/') } }}>Delete this find</button>}
      </div>
    </section>
  )
}

function Invites(p: { id: string }) {
  const [label, setLabel] = useState(''); const [links, setLinks] = useState<{ token: string; label: string; uses_left: number; expires_at: string }[]>([])
  const [viewers, setViewers] = useState<number>(0); const [err, setErr] = useState('')
  const load = () => {
    backend.from('find_invites').select('token,label,uses_left,expires_at').eq('find_id', p.id).order('created_at', { ascending: false }).then(({ data }) => setLinks((data as any) ?? []))
    backend.from('find_viewers').select('viewer_id').eq('find_id', p.id).then(({ data }) => setViewers(((data as any[]) ?? []).length))
  }
  useEffect(load, [p.id])
  async function make(e: Event) {
    e.preventDefault(); setErr('')
    const { error } = await backend.from('find_invites').insert({ find_id: p.id, label: label.trim() })
    if (error) setErr(error.message); else { setLabel(''); load() }
  }
  return (
    <div style={{ marginTop: '1.6rem' }}>
      <h2 class="label" style={{ margin: '0 0 0.6rem' }}>Who may see the spot</h2>
      <p class="fine" style={{ marginTop: 0 }}><span class="num">{viewers}</span> {viewers === 1 ? 'person has' : 'people have'} opened an invite. Each link works once and expires after 14 days.</p>
      <form class="coord" style={{ gridTemplateColumns: '1fr auto' }} onSubmit={make}>
        <input class="field" style={{ padding: '0.65rem 0.75rem', borderRadius: '8px', border: '1.5px solid var(--rule)', background: 'var(--sheet)' }} placeholder="Who is it for? (only you see this)" value={label} onInput={e => setLabel((e.target as HTMLInputElement).value)} aria-label="Invite label" />
        <button class="btn plain"><I.Link />New invite link</button>
      </form>
      {err && <p class="err">{err}</p>}
      <ul class="checks" style={{ marginTop: '0.8rem' }}>
        {links.map(l => <li key={l.token}><I.Link /><span><span class="num" style={{ overflowWrap: 'anywhere' }}>{location.origin}/i/{l.token}</span><br />{l.label || 'no label'} · {l.uses_left ? 'unused' : 'used'} · expires {new Date(l.expires_at).toLocaleDateString('en-GB')}</span></li>)}
      </ul>
    </div>
  )
}

export function InvitePage(p: { token: string }) {
  const { user, ready } = useSession()
  const [err, setErr] = useState('')
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.token)
  useEffect(() => {
    if (!valid) { setErr('This is not an invite link. Check that you copied all of it.'); return }
    if (!ready || !user) return
    backend.rpc('accept_invite', { invite: p.token }).then(({ data, error }: any) => {
      if (error) setErr(error.message.includes('expired') ? 'This invite has expired or was already used. Ask the owner for a new link.' : 'Could not open this invite: ' + error.message)
      else go('/p/' + data)
    })
  }, [ready, user?.id])
  return (
    <section class="wrap sect" style={{ maxWidth: '40rem' }}>
      <h2>{valid ? 'You were invited to see where a plant grows' : 'Not an invite link'}</h2>
      {valid && <p>The person who shared this trusts you with the exact spot. Sign in or create an account to open it; the link then belongs to your account and cannot be used again.</p>}
      {err ? <p class="err" role="alert">{err}</p> : ready && !user ? <SignIn /> : <p class="fine">Opening the invite…</p>}
    </section>
  )
}
