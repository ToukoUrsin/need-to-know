// Share cards: one PNG drawn on a canvas from the public half only (photo, clean caption, the name, the date and the public
// 0.2° square). Three styles, three sizes. A canvas export carries no camera metadata or position, and stripPng drops every
// PNG chunk that is not the picture. The map tiles a card draws depend only on the square, never on the point.
import type { Cell } from './core/geo'
import { stripPng } from './core/png'

export type CardStyle = 'photo' | 'fog' | 'journal'
export type CardSize = 'forum' | 'chat' | 'square'
export const CARD_STYLES: { id: CardStyle; name: string; what: string }[] = [
  { id: 'photo', name: 'Photo', what: 'The photo edge to edge, your caption set over it.' },
  { id: 'fog', name: 'Fog map', what: 'The photo beside the square a stranger may know, the rest of the map in fog.' },
  { id: 'journal', name: 'Field journal', what: 'A notebook page: photo, name, date and caption on ruled lines, with the fog map of the square.' },
]
export const CARD_SIZES: { id: CardSize; name: string; w: number; h: number; for: string }[] = [
  { id: 'forum', name: 'Forum', w: 1200, h: 900, for: 'a forum post or a blog' },
  { id: 'chat', name: 'Chat', w: 1080, h: 1350, for: 'a group chat or a story' },
  { id: 'square', name: 'Square', w: 1080, h: 1080, for: 'a square feed' },
]

/** named: the owner named the find ("osprey nest"); there is no scientific name to print under the title */
export interface CardInput {
  image: string; species: string; common?: string | null; named?: boolean; caption: string; credit?: string; cell: Cell
  /** when the find was shared (ISO); today when it is not saved yet */
  date?: string
  /** the journal's title and the find's number in it, for the field-journal style */
  journal?: string; entry?: number
}

// the palette of DESIGN.md, as hex first (every canvas) and then oklch (canvases that read it)
const C = {
  ground: ['#e2e7e3', 'oklch(0.925 0.009 155)'], sheet: ['#f5f7f5', 'oklch(0.975 0.004 155)'], ink: ['#1b221e', 'oklch(0.21 0.016 155)'],
  ink2: ['#48514c', 'oklch(0.40 0.018 155)'], ink3: ['#666f6a', 'oklch(0.52 0.016 155)'], rule: ['#bcc4bf', 'oklch(0.80 0.012 155)'],
  ruleStrong: ['#8b938e', 'oklch(0.62 0.014 155)'], paper: ['#f1f2ec', 'oklch(0.955 0.008 115)'],
}
type Col = string[]
const fill = (g: CanvasRenderingContext2D, c: Col) => { g.fillStyle = c[0]; g.fillStyle = c[1] }
const stroke = (g: CanvasRenderingContext2D, c: Col) => { g.strokeStyle = c[0]; g.strokeStyle = c[1] }
const font = (g: CanvasRenderingContext2D, f: string, stretch: 'condensed' | 'semi-condensed' | 'normal' = 'normal') => {
  g.font = f; try { (g as any).fontStretch = stretch } catch {}
}
const DISPLAY = 'Archivo, "Arial Narrow", sans-serif', SANS = 'Archivo, system-ui, sans-serif', SERIF = 'Newsreader, Georgia, serif', MONO = '"Martian Mono", ui-monospace, monospace'

