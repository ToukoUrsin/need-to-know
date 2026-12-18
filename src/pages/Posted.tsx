// Already posted? Checks the notes on an iNaturalist account's hidden observations against the place names in each public square.
// A stranger sees one overall count of leaking notes for an account, and the public progress counts (hidden observations, squares looked up), but no breakdown by kind and no paging. The words, the rewrite and the list of posts are shown only after the account holder proves the
// account is theirs, because a list of posts that name the spot of a hidden plant is exactly what a digger wants.
import { useEffect, useRef, useState } from 'preact/hooks'
import { captionCoverage, rewrite, scanCaption, type Flag } from '../core/caption'
import type { Gazetteer } from '../core/gazetteer'
import { lookupCell } from '../check'
import { editUrl, getObservation, getUser, hiddenWithNotes, parseTarget, viewUrl, type InatUser, type Obs } from '../inat'
import { cellOf } from '../core/geo'
import { loadSpeciesNames } from '../core/speciesNames'
import { scanByCell } from '../core/accountScan'
import { backend } from '../backend'
import { useSession } from '../session'
import { SAMPLES, sampleGazetteer } from '../samples'
import { SignIn } from '../ui/SignIn'
import { NetRetry } from '../ui/NetRetry'
import { isNetworkFailure, NETWORK_MSG, serverMsg, worthRetry } from '../netError'
import N from '../numbers.json'
import * as I from '../ui/icons'

interface Row { obs: Obs; flags: Flag[]; clean: string; failed: boolean; unread: boolean }

/** The whole account check stops here, whatever the servers do: what was read by then is the answer, marked "Partly checked". */
export const ACCOUNT_CAP_MS = 20000
// a square is started only with this much time left; a square's own lookups stop at 10 s or at the cap, whichever comes first
const MIN_SQUARE_MS = 1500
type Phase = 'idle' | 'user' | 'notes' | 'places' | 'done' | 'error'

const KIND_GROUP: [RegExp, string][] = [
  [/path|footway|track|trail|road|highway|cycleway|bridleway/, 'trail or road'],
  [/stream|river|brook|water|wetland|bog|spring|lake|pond|reservoir|bay|marsh/, 'water or wetland'],
  [/reserve|protected|park|garden|camp|forest|wood|meadow|heath/, 'park, reserve or garden'],
  [/hamlet|village|town|city|locality|neighbourhood|suburb|dwelling|farm/, 'town or farm'],
]
function kindOf(f: Flag): string {
  if (f.reason === 'coordinates' || f.reason === 'grid-ref') return 'coordinates'
  if (f.reason === 'near-place') return 'town or farm'
  const k = (f.kind ?? '') + ' ' + f.text.toLowerCase()
  for (const [re, name] of KIND_GROUP) if (re.test(k)) return name
  return 'named site'
}

// A made-up account for trying the page: the notes were written for this demo and sit in the same public-garden squares as the samples.
const DEMO_NOTES: [string, string, string][] = [
  ['garden', 'Sarracenia purpurea', 'Dozens of pitchers along the Lost Pond Trail, just past Hop Brook. Best patch I have seen this year.'],
  ['garden', 'Sarracenia purpurea', 'Small clump in sphagnum at the edge of open water. Flowers already over.'],
  ['flytrap', 'Dionaea muscipula', 'Flytraps by Turtle Pond, a few steps off the Streamside Trail.'],
  ['flytrap', 'Dionaea muscipula', 'Wet sandy savanna, recently burned. Traps open and red.'],
  ['orchid', 'Cypripedium acaule', 'Lady slippers on the north side of Hoopes Reservoir, short walk from the Hobbs Trail.'],
  ['orchid', 'Cypripedium acaule', 'One plant in oak leaf litter under pines. Pink form.'],
  ['orchid', 'Cypripedium acaule', 'Second year at this spot, about twenty plants, all in flower.'],
]

const code = (login: string) => {
  const k = 'ntk:code:' + login.toLowerCase()
  let c = localStorage.getItem(k)
  if (!c) { c = 'ntk-' + Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 7); localStorage.setItem(k, c) }
  return c
}

