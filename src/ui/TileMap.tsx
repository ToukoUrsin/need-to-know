// The public square on OpenStreetMap's standard tiles. The tiles asked for depend only on the 0.2° square (a fixed zoom and
// a fixed margin around it), never on the point, so the tile server learns no more than the public page already shows.
// For the owner and invited friends a pin marks the exact point, drawn over the same tiles.
import type { Cell } from '../core/geo'

/** The 0.2° square's size on the ground, "22 × 17 km". */
export function cellKm(c: Cell): string {
  const ns = 0.2 * 111.2, ew = 0.2 * 111.32 * Math.cos(c.centerLat * Math.PI / 180)
  return Math.round(ns) + ' × ' + Math.round(ew) + ' km'
}

const Z = 11, T = 256, M = 36   // zoom, tile size, margin in pixels around the square
const px = (lon: number) => (lon + 180) / 360 * (1 << Z) * T
const py = (lat: number) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * (1 << Z) * T }

export function TileMap(p: { cell: Cell; point?: { lat: number; lon: number } | null; label?: string; small?: boolean; aspect?: number }) {
  const c = p.cell
  let x0 = px(c.west) - M, x1 = px(c.east) + M, y0 = py(c.north) - M, y1 = py(c.south) + M
  // a fixed frame shape (width / height) widens the view around the square; it still depends only on the square
  if (p.aspect) { const w = x1 - x0, h = y1 - y0; if (w / h < p.aspect) { const e = (p.aspect * h - w) / 2; x0 -= e; x1 += e } else { const e = (w / p.aspect - h) / 2; y0 -= e; y1 += e } }
  const W = x1 - x0, H = y1 - y0
  const tiles: { x: number; y: number }[] = []
  for (let tx = Math.floor(x0 / T); tx <= Math.floor(x1 / T); tx++) for (let ty = Math.floor(y0 / T); ty <= Math.floor(y1 / T); ty++) tiles.push({ x: tx, y: ty })
  const pct = (v: number, of: number) => (v / of * 100) + '%'
  const sq = { x: px(c.west) - x0, y: py(c.north) - y0, w: px(c.east) - px(c.west), h: py(c.south) - py(c.north) }
  const pin = p.point ? { x: px(p.point.lon) - x0, y: py(p.point.lat) - y0 } : null
  const fmt = (v: number, pos: string, neg: string) => Math.abs(v).toFixed(1) + '°' + (v >= 0 ? pos : neg)
  const aria = p.label ?? (pin ? 'Map: the exact point, inside its public square' : `Map: the public square from ${fmt(c.south, 'N', 'S')} to ${fmt(c.north, 'N', 'S')}, ${fmt(c.west, 'E', 'W')} to ${fmt(c.east, 'E', 'W')}`)
  return (
    <figure class={'tilemap' + (p.small ? ' small' : '')} style={{ aspectRatio: `${W} / ${H}` }}>
      <span class="tm-label" role="img" aria-label={aria} />
      <div class="tiles" aria-hidden="true">
        {tiles.map(t => <img key={t.x + '/' + t.y} alt="" loading="lazy" decoding="async" referrerpolicy="strict-origin-when-cross-origin"
          src={`https://tile.openstreetmap.org/${Z}/${t.x}/${t.y}.png`}
          style={{ left: pct(t.x * T - x0, W), top: pct(t.y * T - y0, H), width: pct(T, W), height: pct(T, H) }} />)}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <path fill-rule="evenodd" d={`M0 0H${W}V${H}H0Z M${sq.x} ${sq.y}v${sq.h}h${sq.w}v${-sq.h}Z`} class="veil" />
        <rect x={sq.x} y={sq.y} width={sq.w} height={sq.h} class="sq" vector-effect="non-scaling-stroke" />
      </svg>
      {pin && <span class="pin" style={{ left: pct(pin.x, W), top: pct(pin.y, H) }} aria-hidden="true" />}
      <figcaption class="osm">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></figcaption>
    </figure>
  )
}
