import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { rewrite, scanCaption, type Flag } from '../core/caption'
import { cellOf } from '../core/geo'
import type { Gazetteer } from '../core/gazetteer'
import { checkSensitivity, searchTaxa, type Taxon, type Verdict } from '../core/sensitivity'
import { download, lookupCell, parseCoords, readPhoto, shareCopy, type Photo, type Step, type StepState } from '../check'
import { lookupFetch } from '../net'
import { backend } from '../backend'
import { useSession } from '../session'
import { go } from '../router'
import { SAMPLES, sampleGazetteer, type Sample } from '../samples'
import { Editor } from '../ui/Editor'
import { Tags } from '../ui/Tags'
import { Wire } from '../ui/Wire'
import { SignIn } from '../ui/SignIn'
import { CellMap } from '../ui/CellMap'
import { Evidence } from '../ui/Evidence'
import * as I from '../ui/icons'
import N from '../numbers.json'

const STEP_NAME: Record<Step, string> = { areas: 'County and state names', osm: 'OpenStreetMap places in the cell', wikipedia: 'Wikipedia places in the cell' }

export function Home() {
  const [sample, setSample] = useState<Sample | null>(SAMPLES[0])
  const [caption, setCaption] = useState(SAMPLES[0].caption)
  const [point, setPoint] = useState<{ lat: number; lon: number } | null>({ lat: SAMPLES[0].lat, lon: SAMPLES[0].lon })
  const [gaz, setGaz] = useState<Gazetteer | null>(null)
  const [steps, setSteps] = useState<Partial<Record<Step, [StepState, number?]>>>({})
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [taxon, setTaxon] = useState<Taxon | null>(SAMPLES[0].taxon)
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [wrapKey, setWrapKey] = useState(1)
  const [coordText, setCoordText] = useState('')
  const [err, setErr] = useState('')
  const [coordErr, setCoordErr] = useState('')
  const pending = useRef('')
  // the caption as written, kept for the private tag after "Use this caption" replaces it
  const original = useRef<string | null>(null)
  const benchRef = useRef<HTMLElement>(null)
  async function loadSample(s: Sample) {
    pending.current = s.id
    const g = await sampleGazetteer(s.id)
    if (pending.current === s.id) { setGaz(g); setWrapKey(k => k + 1) }
  }
  useEffect(() => { loadSample(SAMPLES[0]) }, [])
  const busy = Object.values(steps).some(s => s?.[0] === 'run')

  const flags: Flag[] = useMemo(() => !gaz || !point ? [] : scanCaption({ text: caption, lat: point.lat, lon: point.lon, places: gaz.places, admin: gaz.admin,
    species: [taxon?.name, taxon?.commonName].filter(Boolean) as string[] }), [caption, gaz, point, taxon])
  const clean = useMemo(() => gaz ? rewrite(caption, flags, gaz.admin, point ? cellOf(point.lat, point.lon).id : undefined) : caption, [caption, flags, gaz, point])
  useEffect(() => { if (picked !== null && picked >= flags.length) setPicked(null) }, [flags.length])

  // which species is hidden where: iNaturalist geoprivacy for the taxon and its ancestors, plus the watchlist
  useEffect(() => {
    if (!taxon || !point) { setVerdict(null); return }
    let live = true
    setVerdict(null)
    checkSensitivity(taxon, cellOf(point.lat, point.lon), lookupFetch).then(v => live && setVerdict(v))
    return () => { live = false }
  }, [taxon?.id, point && cellOf(point.lat, point.lon).id])

  async function locate(lat: number, lon: number) {
    pending.current = ''; setPoint({ lat, lon }); setGaz(null); setPicked(null); setSteps({})
    const g = await lookupCell(cellOf(lat, lon), (s, st, n) => setSteps(x => ({ ...x, [s]: [st, n] })), part => { setGaz(part); setWrapKey(k => k + 1) })
    setGaz(g); setWrapKey(k => k + 1)
  }

  async function onFile(f: File | undefined) {
    if (!f) return
    setErr(''); setSample(null); pending.current = ''; original.current = null; setTaxon(null)
    // only a JPEG can be cleaned here; anything else is refused before it is read
    const magic = new Uint8Array(await f.slice(0, 3).arrayBuffer())
    if (magic[0] !== 0xff || magic[1] !== 0xd8 || magic[2] !== 0xff) {
      if (sample) { setPoint(null); setGaz(null); setSteps({}) }
      setPhoto(null); setErr(`${f.name} is not a JPEG photo, so nothing was read or changed. Save it as a JPEG and drop it again, or type where it was taken below.`); return
    }
    try {
      const ph = await readPhoto(f)
      setPhoto(ph)
      if (ph.description && !/^(OLYMPUS|SONY|NIKON|CANON|DIGITAL CAMERA)/i.test(ph.description)) setCaption(ph.description)
      else setCaption('')
      if (ph.gps) locate(ph.gps.lat, ph.gps.lon)
      else { setPoint(null); setGaz(null) }
    } catch { setErr('This file could not be read as a photo.') }
  }

  // a real JPEG with a GPS position and a caption in its EXIF, so the whole file path can be tried without your own photo
  async function gpsSample() {
    const b = await fetch('/samples/pitcher-gps.jpg').then(r => r.blob())
    await onFile(new File([b], 'pitcher-gps.jpg', { type: 'image/jpeg' }))
    setTaxon(SAMPLES[0].taxon)
  }

  function useSample(s: Sample) {
    original.current = null; setSample(s); setPhoto(null); setCaption(s.caption); setPoint({ lat: s.lat, lon: s.lon }); setGaz(null); loadSample(s); setTaxon(s.taxon); setSteps({}); setPicked(null); setWrapKey(k => k + 1)
  }

  const cell = point ? cellOf(point.lat, point.lon) : null
  return (
    <>
      <section class="wrap lede">
        <h1>The GPS is gone. <span class="quiet">Your caption still says where the plant is.</span></h1>
        <p>Poachers read captions. Need to Know checks a rare-plant photo before you post it: it removes the location from the file without touching the picture, and ties a flag around every word that leads to the spot.</p>
        {(N as any).wild && <p class="already"><a href="/posted"><b>Already posted?</b> {(N as any).wild.leakPct}% of notes on hidden plants on iNaturalist name the spot. Check your old observations <span aria-hidden="true">→</span></a></p>}
      </section>

      <section class="wrap bench" aria-label="Check a photo" ref={benchRef}>
        <Wire picked={picked} root={benchRef} deps={caption + flags.length} />
        <div class="stage">
          <div class="stage-head">
            <span class="label">Caption</span>
            <span class="meta">{sample && caption === sample.caption ? 'Sample caption' : photo ? photo.name : 'Your caption'}</span>
          </div>
          <Editor value={caption} onInput={v => { setCaption(v) }} flags={flags} picked={picked} wrapKey={wrapKey} label="Caption to check" />
          {!point && <p class="fine">Add where the photo was taken (right) and the caption is checked against the place names around it.</p>}
          <div class="findings">
            <div>
              {point && gaz && (flags.length
                ? <Tags flags={flags} picked={picked} onPick={setPicked} />
                : caption.trim() ? <p class="status"><span class="row"><span class="dot ok" />No word in this caption names a place smaller than the {cellKm(cell)} area the public will see.</span></p> : null)}
            </div>
            {cell && <CellMap cell={cell} flags={flags} places={gaz?.places ?? []} picked={picked} />}
          </div>
        </div>

        <aside class="rail" aria-label="Photo, place and species">
          <label class={'drop' + (photo ? ' has' : '')} onDragOver={e => { e.preventDefault(); (e.currentTarget as HTMLElement).classList.add('over') }}
            onDragLeave={e => (e.currentTarget as HTMLElement).classList.remove('over')}
            onDrop={e => { e.preventDefault(); (e.currentTarget as HTMLElement).classList.remove('over'); onFile(e.dataTransfer?.files?.[0]) }}>
            <input type="file" accept="image/jpeg,image/*" onChange={e => onFile((e.target as HTMLInputElement).files?.[0])} aria-label="Choose a photo" />
            {photo ? <img class="thumb" src={photo.url} alt="" /> : <I.Photo />}
            <strong>{photo ? 'Choose another photo' : 'Drop your photo here'}</strong>
            <span>{photo ? (photo.gps ? 'GPS found in the file' : 'No GPS in this file') : 'JPEG from a camera or phone. It stays in your browser.'}</span>
            {!photo && <span class="btn primary" aria-hidden="true">Check a photo</span>}
          </label>
          {err && <p class="err" role="alert">{err}</p>}

          {!photo || !photo.gps ? (
            <form class="field" onSubmit={e => { e.preventDefault(); const c = parseCoords(coordText); if (sample) setTaxon(null); setSample(null); if (c) { setCoordErr(''); locate(c.lat, c.lon) } else { setPoint(null); setGaz(null); setSteps({}); setPicked(null) } if (!c) setCoordErr(/^\s*-?\d+(?:\.\d+)?\s*[,; ]\s*-?\d+(?:\.\d+)?\s*$/.test(coordText) ? 'That point is off the map: latitude runs from -90 to 90 and longitude from -180 to 180. Nothing was checked.' : 'Write the place as latitude, longitude, for example 35.8993, -79.0336.') }}>
              <span class="label">{point && !photo ? 'Or type where your photo was taken' : 'Where it was taken'}</span>
              <div class="coord" style={{ gridTemplateColumns: '1fr auto' }}>
                <input inputMode="decimal" placeholder="35.8993, -79.0336" value={coordText} onInput={e => setCoordText((e.target as HTMLInputElement).value)} aria-label="Latitude, longitude" />
                <button class="btn ghost">Set</button>
              </div>
              <span class="hint">Stays in your browser. Only the {cellKm(cell) || '20 km'} square around it is used for lookups.</span>
              {coordErr && <p class="err" role="alert">{coordErr}</p>}
            </form>
          ) : null}

          <Species taxon={taxon} onPick={setTaxon} />
          {taxon && point && <SensitivityNote verdict={verdict} taxon={taxon} />}

          {point && (busy || Object.keys(steps).length > 0) && (
            <div class="status" aria-live="polite">
              {(Object.keys(STEP_NAME) as Step[]).map(s => steps[s] && (
                <span class="row" key={s}><span class={'dot ' + ({ run: 'run', ok: 'ok', saved: 'ok', seeded: 'ok', fail: 'bad', wait: '' } as any)[steps[s]![0]]} />
                  {STEP_NAME[s]}{steps[s]![0] === 'ok' ? <span class="num">&nbsp;{steps[s]![1]}</span> : steps[s]![0] === 'fail' ? ' failed: flags may be missing, treat the caption as unchecked' : steps[s]![0] === 'saved' ? <>: using <span class="num">{steps[s]![1]}</span> names saved from earlier checks (the live lookup was slow or down)</> : steps[s]![0] === 'seeded' ? <><span class="num">&nbsp;{steps[s]![1]}</span>, from the {s === 'wikipedia' ? 'Wikipedia' : s === 'osm' ? 'OpenStreetMap' : 'Census and OpenStreetMap'} data stored with the app</> : '…'}</span>
              ))}
              {!busy && point && Object.values(steps).some(x => x?.[0] === 'fail') && <button type="button" class="btn ghost" style={{ marginTop: '0.5rem' }} onClick={() => locate(point.lat, point.lon)}>Check again</button>}
            </div>
          )}
          <div class="fine">Try a sample: {SAMPLES.map((s, i) => <>{i ? ', ' : ''}<a href="#" onClick={e => { e.preventDefault(); useSample(s) }}>{s.short}</a></>)}.<br />Or drop <a href="#" onClick={e => { e.preventDefault(); gpsSample() }}>a real photo with GPS in it</a> (CC0, set to a public garden), or open <a href="/p/19fc722b-5fe6-48da-9b8e-26980e88df37">a saved find</a>.</div>
        </aside>
      </section>

      <Result caption={caption} original={original.current ?? caption} clean={clean} flags={flags} photo={photo} point={point} taxon={taxon} verdict={verdict}
        checking={!!point && (busy || !gaz)} failed={Object.values(steps).some(s => s?.[0] === 'fail')}
        onUse={() => { if (original.current === null) original.current = caption; setCaption(clean); setPicked(null) }} />

      <section class="wrap sect" id="how">
        <div class="cols">
          <div>
            <h2>Removing the GPS is not enough</h2>
            <p>iNaturalist hides the exact spot of species that poachers want. Camera apps and photo sites can remove GPS from a file. Neither reads the words. "Pitcher plants on the boardwalk at the north end of the cranberry bog" finds the plant as well as coordinates do.</p>
            <p>Need to Know looks up every named place inside the same 0.2° square the public map shows (about 20 by 15 km), from OpenStreetMap and Wikipedia, and flags caption words that name something smaller: a bog, a trail, a creek, a hamlet. County and state names stay. The lookups carry only the square, never your point.</p>
          </div>
          <Evidence />
        </div>
      </section>
    </>
  )
}

