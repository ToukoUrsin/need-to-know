// The share card: one PNG drawn on a canvas from the public half only (photo, clean caption, species, and a small drawing of
// the public square). A canvas export carries no camera metadata and no position.
import type { Cell } from './core/geo'

const C = { ground: ['#e2e7e3', 'oklch(0.925 0.009 155)'], sheet: ['#f5f7f5', 'oklch(0.975 0.004 155)'], ink: ['#1b221e', 'oklch(0.21 0.016 155)'],
  ink2: ['#48514c', 'oklch(0.40 0.018 155)'], rule: ['#bcc4bf', 'oklch(0.80 0.012 155)'], tape: ['#f2449c', 'oklch(0.70 0.24 358)'], alu: ['#d3d8db', 'oklch(0.87 0.006 230)'] }
function fill(g: CanvasRenderingContext2D, c: string[]) { g.fillStyle = c[0]; g.fillStyle = c[1] }
function stroke(g: CanvasRenderingContext2D, c: string[]) { g.strokeStyle = c[0]; g.strokeStyle = c[1] }

function lines(g: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const out: string[] = []; let cur = ''
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? cur + ' ' + w : w
    if (g.measureText(next).width > width && cur) { out.push(cur); cur = w } else cur = next
  }
  if (cur) out.push(cur)
  if (out.length > max) { const keep = out.slice(0, max); keep[max - 1] = keep[max - 1].replace(/\s*\S*$/, '') + ' …'; return keep }
  return out
}

/** named: the owner named the find ("osprey nest"); there is no scientific name to print under the title */
export interface CardInput { image: string; species: string; common?: string | null; named?: boolean; caption: string; credit?: string; cell: Cell }

export async function shareCardPng(o: CardInput): Promise<Blob> {
  try { await Promise.all(['800 64px Archivo', '500 34px Archivo', 'italic 400 30px Archivo', '400 22px "Martian Mono"'].map(f => document.fonts.load(f))) } catch {}
  const W = 1080, H = 1350, P = 64
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  fill(g, C.ground); g.fillRect(0, 0, W, H)
  // photo, cropped to fill the top
  const img = new Image(); img.decoding = 'async'; img.src = o.image
  await img.decode()
  const ph = 760, k = Math.max(W / img.naturalWidth, ph / img.naturalHeight)
  const sw = W / k, sh = ph / k
  g.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, W, ph)
  // the pink tape strip along the photo's edge
  fill(g, C.tape); g.fillRect(0, ph, W, 10)
  let y = ph + 10 + 78
  fill(g, C.ink); g.font = '800 64px Archivo, sans-serif'; g.textBaseline = 'alphabetic'
  const title = o.common ? o.common[0].toUpperCase() + o.common.slice(1) : o.named ? o.species[0].toUpperCase() + o.species.slice(1) : o.species
  g.fillText(lines(g, title, W - P * 2 - 250, 1)[0], P, y)
  if (!o.named) { y += 44; fill(g, C.ink2); g.font = 'italic 400 30px Archivo, sans-serif'; g.fillText(o.species, P, y) }
  y += 64; fill(g, C.ink); g.font = '500 34px Archivo, sans-serif'
  for (const l of lines(g, o.caption || 'No caption.', W - P * 2 - 250, 5)) { g.fillText(l, P, y); y += 46 }
  // the public square, drawn small at the right
  const c = o.cell, bw = 190, bh = Math.min(280, Math.round(bw / Math.cos(((c.south + c.north) / 2) * Math.PI / 180))), bx = W - P - bw, by = ph + 10 + 46
  fill(g, C.sheet); g.fillRect(bx, by, bw, bh)
  stroke(g, C.rule); g.lineWidth = 1.5
  for (const t of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(bx + bw * t, by); g.lineTo(bx + bw * t, by + bh); g.moveTo(bx, by + bh * t); g.lineTo(bx + bw, by + bh * t); g.stroke() }
  stroke(g, C.ink); g.lineWidth = 3; g.strokeRect(bx, by, bw, bh)
  const fmt = (v: number, pos: string, neg: string) => Math.abs(v).toFixed(1) + '°' + (v >= 0 ? pos : neg)
  fill(g, C.ink2); g.font = '400 20px "Martian Mono", monospace'
  g.fillText(fmt(c.north, 'N', 'S') + ' ' + fmt(c.west, 'E', 'W'), bx, by + bh + 30)
  g.font = '600 20px Archivo, sans-serif'; g.fillText('Somewhere in this 0.2° square', bx, by + bh + 58)
  // footer
  fill(g, C.ink2); g.font = '400 22px Archivo, sans-serif'
  if (o.credit) g.fillText(lines(g, 'Photo: ' + o.credit, W - P * 2 - 330, 1)[0], P, H - P)
  fill(g, C.ink); g.font = '800 30px Archivo, sans-serif'; g.textAlign = 'right'; g.fillText('Need to Know', W - P, H - P)
  return new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('canvas export failed')), 'image/png'))
}

export async function downloadCard(o: CardInput, name = 'find.png') {
  const b = await shareCardPng(o)
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
