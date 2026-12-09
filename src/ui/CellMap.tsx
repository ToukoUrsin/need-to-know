// What the public sees: the grid square, never the point. Places the caption names are drawn in tape pink.
import type { Cell } from '../core/geo'
import type { Flag, Place } from '../core/caption'

export function CellMap(p: { cell: Cell; flags: Flag[]; places: Place[]; picked: number | null; note?: string }) {
  const c = p.cell
  const k = Math.cos(c.centerLat * Math.PI / 180)
  const W = 320, H = Math.round(W / k), pad = 34
  const x = (lon: number) => pad + ((lon - c.west) / (c.east - c.west)) * W
  const y = (lat: number) => pad + ((c.north - lat) / (c.north - c.south)) * H
  const inside = (q: { lat: number; lon: number }) => q.lat >= c.south - 0.05 && q.lat <= c.north + 0.05 && q.lon >= c.west - 0.05 && q.lon <= c.east + 0.05
  const named = p.flags.map((f, i) => ({ f, i })).filter(({ f }) => f.at && inside({ lat: f.at[0], lon: f.at[1] }))
  const dots = p.places.filter(q => q.lat >= c.south && q.lat <= c.north && q.lon >= c.west && q.lon <= c.east).slice(0, 600)
  // labels sorted top to bottom and pushed apart so two nearby places never overprint
  const labelY = new Map<number, number>()
  let lastY = -Infinity
  for (const { f, i } of named.slice().sort((a, b) => b.f.at![0] - a.f.at![0])) {
    const cy = Math.min(Math.max(y(f.at![0]), pad - 6), pad + H + 6)
    const ly = Math.max(cy, lastY + 15); labelY.set(i, ly); lastY = ly
  }
  const fmt = (v: number, pos: string, neg: string) => Math.abs(v).toFixed(1) + '°' + (v >= 0 ? pos : neg)
  return (
    <figure style={{ margin: 0 }}>
      <svg class="cellmap" viewBox={`0 0 ${W + pad * 2} ${H + pad * 2}`} role="img" aria-label={`Public area: the square from ${fmt(c.south, 'N', 'S')} to ${fmt(c.north, 'N', 'S')}, ${fmt(c.west, 'E', 'W')} to ${fmt(c.east, 'E', 'W')}. ${named.length} named places from the caption are marked.`}>
        <rect x={pad} y={pad} width={W} height={H} fill="oklch(0.925 0.009 155)" stroke="oklch(0.21 0.016 155)" stroke-width="1.5" />
        {[0.25, 0.5, 0.75].map(t => <g key={t} stroke="oklch(0.80 0.012 155)" stroke-width="0.75"><line x1={pad + W * t} y1={pad} x2={pad + W * t} y2={pad + H} /><line x1={pad} y1={pad + H * t} x2={pad + W} y2={pad + H * t} /></g>)}
        {dots.map((d, i) => <circle key={i} cx={x(d.lon)} cy={y(d.lat)} r="1.4" fill="oklch(0.62 0.014 155)" />)}
        {named.map(({ f, i }) => {
          const cx = Math.min(Math.max(x(f.at![1]), pad - 6), pad + W + 6), cy = Math.min(Math.max(y(f.at![0]), pad - 6), pad + H + 6)
          const on = p.picked === null || p.picked === i
          const ly = labelY.get(i) ?? cy
          return <g key={i} opacity={on ? 1 : 0.3}>
            <circle cx={cx} cy={cy} r={p.picked === i ? 7 : 5} fill="oklch(0.70 0.24 358)" stroke="oklch(0.21 0.016 155)" stroke-width="1.2" />
            {(p.picked === null || p.picked === i) && <text x={cx > pad + W * 0.6 ? cx - 12 : cx + 12} text-anchor={cx > pad + W * 0.6 ? 'end' : 'start'} y={ly + 4} font-size="12" font-family="Archivo, sans-serif" font-weight="650" fill="oklch(0.21 0.016 155)" paint-order="stroke" stroke="oklch(0.925 0.009 155)" stroke-width="3.5">{(t => t.length > 26 ? t.slice(0, 25) + '…' : t)(f.text.replace(/(?<!\b(?:St|Mt|Ft|Pt|Jr|Sr|Co|Rd|Ave))[.,;:]+$/, ''))}</text>}
          </g>
        })}
        <g font-family="Martian Mono, monospace" font-size="10" fill="oklch(0.40 0.018 155)">
          <text x={pad} y={pad - 10}>{fmt(c.north, 'N', 'S')}</text>
          <text x={pad} y={pad + H + 20}>{fmt(c.south, 'N', 'S')}</text>
          <text x={pad + W} y={pad + H + 20} text-anchor="end">{fmt(c.west, 'E', 'W')} – {fmt(c.east, 'E', 'W')}</text>
        </g>
      </svg>
      <figcaption class="fine" style={{ marginTop: '0.4rem' }}>{p.note ?? <>What a stranger may know: this square. <span style={{ color: 'var(--tape-ink)', fontWeight: 650 }}>Pink</span> marks places your caption names inside it.</>}</figcaption>
    </figure>
  )
}
