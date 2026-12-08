// Hangs the picked tag on its tape: a thin wire from under the flagged word, down the left margin, into the tag's hole.
import { useLayoutEffect, useState } from 'preact/hooks'

type Pt = { mx: number; y0: number; gx: number; hx: number; hy: number }

export function Wire(p: { picked: number | null; root: { current: HTMLElement | null }; deps: unknown }) {
  const [d, setD] = useState<Pt | null>(null)
  useLayoutEffect(() => {
    const measure = () => {
      const root = p.root.current
      if (!root || p.picked === null) { setD(null); return }
      const mark = root.querySelector<HTMLElement>('.paint [data-flag="' + p.picked + '"]')
      const tag = root.querySelector<HTMLElement>('.tag[data-tag="' + p.picked + '"]')
      const ed = root.querySelector<HTMLElement>('.editor')
      if (!mark || !tag || !ed) { setD(null); return }
      const r = root.getBoundingClientRect(), m = mark.getClientRects()[0], t = tag.getBoundingClientRect(), e = ed.getBoundingClientRect()
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      // the hole sits at (1.16rem, 1.04rem) in the tag's own frame; the picked tag is rotated about its centre,
      // so rotate that offset and add it to the centre (which rotation leaves in place)
      const tr = new DOMMatrixReadOnly(getComputedStyle(tag).transform === 'none' ? undefined : getComputedStyle(tag).transform)
      const a = Math.atan2(tr.b, tr.a), lx = 1.16 * rem - tag.offsetWidth / 2, ly = 1.04 * rem - tag.offsetHeight / 2
      const cx = t.left + t.width / 2 - r.left, cy = t.top + t.height / 2 - r.top
      const hx = cx + lx * Math.cos(a) - ly * Math.sin(a), hy = cy + lx * Math.sin(a) + ly * Math.cos(a)
      const phone = window.innerWidth <= 860
      const gx = Math.max(e.left - r.left - (phone ? 6 : 14), 8 - r.left)
      setD({ mx: m.left - r.left + 5, y0: m.bottom - r.top + 3, gx, hx, hy })
    }
    measure()
    window.addEventListener('resize', measure)
    const id = setTimeout(measure, 450)
    return () => { window.removeEventListener('resize', measure); clearTimeout(id) }
  }, [p.picked, p.deps])
  if (!d) return null
  const { mx, y0, gx, hx, hy } = d
  const path = `M ${mx} ${y0} L ${gx + 9} ${y0} Q ${gx} ${y0} ${gx} ${y0 + 9} L ${gx} ${hy - 9} Q ${gx} ${hy} ${gx + 9} ${hy} L ${hx} ${hy}`
  return (
    <svg class="wire" aria-hidden="true">
      <path d={path} />
      <circle cx={mx} cy={y0} r="2.4" />
      <circle cx={hx} cy={hy} r="1.8" />
    </svg>
  )
}
