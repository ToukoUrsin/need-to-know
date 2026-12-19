// The nearest point of a mapped line or area: a river, a trail, a park. The stored place names carry only boxes, and a box says
// little about where a winding river is; so for the names a caption flags, their shapes are asked of OpenStreetMap (Overpass)
// by name, inside the square's box only (never the exact point), and the distance is measured to the nearest point of the shape.
import type { Cell } from './geo'
import { km } from './geo'
import { OVERPASS, overpassOrder, type Fetch } from './gazetteer'

export type Pt = [number, number]
/** a name's shapes: open lines (a river's ways, a path) and closed rings (a park's or a lake's outline) */
export interface Shape { lines: Pt[][]; rings: Pt[][] }

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
/** One query for the shapes of the given names, inside the square and a margin around it (the same box the place list uses). */
export function geometryQuery(c: Cell, names: string[], margin = 0.05): string {
  const b = `${(c.south - margin).toFixed(4)},${(c.west - margin).toFixed(4)},${(c.north + margin).toFixed(4)},${(c.east + margin).toFixed(4)}`
  return `[out:json][timeout:10];(${names.map(n => `way["name"="${esc(n)}"](${b});relation["name"="${esc(n)}"](${b});`).join('')});out geom;`
}

const same = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7
/** Ways joined end to end into closed rings where they close (a park's outline made of several ways); the rest stay lines. */
export function joinRings(ways: Pt[][]): { rings: Pt[][]; open: Pt[][] } {
  const rings: Pt[][] = [], left = ways.filter(w => w.length >= 2).map(w => w.slice())
  const open: Pt[][] = []
  while (left.length) {
    let cur = left.shift()!
    for (let grew = true; grew && !same(cur[0], cur[cur.length - 1]);) {
      grew = false
      for (let i = 0; i < left.length; i++) {
        const w = left[i], end = cur[cur.length - 1]
        if (same(w[0], end)) cur = cur.concat(w.slice(1))
        else if (same(w[w.length - 1], end)) cur = cur.concat(w.slice(0, -1).reverse())
        else continue
        left.splice(i, 1); grew = true; break
      }
    }
    if (cur.length >= 4 && same(cur[0], cur[cur.length - 1])) rings.push(cur); else open.push(cur)
  }
  return { rings, open }
}

/** Overpass "out geom" answer to shapes by name. A closed way is an outline unless it is a road, a path or a waterway (a loop
 *  trail is a line); a relation's members are joined into outlines where they close (a multipolygon park), else kept as lines. */
export function parseShapes(j: any): Map<string, Shape> {
  const out = new Map<string, Shape>()
  const get = (n: string) => out.get(n) ?? (out.set(n, { lines: [], rings: [] }), out.get(n)!)
  for (const e of j?.elements ?? []) {
    const name = e.tags?.name
    if (!name) continue
    const s = get(name)
    const pts = (g: any[]): Pt[] => (g ?? []).filter((p: any) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon)).map((p: any) => [p.lat, p.lon])
    if (e.type === 'way') {
      const w = pts(e.geometry)
      const linear = !!(e.tags.highway || e.tags.waterway || e.tags.route) && e.tags.area !== 'yes'
      if (w.length >= 4 && same(w[0], w[w.length - 1]) && !linear) s.rings.push(w); else if (w.length >= 2) s.lines.push(w)
    } else if (e.type === 'relation') {
      const ways = (e.members ?? []).filter((m: any) => m.type === 'way' && m.role !== 'inner').map((m: any) => pts(m.geometry))
      const areaLike = ['multipolygon', 'boundary'].includes(e.tags.type) || !!(e.tags.leisure || e.tags.boundary || e.tags.natural || e.tags.landuse)
      if (areaLike) { const r = joinRings(ways); s.rings.push(...r.rings); s.lines.push(...r.open) } else s.lines.push(...ways)
    }
  }
  return out
}

// km per degree here, for a flat local frame (the distances are a few km: flat is exact enough)
function frame(lat: number) { return { ky: 111.195, kx: 111.195 * Math.cos(lat * Math.PI / 180) } }
function segKm(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}
function insideRing(lat: number, lon: number, r: Pt[]): boolean {
  let inside = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [yi, xi] = r[i], [yj, xj] = r[j]
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
/** The distance from a point to the nearest point of a shape; 0 inside an outline. null when the shape has no points. */
export function nearestKm(lat: number, lon: number, s: Shape): { km: number; inside: boolean } | null {
  if (s.rings.some(r => insideRing(lat, lon, r))) return { km: 0, inside: true }
  const { kx, ky } = frame(lat)
  let best = Infinity
  for (const line of [...s.lines, ...s.rings]) for (let i = 0; i + 1 < line.length; i++) {
    const [ay, ax] = line[i], [by, bx] = line[i + 1]
    best = Math.min(best, segKm(lon * kx, lat * ky, ax * kx, ay * ky, bx * kx, by * ky))
  }
  for (const line of [...s.lines, ...s.rings]) if (line.length === 1) best = Math.min(best, km(lat, lon, line[0][0], line[0][1]))
  return Number.isFinite(best) ? { km: best, inside: false } : null
}

/** Ask two Overpass servers at once for the shapes; the first full answer wins. Gives up after limitMs (then the flags keep
 *  the distance from the stored boxes). */
export async function fetchShapes(c: Cell, names: string[], f: Fetch, limitMs = 8000): Promise<Map<string, Shape>> {
  if (!names.length) return new Map()
  const body = 'data=' + encodeURIComponent(geometryQuery(c, names))
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), limitMs)
  const servers = overpassOrder().filter(u => OVERPASS.includes(u)).slice(0, 3)
  try {
    return await new Promise<Map<string, Shape>>((resolve, reject) => {
      let left = servers.length
      for (const url of servers) f(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal })
        .then(async r => { if (!r.ok) throw new Error(String(r.status)); const j = await r.json(); if (j?.remark && !(j.elements ?? []).length) throw new Error('remark'); resolve(parseShapes(j)) })
        .catch(e => { if (--left === 0) reject(e) })
    })
  } finally { clearTimeout(timer); ctl.abort() }
}
