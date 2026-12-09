// Everything the checker does in the browser. Nothing here sends the exact point anywhere: lookups carry only the grid cell.
import exifr from 'exifr'
import { cellOf, type Cell } from './core/geo'
import { fetchAdmin, fetchOsmPlaces, fetchWikipediaPlaces, wikiLangs, type Gazetteer } from './core/gazetteer'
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
export type StepState = 'wait' | 'run' | 'ok' | 'fail' | 'saved' | 'seeded'

/** The gazetteer for a cell, source by source, so the page can show each one arriving. With limitMs, the lookup gives up
 *  after that long: what arrived so far is used and the cell counts as failed (an error is reported). */
export async function lookupCell(cell: Cell, onStep: (s: Step, st: StepState, n?: number) => void, onPartial?: (g: Gazetteer) => void, limitMs?: number): Promise<Gazetteer> {
  const sofar: { saved: Place[]; osm: Place[]; wiki: Place[]; admin: { names: string[]; countryCode?: string } } = { saved: [], osm: [], wiki: [], admin: { names: [] } }
  const work = lookupAll(cell, onStep, onPartial, sofar)
  if (!limitMs) return work
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<Gazetteer>(res => { timer = setTimeout(() => res({ places: merge(sofar.saved, sofar.osm, sofar.wiki),
    admin: { names: sofar.admin.names }, countryCode: sofar.admin.countryCode, errors: ['Place lookup took longer than ' + Math.round(limitMs / 1000) + ' s'] }), limitMs) })
  try { return await Promise.race([work, late]) } finally { clearTimeout(timer) }
}

async function lookupAll(cell: Cell, onStep: (s: Step, st: StepState, n?: number) => void, onPartial: ((g: Gazetteer) => void) | undefined,
    sofar: { saved: Place[]; osm: Place[]; wiki: Place[]; admin: { names: string[]; countryCode?: string } }): Promise<Gazetteer> {
  const errors: string[] = []
  // OpenStreetMap and the saved names need only the cell, so they start at once; Wikipedia waits for the country (its language)
  onStep('areas', 'run'); onStep('osm', 'run'); onStep('wikipedia', 'run')
  const savedP = savedPlaces(cell)
  void savedP.then(p => { sofar.saved = p })
  // For US cells the area names, the whole OpenStreetMap list and the English Wikipedia articles are stored with the app
  // (ops/seed), so no public server is asked; elsewhere, or when a stored list was capped, the live lookups run as before.
  const seed = await cellSeed(cell)
  const seeded = seed?.osmNames != null
  const wikiSeeded = seed?.wikiNames != null
  const osmRun = seeded ? savedP.then(p => p.filter(x => x.source === 'osm')) : fetchOsmPlaces(cell, lookupFetch)
  osmRun.catch(() => {})
  let admin: { names: string[]; countryCode?: string } = { names: [] }
  if (seed) { admin = { names: seed.names, countryCode: seed.countryCode }; onStep('areas', 'ok', admin.names.length) }
  else try { admin = await fetchAdmin(cell, lookupFetch); onStep('areas', 'ok', admin.names.length) } catch (e) { errors.push((e as Error).message); onStep('areas', 'fail') }
  sofar.admin = admin
  // names saved from earlier checks of this cell show up as soon as the area names are known; the live sources still run
  // whichever answer comes first is used straight away, so flags appear before the slower lookup ends
  let first: Place[] | null = null
  const partial = (p: Place[]) => { if (first === null && p.length) { first = p; onPartial?.({ places: p, admin: { names: admin.names }, countryCode: admin.countryCode, errors: [] }) } return p }
  void savedP.then(partial)
  // Each live answer also adds its new names to the saved list. When a cell already has saved names from a source,
  // that source gets 6 s; if it is slower, the saved names stand in and the live answer is still saved when it comes.
  const remember = async (p: Place[]) => {
    const known = new Set((await savedP).map(placeKey))
    const fresh = p.filter(x => !known.has(placeKey(x)) && x.name.length >= 2 && x.name.length <= 160)
    // only signed-in checks add names (the database refuses the anonymous role)
    if (signedIn()) for (let i = 0; i < Math.min(fresh.length, 6000); i += 3000) void backend.rpc('remember_places', { cell: cell.id, places: fresh.slice(i, i + 3000) }).then(() => {}, () => {})
    return p
  }
  const live = async (src: 'osm' | 'wikipedia', run: Promise<Place[]>): Promise<Place[]> => {
    if (src === 'osm' ? seeded : wikiSeeded) { const p = await run; onStep(src, 'seeded', p.length); return partial(p) }
    const kept = run.then(remember)
    const stand = (await savedP).filter(x => x.source === src)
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
  const wikiRun = wikiSeeded ? savedP.then(p => p.filter(x => x.source === 'wikipedia')) : fetchWikipediaPlaces(cell, lookupFetch, wikiLangs(admin.countryCode))
  const [osm, wiki] = await Promise.all([live('osm', osmRun).then(p => (sofar.osm = p)), live('wikipedia', wikiRun).then(p => (sofar.wiki = p))])
  const all = merge(await savedP, osm, wiki)
  return { places: all, admin: { names: admin.names }, countryCode: admin.countryCode, errors }
}

interface Seed { names: string[]; countryCode: string; osmNames: number | null; osmDate: string | null; wikiNames: number | null }
async function cellSeed(cell: Cell): Promise<Seed | null> {
  try {
    // '*': the row also carries wiki_names / wiki_date once that migration ran; without them Wikipedia is asked live
    const r = await backend.from('cell_admin').select('*').eq('cell_id', cell.id).maybeSingle()
    const d = r.data as any
    return d ? { names: d.names, countryCode: d.country_code, osmNames: d.osm_names, osmDate: d.osm_date, wikiNames: d.wiki_names ?? null } : null
  } catch { return null }
}

async function savedPlaces(cell: Cell): Promise<Place[]> {
  try {
    // the Data API returns at most 1000 rows per request, so the pages are asked for side by side
    const page = (k: number) => backend.from('cell_places').select('name, lat, lon, kind, source, bbox').eq('cell_id', cell.id).order('name').range(k * 1000, k * 1000 + 999)
    const first = await page(0)
    const rows = ((first.data as any[]) ?? []).slice()
    if (rows.length === 1000) for (const p of await Promise.all([1, 2, 3, 4, 5].map(page))) rows.push(...((p.data as any[]) ?? []))
    return rows.map(r => ({ name: r.name, lat: r.lat, lon: r.lon, kind: r.kind, source: r.source, bbox: r.bbox ?? undefined }))
  } catch { return [] }
}

const placeKey = (p: Place) => p.source + '|' + p.name + '|' + p.lat + '|' + p.lon
function merge(...lists: Place[][]): Place[] {
  const seen = new Set<string>(), out: Place[] = []
  for (const l of lists) for (const p of l) { const k = placeKey(p); if (!seen.has(k)) { seen.add(k); out.push(p) } }
  return out
}

export function parseCoords(s: string): { lat: number; lon: number } | null {
  const m = s.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)$/)
  if (!m) return null
  const lat = +m[1], lon = +m[2]
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null
}

export { cellOf }
export function download(bytes: Uint8Array, name: string, type = 'image/jpeg') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type })); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
