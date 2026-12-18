// Everything the checker does in the browser. Nothing here sends the exact point anywhere: lookups carry only the grid cell.
import exifr from 'exifr'
import { cellOf, type Cell } from './core/geo'
import { fetchAdmin, fetchCentreTown, fetchOsmPlaces, fetchWikipediaPlaces, overpassQueryParts, wikiLangs, type Fetch, type Gazetteer } from './core/gazetteer'
import { isJpeg, removedBlocks, sameImageData, stripLocation } from './core/jpeg'
import { lookupFetch } from './net'
import { backend } from './backend'
import { signedIn } from './session'
import type { Place } from './core/caption'

export interface Photo {
  name: string
  type: string
  bytes: Uint8Array
  url: string
  gps?: { lat: number; lon: number }
  artist?: string
  copyright?: string
  description?: string
  orientation?: number
  takenAt?: string
  removed: string[]
  clean?: Uint8Array
  identical?: boolean
}

function str(v: unknown): string | undefined {
  if (v == null) return undefined
  if (typeof v === 'string') return v.trim() || undefined
  if (typeof v === 'object' && 'value' in (v as any)) return str((v as any).value)
  if (typeof v === 'object') { const x = Object.values(v as any)[0]; return typeof x === 'string' ? x.trim() || undefined : undefined }
  return String(v)
}

export async function readPhoto(file: File): Promise<Photo> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const url = URL.createObjectURL(file)
  let meta: any = {}
  try { meta = (await exifr.parse(bytes, { gps: true, tiff: true, ifd0: true as any, exif: true, xmp: true, iptc: true, translateValues: false, mergeOutput: true })) ?? {} } catch {}
  const lat = Number(meta.latitude), lon = Number(meta.longitude)
  const photo: Photo = {
    name: file.name, type: file.type || 'image/jpeg', bytes, url,
    gps: Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0) ? { lat, lon } : undefined,
    artist: str(meta.Artist) ?? str(meta.creator) ?? str(meta['By-line']),
    copyright: str(meta.Copyright) ?? str(meta.rights) ?? str(meta.CopyrightNotice),
    description: str(meta.ImageDescription) ?? str(meta.description) ?? str(meta['Caption-Abstract']),
    orientation: typeof meta.Orientation === 'number' ? meta.Orientation : undefined,
    takenAt: meta.DateTimeOriginal instanceof Date ? meta.DateTimeOriginal.toISOString() : undefined,
    removed: [],
  }
  if (isJpeg(bytes)) {
    photo.removed = removedBlocks(bytes)
    photo.clean = stripLocation(bytes, { artist: photo.artist, copyright: photo.copyright, orientation: photo.orientation })
    photo.identical = sameImageData(bytes, photo.clean)
  }
  return photo
}

/** A smaller copy for the public page: re-encoded through a canvas, which also drops every metadata block. */
export async function shareCopy(src: string, maxSide = 1400): Promise<{ b64: string; mime: 'image/jpeg' | 'image/webp' }> {
  const img = new Image(); img.decoding = 'async'; img.src = src
  await img.decode()
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  let q = 0.82, url = c.toDataURL('image/webp', q)
  const mime = url.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg'
  if (mime === 'image/jpeg') url = c.toDataURL('image/jpeg', q)
  while (url.length > 650000 && q > 0.4) { q -= 0.12; url = c.toDataURL(mime, q) }
  return { b64: url.slice(url.indexOf(',') + 1), mime }
}

export type Step = 'areas' | 'osm' | 'wikipedia'
export type StepState = 'wait' | 'run' | 'ok' | 'fail' | 'saved' | 'seeded' | 'late'

/** The hard limit on one square's lookups. At the limit every request still open is aborted and whatever arrived is used;
 *  a source that did not answer is marked 'late', and the page then says "Partly checked". */
export const CHECK_LIMIT_MS = 10000

/** The gazetteer for a cell, source by source, so the page can show each one arriving. The whole lookup takes at most limitMs:
 *  then every open request is aborted, what arrived so far is used and the sources still out count as failed ('late'). */