export function title(o: CardInput): string {
  const t = o.common ? o.common : o.species
  return o.common || o.named ? t[0].toUpperCase() + t.slice(1) : t
}
const sci = (o: CardInput) => o.named || !o.common ? null : o.species
const dateText = (iso?: string) => new Date(iso ?? Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const deg = (v: number, pos: string, neg: string) => Math.abs(v).toFixed(1) + '°' + (v >= 0 ? pos : neg)
export const squareText = (c: Cell) => deg(c.south, 'N', 'S').replace(/°.$/, '') + '–' + deg(c.north, 'N', 'S') + '  ' + deg(c.west, 'E', 'W').replace(/°.$/, '') + '–' + deg(c.east, 'E', 'W')
export function squareKm(c: Cell): string {
  const ns = 0.2 * 111.2, ew = 0.2 * 111.32 * Math.cos(c.centerLat * Math.PI / 180)
  return Math.round(ns) + ' × ' + Math.round(ew) + ' km'
}

/** Words into lines of at most width px, at most max lines; the last line kept ends in an ellipsis when text is left over. */
export function wrap(measure: (s: string) => number, text: string, width: number, max: number): string[] {
  const out: string[] = []; let cur = ''
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? cur + ' ' + w : w
    if (measure(next) > width && cur) { out.push(cur); cur = w } else cur = next
  }
  if (cur) out.push(cur)
  if (out.length > max) {
    const keep = out.slice(0, max)
    let last = keep[max - 1]
    while (last && measure(last + '…') > width) last = last.replace(/\s*\S+$/, '')
    keep[max - 1] = (last || keep[max - 1]).replace(/[\s,.;:]+$/, '') + '…'
    return keep
  }
  return out
}
const lines = (g: CanvasRenderingContext2D, text: string, width: number, max: number) => wrap(s => g.measureText(s).width, text, width, max)
/** The biggest size (from start down to min) at which text fits in max lines. */
function fit(g: CanvasRenderingContext2D, f: (px: number) => string, text: string, width: number, max: number, start: number, min: number, stretch?: 'condensed') {
  let px = start
  for (; px > min; px -= 2) { font(g, f(px), stretch); if (wrap(s => g.measureText(s).width, text, width, 99).length <= max) break }
  font(g, f(px), stretch)
  return { px, lines: lines(g, text, width, max) }
}

function loadImage(src: string, cors = false): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image(); if (cors) i.crossOrigin = 'anonymous'
    i.onload = () => res(i); i.onerror = () => rej(new Error('image did not load')); i.src = src
  })
}
/** draw an image to cover the box, cropped around its centre (or a little above it, where photos keep their subject) */
function cover(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, bias = 0.45) {
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const sw = w / k, sh = h / k
  g.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) * bias, sw, sh, x, y, w, h)
}

