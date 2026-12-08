// Lossless location removal for JPEG files: the image data is copied byte for byte, never re-encoded.
// Removed: every APP1 (EXIF with GPS, XMP), APP13 (IPTC/Photoshop), COM comments and other APPn blocks that can hold text.
// Kept: JFIF (APP0), ICC colour profile (APP2), Adobe (APP14) and all image data.
// Added back: a small EXIF block with only the photographer's credit, the clean caption and the orientation.

export interface Credit { artist?: string; copyright?: string; description?: string; orientation?: number }

const KEEP_APP = new Set([0xe0, 0xe2, 0xee])

export function isJpeg(b: Uint8Array): boolean { return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 }

export interface Segment { marker: number; start: number; end: number; label: string }

export function segments(b: Uint8Array): Segment[] {
  if (!isJpeg(b)) throw new Error('not a JPEG file')
  const out: Segment[] = []
  let p = 2
  while (p < b.length) {
    if (b[p] !== 0xff) throw new Error('broken JPEG: marker expected at byte ' + p)
    let m = b[p + 1]
    while (m === 0xff) { p++; m = b[p + 1] }
    if (m === 0xd9) { out.push({ marker: m, start: p, end: p + 2, label: 'EOI' }); break }
    if (m === 0xda) { out.push({ marker: m, start: p, end: b.length, label: 'image data' }); break }
    if (m >= 0xd0 && m <= 0xd7) { p += 2; continue }
    const len = (b[p + 2] << 8) | b[p + 3]
    const end = p + 2 + len
    if (end > b.length) throw new Error('broken JPEG: segment runs past the end')
    out.push({ marker: m, start: p, end, label: labelOf(b, m, p) })
    p = end
  }
  return out
}

function ascii(b: Uint8Array, from: number, n: number): string {
  let s = ''; for (let i = from; i < Math.min(b.length, from + n); i++) s += String.fromCharCode(b[i]); return s
}

function labelOf(b: Uint8Array, m: number, p: number): string {
  const head = ascii(b, p + 4, 30)
  if (m === 0xe1) return head.startsWith('Exif') ? 'EXIF camera details' : head.startsWith('http://ns.adobe.com/xap') ? 'XMP' : 'APP1'
  if (m === 0xe0) return 'JFIF'
  if (m === 0xe2) return head.startsWith('ICC_PROFILE') ? 'ICC profile' : 'APP2'
  if (m === 0xed) return 'IPTC / Photoshop'
  if (m === 0xee) return 'Adobe'
  if (m === 0xfe) return 'comment'
  if (m >= 0xe0 && m <= 0xef) return 'APP' + (m - 0xe0)
  return 'marker ' + m.toString(16)
}

export function removedBlocks(b: Uint8Array): string[] {
  return segments(b).filter(s => !keep(s.marker)).map(s => s.label)
}

function keep(m: number): boolean {
  if (m >= 0xe0 && m <= 0xef) return KEEP_APP.has(m)
  if (m === 0xfe) return false
  return true
}

export function stripLocation(b: Uint8Array, credit: Credit): Uint8Array {
  const segs = segments(b)
  const parts: Uint8Array[] = [b.subarray(0, 2)]
  let inserted = false
  const exif = exifBlock(credit)
  for (const s of segs) {
    if (!keep(s.marker)) continue
    // put the new EXIF block right after JFIF (or first, if there is none)
    if (!inserted && s.marker !== 0xe0) { if (exif) parts.push(exif); inserted = true }
    parts.push(b.subarray(s.start, s.end))
  }
  if (!inserted && exif) parts.splice(1, 0, exif)
  let n = 0; for (const p of parts) n += p.length
  const out = new Uint8Array(n); let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

/** Bytes after the image data start, identical in both files: proof the picture itself was not touched. */
export function sameImageData(a: Uint8Array, b: Uint8Array): boolean {
  const sa = segments(a).find(s => s.marker === 0xda), sb = segments(b).find(s => s.marker === 0xda)
  if (!sa || !sb) return false
  const x = a.subarray(sa.start), y = b.subarray(sb.start)
  if (x.length !== y.length) return false
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false
  return true
}

const enc = (s: string) => { const t = s.replace(/[^\x20-\x7e]/g, '?'); const u = new Uint8Array(t.length + 1); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u }

/** A minimal little-endian EXIF block: IFD0 with ImageDescription, Orientation, Artist, Copyright. No GPS IFD. */
export function exifBlock(c: Credit): Uint8Array | null {
  const entries: Array<{ tag: number; type: number; count: number; data: Uint8Array | number }> = []
  if (c.description) { const d = enc(c.description.slice(0, 2000)); entries.push({ tag: 0x010e, type: 2, count: d.length, data: d }) }
  if (c.orientation && c.orientation >= 1 && c.orientation <= 8) entries.push({ tag: 0x0112, type: 3, count: 1, data: c.orientation })
  if (c.artist) { const d = enc(c.artist.slice(0, 500)); entries.push({ tag: 0x013b, type: 2, count: d.length, data: d }) }
  if (c.copyright) { const d = enc(c.copyright.slice(0, 500)); entries.push({ tag: 0x8298, type: 2, count: d.length, data: d }) }
  if (!entries.length) return null
  entries.sort((a, b) => a.tag - b.tag)
  const ifdSize = 2 + entries.length * 12 + 4
  let dataLen = 0
  for (const e of entries) if (typeof e.data !== 'number' && e.data.length > 4) dataLen += e.data.length + (e.data.length & 1)
  const tiff = new Uint8Array(8 + ifdSize + dataLen)
  const dv = new DataView(tiff.buffer)
  tiff.set([0x49, 0x49, 0x2a, 0x00]); dv.setUint32(4, 8, true)
  dv.setUint16(8, entries.length, true)
  let dataOff = 8 + ifdSize
  entries.forEach((e, i) => {
    const p = 10 + i * 12
    dv.setUint16(p, e.tag, true); dv.setUint16(p + 2, e.type, true); dv.setUint32(p + 4, e.count, true)
    if (typeof e.data === 'number') dv.setUint16(p + 8, e.data, true)
    else if (e.data.length <= 4) tiff.set(e.data, p + 8)
    else { dv.setUint32(p + 8, dataOff, true); tiff.set(e.data, dataOff); dataOff += e.data.length + (e.data.length & 1) }
  })
  dv.setUint32(10 + entries.length * 12, 0, true)
  const len = 2 + 6 + tiff.length
  if (len > 0xffff) return null
  const seg = new Uint8Array(2 + len)
  seg.set([0xff, 0xe1, len >> 8, len & 0xff, 0x45, 0x78, 0x69, 0x66, 0, 0]); seg.set(tiff, 10)
  return seg
}