export async function lookupCell(cell: Cell, onStep: (s: Step, st: StepState, n?: number) => void, onPartial?: (g: Gazetteer) => void, limitMs = CHECK_LIMIT_MS, opts: { town?: boolean } = {}): Promise<Gazetteer> {
  const sofar: Sofar = { saved: [], osm: [], wiki: [], part: [], admin: { names: [] } }
  const ctl = new AbortController()
  let over = false
  const states: Partial<Record<Step, StepState>> = {}
  const step = (s: Step, st: StepState, n?: number) => { if (over) return; states[s] = st; onStep(s, st, n) }
  const partial = (g: Gazetteer) => { if (!over) onPartial?.(g) }
  // every public lookup of this square shares one abort signal, so the limit really ends the requests
  const capped: Fetch = (url, init) => lookupFetch(url, { ...init, signal: init?.signal && 'any' in AbortSignal ? (AbortSignal as any).any([init.signal, ctl.signal]) : ctl.signal })
  const work = lookupAll(cell, step, partial, sofar, capped, !!opts.town)
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<Gazetteer>(res => { timer = setTimeout(() => {
    over = true; ctl.abort()
    const open = (['areas', 'osm', 'wikipedia'] as Step[]).filter(s => !states[s] || states[s] === 'run')
    for (const s of open) onStep(s, 'late')
    // what did arrive is used: the first part of the OpenStreetMap query, the Wikipedia pages that came, the centre town
    res({ places: merge(sofar.saved, sofar.osm, sofar.wiki, sofar.part), admin: { names: sofar.admin.names }, countryCode: sofar.admin.countryCode,
      errors: open.map(s => s + ' did not answer within ' + Math.round(limitMs / 1000) + ' s') })
  }, limitMs) })
  try { return await Promise.race([work, late]) } finally { clearTimeout(timer); ctl.abort() }
}

/** part: answers that arrived before their source finished (a first OpenStreetMap part, single Wikipedia pages, the centre town) */
interface Sofar { saved: Place[]; osm: Place[]; wiki: Place[]; part: Place[]; admin: { names: string[]; countryCode?: string } }

async function lookupAll(cell: Cell, onStep: (s: Step, st: StepState, n?: number) => void, onPartial: ((g: Gazetteer) => void) | undefined,
    sofar: Sofar, f: Fetch, town = false): Promise<Gazetteer> {
  const errors: string[] = []
  onStep('areas', 'run'); onStep('osm', 'run'); onStep('wikipedia', 'run')
  // For US squares the area names, the whole OpenStreetMap list and the English Wikipedia articles are stored with the app
  // (ops/seed). They are used only when they read back whole: the stored list must hold as many names as the seed counted
  // for that square. A failed or short read (a network error, a backend where the store was never loaded) means the live
  // lookups run instead, so a square is never "checked" against an empty list.
  const [seed, saved] = await Promise.all([cellSeed(cell), savedPlaces(cell)])
  sofar.saved = saved.places
  const count = (src: string) => saved.places.filter(x => x.source === src).length
  const whole = (n: number | null | undefined, src: string) => n != null && saved.ok && count(src) >= Math.floor(n * 0.9)
  const seeded = whole(seed?.osmNames, 'osm')
  const wikiSeeded = whole(seed?.wikiNames, 'wikipedia')
  // Live OpenStreetMap: the query goes in two parts side by side (see overpassQueryParts); each part is raced across two
  // servers. The small first part usually answers well inside the 10 s, so its names count even when the second part is late.
  const addPart = (p: Place[]) => { sofar.part.push(...p) }
  const osmRun = seeded ? Promise.resolve(saved.places.filter(x => x.source === 'osm')) : (() => {
    const [core, detail] = overpassQueryParts(cell)
    const a = fetchOsmPlaces(cell, f, { query: core }), b = fetchOsmPlaces(cell, f, { query: detail })
    a.then(addPart, () => {}); b.then(addPart, () => {})
    return Promise.all([a, b]).then(([x, y]) => [...x, ...y])
  })()
  osmRun.catch(() => {})
  const wikiEn = wikiSeeded ? null : fetchWikipediaPlaces(cell, f, ['en'], addPart)
  wikiEn?.catch(() => {})
  let admin: { names: string[]; countryCode?: string } = { names: [] }
  if (seed) { admin = { names: seed.names, countryCode: seed.countryCode }; onStep('areas', 'ok', admin.names.length) }
  else try { admin = await fetchAdmin(cell, f); onStep('areas', 'ok', admin.names.length) } catch (e) { errors.push((e as Error).message); onStep('areas', 'fail') }
  sofar.admin = admin
  // outside the stored US squares: the town at the square's centre, with its size, so a city as large as the square is not flagged
  // when the Overpass servers are slow (an extra, not a source: when it fails nothing is lost and nothing is marked partly)
  // (nothing waits for it: whatever it brought by the time the sources are done is used)
  // (the share flow asks; the account check, which looks up many squares, does not queue one more Nominatim request per square)
  if (!seed && town) fetchCentreTown(cell, f).then(addPart, () => {})
  // whichever answer comes first is used straight away, so flags appear before the slower lookup ends
  let first: Place[] | null = null
  const partial = (p: Place[]) => { if (first === null && p.length) { first = p; onPartial?.({ places: p, admin: { names: admin.names }, countryCode: admin.countryCode, errors: [] }) } return p }
  partial(saved.places)
  // Each live answer also adds its new names to the saved list. When a cell already has saved names from a source,
  // that source gets 6 s; if it is slower, the saved names stand in and the live answer is still saved when it comes.
  const remember = async (p: Place[]) => {
    const known = new Set(saved.places.map(placeKey))
    const fresh = p.filter(x => !known.has(placeKey(x)) && x.name.length >= 2 && x.name.length <= 160)
    // only signed-in checks add names (the database refuses the anonymous role and the shared demo accounts)
    if (signedIn()) for (let i = 0; i < Math.min(fresh.length, 6000); i += 3000) void backend.rpc('remember_places', { cell: cell.id, places: fresh.slice(i, i + 3000) }).then(() => {}, () => {})
    return p
  }
  const live = async (src: 'osm' | 'wikipedia', run: Promise<Place[]>): Promise<Place[]> => {
    if (src === 'osm' ? seeded : wikiSeeded) { const p = await run; onStep(src, 'seeded', p.length); return partial(p) }
    const kept = run.then(remember)
    const stand = saved.places.filter(x => x.source === src)
    const slow = stand.length ? new Promise<'slow'>(r => setTimeout(() => r('slow'), 6000)) : new Promise<never>(() => {})
    try {
      const p = await Promise.race([kept, slow])
      if (p === 'slow') { onStep(src, 'saved', stand.length); return stand }
      onStep(src, 'ok', p.length); return partial(p)
    } catch (e) {
      if (stand.length) { onStep(src, 'saved', stand.length); return stand }   // the live source is down: earlier names stand in
      errors.push((e as Error).message); onStep(src, 'fail'); return []
    }
  }
  // English Wikipedia started with OpenStreetMap; the local-language one needs the country, so it starts once the area names are in
  const local = wikiLangs(admin.countryCode).filter(l => l !== 'en')
  const wikiRun = wikiSeeded ? Promise.resolve(saved.places.filter(x => x.source === 'wikipedia'))
    : Promise.all([wikiEn!, local.length ? fetchWikipediaPlaces(cell, f, local, addPart) : Promise.resolve([] as Place[])]).then(([a, b]) => [...a, ...b])
  const [osm, wiki] = await Promise.all([live('osm', osmRun).then(p => (sofar.osm = p)), live('wikipedia', wikiRun).then(p => (sofar.wiki = p))])
  // a source that failed as a whole still gave the parts that came before it failed: they are used, and the check says "partly"
  const all = merge(saved.places, osm, wiki, sofar.part)
  return { places: all, admin: { names: admin.names }, countryCode: admin.countryCode, errors }
}

