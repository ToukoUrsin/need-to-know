// Positions typed by hand: decimal degrees, or degrees with minutes (and seconds), as people copy them from maps and GPS units.

/** A typed position: decimal degrees ("35.8993, -79.0336"), or degrees with minutes and seconds or decimal minutes, the hemisphere
 *  before or after ("51°26'17"N 0°15'54"W", "N 51° 26.283' W 0° 15.900'", "51 26 17 N, 0 15 54 W", "35.8993 N, 79.0336 W"). */
export function parseCoords(s: string): { lat: number; lon: number } | null {
  const t = s.trim()
  const m = t.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)$/)
  if (m) {
    const lat = +m[1], lon = +m[2]
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null
  }
  return parseDms(t)
}

function parseDms(t: string): { lat: number; lon: number } | null {
  // only text made of numbers, degree, minute and second marks, hemisphere letters and separators
  const u = t.toUpperCase().replace(/[‘’′]/g, "'").replace(/[“”″]|''/g, '"').replace(/[º˚]/g, '°')
  if (!/^[\d\s.,;°'"NSEW+-]+$/.test(u) || !/[°'"NSEW]/.test(u)) return null
  const toks = u.match(/[NSEW]|[+-]?\d+(?:\.\d+)?|[;,]/g) ?? []
  // two groups of one to three numbers, each with at most one hemisphere letter before or after it
  const groups: Array<{ nums: string[]; h?: string }> = []
  let cur: { nums: string[]; h?: string } = { nums: [] }
  const letterFirst = /^[NSEW]$/.test(toks[0] ?? '')
  for (const x of toks) {
    if (x === ',' || x === ';') { if (cur.nums.length) { groups.push(cur); cur = { nums: [] } } continue }
    if (/^[NSEW]$/.test(x)) {
      if (letterFirst) { if (cur.nums.length || cur.h) groups.push(cur); cur = { nums: [], h: x } }
      else { if (!cur.nums.length || cur.h) return null; cur.h = x; groups.push(cur); cur = { nums: [] } }
      continue
    }
    if (!letterFirst && cur.nums.length === 3) { groups.push(cur); cur = { nums: [] } }
    cur.nums.push(x)
  }
  if (cur.nums.length || cur.h) groups.push(cur)
  // no letters and no separator: "51 26 17 -0 15 54" splits in half
  if (groups.length === 1 && !groups[0].h && groups[0].nums.length % 2 === 0 && groups[0].nums.length >= 4) {
    const n = groups[0].nums, h = n.length / 2
    groups.splice(0, 1, { nums: n.slice(0, h) }, { nums: n.slice(h) })
  }
  if (groups.length !== 2 || groups.some(g => !g.nums.length || g.nums.length > 3)) return null
  const val = (g: { nums: string[]; h?: string }) => {
    const [d, mi = '0', se = '0'] = g.nums
    const neg = d.startsWith('-')
    const dd = Math.abs(parseFloat(d)), mm = parseFloat(mi), ss = parseFloat(se)
    if (mm >= 60 || ss >= 60 || (g.nums.length > 1 && !/^[+-]?\d+$/.test(d)) || (g.nums.length > 2 && !/^\d+$/.test(mi))) return NaN
    const v = dd + mm / 60 + ss / 3600
    return (neg || g.h === 'S' || g.h === 'W') ? -v : v
  }
  let [a, b] = groups
  // the hemisphere letters say which is which: "79°W 35°N" is still latitude 35
  if ((a.h === 'E' || a.h === 'W') && (!b.h || b.h === 'N' || b.h === 'S')) [a, b] = [b, a]
  if ((a.h && !/[NS]/.test(a.h)) || (b.h && !/[EW]/.test(b.h))) return null
  const lat = val(a), lon = val(b)
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 }
}
