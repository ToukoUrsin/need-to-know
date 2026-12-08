// Everything the checker does in the browser. Nothing here sends the exact point anywhere: lookups carry only the grid cell.
import exifr from 'exifr'
import { cellOf, type Cell } from './core/geo'
import { fetchAdmin, fetchOsmPlaces, fetchWikipediaPlaces, wikiLangs, type Gazetteer } from './core/gazetteer'
import { isJpeg, removedBlocks, sameImageData, stripLocation } from './core/jpeg'
import { lookupFetch } from './net'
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
export type StepState = 'wait' | 'run' | 'ok' | 'fail'

/** The gazetteer for a cell, source by source, so the page can show each one arriving. */
export async function lookupCell(cell: Cell, onStep: (s: Step, st: StepState, n?: number) => void, onPartial?: (g: Gazetteer) => void): Promise<Gazetteer> {
  const errors: string[] = []
  onStep('areas', 'run')
  let admin: { names: string[]; countryCode?: string } = { names: [] }
  try { admin = await fetchAdmin(cell, lookupFetch); onStep('areas', 'ok', admin.names.length) } catch (e) { errors.push((e as Error).message); onStep('areas', 'fail') }
  onStep('osm', 'run'); onStep('wikipedia', 'run')
  // whichever source answers first is used straight away, so flags appear before the slower lookup ends
  let first: Place[] | null = null
  const partial = (p: Place[]) => { if (first === null) { first = p; onPartial?.({ places: p, admin: { names: admin.names }, countryCode: admin.countryCode, errors: [] }) } return p }
  const [osm, wiki] = await Promise.all([
    fetchOsmPlaces(cell, lookupFetch).then(p => { onStep('osm', 'ok', p.length); return partial(p) }).catch(e => { errors.push(e.message); onStep('osm', 'fail'); return [] }),
    fetchWikipediaPlaces(cell, lookupFetch, wikiLangs(admin.countryCode)).then(p => { onStep('wikipedia', 'ok', p.length); return partial(p) }).catch(e => { errors.push(e.message); onStep('wikipedia', 'fail'); return [] }),
  ])
  return { places: [...osm, ...wiki], admin: { names: admin.names }, countryCode: admin.countryCode, errors }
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