interface Seed { names: string[]; countryCode: string; osmNames: number | null; osmDate: string | null; wikiNames: number | null }
async function cellSeed(cell: Cell): Promise<Seed | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      // '*': the row also carries wiki_names / wiki_date once that migration ran; without them Wikipedia is asked live
      const r = await backend.from('cell_admin').select('*').eq('cell_id', cell.id).maybeSingle()
      if (r.error) throw new Error(r.error.message)
      const d = r.data as any
      return d ? { names: d.names, countryCode: d.country_code, osmNames: d.osm_names, osmDate: d.osm_date, wikiNames: d.wiki_names ?? null } : null
    } catch { await new Promise(r => setTimeout(r, 400)) }
  }
  return null
}

/** The names stored for a square (seeded, or saved by earlier checks). ok is false when any page failed to read, so the
 *  caller can tell "no names stored" from "could not read them". */
async function savedPlaces(cell: Cell): Promise<{ places: Place[]; ok: boolean }> {
  // the Data API returns at most 1000 rows per request, so the pages are asked for side by side; a failed page is asked once more
  const page = async (k: number): Promise<any[] | null> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await backend.from('cell_places').select('name, lat, lon, kind, source, bbox').eq('cell_id', cell.id).order('name').order('lat').range(k * 1000, k * 1000 + 999)
        if (!r.error && Array.isArray(r.data)) return r.data as any[]
      } catch {}
      await new Promise(r => setTimeout(r, 400))
    }
    return null
  }
  const first = await page(0)
  if (!first) return { places: [], ok: false }
  const rows = first.slice()
  let ok = true
  if (rows.length === 1000) for (const p of await Promise.all([1, 2, 3, 4, 5].map(page))) { if (!p) ok = false; else rows.push(...p) }
  return { places: rows.map(r => ({ name: r.name, lat: r.lat, lon: r.lon, kind: r.kind, source: r.source, bbox: r.bbox ?? undefined })), ok }
}

const placeKey = (p: Place) => p.source + '|' + p.name + '|' + p.lat + '|' + p.lon
function merge(...lists: Place[][]): Place[] {
  const seen = new Set<string>(), out: Place[] = []
  for (const l of lists) for (const p of l) { const k = placeKey(p); if (!seen.has(k)) { seen.add(k); out.push(p) } }
  return out
}

export { parseCoords } from './core/coords'

export { cellOf }
export function download(bytes: Uint8Array, name: string, type = 'image/jpeg') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type })); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
