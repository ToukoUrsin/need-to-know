// A field journal, read like a notebook: every find of one account as an entry, with its photo, name, clean caption and
// public square. Members (one journal invite each) also see every exact point; the owner names the journal and invites.
import { useEffect, useRef, useState } from 'preact/hooks'
import { backend } from '../backend'
import { useSession, isSandboxEmail, signOut } from '../session'
import { go } from '../router'
import { TileMap } from '../ui/TileMap'
import { LinkRow } from '../ui/LinkRow'
import { NetRetry } from '../ui/NetRetry'
import { DemoStart } from '../ui/DemoStart'
import { SignIn } from '../ui/SignIn'
import { Probe } from '../ui/Probe'
import { NotFound } from '../ui/NotFound'
import { ActionError, acceptJournalInvite, makeJournalInvite } from '../actions'
import { isNetworkFailure, serverMsg, worthRetry, NETWORK_MSG } from '../netError'
import { HANDLE, JOURNAL_COLS, PRIVATE_WHY, VISIBILITY, isUuid, journalName, journalPath, shareablePath, toHandle, type Journal, type Visibility } from '../journal'
import type { Cell } from '../core/geo'
import * as I from '../ui/icons'

interface Entry { id: string; created_at: string; taxon_id: number | null; species: string; common_name: string | null; caption: string; credit: string;
  cell_id: string; cell_south: number; cell_west: number; cell_north: number; cell_east: number; image_mime: string | null; image_b64: string | null }
interface Point { find_id: string; lat: number; lon: number }
const ENTRY_COLS = 'id, created_at, taxon_id, species, common_name, caption, credit, cell_id, cell_south, cell_west, cell_north, cell_east, image_mime, image_b64'
const cellOfEntry = (e: Entry): Cell => ({ id: e.cell_id, south: e.cell_south, west: e.cell_west, north: e.cell_north, east: e.cell_east, centerLat: (e.cell_south + e.cell_north) / 2, centerLon: (e.cell_west + e.cell_east) / 2 })
const nameOf = (e: Entry) => { const named = e.taxon_id == null && !e.common_name; const t = e.common_name ?? e.species; return { named, title: e.common_name || named ? t[0].toUpperCase() + t.slice(1) : t } }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/** /j/me: the signed-in account's own journal (made on first use) */
function MyJournal() {
  const { user, ready } = useSession()
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!ready || !user) return
    backend.rpc('my_journal').then((r: any) => {
      if (!r.error && typeof r.data === 'string') { history.replaceState(null, '', '/j/' + r.data); dispatchEvent(new PopStateEvent('popstate')) }
      else setErr(isNetworkFailure(r) ? NETWORK_MSG : /demo account/.test(String(r.error?.message)) ? 'A shared demo account has no journal. Sign out and use your own account, or try sharing as a demo.' : 'Your journal did not open. ' + serverMsg(r.error, r.status))
    }, () => setErr(NETWORK_MSG))
  }, [ready, user?.id])
  return (
    <section class="wrap sect" style={{ maxWidth: '40rem' }}>
      <h1 class="h2">Your field journal</h1>
      {err ? <p class="err" role="alert">{err}</p> : ready && !user ? <>
        <p>Every find you share goes into your journal: one page with all of them. It starts private: only you and the people you invite open it, because a list of all your finds is a list of places to search. Sign in to open it, or try sharing as a demo first.</p>
        <DemoStart title="Try it as a demo" button="Start a demo journal" why="No e-mail and no password: a throwaway account. Its finds and its journal are deleted after 24 hours." />
        <SignIn />
      </> : <p class="fine">Opening your journal…</p>}
    </section>
  )
}

export function JournalPage(p: { id: string }) {
  if (p.id === 'me') return <MyJournal />
  return <JournalView id={p.id} />
}

