// A find, read like a post: the photo, the clean caption, the species, the credit and the public square on a map.
// The owner and invited people also get the exact point on the map and the original caption.
import { useEffect, useRef, useState } from 'preact/hooks'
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
import { retryFetch, RETRY_DELAYS_MS } from '../retryFetch'
import { explain, statusLine, type Outcome, type Who } from '../audience'
import { ActionError, acceptInvite, makeInvite } from '../actions'
import { isNetworkFailure, serverMsg, worthRetry, NETWORK_MSG } from '../netError'
import { NetRetry } from '../ui/NetRetry'
import * as I from '../ui/icons'

interface Find { id: string; created_at: string; taxon_id: number | null; species: string; common_name: string | null; cell_id: string; cell_south: number; cell_west: number; cell_north: number; cell_east: number;
  caption: string; credit: string; image_mime: string | null; image_b64: string | null; sensitive: boolean; sensitivity_basis: string | null; demo?: boolean; expires_at?: string | null }
interface Secret { lat: number; lon: number; original_caption: string; taken_at: string | null; accuracy_m: number | null }

const FIND_COLS = 'id, created_at, taxon_id, species, common_name, cell_id, cell_south, cell_west, cell_north, cell_east, caption, credit, image_mime, image_b64, sensitive, sensitivity_basis, demo, expires_at'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KEY = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string

