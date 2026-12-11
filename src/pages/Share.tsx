// Share a find, one thing per step: the photo, the caption, who sees what, and the links.
// The flow's state lives in this module, so Back and Forward between steps keep it. A reload keeps the draft too: the photo's
// bytes in IndexedDB, everything else in sessionStorage (this tab only), and the step in the URL is restored with them.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { captionCoverage, rewrite, scanCaption, type Flag } from '../core/caption'
import { cellOf, type Cell } from '../core/geo'
import type { Gazetteer } from '../core/gazetteer'
import { checkSensitivity, type Taxon, type Verdict } from '../core/sensitivity'
import { CHECK_LIMIT_MS, download, lookupCell, parseCoords, readPhoto, shareCopy, type Photo, type Step, type StepState } from '../check'
import { lookupFetch } from '../net'
import { backend } from '../backend'
import { useSession } from '../session'
import { go } from '../router'
import { SAMPLES } from '../samples'
import { DEMO } from '../demo'
import { Editor } from '../ui/Editor'
import { Tags } from '../ui/Tags'
import { SignIn } from '../ui/SignIn'
import { TileMap } from '../ui/TileMap'
import { Species, SensitivityNote } from '../ui/Species'
import { downloadCard } from '../shareCard'
import * as I from '../ui/icons'

type StepId = 'photo' | 'caption' | 'people' | 'share'
const STEPS: { id: StepId; name: string }[] = [{ id: 'photo', name: 'Photo' }, { id: 'caption', name: 'Caption' }, { id: 'people', name: 'Who sees what' }, { id: 'share', name: 'Share' }]
const SOURCE: Record<Step, string> = { areas: 'County and state names', osm: 'OpenStreetMap places in the square', wikipedia: 'Wikipedia places in the square' }

// ---------- the flow's state ----------
interface Flow {
  photo: Photo | null; sample: boolean; caption: string; original: string | null; point: { lat: number; lon: number } | null; taxon: Taxon | null
  gaz: Gazetteer | null; steps: Partial<Record<Step, [StepState, number?]>>; verdict: Verdict | null; run: number
  created: { id: string; token: string | null } | null
}
const blank = (): Flow => ({ photo: null, sample: false, caption: '', original: null, point: null, taxon: null, gaz: null, steps: {}, verdict: null, run: 0, created: null })
let flow: Flow = blank()
const subs = new Set<() => void>()
function set(patch: Partial<Flow>) { flow = { ...flow, ...patch }; saveDraft(); subs.forEach(f => f()) }

// ---------- the draft, kept across a reload ----------
const DRAFT = 'ntk:draft'
function saveDraft() {
  try {
    if (!flow.photo) { sessionStorage.removeItem(DRAFT); return }
    const { sample, caption, original, point, taxon, verdict, created } = flow
    sessionStorage.setItem(DRAFT, JSON.stringify({ v: 1, sample, caption, original, point, taxon, verdict, created }))
  } catch {}
}
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open('ntk', 1); r.onupgradeneeded = () => r.result.createObjectStore('draft'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
}
async function idbDo<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  const db = await idb()
  try {
    return await new Promise<T | undefined>((res, rej) => {
      const tx = db.transaction('draft', mode); const r = op(tx.objectStore('draft'))
      tx.oncomplete = () => res(r ? r.result as T : undefined); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error)
    })
  } finally { db.close() }
}
/** The photo's own bytes (as dropped, before cleaning), so a reload can read it again; undefined clears it. */
const keepPhotoBytes = (p?: { bytes: Uint8Array; name: string; type: string }) =>
  idbDo('readwrite', s => p ? s.put(p, 'photo') : s.delete('photo')).catch(() => {})
export function clearDraft() { flow = blank(); try { sessionStorage.removeItem(DRAFT) } catch {}; void keepPhotoBytes(); subs.forEach(s => s()) }