export function Posted() {
  const { user } = useSession()
  const [q, setQ] = useState('')
  const [phase, setPhase] = useState<Phase>('idle')
  const [err, setErr] = useState('')
  const [who, setWho] = useState<InatUser | null>(null)
  const [demo, setDemo] = useState(false)
  const [hidden, setHidden] = useState(0)
  const [rows, setRows] = useState<Row[]>([])
  const [todo, setTodo] = useState(0)
  const [read, setRead] = useState(0)
  const [next, setNext] = useState<number | null>(null)
  const [cells, setCells] = useState<[number, number]>([0, 0])
  const [ms, setMs] = useState(0)
  const [verified, setVerified] = useState(false)
  const [proving, setProving] = useState(false)
  const [proofMsg, setProofMsg] = useState('')
  const [askSignIn, setAskSignIn] = useState(false)
  const [saved, setSaved] = useState(''); const [saveNet, setSaveNet] = useState('')
  const [note, setNote] = useState('')
  const [cut, setCut] = useState(0)
  const run = useRef(0)

  useEffect(() => {
    const t = new URLSearchParams(location.search).get('u')
    if (t) { setQ(t); check(t) }
  }, [])

  async function check(input: string) {
    const target = parseTarget(input)
    if (target && 'login' in target && !/^\d+$/.test(target.login)) history.replaceState(null, '', '/posted?u=' + encodeURIComponent(target.login))
    if (!target) { setErr('Write an iNaturalist username, or paste a link to a profile or an observation.'); return }
    const me = ++run.current
    setErr(''); setNote(''); setCut(0); setDemo(false); setRows([]); setVerified(false); setProofMsg(''); setSaved(''); setWho(null); setHidden(0); setRead(0); setNext(null); setCells([0, 0])
    const t0 = performance.now(), deadline = Date.now() + ACCOUNT_CAP_MS
    try {
      setPhase('user')
      let login = 'login' in target ? target.login : ''
      // an observation link stands for its observer: the whole account is checked, as with a username
      if ('obs' in target) {
        const o = await getObservation(target.obs, deadline)
        login = o.login
        if (!o.obs) setNote('That observation shows its location openly, so it has nothing hidden to give away. Checking the rest of ' + o.login + '\'s account instead.')
      }
      const u = await getUser(login, false, deadline)
      if (me !== run.current) return
      setWho(u)
      history.replaceState(null, '', '/posted?u=' + encodeURIComponent(u.login))
      if (u.description.includes(code(u.login))) setVerified(true)
      else if (user) {
        const prior = await backend.from('inat_checks').select('inat_login').eq('inat_login', u.login).maybeSingle()
        if ((prior.data as any)?.inat_login) setVerified(true)
      }
      setPhase('notes')
      let obs: Obs[]
      { const h = await hiddenWithNotes(u.id, 40, (s, total) => { setHidden(total); setRead(s) }, undefined, deadline); obs = h.obs; setHidden(h.hidden); setRead(h.read); setNext(h.next) }
      if (me !== run.current) return
      setTodo(obs.length); setPhase('places')
      // a square that takes longer than 10 s (only squares outside the stored US set ever do) counts as failed, and the page
      // says so, instead of holding the whole check
      const left = await scanAll(obs, me, (c, ms) => lookupCell(c, () => {}, undefined, ms), deadline)
      if (me !== run.current) return
      setCut(left)
      setMs(performance.now() - t0)
      setPhase('done')
    } catch (e) {
      if (me !== run.current) return
      const m = (e as Error).message
      history.replaceState(null, '', '/posted')
      setErr(m === 'not-found' ? 'iNaturalist has no account or observation by that name.' : m === 'not-hidden' ? 'That observation shows its location openly, so there is nothing hidden to give away. Try the observer\'s username.' : 'iNaturalist did not answer' + (m === 'no-answer' ? '' : ' (' + m + ')') + ', so nothing was checked. Try again in a minute.')
      setPhase('error')
    }
  }

  // the next 40 notes, older than the ones already checked; the rows add to the same tally
  async function checkMore() {
    if (!who || next == null || demo || !verified) return
    const me = run.current, t0 = performance.now(), base = read, deadline = Date.now() + ACCOUNT_CAP_MS
    setPhase('notes'); setCut(0)
    try {
      const h = await hiddenWithNotes(who.id, 40, s => setRead(base + s), next, deadline)
      if (me !== run.current) return
      setRead(base + h.read); setNext(h.next); setTodo(t => t + h.obs.length)
      setPhase('places')
      const left = await scanAll(h.obs, me, (c, ms) => lookupCell(c, () => {}, undefined, ms), deadline)
      if (me !== run.current) return
      setCut(left); setMs(performance.now() - t0); setPhase('done')
    } catch { if (me === run.current) { setErr('iNaturalist did not answer, so the older notes were not checked. Try again in a minute.'); setPhase('done') } }
  }

  /** Checks the notes square by square until the deadline; returns how many notes were left unread when it came. */
  async function scanAll(obs: Obs[], me: number, look: (c: Obs['cell'], ms: number) => Promise<Gazetteer>, deadline = Infinity): Promise<number> {
    await loadSpeciesNames().catch(() => {})   // "Oconee Bell" next to a mapped "Oconee Bell Trail" is a flag
    const byCell = new Map<string, Obs[]>()
    for (const o of obs) byCell.set(o.cell.id, [...(byCell.get(o.cell.id) ?? []), o])
    setCells([0, byCell.size])
    let done = 0
    // Two lanes at once: US squares (their names are stored with the app, so they answer in a second or two), eight at a time,
    // and the rest, which wait on the volunteer servers for up to 10 s each, six at a time from the start, so their wait
    // overlaps the stored reads instead of coming after them. Nominatim still gets one request a second (net.ts)
    const usStored = (c: Obs['cell']) => (c.centerLat > 24.3 && c.centerLat < 49.5 && c.centerLon > -125 && c.centerLon < -66.8) || (c.centerLat > 18.8 && c.centerLat < 22.4 && c.centerLon > -160.4 && c.centerLon < -154.7)
    const groups = [...byCell.values()]
    const onGroup = (list: Obs[], g: Gazetteer) => {
        if (me !== run.current) return false
        const add = list.map(o => {
          const species = [o.species, o.common].filter(Boolean) as string[]
          const flags = scanCaption({ text: o.notes, lat: o.lat, lon: o.lon, places: g.places, admin: g.admin, species })
          return { obs: o, flags, clean: rewrite(o.notes, flags, g.admin, o.cell.id, o.observedOn), failed: g.errors.length > 0, unread: !flags.length && !captionCoverage(o.notes, species).covered }
        })
        setRows(r => [...r, ...add]); setCells([++done, byCell.size])
      }
    const left = await Promise.all([
      scanByCell(groups.filter(l => usStored(l[0].cell)), look, onGroup, deadline, { minMs: MIN_SQUARE_MS, width: 8 }),
      scanByCell(groups.filter(l => !usStored(l[0].cell)), look, onGroup, deadline, { minMs: MIN_SQUARE_MS, width: 6 }),
    ])
    return left[0] + left[1]
  }

  async function tryDemo() {
    const me = ++run.current
    setErr(''); setNote(''); setQ(''); history.replaceState(null, '', '/posted'); setRows([]); setSaved(''); setProofMsg(''); setDemo(true); setVerified(true); setHidden(DEMO_NOTES.length)
    setWho({ id: 0, login: 'demo account', description: '' }); setPhase('places')
    const t0 = performance.now()
    const obs: Obs[] = DEMO_NOTES.map(([sid, sp, notes], i) => {
      const s = SAMPLES.find(x => x.id === sid)!
      // the public point is somewhere in the square, as iNaturalist shows it; the samples sit in public gardens
      const lat = s.lat + (i % 3 - 1) * 0.013, lon = s.lon + (i % 2 ? 0.017 : -0.011)
      return { id: 900000000 + i, notes, lat, lon, cell: cellOf(lat, lon), species: sp, common: s.taxon.commonName }
    })
    setTodo(obs.length)
    await scanAll(obs, me, async c => sampleGazetteer(SAMPLES.find(s => cellOf(s.lat, s.lon).id === c.id)!.id))
    setMs(performance.now() - t0); setPhase('done')
  }

  async function prove() {
    if (!who) return
    setProving(true); setProofMsg('')
    try {
      const u = await getUser(who.login, true)
      if (u.description.includes(code(u.login))) { setVerified(true); setProofMsg('') }
      else setProofMsg('The code is not in the profile yet. iNaturalist can take a minute to show an edit; try again shortly.')
    } catch { setProofMsg('iNaturalist did not answer. Try again in a minute.') }
    setProving(false)
  }

  async function save(signedIn = !!user) {
    if (!who || demo) return
    if (!signedIn) { setAskSignIn(true); return }
    const leaking = rows.filter(r => r.flags.length)
    setSaveNet(''); setSaved('')
    const r: any = await backend.from('inat_checks').upsert({ inat_login: who.login, checked_at: new Date().toISOString(), notes_checked: rows.length, notes_leaking: leaking.length, leaking_ids: leaking.map(r => r.obs.id) })
    if (r.error && worthRetry(r.error, r.status)) { setSaveNet(isNetworkFailure(r) ? NETWORK_MSG : serverMsg(r.error, r.status)); return }
    setSaved(r.error ? 'Not saved. ' + serverMsg(r.error, r.status) : 'Saved to your account. Only you can read it.')
  }

  const leaking = rows.filter(r => r.flags.length)
  const kinds = Object.entries(leaking.flatMap(r => [...new Set(r.flags.map(kindOf))]).reduce((m: Record<string, number>, k) => (m[k] = (m[k] ?? 0) + 1, m), {})).sort((a, b) => b[1] - a[1])
  const w = (N as any).wild
  const busy = phase === 'user' || phase === 'notes' || phase === 'places'
  const failedCells = rows.some(r => r.failed)
  const unreadRows = rows.filter(r => r.unread && !r.failed).length
  const partlyAny = failedCells || cut > 0 || unreadRows > 0
  const readInTime = phase === 'done' && cut > 0 ? <>read <span class="num">{rows.length}</span> {rows.length === 1 ? 'note' : 'notes'} in the time. </> : null
  const failedSquares = new Set(rows.filter(r => r.failed).map(r => r.obs.cell.id)).size
  // the account holder (or the made-up demo account) sees the details; anyone else gets one overall count
  const full = verified || demo

  return (
    <>
      <section class="wrap lede">
        <h1>Already posted? <span class="quiet">Your old notes may still say where the plant is.</span></h1>
        <p>iNaturalist hides the exact spot of plants that poachers want, but the notes are published as written.{w ? <> In a random sample of {w.checked} notes on hidden plants in the United States, <b>{w.leaks} ({w.leakPct}%)</b> named a trail, a pond, a preserve or a town inside the hidden square, by the count of an AI rater (Claude; <a href="/evidence#wild">how it was checked</a>).</> : null} Check your own.</p>
      </section>

      <section class="wrap bench posted" aria-label="Check an iNaturalist account">
        <div class="stage">
          <form class="field" onSubmit={e => { e.preventDefault(); check(q) }}>
            <label class="label" for="who">iNaturalist username, profile link or observation link</label>
            <div class="coord" style={{ gridTemplateColumns: '1fr auto' }}>
              <input id="who" autocomplete="off" spellcheck={false} placeholder="your-username" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
              <button class="btn primary" disabled={busy}>{busy ? 'Checking…' : 'Check my observations'}</button>
            </div>
            <span class="hint">Reads only public data. Nothing is posted to iNaturalist. Or <a href="#" onClick={e => { e.preventDefault(); tryDemo() }}>try a demo account</a>.</span>
          </form>
          {err && <p class="err" role="alert">{err}</p>}
          {note && !err && <p class="hint" role="status">{note}</p>}

          {who && (
            <div class="status" aria-live="polite" style={{ marginTop: '1.2rem' }}>
              <span class="row"><span class={'dot ' + (phase === 'user' ? 'run' : 'ok')} />{demo ? 'Demo account (made up for this page)' : <>Account <b>{who.login}</b></>}</span>
              {phase !== 'user' && !(phase === 'error' && !hidden && !rows.length) && <span class="row"><span class={'dot ' + (phase === 'notes' ? 'run' : 'ok')} />Observations with a hidden location{phase === 'notes' && !hidden ? <span class="quiet">: counting…</span> : <span class="num">&nbsp;{hidden.toLocaleString('en-US')}</span>}</span>}
              {/* its own row: inside the row above, the sentence's full stop was a flex item of its own and wrapped onto a line alone */}
              {phase !== 'user' && phase !== 'notes' && !(phase === 'error' && !hidden && !rows.length) && <span class="row"><span class="dot ok" /><span>{!demo && read > 0 && read < hidden
                ? <><span class="num">{todo}</span> of the newest <span class="num">{read.toLocaleString('en-US')}</span> have notes</>
                : <><span class="num">{todo}</span> of them have notes</>}</span></span>}
              {cells[1] > 0 && <span class="row"><span class={'dot ' + (cells[0] < cells[1] ? (phase === 'done' ? 'warn' : 'run') : failedSquares ? 'warn' : 'ok')} />Place names looked up for each public square<span class="num">&nbsp;{cells[0]}/{cells[1]}</span>{failedSquares ? <>; a source failed for<span class="num">&nbsp;{failedSquares}</span></> : null}{phase === 'done' && cells[0] < cells[1] ? <span class="quiet">; {cells[1] - cells[0]} not reached in the {ACCOUNT_CAP_MS / 1000} s</span> : null}</span>}
            </div>
          )}

          {(rows.length > 0 || (phase === 'done' && cut > 0)) && (
            <div class="tally" aria-live="polite">
              {full ? <p class="big">{phase === 'done' && partlyAny ? <b class="warn-word">Partly checked: </b> : null}{readInTime}<span class="num">{leaking.length}</span> of <span class="num">{rows.length}</span>{phase !== 'done' && todo > rows.length ? <span class="quiet"> (of {todo})</span> : null} notes name a place smaller than the square the public map shows{phase === 'done' && failedCells ? <>, but place names could not be looked up for <span class="num">{failedSquares}</span> {failedSquares === 1 ? 'square' : 'squares'}, so notes there are unchecked, not safe.</> : '.'}</p>
                : <p class="big">{phase === 'done' && partlyAny ? <b class="warn-word">Partly checked: </b> : null}{readInTime}{phase === 'done' ? <><span class="num">{leaking.length}</span> {leaking.length === 1 ? 'note names' : 'notes name'} a place smaller than the public square.</> : 'Checking…'}</p>}
              {kinds.length > 0 && (verified || demo) && <ul class="kinds">{kinds.map(([k, n]) => <li key={k}><span class="num">{n}</span> {k}</li>)}</ul>}
              {!full && phase === 'done' && <p class="fine">That is the one number shown to anyone. Which posts, which words and how to fix them are shown only to the account holder, after the profile code below.</p>}
              <p class="fine">{phase === 'done' ? <>Checked in {(ms / 1000).toFixed(1)} s. </> : 'Still checking. '} {failedCells ? 'A place lookup failed or did not answer within 10 s for some squares, so those notes count as unchecked. ' : ''}{phase === 'done' && cut ? `The check stops at ${ACCOUNT_CAP_MS / 1000} s; ${cut} ${cut === 1 ? 'note was' : 'notes were'} not read in that time, so ${cut === 1 ? 'it counts' : 'they count'} as unchecked. ` : ''}{unreadRows ? `${unreadRows} ${unreadRows === 1 ? 'note is' : 'notes are'} not in English: the word rules are for English, so only names from the map were checked in ${unreadRows === 1 ? 'it' : 'them'}. ` : ''}The check flags names it finds on OpenStreetMap and Wikipedia inside each square, and place-like patterns; it misses names that are not on the map, and some flags are names a person would let pass. <a href="/evidence#wild">How well it does</a>.</p>
              {phase === 'done' && !demo && verified && next != null && <div class="row-btns"><button class="btn ghost" onClick={checkMore}>Check the next 40 notes</button><span class="hint">{(hidden - read).toLocaleString('en-US')} older hidden observations not read yet</span></div>}
            </div>
          )}
        </div>

        <section class="rail" aria-label="Prove the account is yours">
          {phase === 'done' && !verified && who && leaking.length > 0 && (
            <div class="verdict hot">
              <b>Is {who.login} you?</b>
              Which posts give the spot away, and the words to change, are shown only to the account holder. Add this code anywhere in your iNaturalist profile, then press the button. You can delete it afterwards.
              <p class="proof" style={{ fontSize: '0.95rem' }}>{code(who.login)}</p>
              <div class="row-btns">
                <a class="btn ghost" href="https://www.inaturalist.org/users/edit" target="_blank" rel="noopener">Open my profile settings</a>
                <button class="btn primary" disabled={proving} onClick={prove}>{proving ? 'Checking…' : 'I added it'}</button>
              </div>
              {proofMsg && <p class="err">{proofMsg}</p>}
              <p class="fine">This page is open source, so a determined coder could skip this step and read public notes anyway. It stops a casual look, not a careful attacker.</p>
            </div>
          )}
          {phase === 'done' && verified && leaking.length > 0 && (
            <div class="verdict">
              <b>{demo ? 'Demo account: words shown' : 'Verified: words shown'}</b>
              Open each post below on iNaturalist and replace its notes with the rewritten text. The flagged words stay readable on old copies and in search engines for a while, so the sooner the better.
              {!demo && <div class="row-btns" style={{ marginTop: '0.6rem' }}><button class="btn ghost" onClick={() => save()}><I.Lock />Keep this list in my account</button></div>}
              {saved && <p class="fine">{saved}</p>}
              {saveNet && <NetRetry msg={saveNet} onRetry={() => save(true)} />}
              {askSignIn && !user && <div style={{ marginTop: '0.8rem' }}><SignIn why="The list of posts to fix is saved where only you can read it." onDone={() => { setAskSignIn(false); save(true) }} /></div>}
            </div>
          )}
          {phase === 'done' && rows.length === 0 && !cut && <p class="fine" role="status">{hidden ? 'None of the hidden observations on this account carry notes, so there is nothing a note could give away.' : 'This account has no observations with a hidden location, so there is nothing to check.'}</p>}
          {phase === 'done' && leaking.length === 0 && (rows.length > 0 || cut > 0) && (partlyAny
            ? <div class="verdict hot"><b>Not fully checked</b>{cut ? 'Not every note was read in the time, ' : unreadRows && !failedCells ? 'Some notes are not in English, ' : 'A place lookup failed for some squares, '}so names there may be missed. Check again in a few minutes; answers that did arrive are kept.</div>
            : <div class="verdict"><b>Nothing found</b>None of these notes names a place smaller than the public square.</div>)}
          {phase === 'done' && (failedCells || cut > 0) && <button type="button" class="btn ghost" onClick={() => check(q)}>Check again</button>}
          <div class="fine">The notes and the public point come from iNaturalist's public API. The place lookups carry only the 0.2° square, the same one the public map already shows.</div>
        </section>
      </section>

      {phase === 'done' && verified && leaking.length > 0 && (
        <section class="wrap fixes" aria-label="Posts to fix">
          {leaking.map(r => <Fix key={r.obs.id} r={r} demo={demo} />)}
        </section>
      )}
    </>
  )
}

