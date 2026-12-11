// A find, read like a post: the photo, the clean caption, the species, the credit and the public square on a map.
// The owner and invited people also get the exact point on the map and the original caption.
import { useEffect, useState } from 'preact/hooks'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { backend, BACKEND_URL } from '../backend'
import { useSession, isSandboxEmail, signOut } from '../session'
import { DemoStart } from '../ui/DemoStart'
import { SignIn } from '../ui/SignIn'
import { TileMap } from '../ui/TileMap'
import { go } from '../router'
import { DEMO } from '../demo'
import { LinkRow } from '../ui/LinkRow'
import { downloadCard } from '../shareCard'
import * as I from '../ui/icons'

interface Find { id: string; created_at: string; species: string; common_name: string | null; cell_id: string; cell_south: number; cell_west: number; cell_north: number; cell_east: number;
  caption: string; credit: string; image_mime: string | null; image_b64: string | null; sensitive: boolean; sensitivity_basis: string | null; demo?: boolean; expires_at?: string | null }
interface Secret { lat: number; lon: number; original_caption: string; taken_at: string | null; accuracy_m: number | null }

const FIND_COLS = 'id, created_at, species, common_name, cell_id, cell_south, cell_west, cell_north, cell_east, caption, credit, image_mime, image_b64, sensitive, sensitivity_basis, demo, expires_at'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KEY = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string