function cellKm(c: ReturnType<typeof cellOf> | null): string {
  if (!c) return ''
  const ns = 0.2 * 111.2, ew = 0.2 * 111.32 * Math.cos(c.centerLat * Math.PI / 180)
  return Math.round(ns) + ' × ' + Math.round(ew) + ' km'
}

function Species(p: { taxon: Taxon | null; onPick: (t: Taxon) => void }) {
  const [q, setQ] = useState(''); const [list, setList] = useState<Taxon[]>([]); const [open, setOpen] = useState(false)
  const t = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (q.trim().length < 3) { setList([]); return }
    clearTimeout(t.current); t.current = setTimeout(() => searchTaxa(q, lookupFetch).then(setList).catch(() => setList([])), 250) as any
  }, [q])
  return (
    <div class="field">
      <label class="label" for="sp">Species</label>
      <input id="sp" autocomplete="off" placeholder={p.taxon ? (p.taxon.commonName ? p.taxon.commonName + ' · ' : '') + p.taxon.name : 'Start typing a name'} value={q}
        onInput={e => { setQ((e.target as HTMLInputElement).value); setOpen(true) }} onFocus={() => setOpen(true)} />
      {open && list.length > 0 && (
        <ul class="suggest" role="listbox">
          {list.slice(0, 8).map(x => <li key={x.id}><button type="button" onClick={() => { p.onPick(x); setQ(''); setOpen(false) }}>{x.commonName ? x.commonName + ' · ' : ''}<i>{x.name}</i></button></li>)}
        </ul>
      )}
    </div>
  )
}

