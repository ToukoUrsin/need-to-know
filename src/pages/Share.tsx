// Share a find, one thing per step: the photo, the caption, who sees what, and the links.
// The flow's state lives in this module, so Back and Forward between steps keep it. A reload keeps the draft too: the photo's
// bytes in IndexedDB, everything else in sessionStorage (this tab only), and the step in the URL is restored with them.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { captionCoverage, norm, refineFlags, rewrite, scanCaptionFull, shapeNames, type Flag, type Hint } from '../core/caption'
import { fetchShapes, type Shape } from '../core/nearest'
import { cellOf, type Cell } from '../core/geo'
import { findLivingNames, listedKey, loadSpeciesNames, nameKey, speciesNamesLoaded, variants } from '../core/speciesNames'
import type { Gazetteer } from '../core/gazetteer'
import { checkSensitivity, type Taxon, type Verdict } from '../core/sensitivity'
import { CHECK_LIMIT_MS, download, lookupCell, parseCoords, readPhoto, shareCopy, type Photo, type Step, type StepState } from '../check'
import { lookupFetch } from '../net'
import { backend } from '../backend'
import { ActionError, newPending, saveFind, type Pending } from '../actions'
import { serverMsg } from '../netError'
import { NetRetry } from '../ui/NetRetry'
import { useSession, isSandboxEmail } from '../session'
import { DemoStart } from '../ui/DemoStart'
import { go } from '../router'
import { SAMPLES } from '../samples'
import { DEMO } from '../demo'
import { Editor } from '../ui/Editor'
import { Tags } from '../ui/Tags'
import { SignIn } from '../ui/SignIn'
import { TileMap } from '../ui/TileMap'
import { Species, SensitivityNote, isNamed } from '../ui/Species'
import { CardStudio } from '../ui/CardStudio'
import { journalPath, type Journal, journalName, visibilityLine } from '../journal'
import * as I from '../ui/icons'

type StepId = 'photo' | 'caption' | 'people' | 'share'
const STEPS: { id: StepId; name: string }[] = [{ id: 'photo', name: 'Photo' }, { id: 'caption', name: 'Caption' }, { id: 'people', name: 'Who sees what' }, { id: 'share', name: 'Share' }]
const SOURCE: Record<Step, string> = { areas: 'County and state names', osm: 'OpenStreetMap places in the square', wikipedia: 'Wikipedia places in the square' }

// ---------- the flow's state ----------
interface Flow {
  photo: Photo | null; sample: boolean; caption: string; original: string | null; point: { lat: number; lon: number } | null; taxon: Taxon | null
  gaz: Gazetteer | null; steps: Partial<Record<Step, [StepState, number?]>>; verdict: Verdict | null; run: number
  created: { id: string; token: string | null; expiresAt?: string | null } | null
  /** names the maps do not have that the photographer says are not places ("keep it") */
  keep: string[]
  /** when the square's check must be over (Date.now() ms), whatever the servers or a busy page do */
  deadline: number
}
const blank = (): Flow => ({ photo: null, sample: false, caption: '', original: null, point: null, taxon: null, gaz: null, steps: {}, verdict: null, run: 0, created: null, keep: [], deadline: 0 })
let flow: Flow = blank()
const subs = new Set<() => void>()
function set(patch: Partial<Flow>) { flow = { ...flow, ...patch }; saveDraft(); subs.forEach(f => f()) }