export function FindPage(p: { id: string }) {
  const { user, ready } = useSession()
  const [find, setFind] = useState<Find | null | undefined>(undefined)
  const [secret, setSecret] = useState<Secret | null | undefined>(undefined)
  const [mine, setMine] = useState(false)
  useEffect(() => {
    if (!ready) return
    // not a find id at all: answer at once instead of sending a query the database will reject
    if (!UUID.test(p.id)) { setFind(null); setSecret(null); return }
    backend.from('finds').select(FIND_COLS).eq('id', p.id).maybeSingle().then(({ data }) => setFind(data as any), () => setFind(null))
    // owner_id is not readable through the API; the database answers "is it mine?" instead
    if (user) backend.rpc('owns_find', { fid: p.id }).then(({ data }: any) => setMine(data === true), () => setMine(false)); else setMine(false)
    if (user) backend.from('find_secrets').select('lat, lon, original_caption, taken_at, accuracy_m').eq('find_id', p.id).maybeSingle().then(({ data }) => setSecret(data as any), () => setSecret(null))
    else setSecret(null)
  }, [p.id, user?.id, ready])

  if (find === undefined) return <section class="wrap post"><p class="fine">Loading…</p></section>
  if (find === null) return <section class="wrap sect"><h2>No find here</h2><p>This link points to a find that was deleted, or that its owner made private.</p><a class="btn plain" href="/share">Share a find</a></section>
  const cell = { id: find.cell_id, south: find.cell_south, west: find.cell_west, north: find.cell_north, east: find.cell_east, centerLat: (find.cell_south + find.cell_north) / 2, centerLon: (find.cell_west + find.cell_east) / 2 }
  const img = find.image_b64 ? `data:${find.image_mime};base64,${find.image_b64}` : ''
  const title = find.common_name ? find.common_name[0].toUpperCase() + find.common_name.slice(1) : find.species
  return (
    <>
      <article class="wrap post">
        <figure class="post-photo">
          {img && <img src={img} alt={`${find.common_name ?? find.species}, photo`} />}
          <figcaption>{find.credit ? 'Photo: ' + find.credit : 'Photo credit not given'} · shared {new Date(find.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</figcaption>
        </figure>
        <div class="post-body">
          <h1>{title}</h1>
          <p class="sci">{find.species}</p>
          <p class="post-cap">{find.caption || <span class="quiet">No caption.</span>}</p>
          {find.expires_at && <p class="hint demo-note">Demo find: it, its exact point and its invite links are deleted at {new Date(find.expires_at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</p>}
          <TileMap cell={cell} point={secret ? { lat: secret.lat, lon: secret.lon } : null} />
          {secret ? (
            <div class="secret">
              <p class="stamp num">{secret.lat.toFixed(5)}, {secret.lon.toFixed(5)}</p>
              {secret.original_caption && secret.original_caption !== find.caption && <p class="orig"><span class="label">Original caption</span>{secret.original_caption}</p>}
              <p class="hint"><I.Lock />{mine ? 'You see the exact point because this is your find.' : 'You see the exact point because the owner invited you.'}</p>
            </div>
          ) : (
            <div class="secret locked-note">
              <p class="hint"><I.Lock />Everyone sees this square. The exact point and the original caption are only for the owner and the people they invited{user ? '; the database returned nothing for your account.' : ', after signing in.'}</p>
              {!user && ready && <SignInMore />}
            </div>
          )}
          {mine && <Owner find={find} cell={cell} img={img} />}
        </div>
      </article>
      <Audiences id={find.id} demo={!!find.demo} cell={cell} />
    </>
  )
}

function Owner(p: { find: Find; cell: any; img: string }) {
  const [links, setLinks] = useState<{ token: string; label: string; uses_left: number; expires_at: string }[]>([])
  const [viewers, setViewers] = useState(0); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const load = () => {
    backend.from('find_invites').select('token,label,uses_left,expires_at').eq('find_id', p.find.id).order('created_at', { ascending: false }).then(({ data }) => setLinks((data as any) ?? []))
    backend.from('find_viewers').select('viewer_id').eq('find_id', p.find.id).then(({ data }) => setViewers(((data as any[]) ?? []).length))
  }
  useEffect(load, [p.find.id])
  async function make() {
    if (busy) return
    setBusy(true); setErr('')
    const { error } = await backend.from('find_invites').insert({ find_id: p.find.id, label: '' })
    setBusy(false)
    if (error) setErr(error.message.includes('too_many_rows') ? 'That is the daily limit of invite links.' : error.message); else load()
  }
  const open = links.filter(l => l.uses_left > 0 && new Date(l.expires_at) > new Date())
  return (
    <div class="owner">
      <h2 class="label">Your find</h2>
      <LinkRow label="Public link" hint="For anyone." url={location.origin + '/p/' + p.find.id} title={p.find.common_name ?? p.find.species} />
      <p class="hint"><span class="num">{viewers}</span> {viewers === 1 ? 'person has' : 'people have'} opened an invite. Each invite link works once and expires after 14 days.</p>
      {open.slice(0, 3).map(l => <LinkRow key={l.token} label="Invite link, unused" hint={'Expires ' + new Date(l.expires_at).toLocaleDateString('en-GB')} url={location.origin + '/i/' + l.token} title="Where it grows" />)}
      <div class="row-btns">
        <button class="btn plain" disabled={busy} onClick={make}><I.Link />{busy ? 'Making…' : 'New invite link'}</button>
        {p.img && <button class="btn ghost" onClick={() => downloadCard({ image: p.img, species: p.find.species, common: p.find.common_name, caption: p.find.caption, credit: p.find.credit, cell: p.cell }, 'need-to-know-find.png')}><I.Down />Share card</button>}
      </div>
      {err && <p class="err">{err}</p>}
      <button class="link-btn danger" onClick={async () => { if (confirm('Delete this find and its exact point? This cannot be undone.')) { await backend.from('finds').delete().eq('id', p.find.id); go('/') } }}>Delete this find</button>
    </div>
  )
}

// ---------- the three audiences, asked for real ----------
type Who = 'out' | 'stranger' | 'friend'
interface Answer { who: Who; status: number | string; body: string; point?: { lat: number; lon: number } }

/** The signed-out request runs in a worker: the 401 is the answer we want to show, and a worker keeps the page's own console clean. */
function askSignedOut(id: string): Promise<{ status: number; body: string }> {
  const url = `${BACKEND_URL}/rest/find_secrets?find_id=eq.${id}&select=lat,lon`
  const src = 'onmessage=async e=>{try{const r=await fetch(e.data.url,{headers:{apikey:e.data.key}});postMessage({status:r.status,body:await r.text()})}catch(x){postMessage({status:0,body:String(x)})}}'
  return new Promise(res => {
    try {
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))
      w.onmessage = e => { res(e.data); w.terminate() }
      w.onerror = () => { res({ status: 0, body: 'worker failed' }); w.terminate() }
      w.postMessage({ url, key: KEY })
    } catch { fetch(url, { headers: { apikey: KEY } }).then(async r => res({ status: r.status, body: await r.text() }), e => res({ status: 0, body: String(e) })) }
  })
}

const clients: Partial<Record<'stranger' | 'friend', any>> = {}
async function demoClient(who: 'stranger' | 'friend') {
  if (clients[who]) return clients[who]
  // a real account whose session lives only in this page's memory: your own sign-in is untouched
  const c: any = createClient(BACKEND_URL, KEY, { auth: { authMode: 'token', sessionStore: 'memory', storageKey: 'ntk-demo-' + who, crossTabSync: false } })
  const s = await c.auth.signIn.email(who === 'friend' ? DEMO.friend : DEMO.stranger)
  if (s.error) throw new Error(s.error.message ?? 'sign-in failed')
  return (clients[who] = c)
}

function Audiences(p: { id: string; demo: boolean; cell: any }) {
  const [ans, setAns] = useState<Answer | null>(null); const [busy, setBusy] = useState<Who | null>(null)
  async function ask(who: Who) {
    if (busy) return
    setBusy(who); setAns(null)
    try {
      if (who === 'out') {
        const r = await askSignedOut(p.id)
        let said = r.body
        try { const j = JSON.parse(r.body); said = Array.isArray(j) ? (j.length ? JSON.stringify(j) : '[]  (no rows)') : [j.code && 'code ' + j.code, j.message].filter(Boolean).join(' · ') } catch {}
        setAns({ who, status: r.status, body: said.slice(0, 200) })
      } else {
        const c = await demoClient(who)
        const { data, error, status } = await c.from('find_secrets').select('lat,lon').eq('find_id', p.id)
        const row = data?.[0]
        setAns({ who, status: status ?? (error ? 'error' : 200), body: error ? [error.code && 'code ' + error.code, error.message].filter(Boolean).join(' · ') : row ? JSON.stringify(data) : '[]  (no rows)', point: row ? { lat: row.lat, lon: row.lon } : undefined })
      }
    } catch (e) { setAns({ who, status: 'error', body: (e as Error).message }) }
    setBusy(null)
  }
  const AS: Record<Who, string> = { out: 'anyone with the public key, not signed in', stranger: 'shared-stranger@example.com, signed in, never invited', friend: 'demo-invited-friend@example.com, signed in, invited to this find' }
  const MEANS: Record<Who, (a: Answer) => string> = {
    out: a => a.status === 401 ? 'Refused: the signed-out role has no grant on the table at all.' : 'Unexpected answer.',
    stranger: a => a.point ? 'Unexpected: this account should see nothing.' : 'Row level security filtered the row out: this account was never invited.',
    friend: a => a.point ? 'The invited friend gets the exact point.' : 'No row: the demo friend is not invited to this find.',
  }
  return (
    <section class="wrap aud-demo" aria-label="Ask the database as each audience">
      <h2>Ask the database yourself</h2>
      <p class="hint">Each button sends the real Data API request for this find's exact point and shows the answer as it came back.{p.demo ? ' The two accounts are shared demo accounts with public passwords; they can read, not save.' : ''}</p>
      <div class="row-btns">
        <button class="btn ghost" disabled={!!busy} onClick={() => ask('out')}>{busy === 'out' ? 'Asking…' : 'As a stranger (signed out)'}</button>
        <button class="btn ghost" disabled={!!busy} onClick={() => ask('stranger')}>{busy === 'stranger' ? 'Asking…' : 'As a signed-in stranger'}</button>
        {p.demo && <button class="btn ghost" disabled={!!busy} onClick={() => ask('friend')}>{busy === 'friend' ? 'Asking…' : 'As the invited friend'}</button>}
      </div>
      {ans && (
        <div class="answer" aria-live="polite">
          <pre class="proof">{`GET /rest/find_secrets?find_id=eq.${p.id.slice(0, 8)}…&select=lat,lon\nas: ${AS[ans.who]}\n\n→ HTTP ${ans.status}\n${ans.body}`}</pre>
          <div class="means"><p>{MEANS[ans.who](ans)}</p>{ans.point && <TileMap cell={p.cell} point={ans.point} small label="Map: the point the invited friend got back" />}</div>
        </div>
      )}
    </section>
  )
}

export function InvitePage(p: { token: string }) {
  const { user, ready } = useSession()
  const [err, setErr] = useState('')
  const valid = UUID.test(p.token)
  useEffect(() => {
    if (!valid) { setErr('This is not an invite link. Check that you copied all of it.'); return }
    if (!ready || !user) return
    backend.rpc('accept_invite', { invite: p.token }).then(({ data, error }: any) => {
      if (error) setErr(error.message.includes('expired') ? 'This invite has expired or was already used. Ask the owner for a new link.'
        : error.message.includes('demo guest') ? 'A demo guest can open only invites to demo finds. This invite is to a real find: sign out and sign in with your own account.'
        : error.message.includes('demo account') ? 'You are signed in as a shared demo account, which cannot accept invites. Sign out and use your own account.'
        : 'Could not open this invite: ' + error.message)
      else go('/p/' + data)
    })
  }, [ready, user?.id])
  return (
    <section class="wrap sect" style={{ maxWidth: '40rem' }}>
      <h1 class="h2">{valid ? 'You were invited to see where a plant grows' : 'Not an invite link'}</h1>
      {valid && <p>The person who shared this trusts you with the exact spot. Sign in or create an account to open it; the link then belongs to your account and cannot be used again.</p>}
      {err ? <><p class="err" role="alert">{err}</p>{user && isSandboxEmail(user.email) && <button class="btn ghost" onClick={() => { setErr(''); signOut() }}>Sign out of the demo</button>}</>
        : ready && !user ? <>
          <DemoStart title="Open as a demo guest" button="Open as a demo guest" why="For invites made with &quot;Try sharing as a demo&quot;: no e-mail, a throwaway account, deleted after 24 hours. A real invite needs your own account below." />
          <SignIn />
        </> : <p class="fine">Opening the invite…</p>}
    </section>
  )
}

// The sign-in form renders only once opened, so a closed box holds no hidden, nameless buttons.
function SignInMore() {
  const [open, setOpen] = useState(false)
  return <details class="signin-more" onToggle={e => setOpen((e.currentTarget as HTMLDetailsElement).open)}><summary>Invited? Sign in</summary>{open && <SignIn why="Sign in with the account you used to open the invite." />}</details>
}
