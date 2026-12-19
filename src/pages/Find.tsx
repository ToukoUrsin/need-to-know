// A find, read like a post: the photo, the clean caption, the species, the credit and the public square on a map.
// The owner and invited people also get the exact point on the map and the original caption.
import { useEffect, useRef, useState } from 'preact/hooks'
import { backend } from '../backend'
import { useSession, isSandboxEmail, signOut } from '../session'
import { DemoStart } from '../ui/DemoStart'
import { SignIn } from '../ui/SignIn'
import { TileMap } from '../ui/TileMap'
import { go } from '../router'
import { LinkRow } from '../ui/LinkRow'
import { CardStudio } from '../ui/CardStudio'
import { Probe } from '../ui/Probe'
import { journalName, type Journal } from '../journal'
import { ActionError, acceptInvite, makeInvite } from '../actions'
import { isNetworkFailure, serverMsg, worthRetry, NETWORK_MSG } from '../netError'
import { NetRetry } from '../ui/NetRetry'
import * as I from '../ui/icons'

interface Find { id: string; created_at: string; taxon_id: number | null; species: string; common_name: string | null; cell_id: string; cell_south: number; cell_west: number; cell_north: number; cell_east: number;
  caption: string; credit: string; image_mime: string | null; image_b64: string | null; sensitive: boolean; sensitivity_basis: string | null; demo?: boolean; expires_at?: string | null; journal_id?: string | null }
interface Secret { lat: number; lon: number; original_caption: string; taken_at: string | null; accuracy_m: number | null }

const FIND_COLS = 'id, created_at, taxon_id, species, common_name, cell_id, cell_south, cell_west, cell_north, cell_east, caption, credit, image_mime, image_b64, sensitive, sensitivity_basis, demo, expires_at'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function FindPage(p: { id: string }) {
  const { user, ready } = useSession()
  const [find, setFind] = useState<Find | null | undefined>(undefined)
  const [secret, setSecret] = useState<Secret | null | undefined>(undefined)
  const [mine, setMine] = useState(false)
  // the journal the find is in, and its number there (entries count from the oldest)
  const [journal, setJournal] = useState<{ j: Journal; entry: number } | null>(null)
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
      // the journal line shows only when the database says this reader may open the journal from here (public, or the keeper,
      // or a member): a private or unlisted journal is not given away by its finds
      if (r.data) backend.rpc('find_journal', { fid: p.id }).then((x: any) => {
        const j = (Array.isArray(x.data) ? x.data[0] : x.data) as (Journal & { no: number }) | undefined
        setJournal(j ? { j, entry: Math.max(1, j.no ?? 1) } : null)
      }, () => setJournal(null))
      else setJournal(null)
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
  if (find === null) return <NotFound what="find" />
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
          {journal && <p class="in-journal"><a href={'/j/' + (journal.j.handle ?? journal.j.id)}>{journalName(journal.j)}</a> <span class="num">No. {String(journal.entry).padStart(2, '0')}</span></p>}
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
      {img && (mine || find.demo) && <div class="wrap"><CardStudio heading={mine ? 'Post it your way' : 'Make a card of this sample'} card={{ image: img, species: find.species, common: find.common_name, named,
        caption: find.caption, credit: find.credit, cell, date: find.created_at, journal: journal ? journalName(journal.j) : undefined, entry: journal?.entry }} /></div>}
      {find.demo
        ? <Probe ids={[find.id]} cells={{ [find.id]: cell }} invited="friend" what="this find's exact point" />
        : <Probe ids={[find.id]} cells={{ [find.id]: cell }} collapsed what="this find's exact point" title="Check what someone else gets"
            intro={(mine ? 'You see the exact point because this find is yours. ' : '') + "These buttons ask the database for this find's exact point as someone else: signed out, and as a shared account that nobody invited."} />}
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
      </div>
      {err && <p class="err">{err}</p>}
      {net && <NetRetry msg={net.msg} onRetry={net.retry} busy={busy} />}
      <button class="link-btn danger" onClick={remove}>Delete this find</button>
    </div>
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

export { NotFound } from '../ui/NotFound'
import { NotFound } from '../ui/NotFound'