function SensitivityNote(p: { verdict: Verdict | null; taxon: Taxon }) {
  const v = p.verdict
  if (!v) return <div class="verdict"><b>Checking {p.taxon.commonName ?? p.taxon.name}…</b>Asking iNaturalist whether it hides this species here.</div>
  if (v.basis === 'lookup-failed') return <div class="verdict hot"><b>Treated as sensitive</b>iNaturalist did not answer, so the check assumes the worst.</div>
  if (v.sensitive) return <div class="verdict hot"><b>Sensitive here</b>{v.reasons[0]}</div>
  return <div class="verdict"><b>Not on a hidden list here</b>Neither iNaturalist nor the watchlist hides {p.taxon.name} in this area. The caption check still runs: a named spot is a named spot.</div>
}

function Result(p: { caption: string; original: string; clean: string; flags: Flag[]; photo: Photo | null; point: { lat: number; lon: number } | null; taxon: Taxon | null; verdict: Verdict | null; checking: boolean; failed: boolean; onUse: () => void }) {
  const { user } = useSession()
  const [saving, setSaving] = useState(false); const [err, setErr] = useState(''); const [ask, setAsk] = useState(false)
  const [copied, setCopied] = useState(false)
  async function save(signedIn = !!user) {
    if (!signedIn) { setAsk(true); return }
    if (!p.photo || !p.point || !p.taxon || p.checking) return
    setSaving(true); setErr('')
    try {
      const c = cellOf(p.point.lat, p.point.lon)
      const img = await shareCopy(p.photo.url)
      const credit = [p.photo.artist, p.photo.copyright].filter(Boolean).join(' · ')
      // the id is made here, so the insert needs no read-back (owner_id is not readable through the API)
      const id = crypto.randomUUID()
      const { error } = await backend.from('finds').insert({
        id, taxon_id: p.taxon.id, species: p.taxon.name, common_name: p.taxon.commonName ?? null, cell_id: c.id,
        cell_south: c.south, cell_west: c.west, cell_north: c.north, cell_east: c.east,
        // an unfinished check never publishes words: the caption then lives only on the private tag
        caption: p.failed ? '' : p.flags.length ? p.clean : p.caption, credit, image_mime: img.mime, image_b64: img.b64,
        sensitive: p.verdict ? p.verdict.sensitive : true, sensitivity_basis: p.verdict?.basis ?? 'lookup-failed',
      })
      if (error) throw new Error(error.message)
      const s = await backend.from('find_secrets').insert({ find_id: id, lat: p.point.lat, lon: p.point.lon, original_caption: p.original, taken_at: p.photo.takenAt ?? null })
      if (s.error) { await backend.from('finds').delete().eq('id', id); throw new Error(s.error.message) }
      go('/p/' + id)
    } catch (e) {
      const m = (e as Error).message
      setErr(m.includes('text_has_no_coordinates') ? 'Not saved: the public caption or credit still has coordinates in it. The database refuses those; take them out or use the rewritten caption.'
        : m.includes('image_has_no_metadata') ? 'Not saved: the public photo still carried a metadata block, and the database refuses those. Try the photo again.'
        : 'Could not save: ' + m)
    } finally { setSaving(false) }
  }
  const ph = p.photo
  return (
    <section class="wrap band" aria-label="Result">
      <div>
        <h2>{p.failed && !p.checking ? (p.flags.length ? 'Partly checked: read before you post' : 'Caption (not fully checked)') : p.flags.length ? 'Post this instead' : 'Caption'}</h2>
        <p class="clean">{p.flags.length ? p.clean : p.caption || 'Write or paste a caption above.'}</p>
        {p.failed && !p.checking && p.caption && <p class="fine" role="status">A place lookup failed, so this caption may still name the spot. Read it before you post, or try again in a minute.</p>}
        {p.flags.length > 0 && (
          <div class="row-btns">
            <button class="btn plain" onClick={p.onUse}><I.Check />Use this caption</button>
            <button class="btn ghost" onClick={() => { navigator.clipboard?.writeText(p.clean); setCopied(true); setTimeout(() => setCopied(false), 1600) }}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
        )}
      </div>
      <div>
        <h2>The file</h2>
        {ph ? (
          <>
            <ul class="checks">
              <li>{ph.gps ? <I.Check /> : <I.Cross />}<span>{ph.gps ? <>GPS position removed <span class="num">({ph.gps.lat.toFixed(5)}, {ph.gps.lon.toFixed(5)})</span></> : 'No GPS position in this file'}</span></li>
              {ph.removed.length > 0 && <li><I.Check /><span>Also removed: {ph.removed.join(', ')}</span></li>}
              {(ph.artist || ph.copyright) && <li><I.Check /><span>Credit kept: {[ph.artist, ph.copyright].filter(Boolean).join(' · ')}</span></li>}
              {ph.clean ? <li>{ph.identical ? <I.Check /> : <I.Cross />}<span>{ph.identical ? 'Picture unchanged, byte for byte: nothing was re-compressed' : 'The picture data changed; please report this file'}</span></li>
                : <li><I.Cross /><span>Not a JPEG: only JPEG files can be cleaned without re-compressing.</span></li>}
            </ul>
            <div class="row-btns">
              {ph.clean && <button class="btn primary" onClick={() => download(ph.clean!, ph.name.replace(/(\.[a-z]+)?$/i, '-clean.jpg'))}><I.Down />Download clean photo</button>}
              {ph.gps && p.taxon && <button class="btn ghost" disabled={saving || p.checking} onClick={() => save()}><I.Lock />{saving ? 'Saving…' : p.checking ? 'Checking the caption…' : 'Save and share privately'}</button>}
            </div>
            {ph.gps && !p.taxon && <p class="fine">Pick the species (right) to save and share this find.</p>}
            {ph.gps && p.taxon && p.failed && !p.checking && <p class="fine">A place lookup failed, so the caption is not fully checked. If you save now, the public page shows no caption; your caption stays on the private tag.</p>}
            {err && <p class="err" role="alert">{err}</p>}
            {ask && !user && <div style={{ marginTop: '1rem', maxWidth: '26rem' }}><SignIn why="Saving keeps the exact spot in a record only you and the people you invite can open." onDone={() => { setAsk(false); save(true) }} /></div>}
          </>
        ) : (
          <p class="fine" style={{ marginTop: 0 }}>Drop a JPEG above and its GPS position, camera details and other text blocks are removed here, in your browser. Your name and copyright stay in the file, and the picture itself is not re-compressed.</p>
        )}
      </div>
    </section>
  )
}
