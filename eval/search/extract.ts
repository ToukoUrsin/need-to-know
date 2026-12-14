// The attacker's phrase extractor for eval/search/attack.ts. Fixed rules, no model, and no code or word lists shared with src/core/caption.ts.
// ---- the extractor (documented in eval/search/README.md) ----
const CONNECT = new Set(['of', 'the', 'de', 'del', 'della', 'di', 'da', 'du', 'des', 'la', 'le', 'les', 'von', 'van', 'der', 'den', 'am', 'im', 'an', 'and', '&', 'y', 'e', 'en', 'auf', 'bei', 'on', 'upon', 'sur'])
const LEAD = new Set(['the', 'a', 'an', 'in', 'at', 'on', 'near', 'by', 'from', 'this', 'photo', 'photographed', 'image', 'img', 'dsc', 'file', 'found', 'seen', 'taken', 'these', 'there', 'it', 'i', 'we', 'my', 'our', 'here'])
const isCap = (w: string) => /^[\p{Lu}]/u.test(w)
const isNum = (w: string) => /^\d+[a-z]?$/i.test(w)
export function candidates(text: string, title: string): string[] {
  const out: string[] = []
  const add = (s: string) => { s = s.replace(/\s+/g, ' ').trim(); if (s.length >= 3 && !out.includes(s)) out.push(s) }
  // 1. the whole text (Nominatim and Photon both take free text), cut to 200 characters; 2. the title alone
  add(text.slice(0, 200)); add(title.slice(0, 200))
  // 3. every maximal run of capitalised words. Hyphens and underscores join words; any other punctuation ends a run.
  //    Lower-case connectors (of, de, von, ...) may sit inside a run; numbers may follow a capitalised word (Route 66).
  for (const seg of text.replace(/\s[-–]\s/g, ' | ').split(/[^\p{L}\p{N}\s\-_'’&]+/u)) {
    const words = seg.replace(/[-_]/g, ' ').split(/\s+/).filter(Boolean)
    let run: string[] = []
    const flush = () => {
      while (run.length && (CONNECT.has(run[run.length - 1].toLowerCase()) && !isCap(run[run.length - 1]))) run.pop()
      while (run.length && LEAD.has(run[0].toLowerCase())) run.shift()
      if (run.some(w => isCap(w) && w.length > 1)) add(run.join(' '))
      run = []
    }
    for (const w of words) {
      if (isCap(w)) run.push(w)
      else if (run.length && (CONNECT.has(w.toLowerCase()) || isNum(w))) run.push(w)
      else flush()
    }
    flush()
  }
  return out.slice(0, 30)
}