let restoring: Promise<void> | null = null
/** After a reload: the draft of this tab, if there is one, read back (the photo is read and cleaned again from its bytes). */
export function restoreDraft(): Promise<void> {
  if (flow.photo) return Promise.resolve()
  return restoring ??= (async () => {
    let d: any = null
    try { d = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null') } catch {}
    if (!d || d.v !== 1) return
    const rec = await idbDo<{ bytes: Uint8Array; name: string; type: string }>('readonly', s => s.get('photo')).catch(() => undefined)
    if (!rec?.bytes || flow.photo) return
    let ph: Photo
    try { ph = await readPhoto(new File([rec.bytes as BlobPart], rec.name, { type: rec.type })) } catch { return }
    flow = { ...blank(), run: flow.run + 1, photo: ph, sample: !!d.sample, caption: d.caption ?? '', original: d.original ?? null, taxon: d.taxon ?? null, created: d.created ?? null }
    subs.forEach(s => s())
    if (d.point) { void locate(d.point.lat, d.point.lon); void checkTaxon() }
  })().finally(() => { restoring = null })
}
function useFlow(): Flow {
  const [, tick] = useState(0)
  useEffect(() => { const f = () => tick(x => x + 1); subs.add(f); return () => { subs.delete(f) } }, [])
  return flow
}

/** Look up the square's place names. Each lookup carries a run number: an answer for a square the user has since left is dropped,
 *  so the rewrite never uses the region of an earlier square. */
async function locate(lat: number, lon: number) {
  const run = flow.run + 1
  set({ point: { lat, lon }, gaz: null, steps: {}, run, verdict: null })
  const live = () => flow.run === run
  const g = await lookupCell(cellOf(lat, lon), (s, st, n) => { if (live()) set({ steps: { ...flow.steps, [s]: [st, n] } }) }, part => { if (live()) set({ gaz: part }) })
  if (live()) set({ gaz: g })
}

async function checkTaxon() {
  const { taxon, point, run } = flow
  if (!taxon || !point) return
  const v = await checkSensitivity(taxon, cellOf(point.lat, point.lon), lookupFetch)
  if (flow.run === run && flow.taxon?.id === taxon.id) set({ verdict: v })
}

/** Start from a file. Only a JPEG is read; its GPS position is removed in the browser and the picture data is left as it was. */
export async function startWithFile(f: File, sample = false): Promise<string> {
  const magic = new Uint8Array(await f.slice(0, 3).arrayBuffer())
  if (magic[0] !== 0xff || magic[1] !== 0xd8 || magic[2] !== 0xff) return `${f.name} is not a JPEG photo, so nothing was read. Save it as a JPEG and try again.`
  let ph: Photo
  try { ph = await readPhoto(f) } catch { return 'This file could not be read as a photo.' }
  const caption = ph.description && !/^(OLYMPUS|SONY|NIKON|CANON|DIGITAL CAMERA)/i.test(ph.description) ? ph.description : ''
  flow = { ...blank(), run: flow.run + 1, photo: ph, sample, caption, taxon: sample ? SAMPLES[0].taxon : null }
  saveDraft(); void keepPhotoBytes({ bytes: ph.bytes, name: ph.name, type: ph.type })
  subs.forEach(s => s())
  if (ph.gps) { void locate(ph.gps.lat, ph.gps.lon); void checkTaxon() }
  return ''
}
export async function startWithSample(): Promise<string> {
  const b = await fetch('/samples/pitcher-gps.jpg').then(r => r.blob())
  return startWithFile(new File([b], 'pitcher-gps.jpg', { type: 'image/jpeg' }), true)
}

// ---------- derived values ----------
function useCheck(f: Flow) {
  const flags: Flag[] = useMemo(() => !f.gaz || !f.point ? [] : scanCaption({ text: f.caption, lat: f.point.lat, lon: f.point.lon, places: f.gaz.places, admin: f.gaz.admin,
    species: [f.taxon?.name, f.taxon?.commonName].filter(Boolean) as string[] }), [f.caption, f.gaz, f.point, f.taxon])
  const clean = useMemo(() => f.gaz ? rewrite(f.caption, flags, f.gaz.admin, f.point ? cellOf(f.point.lat, f.point.lon).id : undefined, f.photo?.takenAt) : f.caption, [f.caption, flags, f.gaz, f.point, f.photo])
  const busy = !!f.point && (!f.gaz || Object.values(f.steps).some(s => s?.[0] === 'run'))
  const empty = !f.caption.trim()
  const lookupLate = Object.values(f.steps).some(s => s?.[0] === 'fail' || s?.[0] === 'late')
  // a caption the word rules cannot read (another script, another language): only the map's names were checked in it
  const coverage = useMemo(() => captionCoverage(f.caption, [f.taxon?.name, f.taxon?.commonName].filter(Boolean) as string[]), [f.caption, f.taxon])
  const unread = !empty && !coverage.covered
  // an empty caption has nothing to check, whatever the lookups did
  const partly = !empty && (lookupLate || unread)
  // an unfinished check never publishes words: the caption then lives only with the exact point. That includes a check still
  // running (after a reload the draft comes back before its place names do)
  const publicCaption = partly || busy ? '' : flags.length ? clean : f.caption.trim()
  return { flags, clean, busy, partly, lookupLate, unread, publicCaption }
}

export function Share() {
  const f = useFlow()
  const asked = new URLSearchParams(location.search).get('step') as StepId
  const step: StepId = STEPS.some(s => s.id === asked) ? asked : 'photo'
  // after a reload the draft is read back first (photo bytes from IndexedDB, the rest from sessionStorage)
  const [restored, setRestored] = useState(!!f.photo)
  useEffect(() => { if (!restored) void restoreDraft().finally(() => setRestored(true)) }, [])
  const ready = { photo: !!f.photo && !!f.point && !!f.taxon, caption: true, people: true, share: true }
  // a later step needs a photo with its place and species; without them the flow is at the photo step, and the URL says so
  const at: StepId = !restored ? step : step !== 'photo' && !ready.photo ? 'photo' : step
  useEffect(() => { if (restored && at !== step) history.replaceState(null, '', at === 'photo' ? '/share' : '/share?step=' + at) }, [restored, at, step])
  const idx = STEPS.findIndex(s => s.id === at)
  useEffect(() => { window.scrollTo(0, 0) }, [at])
  if (!restored) return <section class="wrap flow" aria-label="Share a find"><p class="hint" role="status">Reading your draft back…</p></section>
  return (
    <section class="wrap flow" aria-label="Share a find">
      <ol class="steps" aria-label="Steps">
        {STEPS.map((s, i) => <li key={s.id} aria-current={i === idx ? 'step' : undefined} class={i < idx ? 'done' : ''}>
          {i < idx ? <a href={'/share?step=' + s.id}><span class="n">{i + 1}</span>{s.name}</a> : <span><span class="n">{i + 1}</span>{s.name}</span>}</li>)}
      </ol>
      {at === 'photo' && <PhotoStep f={f} next={ready.photo ? () => go('/share?step=caption') : null} />}
      {at === 'caption' && <CaptionStep f={f} />}
      {at === 'people' && <PeopleStep f={f} />}
      {at === 'share' && <ShareStep f={f} />}
    </section>
  )
}

function Nav(p: { back?: StepId; next?: (() => void) | null; label?: string; why?: string }) {
  return (
    <div class="flow-nav">
      {p.back ? <a class="btn ghost" href={'/share?step=' + p.back} onClick={e => { e.preventDefault(); history.back() }}>Back</a> : <span />}
      {p.next !== undefined && <div class="next">{p.why && !p.next && <span class="why" role="status">{p.why}</span>}<button class="btn primary" disabled={!p.next} onClick={() => p.next?.()}>{p.label ?? 'Next'}</button></div>}
    </div>
  )
}

// ---------- 1. photo ----------
function PhotoStep(p: { f: Flow; next: (() => void) | null }) {
  const { f } = p
  const [err, setErr] = useState(''); const [coord, setCoord] = useState(''); const [coordErr, setCoordErr] = useState(''); const [loading, setLoading] = useState(false)
  const ph = f.photo
  async function take(file?: File, sample = false) {
    if (!file && !sample) return
    setErr(''); setLoading(true)
    const e = sample ? await startWithSample() : await startWithFile(file!)
    setLoading(false); setErr(e)
  }
  function setPlace(e: Event) {
    e.preventDefault()
    const c = parseCoords(coord)
    if (!c) { setCoordErr(/^\s*-?\d+(?:\.\d+)?\s*[,; ]\s*-?\d+(?:\.\d+)?\s*$/.test(coord) ? 'That point is off the map: latitude runs from -90 to 90 and longitude from -180 to 180.' : 'Write it as latitude, longitude, for example 35.8993, -79.0336 or 35°53′58″N 79°02′01″W.'); return }
    setCoordErr(''); void locate(c.lat, c.lon); void checkTaxon()
  }
  return (
    <div class="flow-body">
      <h1 class="flow-h">{ph ? 'The photo is clean' : 'Start with a photo'}</h1>
      {!ph && (
        <>
          <label class="drop big" onDragOver={e => { e.preventDefault(); (e.currentTarget as HTMLElement).classList.add('over') }}
            onDragLeave={e => (e.currentTarget as HTMLElement).classList.remove('over')}
            onDrop={e => { e.preventDefault(); (e.currentTarget as HTMLElement).classList.remove('over'); take(e.dataTransfer?.files?.[0]) }}>
            <input type="file" accept="image/jpeg" onChange={e => take((e.target as HTMLInputElement).files?.[0])} aria-label="Choose a photo" />
            <I.Photo />
            <strong>{loading ? 'Reading the photo…' : 'Drop a JPEG here'}</strong>
            <span>The GPS position is removed here, in your browser. The picture itself is not touched.</span>
            <span class="btn plain" aria-hidden="true">Choose a photo</span>
          </label>
          <div class="or"><button class="btn ghost" disabled={loading} onClick={() => take(undefined, true)}>Use the sample photo</button>
            <span class="hint">Purple pitcher plants, CC0 from Wikimedia Commons, with a GPS position set to a public botanical garden.</span></div>
        </>
      )}
      {err && <p class="err" role="alert">{err}</p>}
      {ph && (
        <div class="photo-done">
          <img class="shot" src={ph.url} alt="Your photo" />
          <div class="photo-side">
            <ul class="checks">
              <li>{ph.gps ? <I.Check /> : <I.Cross />}<span>{ph.gps ? <>GPS position removed <span class="num">({ph.gps.lat.toFixed(4)}, {ph.gps.lon.toFixed(4)})</span></> : 'No GPS position in this file'}</span></li>
              {ph.removed.length > 0 && <li><I.Check /><span>Also removed: {ph.removed.join(', ')}</span></li>}
              {ph.clean && <li>{ph.identical ? <I.Check /> : <I.Cross />}<span>{ph.identical ? 'Picture data byte-identical: nothing re-compressed' : 'The picture data changed; please report this file'}</span></li>}
              {(ph.artist || ph.copyright) && <li><I.Check /><span>Credit kept: {[ph.artist, ph.copyright].filter(Boolean).join(' · ')}</span></li>}
            </ul>
            {ph.clean && <button class="btn ghost" onClick={() => download(ph.clean!, ph.name.replace(/(\.[a-z]+)?$/i, '-clean.jpg'))}><I.Down />Download the clean photo</button>}
            {!ph.gps && (
              <form class="field" onSubmit={setPlace}>
                <label class="label" for="where">Where was it taken?</label>
                <div class="coord" style={{ gridTemplateColumns: '1fr auto' }}>
                  <input id="where" inputMode="decimal" placeholder="35.8993, -79.0336" value={coord} onInput={e => setCoord((e.target as HTMLInputElement).value)} />
                  <button class="btn ghost">Set</button>
                </div>
                <span class="hint">Stays in your browser. Lookups use only the 0.2° square around it.</span>
                {coordErr && <p class="err" role="alert">{coordErr}</p>}
                {f.point && !coordErr && <span class="hint">Set: <span class="num">{f.point.lat}, {f.point.lon}</span></span>}
              </form>
            )}
            <Species taxon={f.taxon} onPick={t => { set({ taxon: t, verdict: null }); void checkTaxon() }} />
            {f.taxon && f.point && <SensitivityNote verdict={f.verdict} taxon={f.taxon} />}
            <label class="link-btn"><input type="file" accept="image/jpeg" class="vh" onChange={e => take((e.target as HTMLInputElement).files?.[0])} />Use a different photo</label>
          </div>
        </div>
      )}
      <Nav next={p.next} label="Next: the caption" why={ph ? (!f.point ? 'First add where it was taken (above): the check needs its square.' : !f.taxon ? 'First pick the species (above): the app asks iNaturalist whether it hides this species here.' : '') : 'Add a photo, or use the sample.'} />
    </div>
  )
}

// ---------- 2. caption ----------
function Status(p: { f: Flow }) {
  const s = p.f.steps
  if (!Object.keys(s).length) return null
  return (
    <div class="status" aria-live="polite">
      {(Object.keys(SOURCE) as Step[]).map(k => s[k] && (
        <span class="row" key={k}><span class={'dot ' + ({ run: 'run', ok: 'ok', saved: 'ok', seeded: 'ok', fail: 'bad', late: 'bad', wait: '' } as any)[s[k]![0]]} />
          {SOURCE[k]}{s[k]![0] === 'ok' ? <span class="num">&nbsp;{s[k]![1]}</span>
            : s[k]![0] === 'seeded' ? <>: <span class="num">{s[k]![1]}</span> stored with the app</>
            : s[k]![0] === 'saved' ? <>: <span class="num">{s[k]![1]}</span> saved from earlier checks (the live lookup was slow)</>
            : s[k]![0] === 'late' ? <>: no answer within {CHECK_LIMIT_MS / 1000} s</>
            : s[k]![0] === 'fail' ? ': failed' : '…'}</span>
      ))}
    </div>
  )
}

function CaptionStep(p: { f: Flow }) {
  const { f } = p
  const { flags, clean, busy, partly, lookupLate, unread } = useCheck(f)
  const [picked, setPicked] = useState<number | null>(null)
  const wrapKey = useRef(1)
  useEffect(() => { if (picked !== null && picked >= flags.length) setPicked(null) }, [flags.length])
  return (
    <div class="flow-body">
      <h1 class="flow-h">{busy ? 'Reading the caption…' : !f.caption.trim() ? 'Add a caption' : partly ? 'Partly checked' : flags.length ? (flags.length === 1 ? 'One word gives the spot away' : flags.length + ' words give the spot away') : f.caption.trim() ? 'Nothing in it names the spot' : 'Add a caption'}</h1>
      <div class="cap-grid">
        <div>
          <div class="stage-head"><span class="label">Your caption</span><span class="meta">{f.sample ? 'from the sample photo' : f.photo?.description ? 'from the photo' : ''}</span></div>
          <Editor value={f.caption} onInput={v => set({ caption: v, original: null })} flags={flags} picked={picked} wrapKey={wrapKey.current} label="Caption" />
          {!f.caption.trim() && <p class="hint">Write the caption you would post. Or leave it empty and share the photo without one.</p>}
          {flags.length > 0 && <Tags flags={flags} picked={picked} onPick={setPicked} />}
        </div>
        <aside class="rewrite">
          <div class="stage-head"><span class="label">{partly ? 'Not fully checked' : 'Post this instead'}</span></div>
          {partly && lookupLate
            ? <p class="clean warn">A place lookup did not answer in time, so this caption may still name the spot.{unread ? ' The word rules are also for English only, and this caption is mostly in another language or script.' : ''} If you share now, the public page shows no caption; the caption stays with the exact point, for your people.</p>
            : partly && unread
            ? <p class="clean warn">Partly checked: the word rules are for English; names from the map were checked{flags.length ? ' (the marked ones)' : ', and none is in it'}. Other words may still name the spot, so if you share now, the public page shows no caption; the caption stays with the exact point, for your people.</p>
            : <p class="clean">{busy ? '…' : flags.length ? clean : f.caption.trim() || 'No caption.'}</p>}
          {!partly && !busy && flags.length > 0 && <button class="btn plain" onClick={() => { set({ original: f.original ?? f.caption, caption: clean }); wrapKey.current++ }}><I.Check />Use this caption</button>}
          {f.original && <p class="hint">Your original caption is kept for your people. <a href="#" onClick={e => { e.preventDefault(); set({ caption: f.original!, original: null }) }}>Undo</a></p>}
          <Status f={f} />
          {lookupLate && !busy && f.point && <button class="btn ghost" onClick={() => locate(f.point!.lat, f.point!.lon)}>Check again</button>}
        </aside>
      </div>
      <Nav back="photo" next={busy ? null : () => go('/share?step=people')} label="Next: who sees what" why={busy ? 'Waiting for the place names.' : ''} />
    </div>
  )
}

// ---------- 3. who sees what ----------
function PeopleStep(p: { f: Flow }) {
  const { f } = p
  const { publicCaption, flags, busy } = useCheck(f)
  const cell = f.point ? cellOf(f.point.lat, f.point.lon) : null
  const original = f.original ?? f.caption
  if (!cell || !f.photo || !f.taxon) return null
  return (
    <div class="flow-body">
      <h1 class="flow-h">Who sees what</h1>
      <div class="audiences">
        <article class="aud">
          <h2 class="aud-h">Everyone sees</h2>
          <img class="shot" src={f.photo.url} alt="" />
          <p class="aud-sp"><b>{f.taxon.commonName ?? f.taxon.name}</b> <i>{f.taxon.name}</i></p>
          <p class="aud-cap">{publicCaption || <span class="quiet">{busy && f.caption.trim() ? 'Checking the caption…' : 'No caption.'}</span>}</p>
          <TileMap cell={cell} />
          <p class="hint">Only this 0.2° square, about {cellKm(cell)}.</p>
        </article>
        <article class="aud private">
          <h2 class="aud-h"><I.Lock />Your people see</h2>
          <TileMap cell={cell} point={f.point} aspect={4 / 3} />
          <p class="stamp num">{f.point!.lat.toFixed(5)}, {f.point!.lon.toFixed(5)}</p>
          <p class="aud-cap">{original.trim() || <span class="quiet">No caption.</span>}</p>
          <p class="hint">Only you and the people you invite, each with a one-time link.</p>
        </article>
      </div>
      {flags.length > 0 && publicCaption && original !== publicCaption && <p class="hint">The public caption is the rewrite from the last step.</p>}
      <Nav back="caption" next={busy ? null : () => go('/share?step=share')} label="Next: share" why={busy ? 'Waiting for the place names.' : ''} />
    </div>
  )
}

export function cellKm(c: Cell): string {
  const ns = 0.2 * 111.2, ew = 0.2 * 111.32 * Math.cos(c.centerLat * Math.PI / 180)
  return Math.round(ns) + ' × ' + Math.round(ew) + ' km'
}

// ---------- 4. share ----------
function ShareStep(p: { f: Flow }) {
  const { f } = p
  const { user, ready } = useSession()
  const { publicCaption, partly, busy } = useCheck(f)
  const [err, setErr] = useState(''); const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)
  const isDemo = !!user?.email && [DEMO.stranger.email, DEMO.friend.email].includes(user.email.toLowerCase())
  async function create() {
    // one find per press, however often it is pressed
    if (inFlight.current || busy || flow.created || !f.photo || !f.point || !f.taxon) return
    inFlight.current = true; setSaving(true); setErr('')
    let id = ''
    try {
      const c = cellOf(f.point.lat, f.point.lon)
      const img = await shareCopy(f.photo.url)
      const credit = [f.photo.artist, f.photo.copyright].filter(Boolean).join(' · ')
      // the id is made here, so the insert needs no read-back (owner_id is not readable through the API)
      id = crypto.randomUUID()
      const r = await backend.from('finds').insert({
        id, taxon_id: f.taxon.id, species: f.taxon.name, common_name: f.taxon.commonName ?? null, cell_id: c.id,
        cell_south: c.south, cell_west: c.west, cell_north: c.north, cell_east: c.east,
        caption: publicCaption, credit, image_mime: img.mime, image_b64: img.b64,
        sensitive: f.verdict ? f.verdict.sensitive : true, sensitivity_basis: f.verdict?.basis ?? 'lookup-failed',
      })
      if (r.error) throw new Error(r.error.message)
      const s = await backend.from('find_secrets').insert({ find_id: id, lat: f.point.lat, lon: f.point.lon, original_caption: f.original ?? f.caption, taken_at: f.photo.takenAt ?? null })
      if (s.error) { await backend.from('finds').delete().eq('id', id); throw new Error(s.error.message) }
      const inv = await backend.from('find_invites').insert({ find_id: id, label: 'first link' }).select('token').single()
      set({ created: { id, token: inv.error ? null : (inv.data as any).token } })
    } catch (e) {
      const m = (e as Error).message
      setErr(m.includes('demo_account_read_only') ? 'This is a shared demo account: it can look, not save. Sign out and create your own account to share a find.'
        : m.includes('text_has_no_coordinates') ? 'Not saved: the public caption or credit still has coordinates in it, and the database refuses those.'
        : m.includes('image_has_no_metadata') ? 'Not saved: the public photo still carried a metadata block, and the database refuses those. Try again.'
        : m.includes('too_many_rows') ? 'Not saved: this account has shared 30 finds today, the daily limit.'
        : 'Could not save: ' + m)
    } finally { inFlight.current = false; setSaving(false) }
  }
  if (!f.point || !f.taxon || !f.photo) return null
  const cell = cellOf(f.point.lat, f.point.lon)
  const created = f.created
  const pub = created ? location.origin + '/p/' + created.id : ''
  const inv = created?.token ? location.origin + '/i/' + created.token : ''
  return (
    <div class="flow-body narrow">
      <h1 class="flow-h">{created ? 'Shared' : 'Share it'}</h1>
      {!created && ready && !user && <SignIn why="Your account keeps the exact point. Only you and the people you invite can read it." />}
      {!created && user && (
        <div class="share-go">
          <p>{partly ? 'The public page shows the photo, the species and the square, with no caption (the check did not finish).' : 'The public page shows the photo, the species, the clean caption and the square.'} The point and your original caption stay in a separate record only you and invited people can read.</p>
          {isDemo && <p class="err">You are signed in as a shared demo account. It can look, not save: sign out and create your own account.</p>}
          <button class="btn primary" disabled={saving || isDemo || busy} onClick={create}><I.Lock />{saving ? 'Creating the find…' : busy ? 'Checking the caption…' : 'Create the find'}</button>
          {err && <p class="err" role="alert">{err}</p>}
        </div>
      )}
      {created && (
        <div class="links">
          <LinkRow label="Public link" hint="For anyone: photo, clean caption, square." url={pub} title={f.taxon.commonName ?? f.taxon.name} />
          {inv ? <LinkRow label="Invite link, works once" hint="For one person you trust: they sign in and see the exact point. Make more on the find's page." url={inv} title="Where it grows" />
            : <p class="err">The invite link could not be made. Make one on the find's page.</p>}
          <div class="row-btns">
            <button class="btn ghost" onClick={() => downloadCard({ image: f.photo!.url, species: f.taxon!.name, common: f.taxon!.commonName, caption: publicCaption, credit: [f.photo!.artist, f.photo!.copyright].filter(Boolean).join(' · '), cell }, 'need-to-know-find.png')}><I.Down />Download the share card</button>
            <a class="btn plain" href={'/p/' + created.id}>Open the find</a>
          </div>
          <button class="link-btn" onClick={() => { clearDraft(); go('/share') }}>Share another find</button>
        </div>
      )}
      {!created && <Nav back="people" />}
    </div>
  )
}

export function LinkRow(p: { label: string; hint: string; url: string; title: string }) {
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator
  return (
    <div class="linkrow">
      <span class="label">{p.label}</span>
      <div class="linkbox"><input readOnly value={p.url} aria-label={p.label} onFocus={e => (e.target as HTMLInputElement).select()} />
        <button class="btn plain" onClick={async () => { try { await navigator.clipboard.writeText(p.url); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch {} }}>{copied ? <><I.Check />Copied</> : 'Copy'}</button>
        {canShare && <button class="btn ghost" onClick={() => navigator.share({ title: p.title, url: p.url }).catch(() => {})}>Share…</button>}
      </div>
      <span class="hint">{p.hint}</span>
    </div>
  )
}