export function FindPage(p: { id: string }) {
  const { user, ready } = useSession()
  const [find, setFind] = useState<Find | null | undefined>(undefined)
  const [secret, setSecret] = useState<Secret | null | undefined>(undefined)
  const [mine, setMine] = useState(false)
  // a read that got no answer (or a server fault) says so, with Retry; it is never shown as "no find" or "not invited"
  const [loadFail, setLoadFail] = useState(''); const [secretFail, setSecretFail] = useState(''); const [reload, setReload] = useState(0)
  const failText = (r: any) => isNetworkFailure(r) ? NETWORK_MSG : serverMsg(r?.error, r?.status)
  useEffect(() => {
    if (!ready) return
    // not a find id at all: answer at once instead of sending a query the database will reject
    if (!UUID.test(p.id)) { setFind(null); setSecret(null); return }
    setLoadFail(''); setSecretFail('')
    backend.from('finds').select(FIND_COLS).eq('id', p.id).maybeSingle().then((r: any) => {
      if (r.error && worthRetry(r.error, r.status)) setLoadFail(failText(r)); else setFind(r.data as any)
    }, (e: unknown) => setLoadFail(failText(e)))
    // owner_id is not readable through the API; the database answers "is it mine?" instead
    if (user) backend.rpc('owns_find', { fid: p.id }).then(({ data }: any) => setMine(data === true), () => setMine(false)); else setMine(false)
    if (user) backend.from('find_secrets').select('lat, lon, original_caption, taken_at, accuracy_m').eq('find_id', p.id).maybeSingle().then((r: any) => {
      if (r.error && worthRetry(r.error, r.status)) { setSecretFail(failText(r)); setSecret(null) } else setSecret(r.data as any)
    }, (e: unknown) => { setSecretFail(failText(e)); setSecret(null) })
    else setSecret(null)
  }, [p.id, user?.id, ready, reload])
  const again = () => setReload(x => x + 1)

  if (find === undefined) return loadFail
    ? <section class="wrap sect"><h1 class="h2">This find did not load</h1><NetRetry msg={loadFail} onRetry={again} /></section>
    : <section class="wrap post"><p class="fine">Loading…</p></section>
  if (find === null) return <section class="wrap sect"><h2>No find here</h2><p>This link points to a find that was deleted, or that its owner made private.</p><a class="btn plain" href="/share">Share a find</a></section>
  const cell = { id: find.cell_id, south: find.cell_south, west: find.cell_west, north: find.cell_north, east: find.cell_east, centerLat: (find.cell_south + find.cell_north) / 2, centerLon: (find.cell_west + find.cell_east) / 2 }
  const img = find.image_b64 ? `data:${find.image_mime};base64,${find.image_b64}` : ''
  const named = find.taxon_id == null && !find.common_name
  const title = find.common_name ? find.common_name[0].toUpperCase() + find.common_name.slice(1) : named ? find.species[0].toUpperCase() + find.species.slice(1) : find.species
  return (
    <>
      <article class="wrap post">
        <figure class="post-photo">
          {img && <img src={img} alt={`${find.common_name ?? find.species}, photo`} />}
          <figcaption>{find.credit ? 'Photo: ' + find.credit + ' · shared ' : 'Shared '}{new Date(find.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</figcaption>
        </figure>
        <div class="post-body">
          <h1>{title}</h1>
          {/* a find named by its owner, not picked from iNaturalist ("osprey nest", "not identified"), has no scientific name */}
          {named ? null : <p class="sci">{find.species}</p>}
          <p class="post-cap">{find.caption || <span class="quiet">No caption.</span>}</p>
          {find.expires_at && <p class="hint demo-note">Demo find: it, its exact point and its invite links are deleted at {new Date(find.expires_at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</p>}
          <TileMap cell={cell} point={secret ? { lat: secret.lat, lon: secret.lon } : null} />
          {secret ? (
            <div class="secret">
              <p class="stamp num">{secret.lat.toFixed(5)}, {secret.lon.toFixed(5)}</p>
              {secret.original_caption && secret.original_caption !== find.caption && <p class="orig"><span class="label">Original caption</span>{secret.original_caption}</p>}
              <p class="hint"><I.Lock />{mine ? 'You see the exact point because this is your find.' : 'You see the exact point because the owner invited you.'}</p>
            </div>
          ) : secretFail ? (
            <div class="secret locked-note"><NetRetry msg={secretFail + ' The exact point was not asked for, so this says nothing about whether you may see it.'} onRetry={again} /></div>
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
  // what failed on the network, so Retry repeats that: the lists, a new link or the delete
  const [net, setNet] = useState<null | { msg: string; retry: () => void }>(null)
  const load = () => {
    backend.from('find_invites').select('token,label,uses_left,expires_at').eq('find_id', p.find.id).order('created_at', { ascending: false }).then((r: any) => {
      if (r.error && worthRetry(r.error, r.status)) setNet({ msg: isNetworkFailure(r) ? NETWORK_MSG : serverMsg(r.error, r.status), retry: () => { setNet(null); load() } }); else setLinks(r.data ?? [])
    })
    backend.from('find_viewers').select('viewer_id').eq('find_id', p.find.id).then(({ data }) => setViewers(((data as any[]) ?? []).length))
  }
  useEffect(load, [p.find.id])
  // the new link's token, kept across a Retry so a resent copy is refused as a duplicate instead of making a second link
  const pendingToken = useRef<string | null>(null)
  async function make() {
    if (busy) return
    setBusy(true); setErr(''); setNet(null)
    try {
      await makeInvite(backend, p.find.id, (pendingToken.current ??= crypto.randomUUID()))
      pendingToken.current = null; load()
    } catch (e) {
      const a = e as ActionError
      if (a.kind === 'network' || a.kind === 'server') setNet({ msg: a.kind === 'network' ? NETWORK_MSG : serverMsg({ code: a.code }, a.status), retry: make })
      else { pendingToken.current = null; setErr(a.raw.includes('too_many_rows') ? 'That is the daily limit of invite links.' : 'No new link. ' + serverMsg({ code: a.code }, a.status)) }
    }
    setBusy(false)
  }
  async function remove() {
    if (!confirm('Delete this find and its exact point? This cannot be undone.')) return
    setNet(null); setErr('')
    const r: any = await backend.from('finds').delete().eq('id', p.find.id)
    if (!r.error) { go('/'); return }
    if (worthRetry(r.error, r.status)) setNet({ msg: isNetworkFailure(r) ? NETWORK_MSG : serverMsg(r.error, r.status), retry: remove })
    else setErr('Not deleted. ' + serverMsg(r.error, r.status))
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
        {p.img && <button class="btn ghost" onClick={() => downloadCard({ image: p.img, species: p.find.species, common: p.find.common_name, named: p.find.taxon_id == null && !p.find.common_name, caption: p.find.caption, credit: p.find.credit, cell: p.cell }, 'need-to-know-find.png')}><I.Down />Share card</button>}
      </div>
      {err && <p class="err">{err}</p>}
      {net && <NetRetry msg={net.msg} onRetry={net.retry} busy={busy} />}
      <button class="link-btn danger" onClick={remove}>Delete this find</button>
    </div>
  )
}

// ---------- the three audiences, asked for real ----------
interface Answer { who: Who; o: Outcome; body: string; point?: { lat: number; lon: number } }

/** The signed-out request runs in a worker: the 401 is the answer we want to show, and a worker keeps the page's own console clean.
 *  status 0 means no answer came back at all. */
function askSignedOut(id: string): Promise<{ status: number; body: string }> {
  const url = `${BACKEND_URL}/rest/find_secrets?find_id=eq.${id}&select=lat,lon`
  const src = 'onmessage=async e=>{try{const r=await fetch(e.data.url,{headers:{apikey:e.data.key}});postMessage({status:r.status,body:await r.text()})}catch(x){postMessage({status:0,body:""})}}'
  return new Promise(res => {
    try {
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))
      w.onmessage = e => { res(e.data); w.terminate() }
      w.onerror = () => { res({ status: 0, body: '' }); w.terminate() }
      w.postMessage({ url, key: KEY })
    } catch { retryFetch(url, { headers: { apikey: KEY } }).then(async r => res({ status: r.status, body: await r.text() }), () => res({ status: 0, body: '' })) }
  })
}
// a read, so a request that got no answer is sent again, at most twice (as retryFetch does for every other request)
async function askSignedOutRetrying(id: string) {
  for (let attempt = 0; ; attempt++) {
    const r = await askSignedOut(id)
    if (r.status !== 0 || attempt >= RETRY_DELAYS_MS.length) return r
    await new Promise(ok => setTimeout(ok, RETRY_DELAYS_MS[attempt]))
  }
}

class DemoSignInFailed extends Error { constructor(public network: boolean, public status: number | null) { super('demo sign-in failed') } }
const clients: Partial<Record<'stranger' | 'friend', any>> = {}
async function demoClient(who: 'stranger' | 'friend') {
  if (clients[who]) return clients[who]
  // a real account whose session lives only in this page's memory: your own sign-in is untouched
  const c: any = createClient(BACKEND_URL, KEY, { auth: { authMode: 'token', sessionStore: 'memory', storageKey: 'ntk-demo-' + who, crossTabSync: false }, global: { fetch: retryFetch }, db: { retry: false } } as any)
  const s = await c.auth.signIn.email(who === 'friend' ? DEMO.friend : DEMO.stranger)
  if (s.error) throw new DemoSignInFailed(isNetworkFailure(s.error), typeof s.error.status === 'number' && s.error.status > 0 ? s.error.status : null)
  return (clients[who] = c)
}

function Audiences(p: { id: string; demo: boolean; cell: any }) {
  const [ans, setAns] = useState<Answer | null>(null); const [busy, setBusy] = useState<Who | null>(null)
  async function ask(who: Who) {
    if (busy) return
    setBusy(who); setAns(null)
    const none = '(no response)'
    try {
      if (who === 'out') {
        const r = await askSignedOutRetrying(p.id)
        const network = r.status === 0
        let said = network ? none : r.body, rows: unknown[] | null = null, code: string | null = null
        if (!network) try {
          const j = JSON.parse(r.body)
          if (Array.isArray(j)) { rows = j; said = j.length ? JSON.stringify(j) : '[]  (no rows)' }
          else { code = j.code ?? null; said = [j.code && 'code ' + j.code, j.message].filter(Boolean).join(' · ') }
        } catch {}
        setAns({ who, o: { network, status: network ? null : r.status, rows, code }, body: said.slice(0, 200) })
      } else {
        let c: any
        try { c = await demoClient(who) } catch (e) {
          const f = e instanceof DemoSignInFailed ? e : new DemoSignInFailed(isNetworkFailure(e), null)
          setAns({ who, o: { network: f.network, status: f.status, rows: null, signInFailed: !f.network }, body: f.network ? none : '(the demo account was not signed in)' })
          return
        }
        const r = await c.from('find_secrets').select('lat,lon').eq('find_id', p.id)
        const network = isNetworkFailure(r)
        const rows: any[] | null = !r.error && Array.isArray(r.data) ? r.data : null
        const row = rows?.[0]
        const body = network ? none : r.error ? [r.error.code && 'code ' + r.error.code, r.error.message].filter(Boolean).join(' · ') : rows!.length ? JSON.stringify(rows) : '[]  (no rows)'
        setAns({ who, o: { network, status: network ? null : (r.status ?? null), rows, code: r.error?.code ?? null }, body: body.slice(0, 200), point: row ? { lat: row.lat, lon: row.lon } : undefined })
      }
    } catch (e) {
      setAns({ who, o: { network: isNetworkFailure(e), status: null, rows: null }, body: none })
    } finally { setBusy(null) }
  }
  const AS: Record<Who, string> = { out: 'anyone with the public key, not signed in', stranger: 'shared-stranger@example.com, signed in, never invited', friend: 'demo-invited-friend@example.com, signed in, invited to this find' }
  const ex = ans && explain(ans.who, ans.o)
  return (
    <section class="wrap aud-demo" aria-label="Ask the database as each audience">
      <h2>Ask the database yourself</h2>
      <p class="hint">Each button sends the real Data API request for this find's exact point and shows the answer as it came back.{p.demo ? ' The two accounts are shared demo accounts with public passwords; they can read, not save.' : ''}</p>
      <div class="row-btns">
        <button class="btn ghost" disabled={!!busy} onClick={() => ask('out')}>{busy === 'out' ? 'Asking…' : 'As a stranger (signed out)'}</button>
        <button class="btn ghost" disabled={!!busy} onClick={() => ask('stranger')}>{busy === 'stranger' ? 'Asking…' : 'As a signed-in stranger'}</button>
        {p.demo && <button class="btn ghost" disabled={!!busy} onClick={() => ask('friend')}>{busy === 'friend' ? 'Asking…' : 'As the invited friend'}</button>}
      </div>
      {ans && ex && (
        <div class="answer" aria-live="polite">
          <pre class="proof">{`GET /rest/find_secrets?find_id=eq.${p.id.slice(0, 8)}…&select=lat,lon\nas: ${AS[ans.who]}\n\n${statusLine(ans.o)}\n${ans.body}`}</pre>
          <div class="means">
            {ex.kind === 'network' || ex.kind === 'server' ? <NetRetry msg={ex.text} onRetry={() => ask(ans.who)} busy={!!busy} /> : <p>{ex.text}</p>}
            {ans.point && <TileMap cell={p.cell} point={ans.point} small label={ans.who === 'friend' ? 'Map: the point the invited friend got back' : 'Map: the point that came back'} />}
          </div>
        </div>
      )}
    </section>
  )
}

export function InvitePage(p: { token: string }) {
  const { user, ready } = useSession()
  const [err, setErr] = useState(''); const [net, setNet] = useState(''); const [tries, setTries] = useState(0)
  const valid = UUID.test(p.token)
  useEffect(() => {
    if (!valid) { setErr('This is not an invite link. Check that you copied all of it.'); return }
    if (!ready || !user) return
    let live = true
    setErr(''); setNet('')
    acceptInvite(backend, p.token).then(id => go('/p/' + id), (e: unknown) => {
      if (!live) return
      if (!(e instanceof ActionError)) { setErr('Could not open this invite. Reload the page to try again.'); return }
      if (e.kind === 'network' || e.kind === 'server') { setNet(e.kind === 'network' ? NETWORK_MSG : serverMsg({ code: e.code }, e.status)); return }
      const m = e.raw
      setErr(m.includes('expired') ? 'This invite has expired or was already used. Ask the owner for a new link.'
        : m.includes('demo guest') ? 'A demo guest can open only invites to demo finds. This invite is to a real find: sign out and sign in with your own account.'
        : m.includes('demo account') ? 'You are signed in as a shared demo account, which cannot accept invites. Sign out and use your own account.'
        : 'Could not open this invite. ' + serverMsg({ code: e.code }, e.status))
    })
    return () => { live = false }
  }, [ready, user?.id, tries])
  return (
    <section class="wrap sect" style={{ maxWidth: '40rem' }}>
      <h1 class="h2">{valid ? 'You were invited to see where a plant grows' : 'Not an invite link'}</h1>
      {valid && <p>The person who shared this trusts you with the exact spot. Sign in or create an account to open it; the link then belongs to your account and cannot be used again.</p>}
      {err ? <><p class="err" role="alert">{err}</p>{user && isSandboxEmail(user.email) && <button class="btn ghost" onClick={() => { setErr(''); signOut() }}>Sign out of the demo</button>}</>
        : net ? <NetRetry msg={net} onRetry={() => setTries(t => t + 1)} />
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