// ---------- the fog map: OpenStreetMap tiles around the square, the square clear, everything else under fog ----------
const T = 256
const mx = (lon: number, z: number) => (lon + 180) / 360 * (1 << z) * T
const my = (lat: number, z: number) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * (1 << z) * T }
const tileCache = new Map<string, Promise<HTMLImageElement>>()
const tile = (z: number, x: number, y: number) => {
  const u = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`
  if (!tileCache.has(u)) tileCache.set(u, loadImage(u, true).catch(e => { tileCache.delete(u); throw e }))
  return tileCache.get(u)!
}

/** The square on the map, fit into the box with a margin; returns the square's rectangle on the card. */
async function fogMap(g: CanvasRenderingContext2D, c: Cell, x: number, y: number, w: number, h: number, margin: number): Promise<{ x: number; y: number; w: number; h: number; tiles: boolean }> {
  // a zoom that keeps the tiles near their own size for this box; it depends only on the box and the square
  let z = 11
  if (mx(c.east, 11) - mx(c.west, 11) < (w - 2 * margin) * 0.6) z = 12
  const sx0 = mx(c.west, z), sx1 = mx(c.east, z), sy0 = my(c.north, z), sy1 = my(c.south, z)
  const s = Math.min((w - 2 * margin) / (sx1 - sx0), (h - 2 * margin) / (sy1 - sy0))
  // the map's pixel at the box's top left
  const ox = (sx0 + sx1) / 2 - w / 2 / s, oy = (sy0 + sy1) / 2 - h / 2 / s
  const sq = { x: x + (sx0 - ox) * s, y: y + (sy0 - oy) * s, w: (sx1 - sx0) * s, h: (sy1 - sy0) * s }
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip()
  fill(g, C.sheet); g.fillRect(x, y, w, h)
  let ok = true
  try {
    const want: Promise<void>[] = []
    for (let tx = Math.floor(ox / T); tx <= Math.floor((ox + w / s) / T); tx++)
      for (let ty = Math.floor(oy / T); ty <= Math.floor((oy + h / s) / T); ty++)
        want.push(tile(z, tx, ty).then(img => {
          g.filter = 'saturate(0.55) contrast(0.95)'
          g.drawImage(img, x + (tx * T - ox) * s, y + (ty * T - oy) * s, T * s + 0.5, T * s + 0.5)
          g.filter = 'none'
        }))
    await Promise.all(want)
  } catch { ok = false; fill(g, C.sheet); g.fillRect(x, y, w, h) }
  // the fog: everything but the square
  g.beginPath(); g.rect(x, y, w, h); g.rect(sq.x, sq.y + sq.h, sq.w, -sq.h)
  g.fillStyle = 'rgba(226, 231, 227, 0.74)'; g.fill('evenodd')
  if (!ok) {
    stroke(g, C.rule); g.lineWidth = 1.5
    for (const t of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(sq.x + sq.w * t, sq.y); g.lineTo(sq.x + sq.w * t, sq.y + sq.h); g.moveTo(sq.x, sq.y + sq.h * t); g.lineTo(sq.x + sq.w, sq.y + sq.h * t); g.stroke() }
  }
  stroke(g, C.ink); g.lineWidth = Math.max(2, w / 160); g.strokeRect(sq.x, sq.y, sq.w, sq.h)
  if (ok) {
    font(g, `400 ${Math.round(Math.max(11, w / 30))}px ${SANS}`)
    const t = '© OpenStreetMap', tw = g.measureText(t).width, fs = Math.max(11, w / 30)
    fill(g, C.sheet); g.globalAlpha = 0.85; g.fillRect(x + w - tw - fs * 0.9, y + h - fs * 1.6, tw + fs * 0.9, fs * 1.6); g.globalAlpha = 1
    fill(g, C.ink2); g.textBaseline = 'alphabetic'; g.fillText(t, x + w - tw - fs * 0.45, y + h - fs * 0.5)
  }
  g.restore()
  return { ...sq, tiles: ok }
}

function wordmark(g: CanvasRenderingContext2D, right: number, base: number, px: number, col: Col) {
  font(g, `800 ${px}px ${DISPLAY}`, 'condensed'); fill(g, col); g.textAlign = 'right'; g.fillText('Need to Know', right, base); g.textAlign = 'left'
}

// ---------- the three styles ----------
async function drawPhoto(g: CanvasRenderingContext2D, o: CardInput, img: HTMLImageElement, W: number, H: number) {
  cover(g, img, 0, 0, W, H)
  const P = Math.round(Math.min(W, H) * 0.065)
  const tw = Math.min(W - 2 * P, W > H ? W * 0.72 : W - 2 * P)
  // measure the text block first, then lay a scrim exactly under it
  const t = fit(g, px => `800 ${px}px ${DISPLAY}`, title(o), tw, 2, Math.round(W * 0.088), Math.round(W * 0.05), 'condensed')
  const tl = t.px * 0.95
  const capPx = Math.round(Math.min(W, H) * 0.036)
  font(g, `500 ${capPx}px ${SANS}`)
  const cap = o.caption ? lines(g, o.caption, tw, W > H ? 3 : 4) : []
  const sciPx = Math.round(t.px * 0.36), footPx = Math.round(Math.min(W, H) * 0.019)
  const s = sci(o)
  const block = t.lines.length * tl + (s ? sciPx * 1.5 : 0) + (cap.length ? capPx * 0.8 + cap.length * capPx * 1.34 : 0) + footPx * (o.credit ? 6.4 : 4.6)
  const top = H - P - block
  const grad = g.createLinearGradient(0, top - H * 0.22, 0, H)
  grad.addColorStop(0, 'rgba(27, 34, 30, 0)'); grad.addColorStop(0.35, 'rgba(27, 34, 30, 0.55)'); grad.addColorStop(1, 'rgba(27, 34, 30, 0.86)')
  g.fillStyle = grad; g.fillRect(0, top - H * 0.22, W, H - top + H * 0.22)
  let y = top + t.px * 0.8
  g.textBaseline = 'alphabetic'
  font(g, `800 ${t.px}px ${DISPLAY}`, 'condensed'); fill(g, C.sheet)
  for (const l of t.lines) { g.fillText(l, P, y); y += tl }
  y -= tl
  if (s) { y += sciPx * 1.5; font(g, `italic 400 ${sciPx}px ${SERIF}`); g.fillStyle = 'rgba(245, 247, 245, 0.82)'; g.fillText(s, P, y) }
  if (cap.length) {
    y += capPx * 0.8; font(g, `500 ${capPx}px ${SANS}`); fill(g, C.sheet)
    for (const l of cap) { y += capPx * 1.34; g.fillText(l, P, y) }
  }
  // foot: the credit and the square left (wrapped clear of the wordmark), the wordmark right
  const fy = H - P
  const wmPx = Math.round(footPx * 1.6)
  font(g, `800 ${wmPx}px ${DISPLAY}`, 'condensed'); const wmW = g.measureText('Need to Know').width
  font(g, `400 ${footPx}px ${MONO}`, 'semi-condensed'); g.fillStyle = 'rgba(245, 247, 245, 0.8)'
  const room = W - 2 * P - wmW - P * 0.6
  const foot = [...(o.credit ? lines(g, 'PHOTO ' + o.credit.toUpperCase(), room, 2) : []), ...lines(g, 'PUBLIC SQUARE ' + squareText(o.cell) + ' · ' + squareKm(o.cell), room, 2)]
  foot.forEach((l, i) => g.fillText(l, P, fy - (foot.length - 1 - i) * footPx * 1.75))
  wordmark(g, W - P, fy, wmPx, C.sheet)
}

async function drawFog(g: CanvasRenderingContext2D, o: CardInput, img: HTMLImageElement, W: number, H: number) {
  fill(g, C.ground); g.fillRect(0, 0, W, H)
  const land = W > H
  const P = Math.round(Math.min(W, H) * 0.06)
  // photo: the left 56% of a forum card, the top half of the others
  const ph = land ? { x: 0, y: 0, w: Math.round(W * 0.56), h: H } : { x: 0, y: 0, w: W, h: Math.round(H * (W === H ? 0.5 : 0.52)) }
  cover(g, img, ph.x, ph.y, ph.w, ph.h)
  // the text column and the map
  const col = land ? { x: ph.w + P, y: P, w: W - ph.w - 2 * P } : { x: P, y: ph.h + P * 0.9, w: Math.round((W - 3 * P) * 0.58) }
  const map = land
    ? { x: col.x, w: col.w, h: Math.round(H * 0.4), y: 0 }
    : { x: col.x + col.w + P, w: W - (col.x + col.w + P) - P, y: ph.h + P * 0.9, h: 0 }
  if (land) map.y = H - P - Math.round(H * 0.075) - map.h
  else map.h = H - map.y - P - Math.round(Math.min(W, H) * 0.13)
  g.textBaseline = 'alphabetic'
  const t = fit(g, px => `800 ${px}px ${DISPLAY}`, title(o), col.w, 2, Math.round(Math.min(W, H) * 0.075), Math.round(Math.min(W, H) * 0.045), 'condensed')
  let y = col.y + t.px * 0.85
  fill(g, C.ink); for (const l of t.lines) { g.fillText(l, col.x, y); y += t.px * 0.95 }
  y -= t.px * 0.95
  const s = sci(o)
  if (s) { const sp = Math.round(t.px * 0.4); y += sp * 1.45; font(g, `italic 400 ${sp}px ${SERIF}`); fill(g, C.ink2); g.fillText(s, col.x, y) }
  const capPx = Math.round(Math.min(W, H) * 0.031)
  const room = (land ? map.y - P * 0.6 : H - P - Math.round(H * 0.075)) - (y + capPx * 1.2)
  font(g, `500 ${capPx}px ${SANS}`); fill(g, C.ink)
  if (o.caption) { y += capPx * 0.9; for (const l of lines(g, o.caption, col.w, Math.max(1, Math.floor(room / (capPx * 1.38))))) { y += capPx * 1.38; g.fillText(l, col.x, y) } }
  const sq = await fogMap(g, o.cell, map.x, map.y, map.w, map.h, Math.round(Math.min(map.w, map.h) * 0.12))
  // under the map: what the square is
  const lp = Math.round(Math.min(W, H) * 0.022), my0 = map.y + map.h + lp * 1.7
  font(g, `700 ${lp}px ${SANS}`, 'semi-condensed'); fill(g, C.ink); g.fillText('Somewhere in this square', map.x, my0)
  font(g, `400 ${Math.round(lp * 0.8)}px ${MONO}`, 'semi-condensed'); fill(g, C.ink2)
  const sqLine = squareKm(o.cell) + ' · ' + squareText(o.cell)
  if (g.measureText(sqLine).width <= map.w) g.fillText(sqLine, map.x, my0 + lp * 1.45)
  else { g.fillText(squareText(o.cell), map.x, my0 + lp * 1.45); g.fillText(squareKm(o.cell), map.x, my0 + lp * 2.75) }
  void sq
  // the credit over the photo's corner, the wordmark at the foot
  const fp = Math.round(Math.min(W, H) * 0.017)
  if (o.credit) {
    font(g, `400 ${fp}px ${MONO}`, 'semi-condensed')
    const cl = lines(g, 'PHOTO ' + o.credit.toUpperCase(), ph.w - P * 1.2, 2)
    g.save(); g.shadowColor = 'rgba(0, 0, 0, 0.65)'; g.shadowBlur = 8; g.fillStyle = 'rgba(245, 247, 245, 0.95)'
    cl.forEach((l, i) => g.fillText(l, ph.x + P * 0.6, ph.y + ph.h - P * 0.5 - (cl.length - 1 - i) * fp * 1.4)); g.restore()
  }
  wordmark(g, W - P, H - P * 0.55, Math.round(fp * 1.7), C.ink)
}

async function drawJournal(g: CanvasRenderingContext2D, o: CardInput, img: HTMLImageElement, W: number, H: number) {
  // the page: field paper, faint ruled lines, a 2px ink rule under the running head; the entry's text sits on the rules
  fill(g, C.paper); g.fillRect(0, 0, W, H)
  const M = Math.min(W, H), P = Math.round(M * 0.06), land = W > H
  const headPx = Math.round(M * 0.017), headY = P + headPx
  g.textBaseline = 'alphabetic'
  font(g, `700 ${headPx}px ${SANS}`, 'semi-condensed'); fill(g, C.ink)
  g.fillText(lines(g, (o.journal ? o.journal : 'Field journal').toUpperCase(), W * 0.55, 1)[0], P, headY)
  font(g, `400 ${headPx}px ${MONO}`, 'semi-condensed'); fill(g, C.ink2); g.textAlign = 'right'
  g.fillText((o.entry ? 'NO. ' + String(o.entry).padStart(2, '0') + '  ·  ' : '') + dateText(o.date).toUpperCase(), W - P, headY); g.textAlign = 'left'
  const ruleY = Math.round(headY + headPx * 0.9)
  fill(g, C.ink); g.fillRect(P, ruleY, W - 2 * P, 2)
  const gap = Math.round(M * 0.046)
  const lineAt = (k: number) => ruleY + k * gap
  /** the first rule at or below y */
  const onRule = (y: number) => lineAt(Math.max(1, Math.ceil((y - ruleY) / gap)))
  stroke(g, C.rule); g.lineWidth = 1; g.globalAlpha = 0.6
  for (let k = 1; lineAt(k) < H - P * 0.9; k++) { g.beginPath(); g.moveTo(P, lineAt(k) + 0.5); g.lineTo(W - P, lineAt(k) + 0.5); g.stroke() }
  g.globalAlpha = 1
  const fp = Math.round(M * 0.0155)
  // the mounted photo, its credit under it
  const mount = (x: number, y: number, w: number, h: number) => { fill(g, C.sheet); g.fillRect(x - 8, y - 8, w + 16, h + 16); stroke(g, C.ruleStrong); g.lineWidth = 1.5; g.strokeRect(x - 8, y - 8, w + 16, h + 16) }
  const top = lineAt(1) + 8
  const phH = land ? lineAt(Math.floor((H - P * 1.6 - ruleY) / gap)) - 8 - top : lineAt(Math.round((H * (W === H ? 0.5 : 0.6) - ruleY) / gap)) - 8 - top
  const ph = { x: P + 8, y: top, w: land ? Math.round((W - 3 * P) * 0.54) - 16 : W - 2 * P - 16, h: phH }
  mount(ph.x, ph.y, ph.w, ph.h)
  cover(g, img, ph.x, ph.y, ph.w, ph.h, 0.4)
  let below = ph.y + ph.h + 8
  if (o.credit) {
    font(g, `400 ${fp}px ${MONO}`, 'semi-condensed'); fill(g, C.ink3)
    const cl = lines(g, 'PHOTO ' + o.credit.toUpperCase(), ph.w + 16, 2)
    cl.forEach((l, i) => g.fillText(l, ph.x - 8, below + fp * (1.7 + i * 1.35)))
    below += fp * (1.7 + (cl.length - 1) * 1.35) + fp * 0.4
  }
  // the square: the same fog map, small, mounted like a second photo
  const sqW = Math.round(M * (land ? 0.2 : 0.22)), sqH = Math.round(sqW * 1.18)
  const colX = land ? ph.x + ph.w + 8 + P : P
  const colW = land ? W - colX - P : W - 2 * P
  const textW = land ? colW : colW - sqW - P * 0.9
  const mapX = land ? colX + 8 : W - P - sqW
  const labelH = fp * 3.6
  const mapY = land ? lineAt(Math.floor((H - P * 1.4 - labelH - sqH - ruleY) / gap)) + 8 : onRule(below + 4) + 8
  // the entry, set on the rules: the title one line a rule, its first line on the first rule with room above it for the capitals
  // one line as large as 1.3 rules; a title that needs two lines is set at one rule a line, so the lines never touch
  let t = fit(g, px => `600 ${px}px ${SERIF}`, title(o), textW, 1, Math.round(gap * 1.3), Math.round(gap * 0.95))
  if (wrap(s => g.measureText(s).width, title(o), textW, 99).length > 1) t = fit(g, px => `600 ${px}px ${SERIF}`, title(o), textW, 2, Math.round(gap * 0.95), Math.round(gap * 0.7))
  const from = land ? top : below
  let k = 1; while (lineAt(k) - Math.round(gap * 0.16) - t.px * 0.78 < from + 4) k++
  fill(g, C.ink); for (const l of t.lines) { g.fillText(l, colX, lineAt(k) - Math.round(gap * 0.16)); k += 1 }
  const s = sci(o)
  if (s) { font(g, `italic 400 ${Math.round(gap * 0.62)}px ${SERIF}`); fill(g, C.ink2); g.fillText(s, colX, lineAt(k) - Math.round(gap * 0.2)); k += 1 }
  const capPx = Math.round(gap * 0.62)
  font(g, `400 ${capPx}px ${SERIF}`); fill(g, C.ink)
  const lastK = land ? Math.floor((mapY - 8 - ruleY) / gap) - 1 : Math.floor((H - P * 1.5 - ruleY) / gap)
  if (o.caption) { k += 0; for (const l of lines(g, o.caption, textW, Math.max(1, lastK - k + 1))) { g.fillText(l, colX, lineAt(k) - Math.round(gap * 0.2)); k += 1 } }
  mount(mapX, mapY, sqW, sqH)
  await fogMap(g, o.cell, mapX, mapY, sqW, sqH, Math.round(sqW * 0.1))
  font(g, `600 ${fp}px ${SANS}`); fill(g, C.ink); g.fillText('Somewhere in here', mapX - 8, mapY + sqH + 8 + fp * 1.7)
  font(g, `400 ${fp}px ${MONO}`, 'semi-condensed'); fill(g, C.ink2); g.fillText(squareKm(o.cell), mapX - 8, mapY + sqH + 8 + fp * 3.2)
  wordmark(g, W - P, H - P * 0.55, Math.round(fp * 1.7), C.ink)
}

const FONTS = ['800 64px Archivo', '700 20px Archivo', '500 34px Archivo', '400 22px "Martian Mono"', '400 30px Newsreader', 'italic 400 30px Newsreader', '600 40px Newsreader']
export async function renderCard(o: CardInput, style: CardStyle, size: CardSize): Promise<HTMLCanvasElement> {
  try { await Promise.all(FONTS.map(f => document.fonts.load(f))) } catch {}
  const s = CARD_SIZES.find(x => x.id === size)!
  const cv = document.createElement('canvas'); cv.width = s.w; cv.height = s.h
  const g = cv.getContext('2d')!
  const img = await loadImage(o.image)
  if (style === 'photo') await drawPhoto(g, o, img, s.w, s.h)
  else if (style === 'fog') await drawFog(g, o, img, s.w, s.h)
  else await drawJournal(g, o, img, s.w, s.h)
  return cv
}

/** The card as a PNG holding the picture only. */
export async function cardPng(o: CardInput, style: CardStyle, size: CardSize): Promise<Blob> {
  const cv = await renderCard(o, style, size)
  const b = await new Promise<Blob>((res, rej) => cv.toBlob(x => x ? res(x) : rej(new Error('canvas export failed')), 'image/png'))
  return new Blob([stripPng(new Uint8Array(await b.arrayBuffer())) as BlobPart], { type: 'image/png' })
}

export const cardFileName = (o: CardInput, style: CardStyle, size: CardSize) =>
  (title(o).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'find') + '-' + style + '-' + size + '.png'

export function saveBlob(b: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
