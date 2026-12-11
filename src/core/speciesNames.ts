// Names of living things: a plant's or an animal's common or scientific name is not a place ("Oconee Bell", "Gopher Tortoise",
// "Sarracenia alata"), unless the square's own map has a place by that name ("Pitcher Plant" next to the mapped Pitcher Plant
// Trail): then the map wins (src/core/caption.ts).
// The list (public/species-names.json.gz, about 46,000 common names and 16,000 genera) is built once from the public iNaturalist API by
// scripts/species-names.ts and loaded on demand: loadSpeciesNames() before a scan, or the scan runs as if the list were empty.

/** common: last word -> the words before it, "|"-separated ("" for a one-word name); genera: space-separated */
export interface NameList { genera: string; common: Record<string, string> }
export interface LivingName { start: number; end: number; key: string; words: number }

let keys: Set<string> | null = null
let genera: Set<string> | null = null
let maxWords = 1
let loading: Promise<void> | null = null

/** Lower case, no accents, one kind of apostrophe, hyphens as spaces: "Lady’s-slipper" and "lady's slipper" are one key. */
export function nameKey(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘]/g, "'").replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
}

export function useNameList(list: NameList): void {
  const k = new Set<string>()
  let mw = 1
  for (const [last, pres] of Object.entries(list.common)) for (const pre of pres.split('|')) {
    const x = pre ? pre + ' ' + last : last
    if (x.length < 4) continue
    k.add(x); mw = Math.max(mw, x.split(' ').length)
  }
  genera = new Set(list.genera.split(' ').filter(g => g.length >= 4).map(g => g.toLowerCase()))
  keys = k; maxWords = mw
}

export function loadSpeciesNames(): Promise<void> {
  return loading ??= (typeof window === 'undefined' ? readFromDisk() : readFromSite()).then(useNameList)
}
async function readFromSite(): Promise<NameList> {
  const r = await fetch('/species-names.json.gz')
  if (!r.ok) throw new Error('species names: ' + r.status)
  const buf = new Uint8Array(await r.arrayBuffer())
  // gzip bytes as stored; a host that sends it with Content-Encoding has unpacked it already
  if (buf[0] !== 0x1f || buf[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(buf))
  return JSON.parse(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text())
}
async function readFromDisk(): Promise<NameList> {
  const fsName = 'node:fs', zName = 'node:zlib'
  const { readFileSync } = await import(/* @vite-ignore */ fsName)
  const { gunzipSync } = await import(/* @vite-ignore */ zName)
  return JSON.parse(gunzipSync(readFileSync(new URL('../../public/species-names.json.gz', import.meta.url))).toString('utf8'))
}
export const speciesNamesLoaded = () => keys !== null

/** The key as listed, or its singular or plural ("Oconee Bell" for "Oconee bells", "Pink Lady's Slippers"). */
export function listedKey(key: string): string | null {
  if (!keys) return null
  for (const v of variants(key)) if (keys.has(v)) return v
  return null
}
export function variants(key: string): string[] {
  const out = [key]
  if (/[^s]s$/.test(key) && key.length > 4) out.push(key.slice(0, -1))
  if (/(?:ch|sh|x|ss)es$/.test(key)) out.push(key.slice(0, -2))
  if (/ies$/.test(key)) out.push(key.slice(0, -3) + 'y')
  if (!/s$/.test(key)) out.push(key + 's', key + 'es')
  if (/[^aeiou]y$/.test(key)) out.push(key.slice(0, -1) + 'ies')
  return out
}

// A scientific name: a listed genus written with a capital, then a lower-case Latin epithet ("Sarracenia alata", "Cypripedium
// acaule"). Every epithet is not listed (it would double the file); a Latin ending and no English word stand in for it.
const NOT_EPITHET = /^(?:area|arena|extra|data|via|era|idea|media|camera|banana|china|panama|sofa|pizza|plaza|villa|mesa|vista|alpha|beta|delta|soda|yoga|this|is|was|has|gas|bus|plus|thus|virus|campus|bonus|census|focus|status|bonus|cactus|genus|menu|taxi|ski|chili|mini|semi|anti|multi|series|species|times|yes|does|goes|lies|dies|ties|eyes|uses|cases|places|houses|trees|trails|miles|sites|types|notes|photos|rocks|logs|lakes|rivers|creeks|hills|caves)$/
const EPITHET = /^[a-z]{3,}(?:-[a-z]+)?$/
const LATIN_END = /(?:a|ae|i|ii|us|um|is|es|ensis|oides|ix|ex|ax|ens|ans|er|or|on|os|ys|yx)$/
function isBinomial(g: string, e: string): boolean {
  return /^\p{Lu}\p{Ll}+$/u.test(g) && !!genera?.has(g.toLowerCase()) && EPITHET.test(e) && LATIN_END.test(e) && !NOT_EPITHET.test(e)
}

const WORD_RE = /[\p{L}][\p{L}'’-]*[\p{L}]|[\p{L}]/gu

/** Every listed name in the text, longest first, without overlaps. One-word names count only from four letters. */
export function findLivingNames(text: string): LivingName[] {
  if (!keys) return []
  const ws = [...text.matchAll(WORD_RE)].map(m => ({ s: m.index!, e: m.index! + m[0].length, w: m[0].replace(/['’]$/, '') }))
  const out: LivingName[] = []
  for (let i = 0; i < ws.length; i++) {
    for (let n = Math.min(maxWords, ws.length - i); n >= 1; n--) {
      // the words of one name sit next to each other: only spaces (or a hyphen, already inside a word) between them
      let ok = true
      for (let j = i + 1; j < i + n; j++) if (!/^[ \t]+$/.test(text.slice(ws[j - 1].e, ws[j].s))) { ok = false; break }
      if (!ok) continue
      const raw = ws.slice(i, i + n).map(w => w.w).join(' ')
      if (n === 1 && raw.length < 4) continue
      const k = listedKey(nameKey(raw)) ?? (n === 2 && isBinomial(ws[i].w, ws[i + 1].w) ? nameKey(raw) : null)
      if (!k) continue
      out.push({ start: ws[i].s, end: ws[i + n - 1].e, key: k, words: k.split(' ').length })
      i += n - 1
      break
    }
  }
  return out
}