// ---------- the draft, kept across a reload ----------
const DRAFT = 'ntk:draft'
function saveDraft() {
  try {
    if (!flow.photo) { sessionStorage.removeItem(DRAFT); return }
    const { sample, caption, original, point, taxon, verdict, created, keep } = flow
    sessionStorage.setItem(DRAFT, JSON.stringify({ v: 1, sample, caption, original, point, taxon, verdict, created, keep }))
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
    flow = { ...blank(), run: flow.run + 1, photo: ph, sample: !!d.sample, caption: d.caption ?? '', original: d.original ?? null, taxon: d.taxon ?? null, created: d.created ?? null, keep: Array.isArray(d.keep) ? d.keep : [] }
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
  set({ point: { lat, lon }, gaz: null, steps: {}, run, verdict: null, deadline: Date.now() + CHECK_LIMIT_MS })
  const live = () => flow.run === run
  const g = await lookupCell(cellOf(lat, lon), (s, st, n) => { if (live()) set({ steps: { ...flow.steps, [s]: [st, n] } }) }, part => { if (live()) set({ gaz: part }) }, CHECK_LIMIT_MS, { town: true })
  if (live()) set({ gaz: g })
}

async function checkTaxon() {
  const { taxon, point, run } = flow
  // a find named in the owner's own words has no taxon to ask about: it counts as sensitive, as a failed lookup does
  if (taxon && isNamed(taxon)) { set({ verdict: { sensitive: true, basis: 'not-identified', reasons: ['no species was picked, so the find is treated as sensitive'], checkedPlaces: [] } }); return }
  if (!taxon || !point) return
  // the same 10 s wall as the place names: an iNaturalist that does not answer counts as "hidden here", the safe side
  let timer: ReturnType<typeof setTimeout> | undefined
  const v = await Promise.race([checkSensitivity(taxon, cellOf(point.lat, point.lon), lookupFetch),
    new Promise<Verdict>(res => { timer = setTimeout(() => res({ sensitive: true, basis: 'lookup-failed', reasons: ['iNaturalist did not answer within ' + CHECK_LIMIT_MS / 1000 + ' s'], checkedPlaces: [] }), CHECK_LIMIT_MS) })])
  clearTimeout(timer)
  if (flow.run === run && flow.taxon?.id === taxon.id) set({ verdict: v })
}

/** Start from a file. Only a JPEG is read; its GPS position is removed in the browser and the picture data is left as it was. */
export async function startWithFile(f: File, sample = false): Promise<string> {
  const magic = new Uint8Array(await f.slice(0, 3).arrayBuffer())
  // a file that cannot be read starts the flow over: nothing of an earlier photo (or the sample's caption) stays behind
  if (magic[0] !== 0xff || magic[1] !== 0xd8 || magic[2] !== 0xff) { clearDraft(); return `${f.name} is not a JPEG photo, so nothing was read. Save it as a JPEG and try again.` }
  let ph: Photo
  try { ph = await readPhoto(f) } catch { clearDraft(); return 'This file could not be read as a photo.' }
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
const upFirst = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s
const HINT_WHY = 'not on our maps: check this yourself'
// the names of living things ("Oconee Bell" is a plant, not a place): fetched with this page, in parallel with the place lookups
const namesLoad = loadSpeciesNames().catch(() => {})
function useCheck(f: Flow) {
  const [names, setNames] = useState(speciesNamesLoaded())
  useEffect(() => { if (!names) void namesLoad.then(() => setNames(speciesNamesLoaded())) }, [])
  // a name the owner typed is not a species name: it is checked like the caption, not skipped like one
  const named = isNamed(f.taxon)
  const speciesNames = named ? [] : [f.taxon?.name, f.taxon?.commonName].filter(Boolean) as string[]
  const scan = useMemo(() => !f.gaz || !f.point ? { flags: [] as Flag[], hints: [] as Hint[] } : scanCaptionFull({ text: f.caption, lat: f.point.lat, lon: f.point.lon, places: f.gaz.places, admin: f.gaz.admin,
    species: speciesNames }), [f.caption, f.gaz, f.point, f.taxon, names])
  // the rivers, trails and parks the caption names: their shapes are asked for by name inside the square's box (never the point),
  // and each one's distance becomes the distance to its nearest point; until they come (or if they never do) the stored boxes give it
  const [shapes, setShapes] = useState<{ key: string; map: Map<string, Shape> } | null>(null)
  const wanted = useMemo(() => shapeNames(scan.flags), [scan.flags])
  const shapeKey = f.point ? cellOf(f.point.lat, f.point.lon).id + '|' + wanted.join('|') : ''
  useEffect(() => {
    if (!f.point || !wanted.length || shapes?.key === shapeKey) return
    let live = true
    fetchShapes(cellOf(f.point.lat, f.point.lon), wanted, lookupFetch).then(map => { if (live) setShapes({ key: shapeKey, map }) }, () => {})
    return () => { live = false }
  }, [shapeKey])
  const flags = useMemo(() => shapes && f.point && shapes.key === shapeKey ? refineFlags(scan.flags, f.point.lat, f.point.lon, shapes.map) : scan.flags, [scan.flags, shapes, shapeKey])
  // a name no map has is still a place until the photographer says it is not: the public caption leaves it out
  const allHints = scan.hints
  const hints = useMemo(() => allHints.filter(h => !f.keep.includes(norm(h.text))), [allHints, f.keep])
  const clean = useMemo(() => f.gaz ? rewrite(f.caption, [...flags, ...hints.map((h): Flag => ({ ...h, reason: 'near-place', severity: 'medium', why: HINT_WHY }))], f.gaz.admin, f.point ? cellOf(f.point.lat, f.point.lon).id : undefined, f.photo?.takenAt) : f.caption, [f.caption, flags, hints, f.gaz, f.point, f.photo])
  const open = !!f.point && (!f.gaz || Object.values(f.steps).some(s => s?.[0] === 'run'))
  // a hard wall clock: past the deadline a check still open counts as late, even if the page was too busy to hear its timer
  const overdue = open && f.deadline > 0 && Date.now() >= f.deadline
  const busy = open && !overdue
  const [, tick] = useState(0)
  useEffect(() => { if (!busy || !f.deadline) return; const t = setTimeout(() => tick(x => x + 1), Math.max(0, f.deadline - Date.now()) + 50); return () => clearTimeout(t) }, [busy, f.deadline])
  const empty = !f.caption.trim()
  const lookupLate = overdue || Object.values(f.steps).some(s => s?.[0] === 'fail' || s?.[0] === 'late')
  // a caption the word rules cannot read (another script, another language): only the map's names were checked in it
  const coverage = useMemo(() => captionCoverage(f.caption, speciesNames), [f.caption, f.taxon])
  const unread = !empty && !coverage.covered
  // an empty caption has nothing to check, whatever the lookups did
  const partly = !empty && (lookupLate || unread)
  // an unfinished check never publishes words: the caption then lives only with the exact point. That includes a check still
  // running (after a reload the draft comes back before its place names do)
  const publicCaption = partly || busy ? '' : flags.length || hints.length ? clean : f.caption.trim()
  // The owner's own name for the find goes on the public page where a species would be, so it gets the caption's check:
  // "osprey nest at Mud Lake" is published as "Osprey nest". While the check runs there is no public name (Share waits);
  // when a lookup failed, a name with a capitalised word after its first one may be a place, so it is published as "not identified".
  const nameScan = useMemo(() => !named || !f.gaz || !f.point ? null : scanCaptionFull({ text: f.taxon!.name, lat: f.point.lat, lon: f.point.lon, places: f.gaz.places, admin: f.gaz.admin, species: [] }),
    [named, f.taxon, f.gaz, f.point, names])
  const nameCut = !nameScan || !f.gaz || !(nameScan.flags.length + nameScan.hints.length) ? null
    : rewrite(f.taxon!.name, [...nameScan.flags, ...nameScan.hints.map((h): Flag => ({ ...h, reason: 'near-place', severity: 'medium', why: HINT_WHY }))], f.gaz.admin, f.point ? cellOf(f.point.lat, f.point.lon).id : undefined)
  const publicName = !f.taxon ? '' : !named ? f.taxon.name : busy ? ''
    : lookupLate && /\s\p{Lu}/u.test(f.taxon.name) ? 'not identified' : nameCut !== null ? nameCut.replace(/[.\s]+$/, '') || 'not identified' : f.taxon.name
  const nameChanged = named && !!publicName && publicName !== f.taxon!.name
  return { flags, hints, allHints, clean, busy, partly, lookupLate, unread, publicCaption, named, publicName, nameChanged }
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
      <Nav next={p.next} label="Next: the caption" why={ph ? (!f.point ? 'First add where it was taken (above): the check needs its square.' : !f.taxon ? 'First pick the species, or name the find yourself (above): for a species the app asks iNaturalist whether it hides it here.' : '') : 'Add a photo, or use the sample.'} />
    </div>
  )
}

// ---------- 2. caption ----------
function Status(p: { f: Flow }) {
  const over = p.f.deadline > 0 && Date.now() >= p.f.deadline
  const s = Object.fromEntries(Object.entries(p.f.steps).map(([k, v]) => [k, over && v?.[0] === 'run' ? ['late'] : v])) as Flow['steps']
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
  const { flags, hints, allHints, clean, busy, partly, lookupLate, unread, nameChanged, publicName } = useCheck(f)
  const cut = flags.length + hints.length > 0
  const [picked, setPicked] = useState<number | null>(null)
  const wrapKey = useRef(1)
  useEffect(() => { if (picked !== null && picked >= flags.length) setPicked(null) }, [flags.length])
  return (
    <div class="flow-body">
      <h1 class="flow-h">{busy ? 'Reading the caption…' : !f.caption.trim() ? 'Add a caption' : partly ? 'Partly checked' : flags.length ? (flags.length === 1 ? 'One name gives the spot away' : flags.length + ' names give the spot away') : hints.length ? (hints.length === 1 ? 'Check one name' : 'Check ' + hints.length + ' names') : f.caption.trim() ? 'Nothing in it names the spot' : 'Add a caption'}</h1>
      <div class="cap-grid">
        <div>
          <div class="stage-head"><span class="label">Your caption</span><span class="meta">{f.sample ? 'from the sample photo' : f.photo?.description ? 'from the photo' : ''}</span></div>
          <Editor value={f.caption} onInput={v => set({ caption: v, original: null })} flags={flags} picked={picked} wrapKey={wrapKey.current} label="Caption" />
          {!f.caption.trim() && <p class="hint">Write the caption you would post. Or leave it empty and share the photo without one.</p>}
          <NameLine f={f} />
          {flags.length > 0 && <Tags flags={flags} picked={picked} onPick={setPicked} />}
          {!busy && allHints.length > 0 && <Unmapped hints={allHints} keep={f.keep} />}
        </div>
        <aside class="rewrite">
          <div class="stage-head"><span class="label">{partly ? 'Not fully checked' : 'Post this instead'}</span></div>
          {partly && lookupLate
            ? <p class="clean warn">A place lookup did not answer in time, so this caption may still name the spot.{unread ? ' The word rules are also for English only, and this caption is mostly in another language or script.' : ''} If you share now, the public page shows no caption; the caption stays with the exact point, for your people.</p>
            : partly && unread
            ? <p class="clean warn">Partly checked: the word rules are for English; names from the map were checked{flags.length ? ' (the marked ones)' : ', and none is in it'}. Other words may still name the spot, so if you share now, the public page shows no caption; the caption stays with the exact point, for your people.</p>
            : <p class="clean">{busy ? '…' : cut ? clean || <span class="quiet">No caption: every part of it named the spot.</span> : f.caption.trim() || 'No caption.'}</p>}
          {!partly && !busy && hints.length > 0 && <p class="hint">{hints.length === 1 ? 'One name is' : hints.length + ' names are'} left out because no map we read has {hints.length === 1 ? 'it' : 'them'}. If {hints.length === 1 ? 'it is' : 'one is'} not a place, press "Not a place" next to it.</p>}
          {!partly && !busy && cut && <button class="btn plain" onClick={() => { set({ original: f.original ?? f.caption, caption: clean }); wrapKey.current++ }}><I.Check />Use this caption</button>}
          {f.original && <p class="hint">Your original caption is kept for your people. <a href="#" onClick={e => { e.preventDefault(); set({ caption: f.original!, original: null }) }}>Undo</a></p>}
          {nameChanged && <p class="hint" role="status">Your name for the find, "{f.taxon!.name}", also names a place: the public page shows "{upFirst(publicName)}". Change it on the photo step.</p>}
          <Status f={f} />
          {lookupLate && !busy && f.point && <button class="btn ghost" onClick={() => locate(f.point!.lat, f.point!.lon)}>Check again</button>}
        </aside>
      </div>
      <Nav back="photo" next={busy ? null : () => go('/share?step=people')} label="Next: who sees what" why={busy ? 'Waiting for the place names.' : ''} />
    </div>
  )
}

/** What the public page and the card call the find, changeable here: a caption edited to name another plant should not keep
 *  the sample's species. A living thing's name in the caption that is not the picked one is pointed out. */
function NameLine(p: { f: Flow }) {
  const { f } = p
  const [open, setOpen] = useState(false)
  const [, tick] = useState(0)
  useEffect(() => { if (!speciesNamesLoaded()) void namesLoad.then(() => tick(x => x + 1)) }, [])
  if (!f.taxon) return null
  const named = isNamed(f.taxon)
  const shown = named ? upFirst(f.taxon.name) : upFirst(f.taxon.commonName ?? f.taxon.name)
  const other = otherLivingName(f.caption, f.taxon)
  return (
    <div class={'name-line' + (other ? ' ask' : '')}>
      <p>{other ? <>Your caption names <b>{other}</b>, but the public page and the card say <b>{shown}</b>{!named && f.taxon.commonName ? <> (<i>{f.taxon.name}</i>)</> : null}. Is that the find?</>
        : <>The public page and the card call it <b>{shown}</b>{!named && f.taxon.commonName ? <> (<i>{f.taxon.name}</i>)</> : null}.</>}
        {' '}<button type="button" class="link-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Keep this name' : other ? 'Change the name' : 'Change'}</button></p>
      {open && <Species taxon={f.taxon} startQuery={other ?? ''} onPick={t => { set({ taxon: t, verdict: null }); void checkTaxon(); setOpen(false) }} />}
    </div>
  )
}
/** The first name of a living thing in the caption (two words or more, or a scientific name) that is not the picked one. */
export function otherLivingName(caption: string, taxon: Taxon): string | null {
  if (isNamed(taxon)) return null
  const mine = [taxon.name, taxon.commonName ?? ''].filter(Boolean).flatMap(n => variants(nameKey(n)))
  const genus = nameKey(taxon.name).split(' ')[0]
  for (const n of findLivingNames(caption)) {
    if (n.words < 2) continue
    const k = n.key
    if (k.split(' ')[0] === genus) continue
    if (mine.some(m => m === k || m.includes(k) || k.includes(m)) || mine.includes(listedKey(k) ?? '')) continue
    return caption.slice(n.start, n.end)
  }
  return null
}

/** Names no rule flagged and no map has: left out of the public caption unless the photographer says they are not places. */
function Unmapped(p: { hints: Hint[]; keep: string[] }) {
  const seen = new Set<string>()
  const list = p.hints.filter(h => { const k = norm(h.text); if (seen.has(k)) return false; seen.add(k); return true })
  return (
    <div class="unmapped" role="group" aria-labelledby="unmapped-h">
      <p class="label" id="unmapped-h">Not on our maps: check this yourself</p>
      <ul>
        {list.map(h => {
          const k = norm(h.text), kept = p.keep.includes(k)
          return (
            <li key={k} class={kept ? 'kept' : ''}>
              <span class="name">{h.text}</span>
              <span class="what">{kept ? 'kept in the public caption' : 'left out of the public caption'}</span>
              <button type="button" class="btn plain small" aria-pressed={kept} aria-label={(kept ? 'Leave out ' : 'Keep ') + h.text + (kept ? '' : ': it is not a place')}
                onClick={() => set({ keep: kept ? flow.keep.filter(x => x !== k) : [...flow.keep, k] })}>{kept ? 'Leave it out' : 'Not a place'}</button>
            </li>
          )
        })}
      </ul>
      <p class="hint">A name we could not find may be a cabin, a farm or a trail too small for the maps. Anyone who knows the area can find it.</p>
    </div>
  )
}

// ---------- 3. who sees what ----------
function PeopleStep(p: { f: Flow }) {
  const { f } = p
  const { publicCaption, flags, busy, named, publicName } = useCheck(f)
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
          {named ? <p class="aud-sp"><b>{publicName ? upFirst(publicName) : '…'}</b></p> : <p class="aud-sp"><b>{f.taxon.commonName ?? f.taxon.name}</b> <i>{f.taxon.name}</i></p>}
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

export { cellKm } from '../ui/TileMap'
import { cellKm } from '../ui/TileMap'

// ---------- 4. share ----------
function ShareStep(p: { f: Flow }) {
  const { f } = p
  const { user, ready } = useSession()
  const { publicCaption, partly, busy, named, publicName } = useCheck(f)
  const [err, setErr] = useState(''); const [saving, setSaving] = useState(false); const [netErr, setNetErr] = useState(false)
  const inFlight = useRef(false)
  const isDemo = !!user?.email && [DEMO.stranger.email, DEMO.friend.email].includes(user.email.toLowerCase())
  const sandbox = isSandboxEmail(user?.email)
  // the find's id and first invite token, kept across a Retry so a second try finds what a first one saved
  const pending = useRef<Pending | null>(null)
  // the journal the new find went into (the database puts every find in its owner's journal)
  const [journal, setJournal] = useState<{ j: Journal; entry: number } | null>(null)
  useEffect(() => {
    const id = f.created?.id
    if (!id) { setJournal(null); return }
    // the journal comes from the database (finds.journal_id is not readable: it would tie every find of an account together)
    backend.rpc('find_journal', { fid: id }).then((r: any) => {
      const j = (Array.isArray(r.data) ? r.data[0] : r.data) as (Journal & { no: number }) | undefined
      if (j) setJournal({ j, entry: Math.max(1, j.no ?? 1) })
    }, () => {})
  }, [f.created?.id])
  async function create() {
    // one find per press, however often it is pressed
    if (inFlight.current || busy || flow.created || !f.photo || !f.point || !f.taxon || !publicName) return
    inFlight.current = true; setSaving(true); setErr(''); setNetErr(false)
    try {
      const c = cellOf(f.point.lat, f.point.lon)
      const img = await shareCopy(f.photo.url)
      const credit = [f.photo.artist, f.photo.copyright].filter(Boolean).join(' · ')
      // the id is made here, so the insert needs no read-back (owner_id is not readable through the API)
      const p = (pending.current ??= newPending())
      const saved = await saveFind(backend, p, {
        taxon_id: named ? null : f.taxon.id, species: publicName, common_name: named ? null : f.taxon.commonName ?? null, cell_id: c.id,
        cell_south: c.south, cell_west: c.west, cell_north: c.north, cell_east: c.east,
        caption: publicCaption, credit, image_mime: img.mime, image_b64: img.b64,
        sensitive: f.verdict ? f.verdict.sensitive : true, sensitivity_basis: f.verdict?.basis ?? 'lookup-failed',
      }, { lat: f.point.lat, lon: f.point.lon, original_caption: f.original ?? f.caption, taken_at: f.photo.takenAt ?? null }, sandbox)
      pending.current = null
      set({ created: saved })
    } catch (e) {
      if (!(e instanceof ActionError)) { setErr('The photo could not be prepared for sharing. Try again, or start over with the photo.'); return }
      if (e.kind === 'network') { setNetErr(true); return }
      if (e.kind === 'refused') pending.current = null   // nothing of it was kept: the next press starts a new find
      const m = e.raw
      setErr(m.includes('demo_account_read_only') ? 'This is a shared demo account: it can look, not save. Sign out and create your own account to share a find.'
        : m.includes('text_has_no_coordinates') ? 'Not saved: the public caption, name or credit still has coordinates in it, and the database refuses those.'
        : m.includes('image_has_no_metadata') ? 'Not saved: the public photo still carried a metadata block, and the database refuses those. Try again.'
        : m.includes('sandbox_expired') ? 'Not saved: this demo account is more than 24 hours old. Sign out and start a new demo.'
        : m.includes('too_many_rows') ? (sandbox ? 'Not saved: a demo account saves at most 3 finds, and at most 300 demo finds live at once. Create your own account to share more.' : 'Not saved: this account has shared 30 finds today, the daily limit.')
        : 'Not saved. ' + serverMsg({ code: e.code }, e.status))
    } finally { inFlight.current = false; setSaving(false) }
  }
  if (!f.point || !f.taxon || !f.photo) return null
  const cell = cellOf(f.point.lat, f.point.lon)
  const created = f.created
  const pub = created ? location.origin + '/p/' + created.id : ''
  const inv = created?.token ? location.origin + '/i/' + created.token : ''
  return (
    <div class="flow-body share-body">
      <h1 class="flow-h">{created ? 'Shared' : 'Share it'}</h1>
      {!created && ready && !user && <>
        <DemoStart title="Try sharing as a demo" button="Try sharing as a demo" why="No e-mail and no password: a throwaway account. The find, its exact point and its invite links are deleted after 24 hours, and nothing is sent to anyone." />
        <SignIn why="Or use your own account: it keeps the exact point. Only you and the people you invite can read it." />
      </>}
      {!created && user && (
        <div class="share-go">
          <p>{partly ? `The public page shows the photo, ${named ? 'your name for it' : 'the species'} and the square, with no caption (the check did not finish).` : `The public page shows the photo, ${named ? 'your name for it' : 'the species'}, the clean caption and the square.`} The point and your original caption stay in a separate record only you and invited people can read.</p>
          {sandbox && <p class="hint"><I.Lock />Demo account: this find, its point and its invite links are deleted 24 hours after you create it.</p>}
          {isDemo && <p class="err">You are signed in as a shared demo account. It can look, not save: sign out and create your own account.</p>}
          <button class="btn primary" disabled={saving || isDemo || busy} onClick={create}><I.Lock />{saving ? 'Creating the find…' : busy ? 'Checking the caption…' : 'Create the find'}</button>
          {err && <p class="err" role="alert">{err}</p>}
          {netErr && <NetRetry onRetry={create} busy={saving} />}
        </div>
      )}
      {created && (
        <div class="links">
          <LinkRow label="Public link" hint="For anyone: photo, clean caption, square." url={pub} title={named ? upFirst(publicName) : f.taxon.commonName ?? f.taxon.name} />
          {inv ? <LinkRow label="Invite link, works once" hint="For one person you trust: they sign in and see the exact point. Make more on the find's page." url={inv} title="Where it grows" />
            : <p class="err">The invite link could not be made. Make one on the find's page.</p>}
          {sandbox && <p class="hint">Demo: open the invite link in a private window or another browser and press "Open as a demo guest" to see what your friend sees.{created.expiresAt ? ' Everything here is deleted at ' + new Date(created.expiresAt).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) + '.' : ''}</p>}
          {journal && <LinkRow label="Your field journal" hint={`This find is No. ${String(journal.entry).padStart(2, '0')} in it. ${visibilityLine(journal.j.visibility)} One journal invite opens every exact point in it.`} url={location.origin + journalPath(journal.j)} title={journalName(journal.j)} />}
          <div class="row-btns">
            <a class="btn plain" href={'/p/' + created.id}>Open the find</a>
            {journal && <a class="btn ghost" href={journalPath(journal.j)}>Open your journal</a>}
          </div>
          <button class="link-btn" onClick={() => { clearDraft(); go('/share') }}>Share another find</button>
        </div>
      )}
      {!created && <Nav back="people" />}
      {!busy && publicName && <CardStudio heading={created ? 'Post it your way' : 'Your card, ready to post'} card={{ image: f.photo.url, species: named ? publicName : f.taxon.name, common: named ? null : f.taxon.commonName,
        named, caption: publicCaption, credit: [f.photo.artist, f.photo.copyright].filter(Boolean).join(' · '), cell, journal: journal ? journalName(journal.j) : undefined, entry: journal?.entry }} />}
    </div>
  )
}

export { LinkRow } from '../ui/LinkRow'
import { LinkRow } from '../ui/LinkRow'