function JournalView(p: { id: string }) {
  const { user, ready } = useSession()
  const [j, setJ] = useState<Journal | null | undefined>(undefined)
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [points, setPoints] = useState<Record<string, Point>>({})
  const [mine, setMine] = useState(false)
  const [fail, setFail] = useState(''); const [reload, setReload] = useState(0)
  const failText = (r: any) => isNetworkFailure(r) ? NETWORK_MSG : serverMsg(r?.error, r?.status)
  useEffect(() => {
    if (!ready) return
    let live = true
    setFail('')
    const key = p.id.toLowerCase()
    if (!isUuid(key) && !HANDLE.test(key)) { setJ(null); return }
    // the database decides who may open the journal (open_journal: public, unlisted by its id, or the keeper's and members' own),
    // and which finds are in it (journal_find_ids); a private journal of someone else answers like a wrong address
    backend.rpc('open_journal', { key }).then(async (r: any) => {
      if (!live) return
      if (r.error && worthRetry(r.error, r.status)) { setFail(failText(r)); return }
      const row = (Array.isArray(r.data) ? r.data[0] : r.data) as (Journal & { mine: boolean; member: boolean }) | undefined
      const jj = row ?? null
      setJ(jj)
      if (!jj) return
      setMine(!!row?.mine)
      const ids: any = await backend.rpc('journal_find_ids', { jid: jj.id })
      if (!live) return
      if (ids.error && worthRetry(ids.error, ids.status)) { setFail(failText(ids)); return }
      const order = ((ids.data ?? []) as { find_id: string }[]).map(x => x.find_id)
      const f: any = order.length ? await backend.from('finds').select(ENTRY_COLS).in('id', order) : { data: [] }
      if (!live) return
      if (f.error && worthRetry(f.error, f.status)) { setFail(failText(f)); return }
      const byId = new Map(((f.data ?? []) as Entry[]).map(e => [e.id, e]))
      const list = order.map(id => byId.get(id)).filter((e): e is Entry => !!e)
      setEntries(list)
      if (user && list.length) {
        const s: any = await backend.from('find_secrets').select('find_id, lat, lon').in('find_id', list.map(e => e.id))
        if (live && !s.error) setPoints(Object.fromEntries(((s.data ?? []) as Point[]).map(x => [x.find_id, x])))
      } else setPoints({})
    }, (e: unknown) => live && setFail(failText(e)))
    return () => { live = false }
  }, [p.id, ready, user?.id, reload])

  if (fail) return <section class="wrap sect"><h1 class="h2">This journal did not load</h1><NetRetry msg={fail} onRetry={() => setReload(x => x + 1)} /></section>
  if (j === undefined) return <section class="wrap sect"><p class="fine" role="status">Loading the journal…</p></section>
  if (j === null) return <NotFound what="journal" />
  // only a public journal may be indexed: an unlisted one is for people with its link, a private one for its keeper and members
  const indexable = j.visibility === 'public'
  const list = entries ?? []
  const seen = Object.keys(points).length
  const cells = Object.fromEntries(list.map(e => [e.id, cellOfEntry(e)]))
  return (
    <>
      {!indexable && <NoIndex />}
      <section class="wrap journal-head">
        <p class={'vis-badge vis-' + j.visibility}><I.Lock />{VISIBILITY[j.visibility]?.label ?? 'Private'}{mine ? ' · ' + VISIBILITY[j.visibility]?.says : j.visibility === 'unlisted' ? ' · you opened it by its link' : j.visibility === 'private' ? ' · you are a member' : ''}</p>
        <h1>{journalName(j)}</h1>
        <p class="lede">{entries === null ? 'Reading the entries…' : list.length === 0 ? 'No finds yet.' : <><span class="num">{list.length}</span> {list.length === 1 ? 'find: its photo, a caption that names no place and the 0.2° square it is in.' : 'finds, each with its photo, a caption that names no place and the 0.2° square it is in.'} The exact {list.length === 1 ? 'point goes' : 'points go'} only to people the keeper invites.</>}</p>
        {j.demo && <p class="sample-note"><span class="sample-badge">Sample</span>Made-up finds in public botanical gardens (Garden in the Woods, Massachusetts; North Carolina Botanical Garden; Mt. Cuba Center, Delaware). Photos from Wikimedia Commons, credited on each entry. The exact points are the gardens', shown on purpose.</p>}
        {j.expires_at && <p class="hint demo-note">Demo journal: it and its finds are deleted at {new Date(j.expires_at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</p>}
        {seen > 0 && <p class="hint"><I.Lock />{mine ? 'You see the exact points because this is your journal.' : `You see ${seen === 1 ? 'the exact point' : 'all ' + seen + ' exact points'} because the keeper made you a member of this journal.`}</p>}
      </section>
      {list.length > 0 && (
        <ol class="wrap journal-entries">
          {list.map((e, i) => {
            const { named, title } = nameOf(e), pt = points[e.id]
            return (
              <li key={e.id} class="entry">
                <a class="entry-photo" href={'/p/' + e.id} aria-label={'Open ' + title}>{e.image_b64 && <img src={`data:${e.image_mime};base64,${e.image_b64}`} alt={title + ', photo'} loading={i > 1 ? 'lazy' : undefined} />}</a>
                <div class="entry-body">
                  <p class="entry-meta num">No. {String(i + 1).padStart(2, '0')} · {day(e.created_at)}</p>
                  <h2><a href={'/p/' + e.id}>{title}</a></h2>
                  {!named && e.common_name && <p class="sci">{e.species}</p>}
                  <p class="entry-cap">{e.caption || <span class="quiet">No caption.</span>}</p>
                  <div class="entry-map">
                    <TileMap cell={cells[e.id]} point={pt ? { lat: pt.lat, lon: pt.lon } : null} small label={pt ? 'Map: the exact point, inside its public square' : 'Map: the public square only'} />
                    <p class="hint">{pt ? <><I.Lock /><span class="num">{pt.lat.toFixed(5)}, {pt.lon.toFixed(5)}</span></> : 'Somewhere in this square'}</p>
                  </div>
                  {e.credit && <p class="fine">Photo: {e.credit}</p>}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      {mine && <Keeper j={j} count={list.length} onRenamed={nj => { setJ(nj); if (nj.handle) history.replaceState(null, '', journalPath(nj)) }} />}
      {mine && <Visibility j={j} onChanged={nj => setJ(nj)} />}
      {list.length > 0 && (j.demo
        ? <Probe ids={list.map(e => e.id)} cells={cells} invited="member" what="every exact point in this journal" title="Ask the database yourself"
            intro={'Each button asks for the exact points of all ' + list.length + ' finds in this journal at once and shows the answer as it came back.'} />
        : <Probe ids={list.map(e => e.id)} cells={cells} collapsed what="every exact point in this journal" title="Check what someone else gets"
            intro={(mine ? 'You see the points because the journal is yours. ' : '') + 'These buttons ask the database for every exact point in this journal as someone else: signed out, and as a shared account nobody invited.'} />)}
      {!mine && !j.demo && list.length > 0 && <section class="wrap demo-strip"><p><b>Keep your own journal.</b> Every find you share goes into it.</p><a class="btn plain" href="/share">Share a find</a></section>}
    </>
  )
}

/** The keeper's panel: the journal's name and address, and invite links that open every exact point in it. */
function Keeper(p: { j: Journal; count: number; onRenamed: (j: Journal) => void }) {
  const [title, setTitle] = useState(p.j.title); const [handle, setHandle] = useState(p.j.handle ?? '')
  const [saved, setSaved] = useState(''); const [err, setErr] = useState('')
  const [links, setLinks] = useState<{ token: string; uses_left: number; expires_at: string }[]>([])
  const [members, setMembers] = useState(0); const [busy, setBusy] = useState(false)
  const [net, setNet] = useState<null | { msg: string; retry: () => void }>(null)
  const load = () => {
    backend.from('journal_invites').select('token, uses_left, expires_at').eq('journal_id', p.j.id).order('created_at', { ascending: false }).then((r: any) => {
      if (r.error && worthRetry(r.error, r.status)) setNet({ msg: isNetworkFailure(r) ? NETWORK_MSG : serverMsg(r.error, r.status), retry: () => { setNet(null); load() } }); else setLinks(r.data ?? [])
    })
    backend.from('journal_members').select('viewer_id').eq('journal_id', p.j.id).then(({ data }: any) => setMembers((data ?? []).length))
  }
  useEffect(load, [p.j.id])
  const pending = useRef<string | null>(null)
  async function invite() {
    if (busy) return
    setBusy(true); setErr(''); setNet(null)
    try { await makeJournalInvite(backend, p.j.id, (pending.current ??= crypto.randomUUID())); pending.current = null; load() } catch (e) {
      const a = e as ActionError
      if (a.kind === 'network' || a.kind === 'server') setNet({ msg: a.kind === 'network' ? NETWORK_MSG : serverMsg({ code: a.code }, a.status), retry: invite })
      else { pending.current = null; setErr(a.raw.includes('too_many_rows') ? 'That is the limit of journal invite links for this account.' : 'No new link. ' + serverMsg({ code: a.code }, a.status)) }
    }
    setBusy(false)
  }
  async function rename(e: Event) {
    e.preventDefault(); setErr(''); setSaved('')
    const h = handle.trim().toLowerCase()
    if (h && !HANDLE.test(h)) { setErr('The address takes 3 to 30 letters a-z, digits and hyphens, starting and ending with a letter or digit.'); return }
    const r: any = await backend.from('journals').update({ title: title.trim(), handle: h || null }).eq('id', p.j.id).select(JOURNAL_COLS).maybeSingle()
    if (r.error) setErr(r.status === 409 || r.error.code === '23505' ? 'That address is taken. Try another.' : /has_coordinates|check/i.test(String(r.error.message)) ? 'Not saved: the title has coordinates in it, or the address has characters it cannot take.' : 'Not saved. ' + serverMsg(r.error, r.status))
    else if (r.data) { setSaved('Saved.'); p.onRenamed(r.data) }
  }
  async function removeAll() {
    if (!confirm('Remove every member? They lose the exact points of this journal at once.')) return
    const r: any = await backend.from('journal_members').delete().eq('journal_id', p.j.id)
    if (r.error) setErr('Not removed. ' + serverMsg(r.error, r.status)); else load()
  }
  const open = links.filter(l => l.uses_left > 0 && new Date(l.expires_at) > new Date())
  return (
    <section class="wrap keeper" aria-label="Your journal">
      <div class="keeper-grid">
        <form class="keeper-name field" onSubmit={rename}>
          <h2 class="label">Name and address</h2>
          <label class="label" for="jt">Title</label>
          <input id="jt" maxLength={80} value={title} placeholder="e.g. Bog notes, 2026" onInput={e => setTitle((e.target as HTMLInputElement).value)} />
          <label class="label" for="jh">Address</label>
          <div class="coord" style={{ gridTemplateColumns: 'auto 1fr' }}><span class="num handle-pre">/j/</span>
            <input id="jh" maxLength={30} value={handle} placeholder={toHandle(title) || 'bog-notes'} onInput={e => setHandle((e.target as HTMLInputElement).value)} autocomplete="off" spellcheck={false} /></div>
          <span class="hint">Without one, the journal's address is its id.{p.j.visibility !== 'public' && ' The address opens it only for you and its members until you make it public.'}</span>
          <div class="row-btns"><button class="btn ghost">Save</button>{saved && <span class="hint" role="status">{saved}</span>}</div>
        </form>
        <div class="keeper-invite">
          <h2 class="label">Invite to the whole journal</h2>
          <p>A member sees the exact point of every find in this journal, also the ones you add later. One link per person: it works once and expires after 14 days.</p>
          <p class="hint"><span class="num">{members}</span> {members === 1 ? 'member' : 'members'}.{members > 0 && <> <button type="button" class="link-btn danger" onClick={removeAll}>Remove every member</button></>}</p>
          {open.slice(0, 3).map(l => <LinkRow key={l.token} label="Journal invite, unused" hint={'Expires ' + new Date(l.expires_at).toLocaleDateString('en-GB')} url={location.origin + '/ji/' + l.token} title="My field journal" />)}
          {p.j.visibility !== 'private' && <LinkRow label={p.j.visibility === 'public' ? 'Public link to the journal' : 'Unlisted link to the journal'} hint={p.j.visibility === 'public' ? 'Anyone can open it. Members also see the exact points.' : 'Anyone with this link can open the page; only members see the exact points.'} url={location.origin + shareablePath(p.j)} title={journalName(p.j)} />}
          <button class="btn plain" disabled={busy} onClick={invite}><I.Link />{busy ? 'Making…' : 'New journal invite'}</button>
          {p.j.expires_at && <p class="hint">Demo: open the link in a private window and press "Open as a demo guest" to see what a member sees.</p>}
        </div>
      </div>
      {err && <p class="err" role="alert">{err}</p>}
      {net && <NetRetry msg={net.msg} onRetry={net.retry} busy={busy} />}
      {p.count === 0 && <p><a class="btn primary" href="/share">Share your first find</a></p>}
    </section>
  )
}


/** Asks search engines not to index the page (an unlisted or private journal). */
function NoIndex() {
  useEffect(() => {
    const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex'; document.head.appendChild(m)
    return () => { m.remove() }
  }, [])
  return null
}

/** Who can open the journal page: private (the default), unlisted or public. The database enforces it (open_journal,
 *  journal_find_ids and the row policy on journals in migrations/20261219100000_journal_visibility.sql). */
function Visibility(p: { j: Journal; onChanged: (j: Journal) => void }) {
  // the choice shows at once while it is saved; if the database refuses it, the old setting comes back with the reason
  const [want, setWant] = useState<Visibility | null>(null); const [err, setErr] = useState('')
  const busy = want !== null
  const shown = want ?? p.j.visibility
  async function pick(v: Visibility) {
    if (busy || v === p.j.visibility) return
    setWant(v); setErr('')
    const r: any = await backend.from('journals').update({ visibility: v }).eq('id', p.j.id).select(JOURNAL_COLS).maybeSingle().then((x: any) => x, (e: unknown) => ({ error: e }))
    if (r.error || !r.data) setErr('Not changed. ' + (r.error ? (isNetworkFailure(r) ? NETWORK_MSG : serverMsg(r.error, r.status)) : 'Reload the page and try again.'))
    else p.onChanged(r.data)
    setWant(null)
  }
  return (
    <section class="wrap keeper vis" aria-label="Who can open this journal">
      <h2 class="label">Who can open this journal</h2>
      <p class="hint"><I.Lock />{PRIVATE_WHY}</p>
      <div class="vis-opts" role="radiogroup" aria-label="Journal visibility">
        {(['private', 'unlisted', 'public'] as Visibility[]).map(v => (
          <label key={v} class={'vis-opt' + (shown === v ? ' on' : '')}>
            <input type="radio" name="vis" value={v} checked={shown === v} disabled={busy && shown !== v} onChange={() => pick(v)} />
            <span class="vis-name">{VISIBILITY[v].label}{v === 'private' ? ' (default)' : ''}</span>
            <span class="vis-says">{VISIBILITY[v].says}</span>
          </label>
        ))}
      </div>
      <p class="fine">Whatever you pick, the exact points go only to members, and each find's own public page still works for the people you send it to. This setting decides who sees your finds listed together.</p>
      {err && <p class="err" role="alert">{err}</p>}
    </section>
  )
}

export function JournalInvitePage(p: { token: string }) {
  const { user, ready } = useSession()
  const [err, setErr] = useState(''); const [net, setNet] = useState(''); const [tries, setTries] = useState(0)
  const valid = isUuid(p.token)
  useEffect(() => {
    if (!valid) { setErr('This is not an invite link. Check that you copied all of it.'); return }
    if (!ready || !user) return
    let live = true
    setErr(''); setNet('')
    acceptJournalInvite(backend, p.token).then(id => go('/j/' + id), (e: unknown) => {
      if (!live) return
      if (!(e instanceof ActionError)) { setErr('Could not open this invite. Reload the page to try again.'); return }
      if (e.kind === 'network' || e.kind === 'server') { setNet(e.kind === 'network' ? NETWORK_MSG : serverMsg({ code: e.code }, e.status)); return }
      const m = e.raw
      setErr(m.includes('expired') ? 'This invite has expired or was already used. Ask the keeper of the journal for a new link.'
        : m.includes('demo guest') ? 'A demo guest can open only invites to demo journals. This invite is to a real journal: sign out and sign in with your own account.'
        : m.includes('demo account') ? 'You are signed in as a shared demo account, which cannot accept invites. Sign out and use your own account.'
        : 'Could not open this invite. ' + serverMsg({ code: e.code }, e.status))
    })
    return () => { live = false }
  }, [ready, user?.id, tries])
  return (
    <section class="wrap sect" style={{ maxWidth: '40rem' }}>
      <h1 class="h2">{valid ? 'You were invited to a field journal' : 'Not an invite link'}</h1>
      {valid && <p>The person who keeps it trusts you with the exact spot of every find in it, including the ones they add later. Sign in or create an account to open it; the link then belongs to your account and cannot be used again.</p>}
      {err ? <><p class="err" role="alert">{err}</p>{user && isSandboxEmail(user.email) && <button class="btn ghost" onClick={() => { setErr(''); signOut() }}>Sign out of the demo</button>}</>
        : net ? <NetRetry msg={net} onRetry={() => setTries(t => t + 1)} />
        : ready && !user ? <>
          <DemoStart title="Open as a demo guest" button="Open as a demo guest" why="For journals made with &quot;Try sharing as a demo&quot;: no e-mail, a throwaway account, deleted after 24 hours. A real invite needs your own account below." />
          <SignIn />
        </> : <p class="fine">Opening the invite…</p>}
    </section>
  )
}