function Fix({ r, demo }: { r: Row; demo: boolean }) {
  const [copied, setCopied] = useState(false)
  const parts: preact.ComponentChildren[] = []
  let at = 0
  r.flags.forEach((f, i) => { if (f.start < at) return; parts.push(r.obs.notes.slice(at, f.start)); parts.push(<mark key={i} class={'tape ' + f.severity}>{r.obs.notes.slice(f.start, f.end)}</mark>); at = f.end })
  parts.push(r.obs.notes.slice(at))
  return (
    <article class="fix">
      <header><span class="sp"><i>{r.obs.species}</i>{r.obs.common ? ' · ' + r.obs.common : ''}</span><span class="num">{r.obs.observedOn ?? ''}</span></header>
      <p class="was">{parts}</p>
      <p class="clean">{r.clean}</p>
      <div class="row-btns">
        <button class="btn plain" onClick={() => { navigator.clipboard?.writeText(r.clean); setCopied(true); setTimeout(() => setCopied(false), 1500) }}>{copied && <I.Check />}{copied ? 'Copied' : 'Copy the rewrite'}</button>
        {!demo && <a class="btn ghost" href={editUrl(r.obs.id)} target="_blank" rel="noopener">Edit on iNaturalist</a>}
        {!demo && <a class="fine" href={viewUrl(r.obs.id)} target="_blank" rel="noopener">#{r.obs.id}</a>}
      </div>
    </article>
  )
}
